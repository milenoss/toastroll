-- house rules pinned to the top of chosen suppliers' pages. roles = comma list of role keys, or * for everyone
CREATE TABLE rules (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, text TEXT NOT NULL, roles TEXT NOT NULL);
CREATE INDEX rules_event ON rules(event_id);
