-- MCP tool calls per wedding: a total and the first call, never reset by rotate or disconnect
ALTER TABLE events ADD COLUMN mcp_calls INT NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN mcp_first_at INT;
