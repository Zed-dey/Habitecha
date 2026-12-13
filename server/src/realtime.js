import { many } from './db.js';

/** userId -> Set<WebSocket> */
const sockets = new Map();

export function addSocket(userId, ws) {
  if (!sockets.has(userId)) sockets.set(userId, new Set());
  sockets.get(userId).add(ws);
  ws.on('close', () => {
    const set = sockets.get(userId);
    if (!set) return;
    set.delete(ws);
    if (!set.size) sockets.delete(userId);
  });
}

export function sendTo(userIds, payload) {
  const msg = JSON.stringify(payload);
  for (const id of new Set(userIds)) {
    for (const ws of sockets.get(id) || []) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }
}

/** Ids of everyone who shares at least one group with the user (including the user). */
export async function groupPeers(userId) {
  const rows = await many(
    `SELECT DISTINCT gm2.user_id FROM group_members gm1
     JOIN group_members gm2 ON gm2.group_id = gm1.group_id
     WHERE gm1.user_id = $1`,
    [userId],
  );
  return rows.map((r) => r.user_id);
}

/**
 * Tell the user's other devices that an entity changed. Calendar-visible entities
 * also notify group peers so group calendars refresh live.
 */
export async function changed(userId, entity, { groups = false, origin } = {}) {
  const targets = [userId];
  if (groups) targets.push(...(await groupPeers(userId)));
  sendTo(targets, { type: 'changed', entity, by: userId, origin });
}

export function onlineCount(userIds) {
  return userIds.filter((id) => sockets.has(id)).length;
}

export function isOnline(userId) {
  return sockets.has(userId);
}
