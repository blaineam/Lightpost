-- 0107_domain_recheck: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
ALTER TABLE domain_claims ADD COLUMN checked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE domain_claims ADD COLUMN misses INTEGER NOT NULL DEFAULT 0;
