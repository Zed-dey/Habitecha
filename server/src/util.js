export const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The client's local date, sent as ?today= or the X-Local-Date header. */
export function today(req) {
  const t = req.query?.today || req.headers['x-local-date'];
  if (t && ISO_DAY.test(t)) return t;
  return new Date().toISOString().slice(0, 10);
}

/** Minutes east of UTC is negative in JS; we accept the JS getTimezoneOffset() value. */
export function tzOffset(req) {
  const v = Number(req.headers['x-tz-offset']);
  return Number.isFinite(v) ? v : 0;
}

/** Postgres expression converting a timestamptz column to the client's local date. */
export function localDay(col, offsetParam) {
  return `(${col} - make_interval(mins => ${offsetParam}))::date`;
}

export function dayRange(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** First day of the week containing `day`; ws 0 = Sunday, 1 = Monday. */
export function weekStart(day, ws = 1) {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() - ws + 7) % 7;
  return addDays(day, -back);
}

export function httpError(code, message) {
  const e = new Error(message);
  e.statusCode = code;
  return e;
}
