-- One QR guest page: what to wear, stay, RSVP and fund links, published or not, and which plan items guests see (default hidden)
ALTER TABLE events ADD COLUMN hub_json TEXT;
ALTER TABLE events ADD COLUMN hub_published_at INT;
ALTER TABLE moments ADD COLUMN guest INT NOT NULL DEFAULT 0;
