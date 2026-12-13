import crypto from 'node:crypto';
import { q, one, many } from '../db.js';
import { changed } from '../realtime.js';
import { ISO_DAY, httpError } from '../util.js';

const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');

export default async function tokenRoutes(app) {
  app.get('/api/tokens', { preHandler: app.auth }, async (req) => {
    return many(
      'SELECT id, name, prefix, created_at, last_used_at FROM api_tokens WHERE user_id = $1 AND NOT revoked ORDER BY created_at DESC',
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

    let items = req.body;
    if (items && !Array.isArray(items)) items = Array.isArray(items.days) ? items.days : [items];
    if (!Array.isArray(items) || !items.length) throw httpError(400, 'Send {"date": "YYYY-MM-DD", "steps": 1234}');

    let saved = 0;
    for (const it of items.slice(0, 60)) {
      const day = String(it.date || it.day || '').slice(0, 10);
      const steps = Math.round(Number(it.steps));
      if (!ISO_DAY.test(day) || !Number.isFinite(steps) || steps < 0) continue;
      await q(
        `INSERT INTO steps (user_id, day, steps, source) VALUES ($1, $2, $3, 'ios')
         ON CONFLICT (user_id, day) DO UPDATE SET steps = EXCLUDED.steps, source = 'ios', updated_at = now()`,
        [t.user_id, day, steps],
      );
      saved++;
    }
    await q('UPDATE api_tokens SET last_used_at = now() WHERE id = $1', [t.id]);
    if (saved) changed(t.user_id, 'steps');
    return { ok: true, saved };
  });
}
