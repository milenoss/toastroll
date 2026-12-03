-- AI assistant connector: the private link's token, hashed like admin codes (it can write), and when it was last used
ALTER TABLE events ADD COLUMN mcp_hash TEXT;
ALTER TABLE events ADD COLUMN mcp_used_at INT;
CREATE UNIQUE INDEX events_mcp_hash ON events (mcp_hash);
