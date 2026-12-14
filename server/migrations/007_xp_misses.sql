-- XP is lost for missed tasks and habit check-ins.
-- Misses are recorded once and kept, so rescheduling or deleting afterwards
-- doesn't undo them. Habit misses are re-checked while still recent, so
-- ticking a forgotten day afterwards removes its penalty.
CREATE TABLE xp_misses (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('task', 'habit')),
  ref_id     uuid NOT NULL,          -- task or habit id (kept if it is deleted later)
  day        date NOT NULL,          -- due day, missed day, or first day of the missed week
  count      smallint NOT NULL DEFAULT 1,
  title      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ref_id, day)
);

-- Nothing before this day is penalised (existing accounts start fresh today).
ALTER TABLE users ADD COLUMN xp_penalties_from date NOT NULL DEFAULT current_date;
-- A habit is only judged from the day it was created, or last un-archived or re-planned.
ALTER TABLE habits ADD COLUMN active_from date NOT NULL DEFAULT current_date;
