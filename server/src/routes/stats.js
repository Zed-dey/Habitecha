import { one, many } from '../db.js';
import { recordMisses } from '../misses.js';
import { addDays, today, tzOffset, localDay, dayRange, weekStart } from '../util.js';
import { habitStreak, bestStreak } from '../streak.js';

// Streaks live in ../streak.js (shared with the client).

// ---------- XP ----------
export const XP = { task: 10, habit: 5, focusPerMin: 0.6, stepGoal: 10, waterGoal: 5, review: 20, workout: 15, journal: 5, plan: 10, missedTask: -15, missedHabit: -10 };

export function levelFor(xp) {
  // Level n starts at 100 * n(n-1)/2 XP: 0, 100, 300, 600, 1000 ...
  let level = 1;
  while (100 * ((level + 1) * level) / 2 <= xp) level++;
  const start = (100 * level * (level - 1)) / 2;
  const next = (100 * (level + 1) * level) / 2;
  return { level, start, next, progress: (xp - start) / (next - start) };
}

async function xpBetween(userId, from, to, offset) {
  const r = await one(
    `SELECT
      (SELECT count(*) FROM tasks WHERE user_id = $1 AND done AND ${localDay('done_at', '$4')} BETWEEN $2 AND $3) AS tasks,
      (SELECT count(*) FROM habit_checks hc JOIN habits h ON h.id = hc.habit_id WHERE h.user_id = $1 AND hc.day BETWEEN $2 AND $3) AS habits,
      (SELECT COALESCE(sum(actual_min),0) FROM focus_sessions WHERE user_id = $1 AND ended_at IS NOT NULL AND ${localDay('started_at', '$4')} BETWEEN $2 AND $3) AS focus_min,
      (SELECT count(*) FROM steps s JOIN users u ON u.id = s.user_id WHERE s.user_id = $1 AND s.steps >= u.step_goal AND s.day BETWEEN $2 AND $3) AS step_goal_days,
      (SELECT count(*) FROM (SELECT day FROM water w WHERE w.user_id = $1 AND day BETWEEN $2 AND $3 GROUP BY day
         HAVING sum(ml) >= (SELECT water_goal_ml FROM users WHERE id = $1)) x) AS water_goal_days,
      (SELECT count(*) FROM reviews WHERE user_id = $1 AND day BETWEEN $2 AND $3) AS reviews,
      (SELECT count(*) FROM workouts WHERE user_id = $1 AND day BETWEEN $2 AND $3) AS workouts,
      (SELECT count(*) FROM journal WHERE user_id = $1 AND day BETWEEN $2 AND $3) AS journal,
      (SELECT count(*) FROM day_plans WHERE user_id = $1 AND day BETWEEN $2 AND $3) AS plans,
      (SELECT COALESCE(sum(count),0) FROM xp_misses WHERE user_id = $1 AND kind = 'task' AND day BETWEEN $2 AND $3) AS missed_tasks,
      (SELECT COALESCE(sum(count),0) FROM xp_misses WHERE user_id = $1 AND kind = 'habit' AND day BETWEEN $2 AND $3) AS missed_habits`,
    [userId, from, to, offset],
  );
  const xp = Math.round(
    r.tasks * XP.task + r.habits * XP.habit + r.focus_min * XP.focusPerMin + r.step_goal_days * XP.stepGoal +
      r.water_goal_days * XP.waterGoal + r.reviews * XP.review + r.workouts * XP.workout + r.journal * XP.journal + r.plans * XP.plan,
  );
  const lost = Number(r.missed_tasks) * -XP.missedTask + Number(r.missed_habits) * -XP.missedHabit;
  return { xp: xp - lost, earned: xp, lost, counts: r };
}

const BADGES = [
  { id: 'first_task', icon: '🎯', name: 'First step', desc: 'Complete your first task', test: (s) => s.all.tasks >= 1 },
  { id: 'task_50', icon: '🚀', name: 'Getting things done', desc: 'Complete 50 tasks', test: (s) => s.all.tasks >= 50 },
  { id: 'planner', icon: '🗺️', name: 'Planner', desc: 'Plan 5 mornings', test: (s) => s.all.plans >= 5 },
  { id: 'streak_7', icon: '🔥', name: 'On fire', desc: 'Reach a 7-day habit streak', test: (s) => s.bestStreak >= 7 },
  { id: 'streak_30', icon: '🌋', name: 'Unstoppable', desc: 'Reach a 30-day habit streak', test: (s) => s.bestStreak >= 30 },
  { id: 'focus_10', icon: '🎧', name: 'Deep diver', desc: 'Finish 10 focus sessions', test: (s) => s.focusSessions >= 10 },
  { id: 'focus_600', icon: '🌊', name: 'Flow state', desc: 'Log 10 hours of focus', test: (s) => s.all.focus_min >= 600 },
  { id: 'steps_10k', icon: '👟', name: '10K club', desc: 'Walk 10,000 steps in a day', test: (s) => s.maxSteps >= 10000 },
  { id: 'step_goal_7', icon: '🏃', name: 'Walker', desc: 'Hit your step goal on 7 days', test: (s) => s.all.step_goal_days >= 7 },
  { id: 'hydrated_7', icon: '💧', name: 'Hydrated', desc: 'Hit your water goal on 7 days', test: (s) => s.all.water_goal_days >= 7 },
  { id: 'athlete', icon: '🏋️', name: 'Athlete', desc: 'Log 10 workouts', test: (s) => s.all.workouts >= 10 },
  { id: 'reviewer', icon: '🪞', name: 'Reflective', desc: 'Write 5 reviews', test: (s) => s.all.reviews >= 5 },
  { id: 'journal_7', icon: '📓', name: 'Storyteller', desc: 'Write 7 journal entries', test: (s) => s.all.journal >= 7 },
  { id: 'team', icon: '🤝', name: 'Team player', desc: 'Join or create a group', test: (s) => s.groups >= 1 },
];

// ---------- Insights helpers ----------
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function compare(days, splitFn, metricFn, min = 3) {
  const a = days.filter(splitFn).map(metricFn);
  const b = days.filter((d) => !splitFn(d)).map(metricFn);
  if (a.length < min || b.length < min) return null;
  const ma = avg(a);
  const mb = avg(b);
  if (mb === 0 && ma === 0) return null;
  const pct = mb === 0 ? 100 : Math.round(((ma - mb) / mb) * 100);
  return { a: ma, b: mb, pct, na: a.length, nb: b.length };
}

export default async function statsRoutes(app) {
  app.get('/api/stats', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const t = today(req);
    const off = tzOffset(req);
    const ws = (await one('SELECT week_start FROM users WHERE id = $1', [uid]))?.week_start ?? 1;
    await recordMisses(uid, t, off, ws);
    const all = await xpBetween(uid, '1900-01-01', '2999-12-31', off);
    const wk = await xpBetween(uid, weekStart(t, ws), t, off);
    const lastWk = await xpBetween(uid, addDays(weekStart(t, ws), -7), addDays(weekStart(t, ws), -1), off);

    const checks = await many(
      `SELECT hc.habit_id, hc.day, h.per_week FROM habit_checks hc JOIN habits h ON h.id = hc.habit_id WHERE h.user_id = $1 ORDER BY hc.day`,
      [uid],
    );
    const byHabit = {};
    for (const c of checks) (byHabit[c.habit_id] ||= { perWeek: c.per_week, days: [] }).days.push(c.day);
    const streaks = {};
    let best = 0; // in days, for badges: a week-long streak of a weekly habit counts as 7 days
    for (const [hid, { perWeek, days }] of Object.entries(byHabit)) {
      const cur = habitStreak(days, t, perWeek, ws);
      const b = Math.max(cur.streak, bestStreak(days, perWeek, ws));
      streaks[hid] = { current: cur.streak, best: b, unit: cur.unit };
      best = Math.max(best, cur.unit === 'week' ? b * 7 : b);
    }

    const extra = await one(
      `SELECT (SELECT count(*) FROM focus_sessions WHERE user_id = $1 AND completed) AS focus_sessions,
              (SELECT COALESCE(max(steps),0) FROM steps WHERE user_id = $1) AS max_steps,
              (SELECT count(*) FROM group_members WHERE user_id = $1) AS groups`,
      [uid],
    );
    const s = { all: all.counts, bestStreak: best, focusSessions: extra.focus_sessions, maxSteps: extra.max_steps, groups: extra.groups };
    const badges = BADGES.map(({ test, ...b }) => ({ ...b, earned: test(s) }));
    return {
      // Misses can take XP down, but never below zero.
      xp: Math.max(0, all.xp),
      ...levelFor(Math.max(0, all.xp)),
      xp_earned: all.earned,
      xp_lost: all.lost,
      week_lost: wk.lost,
      recent_misses: await many(
        `SELECT m.kind, m.title, m.day, m.count, (h.id IS NOT NULL AND (h.per_week < 7 OR h.days IS NOT NULL)) AS weekly
         FROM xp_misses m LEFT JOIN habits h ON m.kind = 'habit' AND h.id = m.ref_id
         WHERE m.user_id = $1 AND m.day >= $2 ORDER BY m.day DESC, m.created_at DESC LIMIT 12`,
        [uid, addDays(t, -14)],
      ),
      weekly_score: wk.xp,
      last_week_score: lastWk.xp,
      week_counts: wk.counts,
      totals: all.counts,
      streaks,
      badges,
    };
  });

  app.get('/api/insights', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const t = today(req);
    const off = tzOffset(req);
    const n = Math.min(Math.max(Number(req.query.days) || 60, 14), 365);
    const from = addDays(t, -(n - 1));
    const user = await one('SELECT step_goal, water_goal_ml FROM users WHERE id = $1', [uid]);

    const rows = async (sql) => many(sql, sql.includes('$4') ? [uid, from, t, off] : [uid, from, t]);
    const tasks = await rows(
      `SELECT ${localDay('done_at', '$4')} AS day, count(*) AS n FROM tasks WHERE user_id = $1 AND done AND ${localDay('done_at', '$4')} BETWEEN $2 AND $3 GROUP BY 1`,
    );
    const steps = await rows(`SELECT day, steps AS n FROM steps WHERE user_id = $1 AND day BETWEEN $2 AND $3`);
    const focus = await rows(
      `SELECT ${localDay('started_at', '$4')} AS day, sum(actual_min) AS n FROM focus_sessions WHERE user_id = $1 AND ended_at IS NOT NULL AND ${localDay('started_at', '$4')} BETWEEN $2 AND $3 GROUP BY 1`,
    );
    const meetings = await rows(
      `SELECT ${localDay('start_at', '$4')} AS day, sum(extract(epoch FROM (end_at - start_at)) / 60) AS n FROM events WHERE user_id = $1 AND kind = 'event' AND repeat IS NULL AND ${localDay('start_at', '$4')} BETWEEN $2 AND $3 GROUP BY 1`,
    );
    const habitChecks = await rows(
      `SELECT hc.day, count(*) AS n FROM habit_checks hc JOIN habits h ON h.id = hc.habit_id WHERE h.user_id = $1 AND h.per_week = 7 AND hc.day BETWEEN $2 AND $3 GROUP BY 1`,
    );
    // Daily completion rate only makes sense for daily habits.
    const habitCount = (await one('SELECT count(*) AS n FROM habits WHERE user_id = $1 AND NOT archived AND per_week = 7', [uid])).n;
    const water = await rows(`SELECT day, sum(ml) AS n FROM water WHERE user_id = $1 AND day BETWEEN $2 AND $3 GROUP BY 1`);
    const workouts = await rows(`SELECT day, sum(duration_min) AS n FROM workouts WHERE user_id = $1 AND day BETWEEN $2 AND $3 GROUP BY 1`);
    const distractions = await rows(
      `SELECT ${localDay('at', '$4')} AS day, count(*) AS n FROM distractions WHERE user_id = $1 AND ${localDay('at', '$4')} BETWEEN $2 AND $3 GROUP BY 1`,
    );

    const map = (list) => Object.fromEntries(list.map((r) => [r.day, Number(r.n)]));
    const M = { tasks: map(tasks), steps: map(steps), focus: map(focus), meetings: map(meetings), habits: map(habitChecks), water: map(water), workouts: map(workouts), distractions: map(distractions) };

    const series = dayRange(from, t).map((day) => ({
      day,
      dow: new Date(`${day}T12:00:00Z`).getUTCDay(),
      tasks: M.tasks[day] || 0,
      steps: M.steps[day] ?? null,
      focus: M.focus[day] || 0,
      meetings: Math.round(M.meetings[day] || 0),
      habits: M.habits[day] || 0,
      habit_rate: habitCount ? (M.habits[day] || 0) / habitCount : null,
      water: M.water[day] || 0,
      workout: M.workouts[day] || 0,
      distractions: M.distractions[day] || 0,
    }));

    // Only judge days with some activity logged so empty days don't skew results.
    const active = series.filter((d) => d.tasks || d.steps || d.focus || d.habits || d.water);
    const withSteps = active.filter((d) => d.steps !== null);
    const insights = [];
    const push = (x) => x && insights.push(x);

    const c1 = compare(withSteps, (d) => d.steps >= user.step_goal, (d) => d.tasks);
    if (c1) push({ id: 'steps_tasks', icon: '👟', tone: c1.pct >= 0 ? 'good' : 'warn', pct: c1.pct,
      text: c1.pct >= 0 ? `You finish ${c1.pct}% more tasks on days you hit your step goal.` : `You finish ${-c1.pct}% fewer tasks on days you hit your step goal.`,
      a: { label: 'Step goal hit', value: c1.a, unit: 'tasks/day' }, b: { label: 'Missed', value: c1.b, unit: 'tasks/day' } });

    const c2 = compare(withSteps, (d) => d.meetings >= 180, (d) => d.steps);
    if (c2) push({ id: 'meetings_steps', icon: '📅', tone: c2.pct <= 0 ? 'warn' : 'good', pct: c2.pct,
      text: c2.pct <= 0 ? `Your step count drops ${-c2.pct}% on meeting-heavy days (3h+ of events).` : `You walk ${c2.pct}% more on meeting-heavy days.`,
      a: { label: '3h+ events', value: c2.a, unit: 'steps' }, b: { label: 'Lighter days', value: c2.b, unit: 'steps' } });

    const c3 = compare(active, (d) => d.workout > 0, (d) => d.tasks);
    if (c3) push({ id: 'workout_tasks', icon: '🏋️', tone: c3.pct >= 0 ? 'good' : 'warn', pct: c3.pct,
      text: c3.pct >= 0 ? `Workout days come with ${c3.pct}% more tasks done.` : `You get ${-c3.pct}% fewer tasks done on workout days.`,
      a: { label: 'Workout days', value: c3.a, unit: 'tasks/day' }, b: { label: 'Rest days', value: c3.b, unit: 'tasks/day' } });

    const c4 = compare(active, (d) => d.focus >= 60, (d) => d.tasks);
    if (c4) push({ id: 'focus_tasks', icon: '🎧', tone: c4.pct >= 0 ? 'good' : 'warn', pct: c4.pct,
      text: `Days with an hour or more of focus see ${Math.abs(c4.pct)}% ${c4.pct >= 0 ? 'more' : 'fewer'} tasks finished.`,
      a: { label: '60+ min focus', value: c4.a, unit: 'tasks/day' }, b: { label: 'Less focus', value: c4.b, unit: 'tasks/day' } });

    if (habitCount) {
      const c5 = compare(active, (d) => d.habit_rate >= 0.75, (d) => d.focus);
      if (c5) push({ id: 'habits_focus', icon: '✨', tone: c5.pct >= 0 ? 'good' : 'warn', pct: c5.pct,
        text: `When you complete most of your habits, you focus ${Math.abs(c5.pct)}% ${c5.pct >= 0 ? 'longer' : 'less'}.`,
        a: { label: '75%+ habits', value: c5.a, unit: 'focus min' }, b: { label: 'Fewer habits', value: c5.b, unit: 'focus min' } });
    }

    const c6 = compare(active, (d) => d.water >= user.water_goal_ml, (d) => d.distractions);
    if (c6) push({ id: 'water_distraction', icon: '💧', tone: c6.pct <= 0 ? 'good' : 'warn', pct: c6.pct,
      text: c6.pct <= 0 ? `Hydrated days have ${-c6.pct}% fewer distractions logged.` : `You log ${c6.pct}% more distractions on days you hit your water goal.`,
      a: { label: 'Water goal hit', value: c6.a, unit: 'distractions' }, b: { label: 'Missed', value: c6.b, unit: 'distractions' } });

    const est = await one(
      `SELECT count(*) AS n, COALESCE(sum(f.mins),0) AS actual, COALESCE(sum(t.estimate_min),0) AS estimate FROM tasks t
       JOIN (SELECT task_id, sum(actual_min) AS mins FROM focus_sessions WHERE user_id = $1 AND ended_at IS NOT NULL GROUP BY task_id) f ON f.task_id = t.id
       WHERE t.user_id = $1 AND t.done AND t.estimate_min > 0`,
      [uid],
    );
    if (est.n >= 3 && est.estimate > 0) {
      const ratio = est.actual / est.estimate;
      const pct = Math.round((ratio - 1) * 100);
      push({ id: 'estimates', icon: '⏱️', tone: Math.abs(pct) <= 15 ? 'good' : 'warn', pct,
        text: Math.abs(pct) <= 15 ? `Your time estimates are spot on (within ${Math.abs(pct)}%).` : pct > 0 ? `Tasks take ${pct}% longer than you estimate.` : `Tasks take ${-pct}% less time than you estimate.`,
        a: { label: 'Actual', value: est.actual / est.n, unit: 'min/task' }, b: { label: 'Estimated', value: est.estimate / est.n, unit: 'min/task' } });
    }

    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const byDow = names.map((_, i) => avg(active.filter((d) => d.dow === i).map((d) => d.tasks)));
    if (active.length >= 14) {
      const bestDow = byDow.indexOf(Math.max(...byDow));
      if (byDow[bestDow] > 0) push({ id: 'best_day', icon: '🏆', tone: 'good', pct: null,
        text: `${names[bestDow]} is your most productive day, averaging ${byDow[bestDow].toFixed(1)} tasks.`, dow: byDow });
    }

    return { from, to: t, days: n, active_days: active.length, step_goal: user.step_goal, water_goal_ml: user.water_goal_ml, series, insights, by_dow: byDow };
  });
}
