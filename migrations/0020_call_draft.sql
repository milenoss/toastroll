-- AI draft of call times: one per wedding, applied or dismissed by the couple
ALTER TABLE events ADD COLUMN call_draft_json TEXT;
ALTER TABLE events ADD COLUMN call_draft_at INT;
