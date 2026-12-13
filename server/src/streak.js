/**
 * Habit streaks that understand frequency.
 *
 * Kept dependency-free: the same file lives in server/src/streak.js and client/src/lib/streak.js.
 *
 * - Daily habits (perWeek = 7): streak counts days. One missed day per rolling
 *   7 days is forgiven when the day before it was done. Today not done yet
 *   never breaks the streak.
 * - "N times a week" habits (perWeek 1-6): streak counts weeks (Monday to
 *   Sunday) that reached the target. The current week only adds to the streak
 *   once its target is reached and never breaks it while in progress. A past
 *   week that misses the target ends the streak.
 * - A habit may be pinned to weekdays (`schedule`, 0 = Monday ... 6 = Sunday).
 *   It is then due on those days only; without a schedule a weekly habit is
 *   due every day until the week's target is met.
 */

const DAY_MS = 86400000;
const toMs = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
export const shiftDay = (day, n) => fromMs(toMs(day) + n * DAY_MS);
export const mondayOf = (day) => shiftDay(day, -((new Date(toMs(day)).getUTCDay() + 6) % 7));

/** Number of done days in the Monday-Sunday week containing `day`. */
export function weekCount(set, day) {
  const start = mondayOf(day);
  let n = 0;
  for (let i = 0; i < 7; i++) if (set.has(shiftDay(start, i))) n++;
  return n;
}

function dailyStreak(set, today) {
  let d = set.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  let walked = 0;
  let lastGrace = null;
  let graceUsed = false;
  for (let i = 0; i < 3000; i++) {
    if (set.has(d)) streak++;
    else {
      const ok = (lastGrace === null || walked - lastGrace >= 7) && set.has(shiftDay(d, -1));
      if (!ok) break;
      lastGrace = walked;
      graceUsed = true;
    }
    walked++;
    d = shiftDay(d, -1);
  }
  return { streak, graceUsed };
}

function weeklyStreak(set, today, target) {
  const met = (day) => weekCount(set, day) >= target;
  let streak = met(today) ? 1 : 0;
  let w = shiftDay(mondayOf(today), -7);
  for (let i = 0; i < 600 && met(w); i++) {
    streak++;
    w = shiftDay(w, -7);
  }
  return { streak, graceUsed: false };
}

/**
 * @param {Iterable<string>} days  done days, YYYY-MM-DD
 * @param {string} today          YYYY-MM-DD in the user's time zone
 * @param {number} perWeek        1-7 (7 = daily)
 * @returns {{streak:number, unit:'day'|'week', graceUsed:boolean, weekDone:number, target:number}}
 */
export function habitStreak(days, today, perWeek = 7) {
  const set = days instanceof Set ? days : new Set(days);
  const target = Math.min(7, Math.max(1, Number(perWeek) || 7));
  const r = target === 7 ? dailyStreak(set, today) : weeklyStreak(set, today, target);
  return { ...r, unit: target === 7 ? 'day' : 'week', weekDone: weekCount(set, today), target };
}

/** Longest streak in the history (same units and forgiveness as habitStreak). */
export function bestStreak(days, perWeek = 7) {
  const set = days instanceof Set ? days : new Set(days);
  const sorted = [...set].sort();
  if (!sorted.length) return 0;
  const target = Math.min(7, Math.max(1, Number(perWeek) || 7));
  let best = 0;
  if (target === 7) {
    for (const d of sorted) {
      if (set.has(shiftDay(d, 1)) || set.has(shiftDay(d, 2))) continue; // not the end of a run
      best = Math.max(best, dailyStreak(set, d).streak);
    }
  } else {
    const weeks = [...new Set(sorted.map(mondayOf))];
    for (const w of weeks) {
      const sunday = shiftDay(w, 6);
      if (weekCount(set, sunday) < target) continue;
      best = Math.max(best, weeklyStreak(set, sunday, target).streak);
    }
  }
  return best;
}

/** Weekday index of a day, 0 = Monday ... 6 = Sunday. */
export const weekdayOf = (day) => (new Date(toMs(day)).getUTCDay() + 6) % 7;

/**
 * Is the habit asking for attention today?
 * Checked today: always shown. Pinned to weekdays: due on those days while the
 * week's target is not met yet. Otherwise daily habits are always due and weekly
 * ones until the week's target is met.
 */
export function dueToday(days, today, perWeek = 7, schedule = null) {
  const set = days instanceof Set ? days : new Set(days);
  if (set.has(today)) return true;
  const target = Number(perWeek) || 7;
  if (schedule && schedule.length) return schedule.includes(weekdayOf(today)) && weekCount(set, today) < target;
  return target >= 7 || weekCount(set, today) < target;
}

/** Share of expected check-ins done over the last `weeks` full-or-partial weeks (0..1). */
export function completionRate(days, today, perWeek = 7, lookbackDays = 28) {
  const set = days instanceof Set ? days : new Set(days);
  let done = 0;
  for (let i = 0; i < lookbackDays; i++) if (set.has(shiftDay(today, -i))) done++;
  const expected = ((Number(perWeek) || 7) * lookbackDays) / 7;
  return Math.min(1, done / expected);
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const frequencyLabel = (perWeek, schedule = null) => {
  const n = Number(perWeek) || 7;
  if (schedule && schedule.length && schedule.length < 7) {
    const sorted = [...schedule].sort((a, b) => a - b);
    if (sorted.join() === '0,1,2,3,4') return 'Weekdays';
    if (sorted.join() === '5,6') return 'Weekends';
    return sorted.map((d) => DAY_NAMES[d]).join(', ');
  }
  if (n >= 7) return 'Every day';
  if (n === 1) return 'Once a week';
  if (n === 2) return 'Twice a week';
  return `${n}× a week`;
};
