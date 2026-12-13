-- Repeating events.
-- A series is one row in events with `repeat` set; its start_at/end_at is the
-- first occurrence and `tz` is the time zone whose wall clock it follows.
-- repeat = { "freq": "daily"|"weekly"|"monthly", "interval": 1,
--            "days": [0..6] (Monday = 0, weekly only), "until": "YYYY-MM-DD" | null }
ALTER TABLE events ADD COLUMN repeat jsonb;
ALTER TABLE events ADD COLUMN tz text;
-- An occurrence edited on its own becomes a normal event that remembers its series.
ALTER TABLE events ADD COLUMN series_id uuid REFERENCES events(id) ON DELETE CASCADE;
ALTER TABLE events ADD COLUMN occurrence date;
CREATE INDEX events_repeat_idx ON events (user_id) WHERE repeat IS NOT NULL;

-- Occurrences removed from a series (deleted, or replaced by an edited copy).
CREATE TABLE event_skips (
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  day      date NOT NULL,
  PRIMARY KEY (event_id, day)
);

-- Pauses: a series does not happen between from_day and to_day (inclusive), e.g. leave.
CREATE TABLE event_pauses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  from_day   date NOT NULL,
  to_day     date NOT NULL CHECK (to_day >= from_day),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_pauses_event_idx ON event_pauses (event_id);
