import ical from 'node-ical';
import { q, one, many } from '../db.js';
import { changed } from '../realtime.js';
import { httpError } from '../util.js';

const env = process.env;
const publicUrl = () => (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');

const providers = {
  google: {
    configured: () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    authUrl: (state) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: `${publicUrl()}/api/integrations/google/callback`,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/calendar.readonly',
        access_type: 'offline',
        prompt: 'consent',
        state,
      })}`,
    tokenUrl: 'https://oauth2.googleapis.com/token',
    clientId: () => env.GOOGLE_CLIENT_ID,
    clientSecret: () => env.GOOGLE_CLIENT_SECRET,
  },
  strava: {
    configured: () => Boolean(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET),
    authUrl: (state) =>
      `https://www.strava.com/oauth/authorize?${new URLSearchParams({
        client_id: env.STRAVA_CLIENT_ID,
        redirect_uri: `${publicUrl()}/api/integrations/strava/callback`,
        response_type: 'code',
        approval_prompt: 'auto',
        scope: 'activity:read_all',
        state,
      })}`,
    tokenUrl: 'https://www.strava.com/oauth/token',
    clientId: () => env.STRAVA_CLIENT_ID,
    clientSecret: () => env.STRAVA_CLIENT_SECRET,
  },
};

async function exchange(provider, params) {
  const p = providers[provider];
  const res = await fetch(p.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: p.clientId(), client_secret: p.clientSecret(), ...params }),
  });
  const data = await res.json();
  if (!res.ok) throw httpError(502, `${provider} token exchange failed: ${data.error_description || data.error || res.status}`);
  return data;
}

async function saveTokens(userId, provider, data, meta = {}) {
  const expires = data.expires_at ? new Date(data.expires_at * 1000) : new Date(Date.now() + (data.expires_in || 3600) * 1000);
  await q(
    `INSERT INTO integrations (user_id, provider, access_token, refresh_token, expires_at, meta) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, provider) DO UPDATE SET access_token = EXCLUDED.access_token,
       refresh_token = COALESCE(EXCLUDED.refresh_token, integrations.refresh_token), expires_at = EXCLUDED.expires_at,
       meta = integrations.meta || EXCLUDED.meta, updated_at = now()`,
    [userId, provider, data.access_token, data.refresh_token || null, expires, meta],
  );
}

async function accessToken(userId, provider) {
  const row = await one('SELECT * FROM integrations WHERE user_id = $1 AND provider = $2', [userId, provider]);
  if (!row) throw httpError(400, `${provider} is not connected`);
  if (new Date(row.expires_at) > new Date(Date.now() + 60000)) return row.access_token;
  if (!row.refresh_token) throw httpError(400, `Reconnect ${provider}`);
  const data = await exchange(provider, { grant_type: 'refresh_token', refresh_token: row.refresh_token });
  await saveTokens(userId, provider, data);
  return data.access_token;
}

async function markSynced(userId, provider, count) {
  await q(`UPDATE integrations SET meta = meta || $3, updated_at = now() WHERE user_id = $1 AND provider = $2`, [
    userId,
    provider,
    { last_sync: new Date().toISOString(), last_count: count },
  ]);
}

async function upsertEvent(userId, source, ev) {
  await q(
    `INSERT INTO events (user_id, title, start_at, end_at, kind, source, external_id, notes)
     VALUES ($1, $2, $3, $4, 'event', $5, $6, $7)
     ON CONFLICT (user_id, source, external_id) WHERE external_id IS NOT NULL
     DO UPDATE SET title = EXCLUDED.title, start_at = EXCLUDED.start_at, end_at = EXCLUDED.end_at, notes = EXCLUDED.notes`,
    [userId, ev.title || '(no title)', ev.start, ev.end, source, ev.id, ev.notes || null],
  );
}

export async function syncGoogle(userId) {
  const token = await accessToken(userId, 'google');
  const params = new URLSearchParams({
    timeMin: new Date(Date.now() - 30 * 86400000).toISOString(),
    timeMax: new Date(Date.now() + 90 * 86400000).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '2500',
  });
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw httpError(502, `Google Calendar error: ${data.error?.message || res.status}`);
  let n = 0;
  for (const item of data.items || []) {
    if (item.status === 'cancelled') continue;
    const start = item.start?.dateTime || (item.start?.date && `${item.start.date}T00:00:00`);
    const end = item.end?.dateTime || (item.end?.date && `${item.end.date}T00:00:00`);
    if (!start || !end) continue;
    await upsertEvent(userId, 'google', { id: item.id, title: item.summary, start, end, notes: item.description });
    n++;
  }
  await markSynced(userId, 'google', n);
  return n;
}

export async function syncStrava(userId) {
  const token = await accessToken(userId, 'strava');
  const after = Math.floor((Date.now() - 60 * 86400000) / 1000);
  const res = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw httpError(502, `Strava error: ${data.message || res.status}`);
  let n = 0;
  for (const a of data) {
    await q(
      `INSERT INTO workouts (user_id, day, type, duration_min, distance_km, calories, source, external_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6, 'strava', $7, $8)
       ON CONFLICT (user_id, source, external_id) WHERE external_id IS NOT NULL
       DO UPDATE SET type = EXCLUDED.type, duration_min = EXCLUDED.duration_min, distance_km = EXCLUDED.distance_km, notes = EXCLUDED.notes`,
      [
        userId,
        String(a.start_date_local).slice(0, 10),
        a.sport_type || a.type || 'Workout',
        Math.max(1, Math.round((a.moving_time || 0) / 60)),
        a.distance ? Math.round(a.distance / 10) / 100 : null,
        a.calories ? Math.round(a.calories) : null,
        String(a.id),
        a.name || null,
      ],
    );
    n++;
  }
  await markSynced(userId, 'strava', n);
  return n;
}

export async function syncIcs(userId) {
  const row = await one(`SELECT meta FROM integrations WHERE user_id = $1 AND provider = 'ics'`, [userId]);
  if (!row?.meta?.url) throw httpError(400, 'No calendar feed URL saved');
  const url = row.meta.url.replace(/^webcal:\/\//i, 'https://');
  const data = await ical.async.fromURL(url);
  const from = Date.now() - 30 * 86400000;
  const to = Date.now() + 90 * 86400000;
  let n = 0;
  for (const ev of Object.values(data)) {
    if (ev.type !== 'VEVENT' || !ev.start) continue;
    const durationMs = (ev.end ? new Date(ev.end) : new Date(ev.start)) - new Date(ev.start);
    const starts = ev.rrule ? ev.rrule.between(new Date(from), new Date(to), true) : [new Date(ev.start)];
    for (const s of starts) {
      if (s.getTime() < from || s.getTime() > to) continue;
      const id = ev.rrule ? `${ev.uid}:${s.toISOString()}` : ev.uid;
      await upsertEvent(userId, 'ics', {
        id,
        title: typeof ev.summary === 'string' ? ev.summary : ev.summary?.val,
        start: s.toISOString(),
        end: new Date(s.getTime() + Math.max(durationMs, 15 * 60000)).toISOString(),
        notes: typeof ev.description === 'string' ? ev.description : null,
      });
      n++;
    }
  }
  await markSynced(userId, 'ics', n);
  return n;
}

const syncers = { google: syncGoogle, strava: syncStrava, ics: syncIcs };

export default async function integrationRoutes(app) {
  app.get('/api/integrations', { preHandler: app.auth }, async (req) => {
    const rows = await many('SELECT provider, meta, updated_at FROM integrations WHERE user_id = $1', [req.user.id]);
    const by = Object.fromEntries(rows.map((r) => [r.provider, r]));
    return {
      google: { configured: providers.google.configured(), connected: Boolean(by.google), meta: by.google?.meta || {} },
      strava: { configured: providers.strava.configured(), connected: Boolean(by.strava), meta: by.strava?.meta || {} },
      ics: { configured: true, connected: Boolean(by.ics), meta: by.ics?.meta || {} },
      ai: { configured: Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) },
    };
  });

  app.get('/api/integrations/:provider/start', { preHandler: app.auth }, async (req) => {
    const p = providers[req.params.provider];
    if (!p) throw httpError(404, 'Unknown provider');
    if (!p.configured()) throw httpError(400, `${req.params.provider} is not configured on this server`);
    const state = app.jwt.sign({ id: req.user.id, provider: req.params.provider }, { expiresIn: '10m' });
    return { url: p.authUrl(state) };
  });

  app.get('/api/integrations/:provider/callback', async (req, reply) => {
    const { provider } = req.params;
    if (!providers[provider]) return reply.code(404).send();
    try {
      const state = app.jwt.verify(req.query.state || '');
      if (state.provider !== provider) throw new Error('state mismatch');
      if (req.query.error) throw new Error(req.query.error);
      const data = await exchange(provider, {
        grant_type: 'authorization_code',
        code: req.query.code,
        redirect_uri: `${publicUrl()}/api/integrations/${provider}/callback`,
      });
      await saveTokens(state.id, provider, data, provider === 'strava' ? { athlete: data.athlete?.firstname } : {});
      syncers[provider](state.id).then(() => changed(state.id, provider === 'strava' ? 'workouts' : 'events')).catch((e) => req.log.warn(e));
      return reply.redirect(`/settings?connected=${provider}`);
    } catch (e) {
      req.log.warn(e);
      return reply.redirect(`/settings?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.put('/api/integrations/ics', { preHandler: app.auth }, async (req) => {
    const url = String(req.body?.url || '').trim();
    if (!/^(https?|webcal):\/\//i.test(url)) throw httpError(400, 'Paste a calendar feed URL starting with https:// or webcal://');
    await q(
      `INSERT INTO integrations (user_id, provider, meta) VALUES ($1, 'ics', $2)
       ON CONFLICT (user_id, provider) DO UPDATE SET meta = integrations.meta || EXCLUDED.meta, updated_at = now()`,
      [req.user.id, { url }],
    );
    const n = await syncIcs(req.user.id);
    changed(req.user.id, 'events', { groups: true });
    return { ok: true, imported: n };
  });

  app.post('/api/integrations/:provider/sync', { preHandler: app.auth }, async (req) => {
    const fn = syncers[req.params.provider];
    if (!fn) throw httpError(404, 'Unknown provider');
    const n = await fn(req.user.id);
    changed(req.user.id, req.params.provider === 'strava' ? 'workouts' : 'events', { groups: true });
    return { ok: true, imported: n };
  });

  app.delete('/api/integrations/:provider', { preHandler: app.auth }, async (req) => {
    await q('DELETE FROM integrations WHERE user_id = $1 AND provider = $2', [req.user.id, req.params.provider]);
    return { ok: true };
  });
}
