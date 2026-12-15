import { crud } from '../crud.js';
import { q, one, many } from '../db.js';
import { changed } from '../realtime.js';
import { addDays, today, tzOffset, localDay, ISO_DAY, httpError } from '../util.js';
import { expandSeries, cleanRepeat, validZone, localParts, zonedTime, addDay, SERIES_IN_RANGE } from '../recurrence.js';

export default async function coreRoutes(app) {
  const origin = (req) => req.headers['x-client-id'];

  crud(app, {
    path: 'goals',
    table: 'goals',
    fields: ['title', 'description', 'horizon', 'target_date', 'color', 'measure', 'unit', 'start_value', 'target_value', 'workout_type', 'started_on'],
    required: ['title'],
    order: 'created_at ASC',
    list: false,
    transform: (d) => {
      if ('measure' in d && !['tasks', 'number', 'weight', 'workout'].includes(d.measure)) throw httpError(400, 'Unknown way to measure a goal');
      for (const k of ['start_value', 'target_value']) {
        if (k in d && d[k] !== null) {
          d[k] = Number(String(d[k]).replace(',', '.'));
          if (!Number.isFinite(d[k])) throw httpError(400, `${k.replace('_', ' ')} must be a number`);
        }
      }
      if ('unit' in d && d.unit !== null) d.unit = String(d.unit).trim().slice(0, 20) || null;
      if ('workout_type' in d && d.workout_type !== null) d.workout_type = String(d.workout_type).trim().slice(0, 30) || null;
      if ('started_on' in d && d.started_on !== null && !ISO_DAY.test(d.started_on)) throw httpError(400, 'Bad start date');
      return d;
    },
  });

  // "Forgot to tick it": complete a task on the day it was due, from the next-day check-in.
  // It counts as done that day, so the missed-task penalty is lifted.
  app.post('/api/tasks/:id/done-on', { preHandler: app.auth }, async (req) => {
    const day = req.body?.day;
    const t = today(req);
    if (!ISO_DAY.test(day || '')) throw httpError(400, 'day is required');
    if (day >= t || day < addDays(t, -2)) throw httpError(400, 'Only tasks from the last two days can be ticked off late');
    const task = await one('SELECT id, due_date FROM tasks WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!task) throw httpError(404, 'Not found');
    if (task.due_date !== day) throw httpError(400, 'That task was not due on that day');
    // Midday on that day in the user's time zone (safe from time-zone edge cases)
    const doneAt = new Date(Date.parse(`${day}T12:00:00Z`) + tzOffset(req) * 60000).toISOString();
    const row = await one('UPDATE tasks SET done = true, done_at = $3 WHERE id = $1 AND user_id = $2 RETURNING *', [task.id, req.user.id, doneAt]);
    await q(`DELETE FROM xp_misses WHERE user_id = $1 AND kind = 'task' AND ref_id = $2`, [req.user.id, task.id]);
    changed(req.user.id, 'tasks', { origin: origin(req) });
    return row;
  });

  // Goals come with their current value, worked out from what the goal measures.
  app.get('/api/goals', { preHandler: app.auth }, async (req) =>
    many(
      `SELECT g.*, cur.value AS current, cur.day AS current_day,
         CASE WHEN g.measure = 'number' THEN (
           SELECT coalesce(json_agg(json_build_object('id', e.id, 'day', e.day, 'value', e.value) ORDER BY e.day, e.created_at), '[]')
           FROM goal_entries e WHERE e.goal_id = g.id) END AS entries
       FROM goals g
       LEFT JOIN LATERAL (
         SELECT * FROM (
           (SELECT e.value, e.day FROM goal_entries e WHERE g.measure = 'number' AND e.goal_id = g.id ORDER BY e.day DESC, e.created_at DESC LIMIT 1)
           UNION ALL
           (SELECT w.kg, w.day FROM weights w WHERE g.measure = 'weight' AND w.user_id = g.user_id ORDER BY w.day DESC LIMIT 1)
           UNION ALL
           (SELECT w.distance_km, w.day FROM workouts w
             WHERE g.measure = 'workout' AND w.user_id = g.user_id AND w.distance_km IS NOT NULL
               AND lower(w.type) = lower(g.workout_type) AND w.day >= g.started_on
             ORDER BY w.distance_km DESC, w.day DESC LIMIT 1)
         ) x LIMIT 1
       ) cur ON true
       WHERE g.user_id = $1 ORDER BY g.created_at ASC`,
      [req.user.id],
    ),
  );

  // Values logged for "a number you update" goals.
  crud(app, {
    path: 'goal-entries',
    table: 'goal_entries',
    fields: ['goal_id', 'day', 'value'],
    required: ['goal_id', 'day', 'value'],
    refs: { goal_id: 'goals' },
    entity: 'goals',
    list: false,
    transform: (d) => {
      if ('value' in d) {
        d.value = Number(String(d.value).replace(',', '.'));
        if (!Number.isFinite(d.value)) throw httpError(400, 'value must be a number');
      }
      if ('day' in d && !ISO_DAY.test(d.day)) throw httpError(400, 'Bad day');
      return d;
    },
  });

  crud(app, {
    path: 'tasks',
    table: 'tasks',
    fields: ['title', 'notes', 'due_date', 'due_time', 'estimate_min', 'goal_id', 'priority', 'done', 'top3_date', 'subtasks'],
    required: ['title'],
    refs: { goal_id: 'goals' },
    order: 'done ASC, due_date ASC NULLS LAST, priority DESC, created_at DESC',
    transform: (d) => {
      if ('subtasks' in d) {
        const list = Array.isArray(d.subtasks) ? d.subtasks : [];
        d.subtasks = JSON.stringify(
          list
            .map((x) => ({ id: String(x?.id || Math.random().toString(36).slice(2, 10)).slice(0, 40), title: String(x?.title || '').trim().slice(0, 200), done: Boolean(x?.done) }))
            .filter((x) => x.title)
            .slice(0, 200),
        );
      }
      if (d.done === true) d.done_at = new Date().toISOString();
      if (d.done === false) d.done_at = null;
      return d;
    },
    after: (task, req, { created, data }) => {
      const timing = created || 'due_date' in data || 'due_time' in data || 'estimate_min' in data;
      if (timing) return syncTaskBlock(task, req, created);
      if ('title' in data) return renameTaskBlock(task);
    },
    // Deleting a task removes the time blocked for it.
    beforeDelete: async (id, req) => {
      const res = await q(`DELETE FROM events WHERE task_id = $1 AND user_id = $2 AND kind = 'block'`, [id, req.user.id]);
      if (res.rowCount) changed(req.user.id, 'events', { groups: true });
    },
  });

  /**
   * A task with a date and a time gets a time block on the calendar, so
   * "cook today at 7pm for 2h" shows up there straight away. Later edits to the
   * task's date, time, length or title move or rename that block.
   */
  async function syncTaskBlock(task, req, created) {
    if (!task.due_date || !task.due_time || task.done) return;
    const linked = created ? null : await one(`SELECT id FROM events WHERE task_id = $1 AND user_id = $2 AND kind = 'block' ORDER BY start_at LIMIT 1`, [task.id, task.user_id]);
    const day = String(task.due_date).slice(0, 10);
    // due_date + due_time are the user's local wall clock; the offset turns that into UTC.
    const start = `(($1::date + $2::time) + make_interval(mins => $3::int)) AT TIME ZONE 'UTC'`;
    const end = `(${start}) + make_interval(mins => $4::int)`;
    const params = [day, task.due_time, tzOffset(req), task.estimate_min || 30, task.title];
    if (linked) await q(`UPDATE events SET start_at = ${start}, end_at = ${end}, title = $5 WHERE id = $6`, [...params, linked.id]);
    else await q(`INSERT INTO events (user_id, title, start_at, end_at, kind, task_id) VALUES ($6, $5, ${start}, ${end}, 'block', $7)`, [...params, task.user_id, task.id]);
    changed(task.user_id, 'events', { groups: true });
  }
  async function renameTaskBlock(task) {
    const res = await q(`UPDATE events SET title = $1 WHERE task_id = $2 AND user_id = $3 AND kind = 'block'`, [task.title, task.id, task.user_id]);
    if (res.rowCount) changed(task.user_id, 'events', { groups: true });
  }


  crud(app, {
    path: 'events',
    table: 'events',
    fields: ['title', 'notes', 'start_at', 'end_at', 'kind', 'task_id', 'is_private', 'repeat', 'tz'],
    required: ['title', 'start_at', 'end_at'],
    refs: { task_id: 'tasks' },
    range: 'start_at',
    order: 'start_at ASC',
    groups: true,
    list: false,
    transform: (d) => {
      if ('tz' in d) d.tz = validZone(d.tz) || 'UTC';
      if ('repeat' in d) d.repeat = cleanRepeat(d.repeat, d.start_at ? localParts(d.start_at, d.tz || 'UTC').day : null);
      return d;
    },
  });

  // ---------- Events: single events plus occurrences of repeating ones ----------
  app.get('/api/events', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || new Date(Date.now() - 30 * 86400000).toISOString();
    const to = req.query.to || new Date(Date.now() + 90 * 86400000).toISOString();
    const singles = await many(
      `SELECT * FROM events WHERE user_id = $1 AND repeat IS NULL AND start_at < $3 AND end_at > $2 ORDER BY start_at LIMIT 3000`,
      [req.user.id, from, to],
    );
    const series = await many(`SELECT * FROM events e WHERE user_id = $1 AND ${SERIES_IN_RANGE('e', '$2', '$3')}`, [req.user.id, from, to]);
    const all = [...singles, ...(await expandSeries(series, from, to))];
    return all.sort((a, b) => (a.start_at < b.start_at ? -1 : 1));
  });

  /** Every repeating event with its pauses (for the calendar's "Repeating" list). */
  app.get('/api/events/series', { preHandler: app.auth }, async (req) => {
    const rows = await many(`SELECT * FROM events WHERE user_id = $1 AND repeat IS NOT NULL ORDER BY title`, [req.user.id]);
    const pauses = await many(`SELECT id, event_id, from_day, to_day, note FROM event_pauses WHERE event_id = ANY($1) ORDER BY from_day`, [rows.map((r) => r.id)]);
    return rows.map((r) => ({ ...r, pauses: pauses.filter((p) => p.event_id === r.id) }));
  });

  async function getSeries(id, userId) {
    const s = await one('SELECT * FROM events WHERE id = $1 AND user_id = $2 AND repeat IS NOT NULL', [id, userId]);
    if (!s) throw httpError(404, 'Repeating event not found');
    return s;
  }
  const checkDay = (d) => {
    if (!ISO_DAY.test(d || '')) throw httpError(400, 'Invalid day');
    return d;
  };
  const EDITABLE = ['title', 'notes', 'kind', 'task_id', 'is_private'];

  /**
   * Change one occurrence of a series, that occurrence and the ones after it,
   * or the whole series. body: { scope: 'one' | 'following' | 'all', patch }
   */
  app.patch('/api/events/:id/occurrences/:day', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const s = await getSeries(req.params.id, uid);
    const day = checkDay(req.params.day);
    const scope = req.body?.scope || 'one';
    const patch = req.body?.patch || {};
    const tz = validZone(s.tz) || 'UTC';
    const first = localParts(s.start_at, tz);
    const dur = new Date(s.end_at) - new Date(s.start_at);
    const fields = Object.fromEntries(EDITABLE.map((k) => [k, k in patch ? (patch[k] === '' ? null : patch[k]) : s[k]]));
    const startAt = patch.start_at ? new Date(patch.start_at) : new Date(zonedTime(day, first.minutes, tz));
    const endAt = patch.end_at ? new Date(patch.end_at) : new Date(startAt.getTime() + dur);
    if (!(endAt > startAt)) throw httpError(400, 'The event must end after it starts');

    if (scope === 'one') {
      const row = await one(
        `INSERT INTO events (user_id, title, notes, kind, task_id, is_private, start_at, end_at, series_id, occurrence)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [uid, fields.title, fields.notes, fields.kind, fields.task_id, fields.is_private, startAt, endAt, s.id, day],
      );
      await q('INSERT INTO event_skips (event_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING', [s.id, day]);
      changed(uid, 'events', { groups: true });
      return row;
    }

    const rule = 'repeat' in patch ? cleanRepeat(patch.repeat, localParts(startAt, tz).day) : s.repeat;
    if (scope === 'all' || day <= first.day) {
      // Keep the series' first day; take the new time of day and length.
      const mins = localParts(startAt, tz).minutes;
      const newStart = new Date(zonedTime(first.day, mins, tz));
      const newEnd = new Date(newStart.getTime() + (endAt - startAt));
      if (!rule) {
        // "Doesn't repeat" for the whole series: keep only its first occurrence.
        const row = await one(`UPDATE events SET title=$2, notes=$3, kind=$4, task_id=$5, is_private=$6, start_at=$7, end_at=$8, repeat=NULL WHERE id=$1 RETURNING *`,
          [s.id, fields.title, fields.notes, fields.kind, fields.task_id, fields.is_private, newStart, newEnd]);
        await q('DELETE FROM event_skips WHERE event_id = $1', [s.id]);
        await q('DELETE FROM event_pauses WHERE event_id = $1', [s.id]);
        changed(uid, 'events', { groups: true });
        return row;
      }
      const row = await one(`UPDATE events SET title=$2, notes=$3, kind=$4, task_id=$5, is_private=$6, start_at=$7, end_at=$8, repeat=$9 WHERE id=$1 RETURNING *`,
        [s.id, fields.title, fields.notes, fields.kind, fields.task_id, fields.is_private, newStart, newEnd, rule]);
      changed(uid, 'events', { groups: true });
      return row;
    }

    // This and following: end the old series the day before, start a new one here.
    await q(`UPDATE events SET repeat = jsonb_set(repeat, '{until}', to_jsonb($2::text)) WHERE id = $1`, [s.id, addDay(day, -1)]);
    const next = rule ? { ...rule, until: 'repeat' in patch ? rule.until : s.repeat.until } : null;
    const row = await one(
      `INSERT INTO events (user_id, title, notes, kind, task_id, is_private, start_at, end_at, repeat, tz)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [uid, fields.title, fields.notes, fields.kind, fields.task_id, fields.is_private, startAt, endAt, next, tz],
    );
    if (next) {
      await q(`INSERT INTO event_pauses (event_id, from_day, to_day, note) SELECT $2, from_day, to_day, note FROM event_pauses WHERE event_id = $1 AND to_day >= $3`, [s.id, row.id, day]);
      await q(`INSERT INTO event_skips (event_id, day) SELECT $2, day FROM event_skips WHERE event_id = $1 AND day >= $3`, [s.id, row.id, day]);
      await q(`UPDATE events SET series_id = $2 WHERE series_id = $1 AND occurrence >= $3`, [s.id, row.id, day]);
    }
    changed(uid, 'events', { groups: true });
    return row;
  });

  /** Remove one occurrence, it and the ones after it, or the whole series. ?scope= */
  app.delete('/api/events/:id/occurrences/:day', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const s = await getSeries(req.params.id, uid);
    const day = checkDay(req.params.day);
    const scope = req.query.scope || 'one';
    const first = localParts(s.start_at, validZone(s.tz) || 'UTC').day;
    if (scope === 'all' || (scope === 'following' && day <= first)) {
      await q('DELETE FROM events WHERE id = $1', [s.id]);
    } else if (scope === 'following') {
      await q(`UPDATE events SET repeat = jsonb_set(repeat, '{until}', to_jsonb($2::text)) WHERE id = $1`, [s.id, addDay(day, -1)]);
      await q('DELETE FROM events WHERE series_id = $1 AND occurrence >= $2', [s.id, day]);
    } else {
      await q('INSERT INTO event_skips (event_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING', [s.id, day]);
    }
    changed(uid, 'events', { groups: true });
    return { ok: true };
  });

  /** Pause a repeating event between two days, e.g. while on leave. */
  app.post('/api/events/:id/pauses', { preHandler: app.auth }, async (req) => {
    const s = await getSeries(req.params.id, req.user.id);
    const fromDay = checkDay(req.body?.from_day);
    const toDay = checkDay(req.body?.to_day);
    if (toDay < fromDay) throw httpError(400, 'The pause must end on or after the day it starts');
    const row = await one('INSERT INTO event_pauses (event_id, from_day, to_day, note) VALUES ($1,$2,$3,$4) RETURNING id, event_id, from_day, to_day, note',
      [s.id, fromDay, toDay, (req.body?.note || '').trim().slice(0, 120) || null]);
    changed(req.user.id, 'events', { groups: true });
    return row;
  });
  app.delete('/api/events/:id/pauses/:pid', { preHandler: app.auth }, async (req, reply) => {
    const s = await getSeries(req.params.id, req.user.id);
    const res = await q('DELETE FROM event_pauses WHERE id = $1 AND event_id = $2', [req.params.pid, s.id]);
    if (!res.rowCount) return reply.code(404).send({ error: 'Not found' });
    changed(req.user.id, 'events', { groups: true });
    return { ok: true };
  });

  crud(app, {
    path: 'habits',
    table: 'habits',
    fields: ['title', 'icon', 'color', 'goal_id', 'archived', 'per_week', 'days'],
    required: ['title'],
    refs: { goal_id: 'goals' },
    order: 'created_at ASC',
    transform: (d) => {
      // Fixed weekdays decide the weekly target; an empty list means "any day".
      // Un-archiving or changing how often it happens starts it fresh for missed-day penalties.
      if (d.archived === false || 'per_week' in d || 'days' in d) d.active_from = new Date().toISOString().slice(0, 10);
      if ('days' in d) {
        const days = Array.isArray(d.days) ? [...new Set(d.days.map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6).sort() : [];
        d.days = days.length ? days : null;
        if (days.length) d.per_week = days.length;
      }
      return d;
    },
  });

  crud(app, {
    path: 'workouts',
    table: 'workouts',
    fields: ['day', 'type', 'duration_min', 'distance_km', 'calories', 'notes'],
    required: ['day', 'type'],
    range: 'day',
    order: 'day DESC, created_at DESC',
    groups: true,
  });

  crud(app, {
    path: 'water',
    table: 'water',
    fields: ['day', 'ml'],
    required: ['day', 'ml'],
    range: 'day',
    order: 'created_at ASC',
  });

  crud(app, {
    path: 'journal',
    table: 'journal',
    fields: ['day', 'body'],
    required: ['day', 'body'],
    range: 'day',
    order: 'day DESC, created_at DESC',
  });

  // ---------- Habit check-offs ----------
  app.get('/api/habit-checks', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || addDays(today(req), -120);
    return many(
      `SELECT hc.habit_id, hc.day FROM habit_checks hc JOIN habits h ON h.id = hc.habit_id
       WHERE h.user_id = $1 AND hc.day >= $2 ORDER BY hc.day`,
      [req.user.id, from],
    );
  });

  app.post('/api/habits/:id/toggle', { preHandler: app.auth }, async (req) => {
    const day = req.body?.day;
    if (!ISO_DAY.test(day || '')) throw httpError(400, 'day is required');
    const habit = await one('SELECT id FROM habits WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!habit) throw httpError(404, 'Not found');
    const del = await q('DELETE FROM habit_checks WHERE habit_id = $1 AND day = $2', [habit.id, day]);
    let checked = false;
    if (!del.rowCount) {
      await q('INSERT INTO habit_checks (habit_id, day) VALUES ($1, $2)', [habit.id, day]);
      checked = true;
    }
    changed(req.user.id, 'habit_checks', { origin: origin(req) });
    return { checked };
  });

  // ---------- Steps ----------
  app.get('/api/steps', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || addDays(today(req), -60);
    return many('SELECT day, steps, source, phone_steps FROM steps WHERE user_id = $1 AND day >= $2 ORDER BY day', [req.user.id, from]);
  });

  // Go back to the iPhone's count for a day after a typed-in number was kept.
  app.post('/api/steps/:day/use-phone', { preHandler: app.auth }, async (req) => {
    if (!ISO_DAY.test(req.params.day)) throw httpError(400, 'Bad day');
    const row = await one(
      `UPDATE steps SET steps = phone_steps, source = 'ios', updated_at = now()
       WHERE user_id = $1 AND day = $2 AND phone_steps IS NOT NULL
       RETURNING day, steps, source, phone_steps`,
      [req.user.id, req.params.day],
    );
    if (!row) throw httpError(404, 'No iPhone count for that day yet');
    changed(req.user.id, 'steps', { origin: origin(req) });
    return row;
  });

  app.put('/api/steps/:day', { preHandler: app.auth }, async (req) => {
    const { day } = req.params;
    const steps = Math.max(0, Math.round(Number(req.body?.steps)));
    if (!ISO_DAY.test(day) || !Number.isFinite(steps)) throw httpError(400, 'day and steps are required');
    const row = await one(
      `INSERT INTO steps (user_id, day, steps, source) VALUES ($1, $2, $3, 'manual')
       ON CONFLICT (user_id, day) DO UPDATE SET steps = EXCLUDED.steps, source = 'manual', updated_at = now()
       RETURNING day, steps, source, phone_steps`,
      [req.user.id, day, steps],
    );
    changed(req.user.id, 'steps', { origin: origin(req) });
    return row;
  });

  // ---------- Weight ----------
  app.get('/api/weights', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || addDays(today(req), -365);
    return many('SELECT day, kg FROM weights WHERE user_id = $1 AND day >= $2 ORDER BY day', [req.user.id, from]);
  });

  app.put('/api/weights/:day', { preHandler: app.auth }, async (req) => {
    const { day } = req.params;
    const kg = Math.round(Number(req.body?.kg) * 100) / 100;
    if (!ISO_DAY.test(day) || !Number.isFinite(kg)) throw httpError(400, 'day and kg are required');
    if (kg < 20 || kg > 400) throw httpError(400, 'Weight must be between 20 and 400 kg');
    const row = await one(
      `INSERT INTO weights (user_id, day, kg) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, day) DO UPDATE SET kg = EXCLUDED.kg, updated_at = now()
       RETURNING day, kg`,
      [req.user.id, day, kg],
    );
    changed(req.user.id, 'weights', { origin: origin(req) });
    return row;
  });

  app.delete('/api/weights/:day', { preHandler: app.auth }, async (req) => {
    if (!ISO_DAY.test(req.params.day)) throw httpError(400, 'Bad day');
    await q('DELETE FROM weights WHERE user_id = $1 AND day = $2', [req.user.id, req.params.day]);
    changed(req.user.id, 'weights', { origin: origin(req) });
    return { ok: true };
  });

  // ---------- Focus sessions ----------
  app.get('/api/focus', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || addDays(today(req), -30);
    return many(
      `SELECT f.*, t.title AS task_title, t.estimate_min,
        (SELECT count(*) FROM distractions d WHERE d.session_id = f.id) AS distraction_count
       FROM focus_sessions f LEFT JOIN tasks t ON t.id = f.task_id
       WHERE f.user_id = $1 AND f.started_at >= $2::date - interval '1 day' ORDER BY f.started_at DESC`,
      [req.user.id, from],
    );
  });

  app.post('/api/focus/start', { preHandler: app.auth }, async (req) => {
    const { task_id = null, planned_min = 25 } = req.body || {};
    if (task_id) {
      const ok = await one('SELECT 1 FROM tasks WHERE id = $1 AND user_id = $2', [task_id, req.user.id]);
      if (!ok) throw httpError(400, 'Unknown task');
    }
    const row = await one(
      `INSERT INTO focus_sessions (user_id, task_id, started_at, planned_min) VALUES ($1, $2, now(), $3) RETURNING *`,
      [req.user.id, task_id, Math.max(1, Math.round(planned_min))],
    );
    changed(req.user.id, 'focus', { origin: origin(req) });
    return row;
  });

  app.post('/api/focus/:id/finish', { preHandler: app.auth }, async (req) => {
    const s = await one('SELECT * FROM focus_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!s) throw httpError(404, 'Not found');
    if (s.ended_at) return s;
    const elapsed = Math.round((Date.now() - new Date(s.started_at).getTime()) / 60000);
    const actual = Math.max(0, Math.min(Number(req.body?.actual_min ?? elapsed), 24 * 60));
    const completed = Boolean(req.body?.completed);
    let eventId = null;
    if (actual >= 1) {
      const task = s.task_id ? await one('SELECT title FROM tasks WHERE id = $1', [s.task_id]) : null;
      const ev = await one(
        `INSERT INTO events (user_id, title, start_at, end_at, kind, task_id)
         VALUES ($1, $2, $3, $3::timestamptz + make_interval(mins => $4), 'focus', $5) RETURNING id`,
        [req.user.id, `Focus${task ? `: ${task.title}` : ''}`, s.started_at, actual, s.task_id],
      );
      eventId = ev.id;
    }
    const row = await one(
      `UPDATE focus_sessions SET ended_at = now(), actual_min = $2, completed = $3, event_id = $4 WHERE id = $1 RETURNING *`,
      [s.id, actual, completed, eventId],
    );
    changed(req.user.id, 'focus', { origin: origin(req) });
    changed(req.user.id, 'events', { groups: true, origin: origin(req) });
    return row;
  });

  app.post('/api/focus/:id/distraction', { preHandler: app.auth }, async (req) => {
    const note = String(req.body?.note || '').trim();
    if (!note) throw httpError(400, 'note is required');
    const s = await one('SELECT id FROM focus_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!s) throw httpError(404, 'Not found');
    const row = await one('INSERT INTO distractions (user_id, session_id, note) VALUES ($1, $2, $3) RETURNING *', [req.user.id, s.id, note]);
    changed(req.user.id, 'focus', { origin: origin(req) });
    return row;
  });

  // Delete a session, its distraction notes and the calendar block it created.
  app.delete('/api/focus/:id', { preHandler: app.auth }, async (req) => {
    const s = await one('DELETE FROM focus_sessions WHERE id = $1 AND user_id = $2 RETURNING event_id', [req.params.id, req.user.id]);
    if (!s) throw httpError(404, 'Not found');
    if (s.event_id) await q('DELETE FROM events WHERE id = $1 AND user_id = $2', [s.event_id, req.user.id]);
    changed(req.user.id, 'focus', { origin: origin(req) });
    if (s.event_id) changed(req.user.id, 'events', { groups: true, origin: origin(req) });
    return { ok: true };
  });

  app.get('/api/distractions', { preHandler: app.auth }, async (req) => {
    const from = req.query.from || addDays(today(req), -30);
    return many(`SELECT * FROM distractions WHERE user_id = $1 AND at >= $2::date ORDER BY at DESC LIMIT 500`, [req.user.id, from]);
  });

  // ---------- Daily planning ----------
  app.get('/api/plan/:day', { preHandler: app.auth }, async (req) => {
    const plan = await one('SELECT * FROM day_plans WHERE user_id = $1 AND day = $2', [req.user.id, req.params.day]);
    return { planned: Boolean(plan), planned_at: plan?.planned_at ?? null };
  });

  app.post('/api/plan/:day', { preHandler: app.auth }, async (req) => {
    const { day } = req.params;
    if (!ISO_DAY.test(day)) throw httpError(400, 'Bad day');
    const top3 = (req.body?.top3 || []).slice(0, 3);
    await q('UPDATE tasks SET top3_date = NULL WHERE user_id = $1 AND top3_date = $2', [req.user.id, day]);
    if (top3.length) {
      await q('UPDATE tasks SET top3_date = $3 WHERE user_id = $1 AND id = ANY($2::uuid[])', [req.user.id, top3, day]);
    }
    await q(
      `INSERT INTO day_plans (user_id, day) VALUES ($1, $2) ON CONFLICT (user_id, day) DO UPDATE SET planned_at = now()`,
      [req.user.id, day],
    );
    changed(req.user.id, 'tasks', { origin: origin(req) });
    return { ok: true };
  });

  // ---------- Reviews ----------
  app.get('/api/reviews', { preHandler: app.auth }, async (req) => {
    return many('SELECT * FROM reviews WHERE user_id = $1 ORDER BY day DESC, kind LIMIT 200', [req.user.id]);
  });

  app.put('/api/reviews', { preHandler: app.auth }, async (req) => {
    const { kind, day, wins = null, slipped = null, notes = null, summary = null } = req.body || {};
    if (!['evening', 'weekly'].includes(kind) || !ISO_DAY.test(day || '')) throw httpError(400, 'kind and day are required');
    const row = await one(
      `INSERT INTO reviews (user_id, kind, day, wins, slipped, notes, summary) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, kind, day) DO UPDATE SET wins = EXCLUDED.wins, slipped = EXCLUDED.slipped,
         notes = EXCLUDED.notes, summary = COALESCE(EXCLUDED.summary, reviews.summary)
       RETURNING *`,
      [req.user.id, kind, day, wins, slipped, notes, summary],
    );
    changed(req.user.id, 'reviews', { origin: origin(req) });
    return row;
  });

  /** Facts for the evening (one day) or weekly (7 days ending on `day`) review. */
  app.get('/api/reviews/facts', { preHandler: app.auth }, async (req) => {
    const kind = req.query.kind === 'weekly' ? 'weekly' : 'evening';
    const to = ISO_DAY.test(req.query.day || '') ? req.query.day : today(req);
    const from = kind === 'weekly' ? addDays(to, -6) : to;
    return reviewFacts(req.user.id, from, to, tzOffset(req));
  });
}

export async function reviewFacts(userId, from, to, offset = 0) {
  const done = await many(
    `SELECT id, title, estimate_min FROM tasks WHERE user_id = $1 AND done AND ${localDay('done_at', '$4')} BETWEEN $2 AND $3 ORDER BY done_at`,
    [userId, from, to, offset],
  );
  const slipped = await many(
    `SELECT id, title, due_date, top3_date FROM tasks WHERE user_id = $1 AND NOT done
     AND ((due_date BETWEEN $2 AND $3) OR (top3_date BETWEEN $2 AND $3)) ORDER BY due_date NULLS LAST`,
    [userId, from, to],
  );
  const focus = await one(
    `SELECT COALESCE(sum(actual_min),0) AS minutes, count(*) AS sessions FROM focus_sessions
     WHERE user_id = $1 AND ended_at IS NOT NULL AND ${localDay('started_at', '$4')} BETWEEN $2 AND $3`,
    [userId, from, to, offset],
  );
  const steps = await one(
    `SELECT COALESCE(round(avg(steps)),0) AS avg, COALESCE(sum(steps),0) AS total FROM steps WHERE user_id = $1 AND day BETWEEN $2 AND $3`,
    [userId, from, to],
  );
  const water = await one(
    `SELECT COALESCE(sum(ml),0) AS ml FROM water WHERE user_id = $1 AND day BETWEEN $2 AND $3`,
    [userId, from, to],
  );
  const habits = await one(
    `SELECT (SELECT count(*) FROM habits WHERE user_id = $1 AND NOT archived) AS active,
            (SELECT COALESCE(sum(per_week), 0) FROM habits WHERE user_id = $1 AND NOT archived) AS per_week_total,
            (SELECT count(*) FROM habit_checks hc JOIN habits h ON h.id = hc.habit_id WHERE h.user_id = $1 AND hc.day BETWEEN $2 AND $3) AS checks`,
    [userId, from, to],
  );
  const workouts = await many(
    `SELECT type, duration_min, day FROM workouts WHERE user_id = $1 AND day BETWEEN $2 AND $3 ORDER BY day`,
    [userId, from, to],
  );
  const days = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;
  return {
    from,
    to,
    days,
    done,
    slipped,
    focus,
    steps,
    water_ml: water.ml,
    // Expected check-ins: daily habits count every day, weekly ones their share of the week.
    habits: { ...habits, possible: Math.round((habits.per_week_total * days) / 7) },
    workouts,
  };
}
