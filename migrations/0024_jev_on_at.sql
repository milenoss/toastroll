-- When Sort by picture was last turned on: cron only retries photos uploaded after it, since earlier guests were not told
ALTER TABLE events ADD COLUMN jev_on_at INT;
UPDATE events SET jev_on_at = unixepoch() WHERE jev_on = 1;
