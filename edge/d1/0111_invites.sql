-- 0111_invites: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE invites (invite_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created INTEGER NOT NULL, used_by TEXT, used_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE invite_grants (user_id TEXT PRIMARY KEY, invite_id TEXT, created INTEGER NOT NULL);
INSERT INTO invite_grants (user_id, invite_id, created) SELECT user_id, NULL, created FROM users;
