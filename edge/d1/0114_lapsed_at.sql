-- 0114_lapsed_at: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
ALTER TABLE sites ADD COLUMN lapsed_at INTEGER;
UPDATE sites SET lapsed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'lapsed';
