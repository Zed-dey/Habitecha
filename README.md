# Habitecha

A calm, playful productivity app for individuals and groups, built around **Plan → Do → Review**.

To-dos, calendar & time blocking, focus timer, habits with forgiving streaks, steps, water, workouts,
goals, journal, evening & weekly reviews, an insights dashboard that connects them, gentle
gamification (levels, badges, weekly score), groups with an opt-in shared calendar, and an AI
assistant for planning your day and summarising your week.

- **Client:** Vue 3 PWA (Vite, Pinia, vue-router), installable on phone and desktop
- **Server:** Node 22 + Fastify, WebSockets for live updates
- **Database:** PostgreSQL

## Run it with Docker (Ubuntu VM / Proxmox)

```bash
cp .env.example .env      # then set JWT_SECRET (openssl rand -hex 32) and POSTGRES_PASSWORD
docker compose up -d --build
```

The app is on port 3000 (set `APP_PORT` in `.env` if that port is taken). For HTTPS, either:

- set `DOMAIN` in `.env`, point DNS at the VM and run `docker compose --profile https up -d` (Caddy gets certificates automatically), or
- run a Cloudflare Tunnel to `http://<vm>:3000`.

Set `PUBLIC_URL` to the address people use; it is used for OAuth callbacks and the iPhone guide.

Backups: the `backup` service writes a gzipped `pg_dump` to `./backups` every 24 hours and keeps 14 days.
Restore with `gunzip -c backups/habitecha-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U habitecha habitecha`.

## Develop

Needs Node 22 and a local Postgres (`postgres://habitecha:habitecha@localhost:5432/habitecha` by default,
override with `DATABASE_URL`). Migrations run automatically on start.

```bash
cd server && npm install && npm run dev
```

```bash
cd client && npm install && npm run dev
```

Open http://localhost:5173 (Vite proxies `/api` and `/ws` to the server on :3000).
Settings → "Load sample data" fills an account with six weeks of realistic data so Insights has something to say.

## Step sync from iPhone

Settings → Step sync creates a personal token (shown once, revocable). Build an iOS Shortcut that runs daily:

1. **Find Health Samples** — Steps, last 7 days, grouped by day
2. **Get Contents of URL** — `POST https://<your-host>/api/steps`
   - Header `Authorization: Bearer hab_…`
   - JSON body `{"date": "2026-12-13", "steps": 8421}` (or an array of those)

The latest value per day wins, so re-sending a week is safe. Steps can also be entered by hand on the Health page.

## Integrations (optional)

| Integration | Env vars | Notes |
|---|---|---|
| AI assistant | `ANTHROPIC_API_KEY` | "Plan my day" and weekly summaries. Without a key a built-in planner and template summary are used. |
| Google Calendar | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Redirect URI `$PUBLIC_URL/api/integrations/google/callback` |
| Apple / any calendar | — | Paste a public or secret ICS URL in Settings |
| Strava | `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Imports activities as workouts |

## Privacy in groups

Nothing is shared by default. Each member chooses, per group, which categories appear on the group
calendar (events, time blocks, focus, workouts), can mark any single event private, or share as
"busy" only. Invites work by link/code; email invites are recorded and shown to the invitee when they sign in (no email is sent).
