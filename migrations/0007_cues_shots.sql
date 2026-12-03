CREATE TABLE cues (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, moment_id TEXT NOT NULL, song TEXT NOT NULL, artist TEXT, trigger_key TEXT, trigger_text TEXT, signal_by TEXT, link TEXT);
CREATE INDEX cues_event ON cues(event_id, moment_id);
CREATE TABLE shots (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, moment_id TEXT, preset_key TEXT, text TEXT, people TEXT, must INT NOT NULL DEFAULT 0);
CREATE INDEX shots_event ON shots(event_id);
