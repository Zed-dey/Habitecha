-- How a goal's progress is measured:
--   tasks   = linked tasks and habits (the original behaviour)
--   number  = a value the user updates now and then (goal_entries)
--   weight  = the latest logged body weight (kg)
--   workout = the longest distance (km) of one workout type since started_on
ALTER TABLE goals
  ADD COLUMN measure      text NOT NULL DEFAULT 'tasks' CHECK (measure IN ('tasks','number','weight','workout')),
  ADD COLUMN unit         text,
  ADD COLUMN start_value  numeric,
  ADD COLUMN target_value numeric,
  ADD COLUMN workout_type text,
  ADD COLUMN started_on   date NOT NULL DEFAULT current_date;

CREATE TABLE goal_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id    uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  day        date NOT NULL,
  value      numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goal_entries_goal ON goal_entries (goal_id, day);
