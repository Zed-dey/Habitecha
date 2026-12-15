import { readDate, readSteps, field } from '../stepsInput.js';
import crypto from 'node:crypto';
import { q, one, many } from '../db.js';
import { changed } from '../realtime.js';
import { ISO_DAY, httpError } from '../util.js';

const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');

export default async function tokenRoutes(app) {
  app.get('/api/tokens', { preHandler: app.auth }, async (req) => {
    return many(
      'SELECT id, name, prefix, created_at, last_used_at, last_result FROM api_tokens WHERE user_id = $1 AND NOT revoked ORDER BY created_at DESC',
      [req.user.id],
    );
  });

  app.post('/api/tokens', { preHandler: app.auth }, async (req) => {
    const name = String(req.body?.name || 'iPhone steps').trim().slice(0, 60);
    const token = `hab_${crypto.randomBytes(24).toString('base64url')}`;
    const row = await one(
      `INSERT INTO api_tokens (user_id, name, token_hash, prefix) VALUES ($1, $2, $3, $4) RETURNING id, name, prefix, created_at`,
      [req.user.id, name, hash(token), token.slice(0, 8)],
    );
    // The plain token is only ever returned here, once.
    return { ...row, token };
  });

  app.delete('/api/tokens/:id', { preHandler: app.auth }, async (req) => {
    await q('UPDATE api_tokens SET revoked = true WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    return { ok: true };
  });

  /**
   * Step ingest for the iOS Shortcut (personal API token, not a session).
   * Accepts {date, steps}, an array of those, or {days: [...]}. Latest value per day wins.
   */
  app.post('/api/steps', async (req, reply) => {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token.startsWith('hab_')) return reply.code(401).send({ error: 'Personal API token required' });
    const t = await one('SELECT id, user_id FROM api_tokens WHERE token_hash = $1 AND NOT revoked', [hash(token)]);
    if (!t) return reply.code(401).send({ error: 'Token not recognised or revoked' });

    let body = req.body;
    // Shortcuts sometimes sends JSON as text; try to read it.
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { /* reported below */ }
    }
    let items = body;
    if (items && !Array.isArray(items) && typeof items === 'object') {
      const list = field(items, 'days', 'items');
      items = Array.isArray(list) ? list : [items];
    }
    if (!Array.isArray(items) || !items.length) {
      const result = { ok: false, saved: 0, error: 'Nothing to read. Set Request Body to JSON with a date field and a steps field.', received: body ?? null };
      await q('UPDATE api_tokens SET last_used_at = now(), last_result = $2 WHERE id = $1', [t.id, { ...result, at: new Date().toISOString() }]);
      return reply.code(400).send(result);
    }

    const saved = [];
    const problems = [];
    for (const it of items.slice(0, 60)) {
      const d = readDate(field(it, 'date', 'day'));
      const st = readSteps(field(it, 'steps', 'step', 'count', 'value'));
      if (d.error || st.error) {
        problems.push([d.error, st.error].filter(Boolean).join('; '));
        continue;
      }
      // A higher count the user typed in for that day stays; otherwise the phone's count wins.
      const row = await one(
        `INSERT INTO steps (user_id, day, steps, source, phone_steps) VALUES ($1, $2, $3, 'ios', $3)
         ON CONFLICT (user_id, day) DO UPDATE SET
           phone_steps = EXCLUDED.phone_steps,
           steps  = CASE WHEN steps.source = 'manual' AND steps.steps > EXCLUDED.steps THEN steps.steps ELSE EXCLUDED.steps END,
           source = CASE WHEN steps.source = 'manual' AND steps.steps > EXCLUDED.steps THEN 'manual' ELSE 'ios' END,
           updated_at = now()
         RETURNING steps, source`,
        [t.user_id, d.day, st.steps],
      );
      saved.push(row.source === 'manual'
        ? { date: d.day, steps: row.steps, phone_steps: st.steps, kept: 'your higher manual entry' }
        : { date: d.day, steps: st.steps });
    }
    if (saved.length) changed(t.user_id, 'steps');
    const result = saved.length
      ? { ok: true, saved: saved.length, days: saved, ...(problems.length ? { skipped: problems } : {}) }
      : { ok: false, saved: 0, error: problems[0] || 'No usable entries', received: body };
    if (!saved.length) req.log.info({ received: body, problems }, 'step sync: nothing saved');
    await q('UPDATE api_tokens SET last_used_at = now(), last_result = $2 WHERE id = $1', [t.id, { ...result, at: new Date().toISOString() }]);
    return result;
  });
}
