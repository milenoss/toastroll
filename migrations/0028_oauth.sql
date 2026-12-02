-- OAuth sign-in for the AI connector. Every secret is stored only as hmacHex(PEPPER, 'oauth:' + value).
CREATE TABLE oauth_clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, secret_hash TEXT NOT NULL,
  redirect_uris TEXT NOT NULL, created_at INT NOT NULL, disabled_at INT);
CREATE TABLE oauth_grants (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, client_id TEXT NOT NULL, scope TEXT NOT NULL,
  created_at INT NOT NULL, last_used_at INT, expires_at INT NOT NULL, revoked_at INT);
CREATE TABLE oauth_tokens (hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, kind TEXT NOT NULL,
  expires_at INT NOT NULL, used_at INT, extra TEXT, client_id TEXT, rotated_at INT);
CREATE INDEX oauth_grants_event ON oauth_grants(event_id);
CREATE INDEX oauth_tokens_grant ON oauth_tokens(grant_id);
CREATE TABLE confirms (hash TEXT PRIMARY KEY, event_id TEXT NOT NULL, tool TEXT NOT NULL, args_hash TEXT NOT NULL,
  fp TEXT NOT NULL, expires_at INT NOT NULL, used_at INT);
CREATE INDEX confirms_event ON confirms(event_id);
CREATE INDEX oauth_grants_client ON oauth_grants(client_id);
