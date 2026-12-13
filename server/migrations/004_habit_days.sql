-- Optional fixed weekdays for a habit (0 = Monday ... 6 = Sunday).
-- NULL means "any day": the habit is due every day until its weekly target is met.
ALTER TABLE habits ADD COLUMN days smallint[]
  CHECK (days IS NULL OR (cardinality(days) BETWEEN 1 AND 7 AND days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]));
