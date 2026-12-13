-- First day of the week for calendars and weekly habit targets: 0 = Sunday, 1 = Monday.
ALTER TABLE users ADD COLUMN week_start smallint NOT NULL DEFAULT 0 CHECK (week_start IN (0, 1));
