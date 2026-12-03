CREATE TABLE events (
  id TEXT PRIMARY KEY,
  names TEXT, date TEXT, email TEXT,
  admin_code_hash TEXT UNIQUE NOT NULL,
  guest_code TEXT UNIQUE NOT NULL,
  created_at INT NOT NULL,
  paid_at INT, expires_at INT,
  stripe_payment_intent TEXT, refunded_pi TEXT,
  prev_email TEXT, email_changed_at INT,
  bytes_reserved INT NOT NULL DEFAULT 0,
  frozen_at INT, blocked_at INT, exported_at INT,
  delete_requested_at INT, deleting_at INT, deleted_at INT,
  guests_can_view INT NOT NULL DEFAULT 1,
  seating_json TEXT,
  first_photo_at INT
);
CREATE INDEX events_email ON events(email);
CREATE INDEX events_expires ON events(expires_at) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX events_pi ON events(stripe_payment_intent);

CREATE TABLE photos (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL,
  r2_key TEXT NOT NULL, thumb_key TEXT,
  uploader_name TEXT, content_type TEXT NOT NULL, size INT NOT NULL, etag TEXT,
  created_at INT NOT NULL, hidden_at INT, undo_hash TEXT
);
CREATE INDEX photos_event ON photos(event_id, id);

CREATE TABLE pending_uploads (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL, r2_key TEXT NOT NULL, thumb_key TEXT,
  content_type TEXT NOT NULL, size INT NOT NULL, created_at INT NOT NULL, undo_hash TEXT
);
CREATE INDEX pending_created ON pending_uploads(created_at);

CREATE TABLE pending_deletes (r2_key TEXT PRIMARY KEY, not_before INT NOT NULL);
CREATE TABLE recovery_tokens (token_hash TEXT PRIMARY KEY, event_id TEXT NOT NULL, expires_at INT NOT NULL, used_at INT);
CREATE TABLE reminders (event_id TEXT, kind TEXT, sent_at INT, PRIMARY KEY (event_id, kind));
CREATE TABLE reports (id TEXT PRIMARY KEY, photo_id TEXT, event_id TEXT, reason TEXT, email TEXT, created_at INT, preserved INT DEFAULT 0);
CREATE TABLE export_parts (event_id TEXT, part INT, first_id TEXT, last_id TEXT, PRIMARY KEY (event_id, part));
CREATE TABLE rl (key TEXT PRIMARY KEY, window_start INT, count INT);
