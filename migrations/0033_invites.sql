-- RSVP invitations (docs/rsvp.md). token is stored as is, like supplier tokens, so the couple can copy the link again.
CREATE TABLE invites (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL, token TEXT UNIQUE NOT NULL,
  names_json TEXT NOT NULL, plus_allowed INT NOT NULL DEFAULT 0, email TEXT,
  sent_at INT, sent_via TEXT, opened_at INT, replied_at INT, reopened_at INT,
  reply_json TEXT, rev INT NOT NULL DEFAULT 0, seat_json TEXT,
  reminders INT NOT NULL DEFAULT 0, last_reminded_at INT, emailed_at INT, email_status TEXT,
  created_at INT NOT NULL
);
CREATE INDEX invites_event ON invites(event_id);
-- a guest's "stop emails" covers that address in every party of the wedding
CREATE TABLE invite_optouts (event_id TEXT NOT NULL, email_hash TEXT NOT NULL, PRIMARY KEY (event_id, email_hash));
ALTER TABLE events ADD COLUMN invite_json TEXT;
ALTER TABLE events ADD COLUMN email_verified_at INT;
ALTER TABLE events ADD COLUMN invite_paused_at INT;
