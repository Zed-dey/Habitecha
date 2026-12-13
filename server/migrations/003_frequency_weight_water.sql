-- Habits that happen a few times a week rather than every day.
-- per_week = 7 means daily; 1..6 means "N times per week" (Monday-Sunday weeks).
ALTER TABLE habits ADD COLUMN per_week smallint NOT NULL DEFAULT 7 CHECK (per_week BETWEEN 1 AND 7);

-- Body measurements and display preferences.
ALTER TABLE users ADD COLUMN height_cm numeric(5,1) CHECK (height_cm IS NULL OR height_cm BETWEEN 50 AND 280);
ALTER TABLE users ADD COLUMN units text NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial'));

-- What "a glass" and "a bottle" mean for this user.
ALTER TABLE users ADD COLUMN glass_ml integer NOT NULL DEFAULT 250 CHECK (glass_ml BETWEEN 50 AND 2000);
ALTER TABLE users ADD COLUMN bottle_ml integer NOT NULL DEFAULT 500 CHECK (bottle_ml BETWEEN 100 AND 3000);

-- One weight per day, latest value wins.
CREATE TABLE weights (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  kg         numeric(5,2) NOT NULL CHECK (kg BETWEEN 20 AND 400),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
