-- mood board: reference photos and a board link for the photographer and videographer
CREATE TABLE mood (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, r2_key TEXT NOT NULL, content_type TEXT NOT NULL, caption TEXT, size INT NOT NULL, created_at INT NOT NULL);
CREATE INDEX mood_event ON mood(event_id);
ALTER TABLE events ADD COLUMN mood_link TEXT;
