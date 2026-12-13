import { ref } from 'vue';
const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const today = () => localDate();

export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(day, n) {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return localDate(d);
}
export function diffDays(a, b) {
  return Math.round((parseDay(a) - parseDay(b)) / 86400000);
}
/** First day of the week from the user's setting: 0 = Sunday, 1 = Monday. */
export const weekStart = ref(0);
export function startOfWeek(day = today()) {
  const d = parseDay(day);
  d.setDate(d.getDate() - ((d.getDay() - weekStart.value + 7) % 7));
  return localDate(d);
}
export function range(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function fmtDay(day, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return parseDay(day).toLocaleDateString(undefined, opts);
}
export function relDay(day) {
  if (!day) return '';
  const n = diffDays(day, today());
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return parseDay(day).toLocaleDateString(undefined, { weekday: 'long' });
  if (n < 0 && n > -7) return `${-n} days ago`;
  return fmtDay(day, { month: 'short', day: 'numeric' });
}
export function fmtTime(d) {
  return new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function fmtDuration(min) {
  min = Math.round(min || 0);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
/** Local wall clock on a day -> Date */
export function at(day, h, m = 0) {
  const d = parseDay(day);
  d.setHours(h, m, 0, 0);
  return d;
}
export function isoAt(day, h, m = 0) {
  return at(day, h, m).toISOString();
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
/** "December 1st, 2026" */
export function fmtLongDate(day) {
  const d = parseDay(day);
  return `${d.toLocaleDateString('en-US', { month: 'long' })} ${ordinal(d.getDate())}, ${d.getFullYear()}`;
}
