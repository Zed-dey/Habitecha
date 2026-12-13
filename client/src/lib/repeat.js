/**
 * Repeating events on the client: labels, quick-add parsing and helpers.
 * Weekdays are numbered Monday = 0 ... Sunday = 6 (same as the server).
 */
import { parseDay, localDate, weekStart } from './date.js';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Weekday indexes in display order, following the week-start setting. */
export const weekdayOrder = () => (weekStart.value === 0 ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]);
export const weekdayOf = (day) => (parseDay(day).getDay() + 6) % 7;
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th');

/** "Sun–Thu", "Weekdays", "Mon, Wed, Fri" for a set of weekdays. */
export function dayList(days) {
  const set = new Set(days);
  if (set.size === 7) return 'Every day';
  const key = [...set].sort().join();
  if (key === '0,1,2,3,4') return 'Weekdays';
  if (key === '5,6') return 'Weekends';
  // Runs of consecutive days, wrapping round the week (so Sun–Thu stays one run).
  let start = 0;
  while (set.has((start + 6) % 7) && set.size < 7) start = (start + 6) % 7;
  const runs = [];
  for (let i = 0; i < 7; i++) {
    const d = (start + i) % 7;
    if (!set.has(d)) continue;
    const last = runs[runs.length - 1];
    if (last && (last.end + 1) % 7 === d) last.end = d;
    else runs.push({ start: d, end: d, len: 0 });
    runs[runs.length - 1].len++;
  }
  return runs.map((r) => (r.len >= 3 ? `${WEEKDAYS[r.start]}–${WEEKDAYS[r.end]}` : r.len === 2 ? `${WEEKDAYS[r.start]}, ${WEEKDAYS[r.end]}` : WEEKDAYS[r.start])).join(', ');
}

/** Plain-language summary of a repeat rule. */
export function describeRepeat(repeat, startDay) {
  if (!repeat) return 'Does not repeat';
  const n = repeat.interval || 1;
  let s;
  if (repeat.freq === 'daily') s = n === 1 ? 'Every day' : `Every ${n} days`;
  else if (repeat.freq === 'weekly') {
    const days = dayList(repeat.days || [weekdayOf(startDay)]);
    s = n === 1 ? (days === 'Every day' ? days : `Every ${days}`) : `Every ${n} weeks on ${days}`;
    s = s.replace('Every Weekdays', 'Weekdays').replace('Every Weekends', 'Weekends');
  } else s = `${n === 1 ? 'Monthly' : `Every ${n} months`}${startDay ? ` on the ${ordinal(+startDay.slice(8))}` : ''}`;
  if (repeat.until) s += `, until ${parseDay(repeat.until).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  return s;
}

/** The pause covering `day`, or the next one after it. */
export function pauseState(pauses = [], day = localDate()) {
  const now = pauses.find((p) => p.from_day <= day && p.to_day >= day);
  if (now) return { now: true, pause: now };
  const next = [...pauses].filter((p) => p.from_day > day).sort((a, b) => (a.from_day < b.from_day ? -1 : 1))[0];
  return next ? { now: false, pause: next } : null;
}
export const shortDay = (day) => parseDay(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// ---------- quick add: "work 8am-4pm every sun-thu" ----------
const DAY_RE = '(?:mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?';
const DAY_INDEX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const dayIndex = (w) => DAY_INDEX[w.toLowerCase().slice(0, 3)];

/**
 * Finds a repeat phrase and returns { repeat, text } with the phrase removed,
 * or null. Understands "every day", "daily", "every weekday", "weekends",
 * "every week", "weekly", "every month", "monthly", "every sun-thu",
 * "every sunday to thursday", "every mon, wed and fri".
 */
export function parseRepeat(input) {
  let text = ` ${input} `;
  const take = (m) => { text = text.replace(m[0], ' '); };
  let m;
  if ((m = text.match(/\s(?:every\s*day|daily)\b/i))) { take(m); return { repeat: { freq: 'daily' }, text: text.trim() }; }
  if ((m = text.match(/\s(?:every\s+)?week\s*days?\b/i))) { take(m); return { repeat: { freq: 'weekly', days: [0, 1, 2, 3, 4] }, text: text.trim() }; }
  if ((m = text.match(/\s(?:every\s+)?weekends?\b/i))) { take(m); return { repeat: { freq: 'weekly', days: [5, 6] }, text: text.trim() }; }
  if ((m = text.match(/\s(?:every\s+month|monthly)\b/i))) { take(m); return { repeat: { freq: 'monthly' }, text: text.trim() }; }
  if ((m = text.match(/\s(?:every\s+week|weekly)\b/i))) { take(m); return { repeat: { freq: 'weekly' }, text: text.trim() }; }
  const list = new RegExp(`\\s(?:every|on)\\s+(${DAY_RE}(?:\\s*(?:-|–|to|through|till|until|,|&|and)?\\s*${DAY_RE})*)\\b`, 'i');
  if ((m = text.match(list)) && /every/i.test(m[0])) {
    const tokens = m[1].toLowerCase().match(new RegExp(`${DAY_RE}|-|–|to|through|till|until`, 'g'));
    const days = new Set();
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (dayIndex(t) === undefined) continue;
      const isRange = ['-', '–', 'to', 'through', 'till', 'until'].includes(tokens[i + 1]);
      if (isRange && tokens[i + 2] && dayIndex(tokens[i + 2]) !== undefined) {
        for (let d = dayIndex(t), k = 0; k < 7; d = (d + 1) % 7, k++) {
          days.add(d);
          if (d === dayIndex(tokens[i + 2])) break;
        }
        i += 2;
      } else days.add(dayIndex(t));
    }
    if (days.size) { take(m); return { repeat: { freq: 'weekly', days: [...days].sort() }, text: text.trim() }; }
  }
  return null;
}

/** Moves a start date forward to the first day the rule actually happens on. */
export function firstOccurrence(start, repeat) {
  if (!start || repeat?.freq !== 'weekly' || !repeat.days?.length) return start;
  const d = new Date(start);
  for (let i = 0; i < 7 && !repeat.days.includes((d.getDay() + 6) % 7); i++) d.setDate(d.getDate() + 1);
  return d;
}
