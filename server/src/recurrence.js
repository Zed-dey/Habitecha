import { many } from './db.js';

/**
 * Expands repeating events into the occurrences that fall inside a time range.
 * Occurrences follow the series' wall clock in its own time zone, so "8am" stays
 * 8am across daylight-saving changes.
 */

const DAY_MS = 86400000;
const fmtCache = new Map();
function formatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }
  return fmtCache.get(tz);
}

export function validZone(tz) {
  if (!tz || typeof tz !== 'string') return null;
  try {
    formatter(tz);
    return tz;
  } catch {
    return null;
  }
}

/** Wall-clock parts of an instant in a zone. */
function partsIn(ms, tz) {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
const offsetAt = (ms, tz) => {
  const p = partsIn(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
};
/** The instant at which the wall clock in `tz` reads `day` + `minutes`. */
export function zonedTime(day, minutes, tz) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz);
  return t;
}

const toMs = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDay = (day, n) => fromMs(toMs(day) + n * DAY_MS);
const weekday = (day) => (new Date(toMs(day)).getUTCDay() + 6) % 7; // Monday = 0
const monday = (day) => addDay(day, -weekday(day));

/** Local day and minute-of-day of an instant in a zone. */
export function localParts(date, tz) {
  const p = partsIn(new Date(date).getTime(), tz);
  return { day: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, minutes: p.h * 60 + p.mi };
}

/** Normalises a repeat rule from the client; null when it does not repeat. */
export function cleanRepeat(r, startDay) {
  if (!r || typeof r !== 'object' || !['daily', 'weekly', 'monthly'].includes(r.freq)) return null;
  const out = { freq: r.freq, interval: Math.min(52, Math.max(1, parseInt(r.interval, 10) || 1)) };
  if (r.freq === 'weekly') {
    const days = Array.isArray(r.days) ? [...new Set(r.days.map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6).sort() : [];
    out.days = days.length ? days : startDay ? [weekday(startDay)] : [0];
  }
  out.until = typeof r.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.until) ? r.until : null;
  return out;
}

function matches(rule, day0, d) {
  const n = rule.interval || 1;
  if (rule.freq === 'daily') return Math.round((toMs(d) - toMs(day0)) / DAY_MS) % n === 0;
  if (rule.freq === 'weekly') {
    if (!(rule.days || [weekday(day0)]).includes(weekday(d))) return false;
    return Math.round((toMs(monday(d)) - toMs(monday(day0))) / (7 * DAY_MS)) % n === 0;
  }
  if (rule.freq === 'monthly') {
    if (d.slice(8) !== day0.slice(8)) return false;
    const months = (+d.slice(0, 4) - +day0.slice(0, 4)) * 12 + (+d.slice(5, 7) - +day0.slice(5, 7));
    return months % n === 0;
  }
  return false;
}

/** Occurrences of one series between two instants. */
export function occurrences(series, fromMsArg, toMsArg, { skips = new Set(), pauses = [] } = {}) {
  const tz = validZone(series.tz) || 'UTC';
  const rule = series.repeat;
  const startMs = new Date(series.start_at).getTime();
  const dur = new Date(series.end_at).getTime() - startMs;
  const { day: day0, minutes } = localParts(startMs, tz);
  let d = localParts(Math.max(fromMsArg - dur, startMs), tz).day;
  if (d < day0) d = day0;
  const last = localParts(toMsArg, tz).day;
  const out = [];
  for (let i = 0; i < 1500 && d <= last; i++, d = addDay(d, 1)) {
    if (rule.until && d > rule.until) break;
    if (!matches(rule, day0, d) || skips.has(d)) continue;
    const paused = pauses.some((p) => d >= p.from_day && d <= p.to_day);
    const s = zonedTime(d, minutes, tz);
    if (s + dur <= fromMsArg || s >= toMsArg) continue;
    out.push({ day: d, start: s, end: s + dur, paused });
  }
  return out;
}

/** Skips and pauses for a set of series, keyed by series id. */
export async function seriesExtras(ids) {
  const skips = {};
  const pauses = {};
  if (!ids.length) return { skips, pauses };
  for (const r of await many('SELECT event_id, day FROM event_skips WHERE event_id = ANY($1)', [ids])) (skips[r.event_id] ||= new Set()).add(r.day);
  for (const r of await many('SELECT id, event_id, from_day, to_day, note FROM event_pauses WHERE event_id = ANY($1) ORDER BY from_day', [ids])) (pauses[r.event_id] ||= []).push(r);
  return { skips, pauses };
}

/**
 * Turns series rows into occurrence rows between `from` and `to`.
 * Occurrences carry id "<series id>:<day>", series_id, occurrence and
 * recurring: true. Paused ones are left out unless `includePaused`.
 */
export async function expandSeries(rows, from, to, { includePaused = false } = {}) {
  if (!rows.length) return [];
  const f = new Date(from).getTime();
  const t = new Date(to).getTime();
  const { skips, pauses } = await seriesExtras(rows.map((r) => r.id));
  const out = [];
  for (const r of rows) {
    for (const o of occurrences(r, f, t, { skips: skips[r.id], pauses: pauses[r.id] || [] })) {
      if (o.paused && !includePaused) continue;
      out.push({ ...r, id: `${r.id}:${o.day}`, series_id: r.id, occurrence: o.day, start_at: new Date(o.start).toISOString(), end_at: new Date(o.end).toISOString(), recurring: true, paused: o.paused || undefined, pauses: pauses[r.id] || [] });
    }
  }
  return out;
}

/** SQL condition for series rows that could have occurrences before `toParam`. */
export const SERIES_IN_RANGE = (alias, fromParam, toParam) =>
  `${alias}.repeat IS NOT NULL AND ${alias}.start_at < ${toParam} AND (${alias}.repeat->>'until' IS NULL OR (${alias}.repeat->>'until')::date >= (${fromParam}::timestamptz - interval '1 day')::date)`;
