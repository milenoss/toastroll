-- live slideshow on a venue screen: a private link, and when a screen last polled it
ALTER TABLE events ADD COLUMN show_token TEXT;
ALTER TABLE events ADD COLUMN show_seen_at INT;
CREATE UNIQUE INDEX events_show_token ON events (show_token);
