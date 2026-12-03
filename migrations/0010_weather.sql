ALTER TABLE events ADD COLUMN lat REAL;
ALTER TABLE events ADD COLUMN lon REAL;
ALTER TABLE moments ADD COLUMN planb TEXT;
ALTER TABLE moments ADD COLUMN planb_on INT NOT NULL DEFAULT 0;
CREATE TABLE weather (event_id TEXT PRIMARY KEY, lat REAL, lon REAL, fetched_at INT, expires_at INT, last_modified TEXT, json TEXT);
