-- 0109_notices: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE notice_contacts (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, lang TEXT NOT NULL, token_hash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pending');
CREATE INDEX outbox_pending ON outbox (state, created);
