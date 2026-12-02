-- One-step backup of the seating plan before an AI-connector change.
ALTER TABLE events ADD COLUMN seating_prev TEXT;
