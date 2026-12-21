-- upload-url adds up a wedding's unconfirmed uploads on every request
CREATE INDEX IF NOT EXISTS pending_event ON pending_uploads(event_id, created_at);
