-- Checklist items inside a task: [{ "id": "...", "title": "Milk", "done": false }, ...]
-- Only the task itself earns XP.
ALTER TABLE tasks ADD COLUMN subtasks jsonb NOT NULL DEFAULT '[]';
