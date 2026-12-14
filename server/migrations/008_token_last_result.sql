-- What the last step sync sent and what happened, shown in Settings to help set up the Shortcut.
ALTER TABLE api_tokens ADD COLUMN last_result jsonb;
