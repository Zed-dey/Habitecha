import { q, one, many } from './db.js';
import { addDays, localDay } from './util.js';
import { weekStartOf } from './streak.js';

/**
 * Records missed tasks and habit check-ins, which cost XP (see XP.missed* in
 * routes/stats.js). Runs whenever stats are loaded; only looks at days that
 * have ended, from the user's xp_penalties_from day and at most 90 days back.
 *
 * - Task: has a due date, and was not completed by the end of that day.
 *   Recorded once; rescheduling or deleting it later does not undo it.
 * - Daily habit: each day it was not ticked, from the day after it became active.
 * - Weekly habit (N times a week, or set days): each finished week, one miss per
 *   check-in short of the target, from its first full week.
 *   Habit misses in the window are re-checked, so ticking a forgotten day later
 *   removes the penalty.
 */
export async function recordMisses(userId, today, offset, ws) {
  const u = await one('SELECT xp_penalties_from FROM users WHERE id = $1', [userId]);
  if (!u) return;
  const floor = [u.xp_penalties_from, addDays(today, -90)].sort().pop();
  if (floor >= today) return;

  await q(
    `INSERT INTO xp_misses (user_id, kind, ref_id, day, title)
     SELECT user_id, 'task', id, due_date, title FROM tasks
     WHERE user_id = $1 AND due_date >= $2 AND due_date < $3
       AND (NOT done OR ${localDay('done_at', '$4')} > due_date)
     ON CONFLICT DO NOTHING`,
    [userId, floor, today, offset],
  );

  const habits = await many('SELECT id, title, per_week, days, active_from FROM habits WHERE user_id = $1 AND NOT archived', [userId]);
  if (!habits.length) return;
  const checks = await many(
    'SELECT habit_id, day FROM habit_checks WHERE habit_id = ANY($1) AND day >= $2',
    [habits.map((h) => h.id), addDays(floor, -7)],
  );
  const done = {};
  for (const c of checks) (done[c.habit_id] ||= new Set()).add(c.day);

  for (const h of habits) {
    const set = done[h.id] || new Set();
    const target = h.days?.length || h.per_week || 7;
    const misses = [];
    let from;
    if (target >= 7 && !h.days?.length) {
      from = [floor, addDays(h.active_from, 1)].sort().pop();
      for (let d = from; d < today; d = addDays(d, 1)) if (!set.has(d)) misses.push({ day: d, count: 1 });
    } else {
      // First full week starting on or after the day it became active.
      let w = weekStartOf(h.active_from, ws);
      if (w < h.active_from) w = addDays(w, 7);
      while (w < floor) w = addDays(w, 7);
      from = w;
      for (; addDays(w, 6) < today; w = addDays(w, 7)) {
        let n = 0;
        for (let i = 0; i < 7; i++) if (set.has(addDays(w, i))) n++;
        if (n < target) misses.push({ day: w, count: target - n });
      }
    }
    if (from >= today) continue;
    await q(`DELETE FROM xp_misses WHERE user_id = $1 AND kind = 'habit' AND ref_id = $2 AND day >= $3`, [userId, h.id, from]);
    for (const m of misses) {
      await q(
        `INSERT INTO xp_misses (user_id, kind, ref_id, day, count, title) VALUES ($1, 'habit', $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [userId, h.id, m.day, m.count, h.title],
      );
    }
  }
}
