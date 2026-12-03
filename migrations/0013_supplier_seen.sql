-- real supplier visits (never the couple's preview): first open and latest poll
ALTER TABLE suppliers ADD COLUMN opened_at INT;
ALTER TABLE suppliers ADD COLUMN seen_at INT;
