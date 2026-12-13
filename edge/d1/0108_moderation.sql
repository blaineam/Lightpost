-- 0108_moderation: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE reports (report_id TEXT PRIMARY KEY, site_id TEXT, host TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, details TEXT NOT NULL, contact TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open');
CREATE INDEX reports_open ON reports (status, created);
CREATE TABLE takedowns (takedown_id TEXT PRIMARY KEY, site_id TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, report_id TEXT, note TEXT NOT NULL, created INTEGER NOT NULL, restored INTEGER, counter TEXT, counter_at INTEGER);
CREATE INDEX takedowns_by_site ON takedowns (site_id, restored);
CREATE TABLE audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, site_id TEXT NOT NULL, detail TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL);
