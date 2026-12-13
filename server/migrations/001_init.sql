-- Habitecha initial schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text UNIQUE NOT NULL,
  name          text NOT NULL,
  password_hash text NOT NULL,
  color         text NOT NULL DEFAULT '#7c5cff',
  step_goal     integer NOT NULL DEFAULT 8000,
  water_goal_ml integer NOT NULL DEFAULT 2000,
  focus_minutes integer NOT NULL DEFAULT 25,
  break_minutes integer NOT NULL DEFAULT 5,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE goals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text,
  horizon     text NOT NULL DEFAULT 'quarter' CHECK (horizon IN ('quarter','year')),
  target_date date,
  color       text NOT NULL DEFAULT '#7c5cff',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        text NOT NULL,
  notes        text,
  due_date     date,
  due_time     time,
  estimate_min integer,
  goal_id      uuid REFERENCES goals(id) ON DELETE SET NULL,
  priority     smallint NOT NULL DEFAULT 0,
  done         boolean NOT NULL DEFAULT false,
  done_at      timestamptz,
  top3_date    date,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_user_idx ON tasks(user_id, done);

-- events covers calendar events, time blocks, focus sessions and workouts shown on the calendar
CREATE TABLE events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       text NOT NULL,
  notes       text,
  start_at    timestamptz NOT NULL,
  end_at      timestamptz NOT NULL,
  kind        text NOT NULL DEFAULT 'event' CHECK (kind IN ('event','block','focus','workout')),
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,
  is_private  boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'local',
  external_id text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_user_time_idx ON events(user_id, start_at);
CREATE UNIQUE INDEX events_external_idx ON events(user_id, source, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE habits (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text NOT NULL,
  icon       text NOT NULL DEFAULT '✨',
  color      text NOT NULL DEFAULT '#22c55e',
  goal_id    uuid REFERENCES goals(id) ON DELETE SET NULL,
  archived   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE habit_checks (
  habit_id uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  day      date NOT NULL,
  PRIMARY KEY (habit_id, day)
);

CREATE TABLE workouts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day          date NOT NULL,
  type         text NOT NULL,
  duration_min integer NOT NULL DEFAULT 30,
  distance_km  numeric(7,2),
  calories     integer,
  notes        text,
  source       text NOT NULL DEFAULT 'local',
  external_id  text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX workouts_external_idx ON workouts(user_id, source, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE steps (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  steps      integer NOT NULL,
  source     text NOT NULL DEFAULT 'manual',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE water (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  ml         integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX water_user_day_idx ON water(user_id, day);

CREATE TABLE focus_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,
  started_at  timestamptz NOT NULL,
  ended_at    timestamptz,
  planned_min integer NOT NULL,
  actual_min  integer NOT NULL DEFAULT 0,
  completed   boolean NOT NULL DEFAULT false,
  event_id    uuid REFERENCES events(id) ON DELETE SET NULL
);
CREATE INDEX focus_user_idx ON focus_sessions(user_id, started_at);

CREATE TABLE distractions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES focus_sessions(id) ON DELETE CASCADE,
  note       text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE day_plans (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  planned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('evening','weekly')),
  day        date NOT NULL,
  wins       text,
  slipped    text,
  notes      text,
  summary    text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, day)
);

CREATE TABLE journal (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX journal_user_day_idx ON journal(user_id, day);

CREATE TABLE groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  emoji       text NOT NULL DEFAULT '🌱',
  owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_code text UNIQUE NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE group_members (
  group_id       uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role           text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  color          text NOT NULL DEFAULT '#7c5cff',
  share_events   boolean NOT NULL DEFAULT false,
  share_blocks   boolean NOT NULL DEFAULT false,
  share_focus    boolean NOT NULL DEFAULT false,
  share_workouts boolean NOT NULL DEFAULT false,
  busy_only      boolean NOT NULL DEFAULT false,
  joined_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE group_invites (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  email      text NOT NULL,
  invited_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, email)
);

CREATE TABLE api_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  token_hash   text UNIQUE NOT NULL,
  prefix       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked      boolean NOT NULL DEFAULT false
);

CREATE TABLE integrations (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      text NOT NULL,
  access_token  text,
  refresh_token text,
  expires_at    timestamptz,
  meta          jsonb NOT NULL DEFAULT '{}',
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);
