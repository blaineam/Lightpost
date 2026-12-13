-- 0106_domain_claims: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.
CREATE TABLE domain_claims (host TEXT NOT NULL, site_id TEXT NOT NULL, token TEXT NOT NULL, created INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, cf_id TEXT, PRIMARY KEY (host, site_id));
CREATE INDEX domain_claims_by_site ON domain_claims (site_id);
