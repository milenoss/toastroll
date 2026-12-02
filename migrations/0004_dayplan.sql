-- wedding day planner: plan tier, per-event settings, moments, suppliers, tasks, waitlist
ALTER TABLE events ADD COLUMN plan TEXT;
ALTER TABLE events ADD COLUMN upgrade_pi TEXT;
ALTER TABLE events ADD COLUMN venue TEXT;
ALTER TABLE events ADD COLUMN tz TEXT;
ALTER TABLE events ADD COLUMN lang TEXT NOT NULL DEFAULT 'en';
ALTER TABLE events ADD COLUMN coord_name TEXT;
ALTER TABLE events ADD COLUMN coord_phone TEXT;
ALTER TABLE events ADD COLUMN who TEXT;
ALTER TABLE events ADD COLUMN undo_json TEXT;
UPDATE events SET plan = 'photos' WHERE paid_at IS NOT NULL;

-- start_min and planned_min are minutes after midnight of day and may exceed 1439
CREATE TABLE moments (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL, day TEXT NOT NULL,
  start_min INT NOT NULL, planned_min INT NOT NULL, len_min INT NOT NULL,
  title TEXT NOT NULL, place TEXT, outdoor INT NOT NULL DEFAULT 0, fixed INT NOT NULL DEFAULT 0
);
CREATE INDEX moments_event ON moments(event_id, day, start_min);

-- token is stored as is, like guest_code, so the planner can copy the link again
CREATE TABLE suppliers (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, lang TEXT NOT NULL,
  email TEXT, phone TEXT, token TEXT UNIQUE NOT NULL, shared_at INT, created_at INT NOT NULL
);
CREATE INDEX suppliers_event ON suppliers(event_id);

CREATE TABLE tasks (
  moment_id TEXT NOT NULL, supplier_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (moment_id, supplier_id)
);

CREATE TABLE waitlist (email TEXT PRIMARY KEY, kind TEXT, created_at INT NOT NULL);
