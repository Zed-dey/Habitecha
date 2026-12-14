// Checklist items inside a task. Ids only need to be unique within the task
// (crypto.randomUUID is missing on plain-http LAN addresses).
export const subId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Turns pasted or typed text into item titles: one per line, or comma separated. */
export const splitItems = (text) =>
  String(text || '')
    .split(/\r?\n|,(?![^(]*\))/)
    .map((s) => s.replace(/^\s*(?:[-*•·]|\d+[.)]|\[[ xX]?\])\s*/, '').trim())
    .filter(Boolean);
