-- 0113_takedown_status: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
UPDATE sites SET status = 'suspended' WHERE status IN ('active', 'lapsed') AND site_id IN (SELECT site_id FROM takedowns WHERE path = '' AND restored IS NULL);
