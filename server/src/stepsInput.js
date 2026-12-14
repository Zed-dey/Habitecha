/**
 * Lenient reading of what the iOS Shortcut sends to POST /api/steps.
 * Shortcuts can format values in several ways depending on how the actions
 * were set up and the phone's region, so accept the common ones and explain
 * clearly when something can't be used.
 */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const valid = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** "2026-12-14", "2026-12-14T09:30:00+04:00", "14/12/2026", "12/14/2026", "Dec 14, 2026", "14 December 2026". */
export function readDate(v) {
  if (v === undefined || v === null || v === '') return { error: 'date is missing' };
  const s = String(Array.isArray(v) ? v[0] : v).trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return ok(valid(+m[1], +m[2], +m[3]), s);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const a = +m[1];
    const b = +m[2];
    // Day-first when the first number can't be a month; otherwise month-first (US).
    const day = a > 12 ? valid(y, b, a) : valid(y, a, b);
    return ok(day, s);
  }
  const words = s.toLowerCase().replace(/,/g, ' ').split(/\s+/);
  const month = words.map((w) => MONTHS[w.slice(0, 3)]).find(Boolean);
  const nums = words.map((w) => parseInt(w, 10)).filter((n) => !Number.isNaN(n));
  const year = nums.find((n) => n >= 2000 && n < 2100);
  const day = nums.find((n) => n >= 1 && n <= 31);
  if (month && year && day) return ok(valid(year, month, day), s);
  return { error: `date "${s}" isn't a date I can read; set Format Date to Custom with yyyy-MM-dd` };
}
const ok = (day, s) => (day ? { day } : { error: `date "${s}" isn't a real date` });

/** 6234, "6234", "6,234", "6 234", "6.234" (thousands), "6234 steps", 6234.7, [1200, 3400]. */
export function readSteps(v) {
  if (Array.isArray(v)) {
    const parts = v.map(readSteps);
    const bad = parts.find((p) => p.error);
    if (bad) return bad;
    return { steps: parts.reduce((a, p) => a + p.steps, 0) };
  }
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
    return { error: 'steps is empty: the iPhone sent no step data. Usually the phone was locked, Health access for Steps is off (Settings → Health → Data Access & Devices → Shortcuts), or the steps field is not set to the Statistics Result variable' };
  }
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? { steps: Math.round(v) } : { error: `steps ${v} isn't a valid count` };
  let s = String(v).trim().replace(/[  \s]/g, ' ');
  const num = s.match(/-?\d[\d.,' ]*/);
  if (!num) return { error: `steps "${s}" has no number in it` };
  s = num[0].trim();
  // Thousands separators: "6,234", "6.234", "6 234", "6'234", "12,345,678"
  if (/^\d{1,3}([.,' ]\d{3})+$/.test(s)) s = s.replace(/[.,' ]/g, '');
  else s = s.replace(/[' ]/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? { steps: Math.round(n) } : { error: `steps "${v}" isn't a valid count` };
}

/** Field lookup that ignores case and stray spaces ("Steps ", "DATE"). */
export function field(obj, ...names) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const [k, v] of Object.entries(obj)) if (names.includes(k.trim().toLowerCase())) return v;
  return undefined;
}
