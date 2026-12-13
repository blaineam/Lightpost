-- 0101_domains: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE domains (host TEXT PRIMARY KEY, site_id TEXT NOT NULL, rev TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL);
CREATE INDEX domains_by_site ON domains (site_id);
