import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import fstatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate } from './db.js';
import { addSocket } from './realtime.js';
import authRoutes from './routes/auth.js';
import coreRoutes from './routes/core.js';
import groupRoutes from './routes/groups.js';
import statsRoutes from './routes/stats.js';
import tokenRoutes from './routes/tokens.js';
import integrationRoutes from './routes/integrations.js';
import aiRoutes from './routes/ai.js';
import demoRoutes from './routes/demo.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function build() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' }, trustProxy: true });
  // The iOS step Shortcut may send a Form or plain-text body instead of JSON.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body))));
  app.addContentTypeParser('text/plain', { parseAs: 'string' }, (req, body, done) => done(null, body));

  let secret = process.env.JWT_SECRET;
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    app.log.warn('JWT_SECRET is not set: using a random secret, so sessions end when the server restarts');
  }

  await app.register(cors, { origin: true });
  await app.register(jwt, { secret });
  await app.register(websocket);

  app.decorate('auth', async (req, reply) => {
    try {
      await req.jwtVerify();
      if (!req.user?.id || req.user.provider) throw new Error('bad token');
    } catch {
      return reply.code(401).send({ error: 'Please sign in again' });
    }
  });

  app.setErrorHandler((err, req, reply) => {
    // Postgres: check_violation / invalid_text_representation / numeric out of range -> bad input
    const pgBadInput = ['23514', '22P02', '22003'].includes(err.code);
    const code = err.statusCode || (pgBadInput ? 400 : 500);
    if (code >= 500) req.log.error(err);
    reply.code(code).send({ error: code >= 500 ? 'Something went wrong on our side' : pgBadInput ? 'That value is out of range' : err.message });
  });

  app.get('/api/health', async () => ({ ok: true }));

  // Live updates: one socket per signed-in device
  app.get('/ws', { websocket: true }, (socket, req) => {
    try {
      const payload = app.jwt.verify(req.query.token || '');
      if (!payload.id || payload.provider) throw new Error('bad token');
      addSocket(payload.id, socket);
      socket.send(JSON.stringify({ type: 'hello' }));
      socket.on('message', (m) => {
        if (String(m) === 'ping') socket.send('{"type":"pong"}');
      });
    } catch {
      socket.close(4001, 'unauthorized');
    }
  });

  await app.register(authRoutes);
  await app.register(coreRoutes);
  await app.register(groupRoutes);
  await app.register(statsRoutes);
  await app.register(tokenRoutes);
  await app.register(integrationRoutes);
  await app.register(aiRoutes);
  await app.register(demoRoutes);

  // Serve the built PWA (client/dist copied to server/public in Docker)
  const publicDir = process.env.PUBLIC_DIR || path.join(here, '..', 'public');
  if (fs.existsSync(path.join(publicDir, 'index.html'))) {
    await app.register(fstatic, {
      root: publicDir,
      wildcard: false,
      setHeaders: (res, file) => {
        const set = (k, v) => (typeof res.setHeader === 'function' ? res.setHeader(k, v) : res.header(k, v));
        if (file.endsWith('sw.js') || file.endsWith('index.html') || file.endsWith('.webmanifest')) {
          set('Cache-Control', 'no-cache');
        } else if (file.includes(`${path.sep}assets${path.sep}`)) {
          set('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api') || req.url.startsWith('/ws')) return reply.code(404).send({ error: 'Not found' });
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    });
  }

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await build();
  await migrate(app.log);
  await app.listen({ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' });
}
