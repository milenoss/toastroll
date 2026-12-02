-- Lookups that scanned whole tables: sign-in recovery by email (case-insensitive), the nightly new-photo count and Replay judge
-- queue (by created_at), and "already reported?" on each report.
CREATE INDEX IF NOT EXISTS events_email_nc ON events(email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS events_prev_email_nc ON events(prev_email COLLATE NOCASE) WHERE prev_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS photos_created ON photos(created_at);
CREATE INDEX IF NOT EXISTS reports_photo ON reports(photo_id);
