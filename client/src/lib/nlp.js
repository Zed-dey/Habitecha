import * as chrono from 'chrono-node';
import { localDate } from './date.js';

/**
 * Natural-language task entry: "gym tomorrow 7am for 1h !!" ->
 * { title: 'Gym', due_date, due_time, estimate_min, priority }
 */
export function parseTask(text) {
  let rest = ` ${text} `;
  const out = {};

  const prio = rest.match(/\s(!{1,3})\s/);
  if (prio) {
    out.priority = prio[1].length;
    rest = rest.replace(prio[0], ' ');
  }

  const est = rest.match(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i);
  if (est) {
    const n = parseFloat(est[1]);
    out.estimate_min = Math.round(/^h/i.test(est[2]) ? n * 60 : n);
    rest = rest.replace(est[0], ' ');
  }

  const results = chrono.parse(rest, new Date(), { forwardDate: true });
  if (results.length) {
    const r = results[0];
    const d = r.start.date();
    out.due_date = localDate(d);
    if (r.start.isCertain('hour')) {
      out.due_time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    rest = rest.slice(0, r.index) + rest.slice(r.index + r.text.length);
  }

  const title = rest.replace(/\s+/g, ' ').replace(/\s+(at|on|by|due)\s*$/i, '').trim();
  out.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  return out;
}
