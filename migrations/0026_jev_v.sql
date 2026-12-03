-- Jev judgment version: 2 = also guessed the moment for photos with a time. Cron re-judges anything below 2
ALTER TABLE photos ADD COLUMN jev_v INT NOT NULL DEFAULT 1;
