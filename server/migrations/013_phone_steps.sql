-- What the iPhone last sent for the day, kept even when a higher typed-in count wins.
ALTER TABLE steps ADD COLUMN phone_steps integer;
