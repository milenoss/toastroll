ALTER TABLE events ADD COLUMN home_cur TEXT;
CREATE TABLE budget_lines (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, supplier_id TEXT, title TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'other', cur TEXT, planned_c INT, actual_c INT, note TEXT);
CREATE INDEX budget_lines_event ON budget_lines(event_id);
CREATE UNIQUE INDEX budget_sup ON budget_lines(supplier_id) WHERE supplier_id IS NOT NULL;
CREATE TABLE payments (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, line_id TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', amount_c INT NOT NULL, due TEXT, paid_at INT);
CREATE INDEX payments_event ON payments(event_id);
CREATE INDEX payments_due ON payments(due) WHERE paid_at IS NULL;
CREATE TABLE receipts (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, line_id TEXT NOT NULL, r2_key TEXT NOT NULL, name TEXT NOT NULL, content_type TEXT NOT NULL, size INT NOT NULL, created_at INT NOT NULL);
CREATE INDEX receipts_event ON receipts(event_id);
CREATE TABLE fx (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, json TEXT NOT NULL);
INSERT INTO budget_lines (id, event_id, supplier_id, title, category)
  SELECT lower(hex(randomblob(13))), event_id, id, name,
    CASE role WHEN 'dj' THEN 'music' WHEN 'band' THEN 'music' WHEN 'photographer' THEN 'photo_video' WHEN 'videographer' THEN 'photo_video'
      WHEN 'caterer' THEN 'catering' WHEN 'florist' THEN 'flowers_decor' WHEN 'venue' THEN 'venue' ELSE 'other' END
  FROM suppliers ORDER BY created_at;
