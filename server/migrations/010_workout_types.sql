-- Workout types a user made themselves: [{ "name": "Climbing", "emoji": "🧗" }, ...]
ALTER TABLE users ADD COLUMN workout_types jsonb NOT NULL DEFAULT '[]';
