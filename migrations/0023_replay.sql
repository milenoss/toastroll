-- Replay: photos sorted under the moment they were taken in
ALTER TABLE photos ADD COLUMN taken_at INT;
ALTER TABLE photos ADD COLUMN taken_src TEXT;
ALTER TABLE photos ADD COLUMN moment_id TEXT;
ALTER TABLE photos ADD COLUMN jev_junk REAL;
ALTER TABLE photos ADD COLUMN jev_moment TEXT;
ALTER TABLE pending_uploads ADD COLUMN taken_json TEXT;
ALTER TABLE events ADD COLUMN jev_on INT NOT NULL DEFAULT 0;
