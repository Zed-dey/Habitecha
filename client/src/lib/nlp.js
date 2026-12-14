import * as chrono from 'chrono-node';
import { localDate } from './date.js';
import { subId, splitItems } from './subtasks.js';

/**
 * Natural-language task entry: "gym tomorrow 7am for 1h !!" ->
 * { title: 'Gym', due_date, due_time, estimate_min, priority }
 * A time range ("5-6pm", "from 5pm to 6pm") sets estimate_min too.
 */
export function parseTask(text) {
  let rest = ` ${text} `;
  const out = {};

  // "Groceries tomorrow: milk, eggs, bread" → a checklist (a colon between digits is a time).
  const list = rest.match(/(?<!\d):\s+(.+)$/);
  if (list) {
    const items = splitItems(list[1]);
    if (items.length) {
      out.subtasks = items.map((title) => ({ id: subId(), title, done: false }));
      rest = rest.slice(0, list.index) + ' ';
    }
  }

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
      // "from 5pm to 6:30pm" / "5-6pm": the range sets how long it takes
      if (r.end && r.end.isCertain('hour') && !out.estimate_min) {
        let mins = Math.round((r.end.date() - d) / 60000);
        if (mins <= 0) mins += 1440;
        if (mins > 0 && mins <= 1440) out.estimate_min = mins;
      }
    }
    rest = rest.slice(0, r.index) + rest.slice(r.index + r.text.length);
  }

  const title = rest.replace(/\s+/g, ' ').replace(/\s+(at|on|by|due|from)\s*$/i, '').trim();
  out.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  return out;
}
