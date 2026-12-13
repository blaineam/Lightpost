-- 0100_sites: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE sites (site_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, salt TEXT NOT NULL, admin_key_hash TEXT NOT NULL, settings TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
CREATE TABLE site_origins (origin TEXT PRIMARY KEY, site_id TEXT NOT NULL, kind TEXT NOT NULL);
CREATE INDEX site_origins_by_site ON site_origins (site_id);
