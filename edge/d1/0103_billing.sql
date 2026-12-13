-- 0103_billing: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE billing (user_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, created INTEGER NOT NULL);
