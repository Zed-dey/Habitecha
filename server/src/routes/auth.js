import bcrypt from 'bcryptjs';
import { one } from '../db.js';

const PUBLIC_USER = 'id, email, name, color, step_goal, water_goal_ml, focus_minutes, break_minutes, height_cm, units, glass_ml, bottle_ml, week_start, workout_types, created_at';
const PALETTE = ['#7069c9', '#c2667f', '#4f9a6e', '#c98a2e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c'];

export default async function authRoutes(app) {
  const sign = (user) => app.jwt.sign({ id: user.id, email: user.email }, { expiresIn: '30d' });

  app.post('/api/auth/register', async (req, reply) => {
    const { email, password, name } = req.body || {};
    if (!email || !password || !name) return reply.code(400).send({ error: 'Name, email and password are required' });
    if (String(password).length < 8) return reply.code(400).send({ error: 'Password must be at least 8 characters' });
    const exists = await one('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email]);
    if (exists) return reply.code(409).send({ error: 'An account with that email already exists' });
    const hash = await bcrypt.hash(password, 10);
    const color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const user = await one(
      `INSERT INTO users (email, name, password_hash, color) VALUES (lower($1), $2, $3, $4) RETURNING ${PUBLIC_USER}`,
      [email.trim(), name.trim(), hash, color],
    );
    return { token: sign(user), user };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const { email, password } = req.body || {};
    const row = await one('SELECT * FROM users WHERE lower(email) = lower($1)', [email || '']);
    if (!row || !(await bcrypt.compare(password || '', row.password_hash))) {
      return reply.code(401).send({ error: 'Wrong email or password' });
    }
    const user = await one(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [row.id]);
    return { token: sign(user), user };
  });

  app.get('/api/me', { preHandler: app.auth }, async (req, reply) => {
    const user = await one(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [req.user.id]);
    if (!user) return reply.code(401).send({ error: 'Account not found' });
    return user;
  });

  app.patch('/api/me', { preHandler: app.auth }, async (req) => {
    const allowed = ['name', 'color', 'step_goal', 'water_goal_ml', 'focus_minutes', 'break_minutes', 'height_cm', 'units', 'glass_ml', 'bottle_ml', 'week_start'];
    const data = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
    if (Array.isArray(req.body?.workout_types)) {
      const seen = new Set();
      const types = [];
      for (const t of req.body.workout_types) {
        const name = String(t?.name || '').trim().replace(/\s+/g, ' ').slice(0, 30);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        types.push({ name, emoji: [...String(t?.emoji || '').trim()].slice(0, 4).join('') || '💪' });
      }
      data.workout_types = JSON.stringify(types.slice(0, 40));
    }
    if (req.body?.password) {
      if (String(req.body.password).length < 8) {
        const e = new Error('Password must be at least 8 characters');
        e.statusCode = 400;
        throw e;
      }
      data.password_hash = await bcrypt.hash(req.body.password, 10);
    }
    if (!Object.keys(data).length) return one(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [req.user.id]);
    const sets = Object.keys(data).map((k, i) => `${k} = $${i + 2}`);
    return one(`UPDATE users SET ${sets.join(', ')} WHERE id = $1 RETURNING ${PUBLIC_USER}`, [req.user.id, ...Object.values(data)]);
  });
}
