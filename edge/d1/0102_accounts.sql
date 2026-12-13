-- 0102_accounts: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE users (user_id TEXT PRIMARY KEY, recovery_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE credentials (cred_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, x TEXT NOT NULL, y TEXT NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX credentials_by_user ON credentials (user_id);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX sessions_by_expiry ON sessions (expires);
CREATE TABLE challenges (challenge TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL DEFAULT '', extra TEXT NOT NULL DEFAULT '', expires INTEGER NOT NULL);
CREATE TABLE site_owners (site_id TEXT PRIMARY KEY, user_id TEXT NOT NULL);
CREATE INDEX site_owners_by_user ON site_owners (user_id);
CREATE TABLE projects (site_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, blob_key TEXT NOT NULL, size INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE rate (key TEXT PRIMARY KEY, window INTEGER NOT NULL, n INTEGER NOT NULL);
