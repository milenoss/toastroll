-- A rotated refresh token remembers the pair it was exchanged for (hashes only), so a retry after a lost response can replace that pair.
ALTER TABLE oauth_tokens ADD COLUMN child TEXT;
