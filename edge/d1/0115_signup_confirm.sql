-- 0115_signup_confirm: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE signup_confirmations (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, lang TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
ALTER TABLE signup_requests ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0;
