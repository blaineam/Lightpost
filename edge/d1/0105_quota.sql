-- 0105_quota: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE site_files (site_id TEXT NOT NULL, rev TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (site_id, rev, path));
CREATE TABLE traffic (site_id TEXT NOT NULL, month TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (site_id, month));
