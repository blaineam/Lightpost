-- 0112_approvals: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE signup_requests (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, email_hash TEXT NOT NULL UNIQUE, lang TEXT NOT NULL, status TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, decided INTEGER);
CREATE INDEX signup_requests_status ON signup_requests (status, created);
CREATE TABLE signup_blocks (email_hash TEXT PRIMARY KEY, created INTEGER NOT NULL);
