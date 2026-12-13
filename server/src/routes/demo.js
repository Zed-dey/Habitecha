import { pool } from '../db.js';
import { changed } from '../realtime.js';
import { addDays, today, tzOffset } from '../util.js';

/** Fills the signed-in account with ~6 weeks of realistic sample data so every screen has something to show. */
export default async function demoRoutes(app) {
  app.post('/api/demo/seed', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const t = today(req);
    const off = tzOffset(req); // JS getTimezoneOffset(): minutes behind UTC
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    // Local wall-clock time on a day -> ISO instant
    const at = (day, h, m = 0) => new Date(Date.parse(`${day}T00:00:00Z`) + (h * 60 + m + off) * 60000).toISOString();

    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const user = (await c.query('SELECT step_goal, water_goal_ml FROM users WHERE id = $1', [uid])).rows[0];
      const g1 = (await c.query(`INSERT INTO goals (user_id, title, description, horizon, target_date, color) VALUES ($1,'Run a half marathon','Build up to 21 km by spring','quarter',$2,'#c2667f') RETURNING id`, [uid, addDays(t, 75)])).rows[0].id;
      const g2 = (await c.query(`INSERT INTO goals (user_id, title, description, horizon, target_date, color) VALUES ($1,'Ship the side project','Launch v1 to the first 100 users','year',$2,'#7069c9') RETURNING id`, [uid, addDays(t, 240)])).rows[0].id;
      const g3 = (await c.query(`INSERT INTO goals (user_id, title, description, horizon, target_date, color) VALUES ($1,'Read 12 books','One a month','year',$2,'#c98a2e') RETURNING id`, [uid, addDays(t, 300)])).rows[0].id;

      const habits = [
        ['Morning stretch', '🧘', '#4f9a6e', g1, 0.85],
        ['Read 20 pages', '📚', '#c98a2e', g3, 0.7],
        ['No phone after 10pm', '📵', '#3f8f9c', null, 0.55],
        ['Practice guitar', '🎸', '#c2667f', null, 0.45],
      ];
      const habitIds = [];
      for (const [title, icon, color, goal, rate] of habits) {
        const id = (await c.query('INSERT INTO habits (user_id, title, icon, color, goal_id) VALUES ($1,$2,$3,$4,$5) RETURNING id', [uid, title, icon, color, goal])).rows[0].id;
        habitIds.push([id, rate]);
      }

      const taskPool = [
        ['Write project README', g2, 45], ['Fix login bug', g2, 60], ['Design landing page', g2, 90], ['Email the landlord', null, 10],
        ['Plan next week\'s runs', g1, 15], ['Book physio appointment', g1, 10], ['Refactor settings screen', g2, 60], ['Pay electricity bill', null, 5],
        ['Draft blog post', g2, 50], ['Grocery run', null, 30], ['Call mum', null, 20], ['Update CV', null, 40], ['Review pull requests', g2, 30],
        ['Finish chapter 4', g3, 40], ['Clean the bike', g1, 25], ['Prepare slides for demo', g2, 75], ['Renew passport', null, 30],
      ];
      const workoutTypes = [['Run', 35, 6.2], ['Run', 50, 9.1], ['Strength', 45, null], ['Cycling', 60, 22.5], ['Yoga', 30, null], ['Swim', 40, 1.6]];
      const meetings = ['Team standup', 'Design review', '1:1 with Sam', 'Sprint planning', 'Client call', 'Lunch with Priya', 'Dentist'];

      for (let i = 41; i >= 1; i--) {
        const day = addDays(t, -i);
        const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
        const weekend = dow === 0 || dow === 6;
        const meetingHeavy = !weekend && rnd() < 0.3;
        const workout = rnd() < (weekend ? 0.6 : 0.35);
        const active = workout || rnd() < 0.45;
        const steps = Math.round((meetingHeavy ? 4200 : 7000) + (active ? 3800 : 0) + rnd() * 2600);
        const hitSteps = steps >= user.step_goal;

        await c.query(`INSERT INTO steps (user_id, day, steps, source) VALUES ($1,$2,$3,'manual')`, [uid, day, steps]);

        const glasses = Math.round(4 + rnd() * 6);
        for (let g = 0; g < glasses; g++) await c.query('INSERT INTO water (user_id, day, ml, created_at) VALUES ($1,$2,250,$3)', [uid, day, at(day, 8 + g, 10)]);

        // Meetings
        const nMeet = weekend ? (rnd() < 0.3 ? 1 : 0) : meetingHeavy ? 4 : Math.floor(rnd() * 3);
        let hour = 9;
        for (let m = 0; m < nMeet; m++) {
          const len = meetingHeavy ? 60 : pick([30, 45, 60]);
          await c.query(`INSERT INTO events (user_id, title, start_at, end_at, kind) VALUES ($1,$2,$3,$4,'event')`, [uid, pick(meetings), at(day, hour, 0), at(day, hour, len)]);
          hour += meetingHeavy ? 1.5 : 2;
          hour = Math.round(hour);
        }

        // Tasks done that day, more on active days
        const nDone = Math.max(0, Math.round((weekend ? 1 : 2.5) + (hitSteps ? 1.8 : 0) + (workout ? 0.6 : 0) - (meetingHeavy ? 1 : 0) + rnd() * 2 - 0.8));
        for (let k = 0; k < nDone; k++) {
          const [title, goal, est] = pick(taskPool);
          const doneAt = at(day, 10 + k * 2, Math.floor(rnd() * 50));
          const tid = (await c.query(
            `INSERT INTO tasks (user_id, title, goal_id, estimate_min, due_date, done, done_at, created_at) VALUES ($1,$2,$3,$4,$5,true,$6,$7) RETURNING id`,
            [uid, title, goal, est, day, doneAt, at(addDays(day, -2), 9)],
          )).rows[0].id;
          if (rnd() < 0.6) {
            const actual = Math.max(10, Math.round(est * (1.05 + rnd() * 0.5)));
            const startAt = new Date(Date.parse(doneAt) - actual * 60000).toISOString();
            const ev = (await c.query(`INSERT INTO events (user_id, title, start_at, end_at, kind, task_id) VALUES ($1,$2,$3,$4,'focus',$5) RETURNING id`, [uid, `Focus: ${title}`, startAt, doneAt, tid])).rows[0].id;
            const fs = (await c.query(
              `INSERT INTO focus_sessions (user_id, task_id, started_at, ended_at, planned_min, actual_min, completed, event_id) VALUES ($1,$2,$3,$4,$5,$6,true,$7) RETURNING id`,
              [uid, tid, startAt, doneAt, 25, actual, ev],
            )).rows[0].id;
            if (rnd() < (glasses >= 8 ? 0.15 : 0.5)) {
              await c.query('INSERT INTO distractions (user_id, session_id, note, at) VALUES ($1,$2,$3,$4)', [uid, fs, pick(['Slack ping', 'Phone notification', 'Checked email', 'Someone at the door', 'Twitter']), startAt]);
            }
          }
        }

        for (const [hid, rate] of habitIds) {
          if (rnd() < rate + (hitSteps ? 0.1 : -0.05)) await c.query('INSERT INTO habit_checks (habit_id, day) VALUES ($1,$2)', [hid, day]);
        }

        if (workout) {
          const [type, dur, dist] = pick(workoutTypes);
          await c.query('INSERT INTO workouts (user_id, day, type, duration_min, distance_km, calories) VALUES ($1,$2,$3,$4,$5,$6)', [uid, day, type, dur, dist, Math.round(dur * 9)]);
          await c.query(`INSERT INTO events (user_id, title, start_at, end_at, kind) VALUES ($1,$2,$3,$4,'workout')`, [uid, type, at(day, 7, 0), at(day, 7, dur)]);
        }

        if (rnd() < 0.5) {
          await c.query('INSERT INTO day_plans (user_id, day, planned_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [uid, day, at(day, 8, 5)]);
        }
        if (rnd() < 0.35) {
          await c.query('INSERT INTO journal (user_id, day, body, created_at) VALUES ($1,$2,$3,$4)', [uid, day, pick([
            'Good energy today. The morning run really set the tone.',
            'Too many meetings, felt scattered. Need to protect my mornings.',
            'Finally fixed that bug that has been bugging me all week!',
            'Quiet day. Read a lot and went for a long walk.',
            'Felt productive. Top 3 done before lunch.',
          ]), at(day, 21, 30)]);
        }
        if (dow === 0) {
          await c.query(`INSERT INTO reviews (user_id, kind, day, wins, slipped, notes) VALUES ($1,'weekly',$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [uid, day, 'Kept the running streak going', 'Side project only got two sessions', 'Block Tuesday mornings for deep work']);
        }
      }

      // Open tasks for today and the coming days
      const open = [
        ['Prepare slides for demo', g2, 75, t, 2], ['Plan next week\'s runs', g1, 15, t, 1], ['Reply to Alex about the venue', null, 10, t, 0],
        ['Write project README', g2, 45, addDays(t, 1), 1], ['Book physio appointment', g1, 10, addDays(t, -1), 1], ['Finish chapter 5', g3, 40, addDays(t, 2), 0],
        ['Buy new running shoes', g1, 30, addDays(t, 3), 0], ['Set up analytics', g2, 60, null, 0], ['Sort out tax documents', null, 90, addDays(t, 6), 2],
      ];
      for (const [title, goal, est, due, prio] of open) {
        await c.query('INSERT INTO tasks (user_id, title, goal_id, estimate_min, due_date, priority) VALUES ($1,$2,$3,$4,$5,$6)', [uid, title, goal, est, due, prio]);
      }
      await c.query(`INSERT INTO events (user_id, title, start_at, end_at, kind) VALUES ($1,'Team standup',$2,$3,'event'),($1,'Design review',$4,$5,'event'),($1,'Coffee with Jordan',$6,$7,'event')`, [
        uid, at(t, 9, 30), at(t, 9, 45), at(t, 14, 0), at(t, 15, 0), at(addDays(t, 1), 11, 0), at(addDays(t, 1), 11, 45),
      ]);
      await c.query(`INSERT INTO steps (user_id, day, steps, source) VALUES ($1,$2,4312,'manual') ON CONFLICT DO NOTHING`, [uid, t]);

      // A twice-a-week habit: Tuesdays and Saturdays, one week missed (forgiven).
      const runHabit = (await c.query(`INSERT INTO habits (user_id, title, icon, color, goal_id, per_week, days) VALUES ($1,'Long run','🏃','#5579b8',$2,2,'{1,5}') RETURNING id`, [uid, g1])).rows[0].id;
      for (let i = 41; i >= 1; i--) {
        const day = addDays(t, -i);
        const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
        if ((dow === 2 || dow === 6) && !(i >= 15 && i <= 21)) await c.query('INSERT INTO habit_checks (habit_id, day) VALUES ($1,$2)', [runHabit, day]);
      }

      // Weight every few days, drifting down; height only if the user hasn't set one.
      let kg = 82.4;
      for (let i = 60; i >= 0; i -= 2 + Math.floor(rnd() * 2)) {
        kg = Math.max(60, kg - 0.06 + (rnd() - 0.5) * 0.5);
        await c.query('INSERT INTO weights (user_id, day, kg) VALUES ($1,$2,$3) ON CONFLICT (user_id, day) DO UPDATE SET kg = EXCLUDED.kg', [uid, addDays(t, -i), Math.round(kg * 10) / 10]);
      }
      await c.query('UPDATE users SET height_cm = 178 WHERE id = $1 AND height_cm IS NULL', [uid]);
      for (let g = 0; g < 3; g++) await c.query('INSERT INTO water (user_id, day, ml) VALUES ($1,$2,250)', [uid, t]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
    changed(uid, '*', { groups: true });
    return { ok: true };
  });

  app.post('/api/demo/reset', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    for (const tbl of ['events', 'tasks', 'habits', 'goals', 'workouts', 'steps', 'water', 'weights', 'focus_sessions', 'distractions', 'day_plans', 'reviews', 'journal']) {
      await pool.query(`DELETE FROM ${tbl} WHERE user_id = $1`, [uid]);
    }
    changed(uid, '*', { groups: true });
    return { ok: true };
  });
}
