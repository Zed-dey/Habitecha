import { expandSeries, SERIES_IN_RANGE } from '../recurrence.js';
import crypto from 'node:crypto';
import { q, one, many } from '../db.js';
import { sendTo, isOnline } from '../realtime.js';
import { httpError } from '../util.js';

const MEMBER_COLORS = ['#7069c9', '#c2667f', '#4f9a6e', '#c98a2e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c', '#b8963a', '#5579b8'];
const SHARE_FIELDS = ['share_events', 'share_blocks', 'share_focus', 'share_workouts', 'busy_only', 'color'];

const code = () => crypto.randomBytes(6).toString('base64url');

async function membership(groupId, userId) {
  return one('SELECT * FROM group_members WHERE group_id = $1 AND user_id = $2', [groupId, userId]);
}

async function requireMember(groupId, userId) {
  const m = await membership(groupId, userId);
  if (!m) throw httpError(404, 'Group not found');
  return m;
}

async function memberIds(groupId) {
  return (await many('SELECT user_id FROM group_members WHERE group_id = $1', [groupId])).map((r) => r.user_id);
}

async function notifyGroup(groupId, extra = []) {
  sendTo([...(await memberIds(groupId)), ...extra], { type: 'changed', entity: 'groups', group: groupId });
}

async function nextColor(groupId) {
  const used = new Set((await many('SELECT color FROM group_members WHERE group_id = $1', [groupId])).map((r) => r.color));
  return MEMBER_COLORS.find((c) => !used.has(c)) || MEMBER_COLORS[Math.floor(Math.random() * MEMBER_COLORS.length)];
}

async function addMember(groupId, userId) {
  const existing = await membership(groupId, userId);
  if (existing) return existing;
  return one(
    `INSERT INTO group_members (group_id, user_id, color) VALUES ($1, $2, $3) RETURNING *`,
    [groupId, userId, await nextColor(groupId)],
  );
}

export default async function groupRoutes(app) {
  app.get('/api/groups', { preHandler: app.auth }, async (req) => {
    return many(
      `SELECT g.*, gm.role, gm.color AS my_color,
        (SELECT count(*) FROM group_members x WHERE x.group_id = g.id) AS member_count
       FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
       ORDER BY g.created_at`,
      [req.user.id],
    );
  });

  app.post('/api/groups', { preHandler: app.auth }, async (req) => {
    const name = String(req.body?.name || '').trim();
    if (!name) throw httpError(400, 'Name is required');
    const g = await one(
      `INSERT INTO groups (name, emoji, owner_id, invite_code) VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, req.body?.emoji || '🌱', req.user.id, code()],
    );
    await q(`INSERT INTO group_members (group_id, user_id, role, color) VALUES ($1, $2, 'owner', $3)`, [g.id, req.user.id, MEMBER_COLORS[0]]);
    await notifyGroup(g.id);
    return g;
  });

  app.get('/api/groups/:id', { preHandler: app.auth }, async (req) => {
    const me = await requireMember(req.params.id, req.user.id);
    const group = await one('SELECT * FROM groups WHERE id = $1', [req.params.id]);
    const members = await many(
      `SELECT u.id, u.name, u.email, gm.role, gm.color, gm.joined_at, gm.share_events, gm.share_blocks, gm.share_focus, gm.share_workouts, gm.busy_only
       FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 ORDER BY gm.joined_at`,
      [req.params.id],
    );
    const invites = await many('SELECT id, email, created_at FROM group_invites WHERE group_id = $1 ORDER BY created_at', [req.params.id]);
    return {
      ...group,
      me,
      members: members.map((m) => ({ ...m, online: isOnline(m.id) })),
      invites,
    };
  });

  app.patch('/api/groups/:id', { preHandler: app.auth }, async (req) => {
    const me = await requireMember(req.params.id, req.user.id);
    if (me.role !== 'owner') throw httpError(403, 'Only the owner can edit the group');
    const g = await one(
      `UPDATE groups SET name = COALESCE($2, name), emoji = COALESCE($3, emoji) WHERE id = $1 RETURNING *`,
      [req.params.id, req.body?.name?.trim() || null, req.body?.emoji || null],
    );
    await notifyGroup(g.id);
    return g;
  });

  app.delete('/api/groups/:id', { preHandler: app.auth }, async (req) => {
    const me = await requireMember(req.params.id, req.user.id);
    if (me.role !== 'owner') throw httpError(403, 'Only the owner can delete the group');
    const ids = await memberIds(req.params.id);
    await q('DELETE FROM groups WHERE id = $1', [req.params.id]);
    sendTo(ids, { type: 'changed', entity: 'groups' });
    return { ok: true };
  });

  app.post('/api/groups/:id/regenerate-code', { preHandler: app.auth }, async (req) => {
    const me = await requireMember(req.params.id, req.user.id);
    if (me.role !== 'owner') throw httpError(403, 'Only the owner can reset the invite link');
    return one('UPDATE groups SET invite_code = $2 WHERE id = $1 RETURNING invite_code', [req.params.id, code()]);
  });

  app.get('/api/groups/preview/:code', { preHandler: app.auth }, async (req) => {
    const g = await one(
      `SELECT g.id, g.name, g.emoji, (SELECT count(*) FROM group_members x WHERE x.group_id = g.id) AS member_count,
        EXISTS(SELECT 1 FROM group_members x WHERE x.group_id = g.id AND x.user_id = $2) AS is_member
       FROM groups g WHERE invite_code = $1`,
      [req.params.code, req.user.id],
    );
    if (!g) throw httpError(404, 'That invite link is not valid');
    return g;
  });

  app.post('/api/groups/join', { preHandler: app.auth }, async (req) => {
    const g = await one('SELECT * FROM groups WHERE invite_code = $1', [String(req.body?.code || '').trim()]);
    if (!g) throw httpError(404, 'That invite code is not valid');
    await addMember(g.id, req.user.id);
    const user = await one('SELECT email FROM users WHERE id = $1', [req.user.id]);
    await q('DELETE FROM group_invites WHERE group_id = $1 AND lower(email) = lower($2)', [g.id, user.email]);
    await notifyGroup(g.id);
    return g;
  });

  app.post('/api/groups/:id/invites', { preHandler: app.auth }, async (req) => {
    await requireMember(req.params.id, req.user.id);
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw httpError(400, 'Enter a valid email');
    const already = await one(
      `SELECT 1 FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 AND lower(u.email) = $2`,
      [req.params.id, email],
    );
    if (already) throw httpError(409, 'That person is already a member');
    const inv = await one(
      `INSERT INTO group_invites (group_id, email, invited_by) VALUES ($1, $2, $3)
       ON CONFLICT (group_id, email) DO UPDATE SET created_at = now() RETURNING *`,
      [req.params.id, email, req.user.id],
    );
    const invitee = await one('SELECT id FROM users WHERE lower(email) = $1', [email]);
    await notifyGroup(req.params.id, invitee ? [invitee.id] : []);
    return inv;
  });

  app.delete('/api/groups/:id/invites/:inviteId', { preHandler: app.auth }, async (req) => {
    await requireMember(req.params.id, req.user.id);
    await q('DELETE FROM group_invites WHERE id = $1 AND group_id = $2', [req.params.inviteId, req.params.id]);
    await notifyGroup(req.params.id);
    return { ok: true };
  });

  // Invites addressed to the signed-in user's email
  app.get('/api/invites', { preHandler: app.auth }, async (req) => {
    return many(
      `SELECT i.id, i.created_at, g.id AS group_id, g.name, g.emoji, u.name AS invited_by_name
       FROM group_invites i JOIN groups g ON g.id = i.group_id JOIN users u ON u.id = i.invited_by
       JOIN users me ON lower(me.email) = lower(i.email) WHERE me.id = $1 ORDER BY i.created_at DESC`,
      [req.user.id],
    );
  });

  app.post('/api/invites/:id/:action', { preHandler: app.auth }, async (req) => {
    const inv = await one(
      `SELECT i.* FROM group_invites i JOIN users me ON lower(me.email) = lower(i.email) WHERE i.id = $1 AND me.id = $2`,
      [req.params.id, req.user.id],
    );
    if (!inv) throw httpError(404, 'Invite not found');
    if (req.params.action === 'accept') await addMember(inv.group_id, req.user.id);
    await q('DELETE FROM group_invites WHERE id = $1', [inv.id]);
    await notifyGroup(inv.group_id, [req.user.id]);
    return { ok: true, group_id: inv.group_id };
  });

  app.patch('/api/groups/:id/me', { preHandler: app.auth }, async (req) => {
    await requireMember(req.params.id, req.user.id);
    const data = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => SHARE_FIELDS.includes(k)));
    if (!Object.keys(data).length) throw httpError(400, 'Nothing to update');
    const sets = Object.keys(data).map((k, i) => `${k} = $${i + 3}`);
    const row = await one(
      `UPDATE group_members SET ${sets.join(', ')} WHERE group_id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id, ...Object.values(data)],
    );
    await notifyGroup(req.params.id);
    return row;
  });

  app.delete('/api/groups/:id/members/:userId', { preHandler: app.auth }, async (req) => {
    const me = await requireMember(req.params.id, req.user.id);
    const target = req.params.userId === 'me' ? req.user.id : req.params.userId;
    if (target !== req.user.id && me.role !== 'owner') throw httpError(403, 'Only the owner can remove members');
    const before = await memberIds(req.params.id);
    await q('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [req.params.id, target]);
    const left = await many('SELECT user_id, role FROM group_members WHERE group_id = $1 ORDER BY joined_at', [req.params.id]);
    if (!left.length) {
      await q('DELETE FROM groups WHERE id = $1', [req.params.id]);
    } else if (!left.some((m) => m.role === 'owner')) {
      // Hand ownership to the longest-standing member
      await q(`UPDATE group_members SET role = 'owner' WHERE group_id = $1 AND user_id = $2`, [req.params.id, left[0].user_id]);
      await q('UPDATE groups SET owner_id = $2 WHERE id = $1', [req.params.id, left[0].user_id]);
    }
    sendTo(before, { type: 'changed', entity: 'groups', group: req.params.id });
    return { ok: true };
  });

  /** The shared calendar: every member's activities they chose to share with this group. */
  app.get('/api/groups/:id/calendar', { preHandler: app.auth }, async (req) => {
    await requireMember(req.params.id, req.user.id);
    const { from, to } = req.query;
    if (!from || !to) throw httpError(400, 'from and to are required');
    const cols = `e.id, e.user_id, e.start_at, e.end_at, e.kind, e.repeat, e.tz, gm.color, u.name AS member_name,
         CASE WHEN gm.busy_only AND e.user_id <> $4 THEN 'Busy' ELSE e.title END AS title,
         (gm.busy_only AND e.user_id <> $4) AS busy`;
    const shared = `FROM events e
       JOIN group_members gm ON gm.user_id = e.user_id AND gm.group_id = $1
       JOIN users u ON u.id = e.user_id
       WHERE NOT e.is_private
         AND ((e.kind = 'event' AND gm.share_events) OR (e.kind = 'block' AND gm.share_blocks)
           OR (e.kind = 'focus' AND gm.share_focus) OR (e.kind = 'workout' AND gm.share_workouts))`;
    const params = [req.params.id, from, to, req.user.id];
    const singles = await many(`SELECT ${cols} ${shared} AND e.repeat IS NULL AND e.start_at < $3 AND e.end_at > $2 ORDER BY e.start_at`, params);
    const series = await many(`SELECT ${cols} ${shared} AND ${SERIES_IN_RANGE('e', '$2', '$3')}`, params);
    const expanded = (await expandSeries(series, from, to)).map(({ pauses, repeat, tz, ...e }) => e);
    const events = [...singles.map(({ repeat, tz, ...e }) => e), ...expanded].sort((a, b) => (a.start_at < b.start_at ? -1 : 1));
    const workouts = await many(
      `SELECT w.id, w.user_id, w.day, w.duration_min, gm.color, u.name AS member_name,
         CASE WHEN gm.busy_only AND w.user_id <> $4 THEN 'Workout' ELSE w.type END AS title
       FROM workouts w JOIN group_members gm ON gm.user_id = w.user_id AND gm.group_id = $1
       JOIN users u ON u.id = w.user_id
       WHERE gm.share_workouts AND w.day >= $2::date AND w.day < $3::date ORDER BY w.day`,
      [req.params.id, from, to, req.user.id],
    );
    return { events, workouts };
  });
}
