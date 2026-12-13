import { q, one, many } from './db.js';
import { changed } from './realtime.js';

/**
 * Registers list/create/update/delete routes for a user-owned table.
 *
 * opts.fields    columns the client may write
 * opts.required  columns that must be present on create
 * opts.refs      { column: table } foreign keys that must belong to the same user
 * opts.range     column used by ?from=&to= filters
 * opts.groups    notify group peers on change (calendar-visible data)
 * opts.after     async (row, req, { created, data }) run after a create or update
 * opts.list      false to register your own GET route
 * opts.beforeDelete async (id, req) run before a row is deleted
 */
export function crud(app, { path, table, fields, required = [], refs = {}, range, order = 'created_at DESC', groups = false, entity = table, limit = 2000, transform, after, beforeDelete, list = true }) {
  const pick = (body) => {
    const out = {};
    for (const f of fields) if (body && Object.prototype.hasOwnProperty.call(body, f)) out[f] = body[f] === '' ? null : body[f];
    return transform ? transform(out) : out;
  };

  async function checkRefs(userId, data) {
    for (const [col, refTable] of Object.entries(refs)) {
      if (data[col]) {
        const ok = await one(`SELECT 1 FROM ${refTable} WHERE id = $1 AND user_id = $2`, [data[col], userId]);
        if (!ok) {
          const err = new Error(`Unknown ${col}`);
          err.statusCode = 400;
          throw err;
        }
      }
    }
  }

  if (list) app.get(`/api/${path}`, { preHandler: app.auth }, async (req) => {
    const params = [req.user.id];
    let where = 'user_id = $1';
    if (range && req.query.from) {
      params.push(req.query.from);
      where += ` AND ${range} >= $${params.length}`;
    }
    if (range && req.query.to) {
      params.push(req.query.to);
      where += ` AND ${range} < $${params.length}`;
    }
    return many(`SELECT * FROM ${table} WHERE ${where} ORDER BY ${order} LIMIT ${limit}`, params);
  });

  app.post(`/api/${path}`, { preHandler: app.auth }, async (req, reply) => {
    const data = pick(req.body);
    for (const r of required) {
      if (data[r] === undefined || data[r] === null || data[r] === '') return reply.code(400).send({ error: `${r} is required` });
    }
    await checkRefs(req.user.id, data);
    const cols = ['user_id', ...Object.keys(data)];
    const vals = [req.user.id, ...Object.values(data)];
    const row = await one(
      `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
      vals,
    );
    changed(req.user.id, entity, { groups, origin: req.headers['x-client-id'] });
    if (after) await after(row, req, { created: true, data });
    return row;
  });

  app.patch(`/api/${path}/:id`, { preHandler: app.auth }, async (req, reply) => {
    const data = pick(req.body);
    if (!Object.keys(data).length) return reply.code(400).send({ error: 'Nothing to update' });
    await checkRefs(req.user.id, data);
    const sets = Object.keys(data).map((k, i) => `${k} = $${i + 3}`);
    const row = await one(
      `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id, ...Object.values(data)],
    );
    if (!row) return reply.code(404).send({ error: 'Not found' });
    changed(req.user.id, entity, { groups, origin: req.headers['x-client-id'] });
    if (after) await after(row, req, { created: false, data });
    return row;
  });

  app.delete(`/api/${path}/:id`, { preHandler: app.auth }, async (req, reply) => {
    if (beforeDelete) await beforeDelete(req.params.id, req);
    const res = await q(`DELETE FROM ${table} WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (!res.rowCount) return reply.code(404).send({ error: 'Not found' });
    changed(req.user.id, entity, { groups, origin: req.headers['x-client-id'] });
    return { ok: true };
  });
}
