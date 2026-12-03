-- Planner and venue plans: an org with member codes, weddings that belong to it, house plans as hidden template weddings
CREATE TABLE orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, email TEXT NOT NULL,
  word TEXT NOT NULL DEFAULT 'Hosted at', color TEXT, logo_key TEXT, white_label INT NOT NULL DEFAULT 0,
  stripe_customer TEXT UNIQUE, stripe_sub TEXT, sub_status TEXT NOT NULL DEFAULT 'trial', past_due_at INT,
  stripe_at INT NOT NULL DEFAULT 0, created_at INT NOT NULL);
CREATE TABLE org_members (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
  role TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, created_at INT NOT NULL, removed_at INT);
CREATE INDEX org_members_org ON org_members(org_id);
CREATE TABLE org_joins (code TEXT PRIMARY KEY, org_id TEXT NOT NULL, made_by TEXT NOT NULL, expires_at INT NOT NULL, used_at INT);
ALTER TABLE events ADD COLUMN org_id TEXT;
ALTER TABLE events ADD COLUMN is_template INT NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN org_album INT NOT NULL DEFAULT 0;
-- first sign-in with the couple's admin code, set only on business weddings (resend is allowed until then)
ALTER TABLE events ADD COLUMN admin_seen_at INT;
CREATE INDEX events_org ON events(org_id);
