import { addDays, today as todayFn } from './date.js';

/** One missed day per rolling 7 days is forgiven if the day before it was checked. */
export function forgivingStreak(days, today = todayFn()) {
  const set = days instanceof Set ? days : new Set(days);
  let d = set.has(today) ? today : addDays(today, -1);
  let streak = 0;
  let walked = 0;
  let lastGrace = null;
  let graceUsed = false;
  for (let i = 0; i < 2000; i++) {
    if (set.has(d)) streak++;
    else {
      const ok = (lastGrace === null || walked - lastGrace >= 7) && set.has(addDays(d, -1));
      if (!ok) break;
      lastGrace = walked;
      graceUsed = true;
    }
    walked++;
    d = addDays(d, -1);
  }
  return { streak, graceUsed };
}
