-- named plans (Mehendi, Reception...) and their playlist. off = days from the wedding date, so a date change moves them for free
CREATE TABLE plan_days (event_id TEXT NOT NULL, off INT NOT NULL, name TEXT, playlist TEXT, PRIMARY KEY (event_id, off));
