-- 0110_terms: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE terms_accepted (user_id TEXT NOT NULL, version TEXT NOT NULL, accepted_at INTEGER NOT NULL, PRIMARY KEY (user_id, version));
