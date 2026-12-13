-- 0104_identity: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
ALTER TABLE billing ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
