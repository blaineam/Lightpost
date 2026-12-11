// Lightpost Hosted: many websites on one edge Worker, each in its own world.
//
// Isolation is by construction, not by remembering a WHERE clause: every site has its own database
// (a Durable Object's SQLite in production, reached through `env.TENANT_DB(siteId)`), its own salt,
// its own admin key and its own origins. A request is matched to exactly one site by its Origin (or,
// with no Origin, by `x-lp-site` / `?site=` plus that site's key), and the Worker then runs with an
// environment built from that site alone. Nothing from the platform's own environment is copied in.
// No match is a refusal, never a fallback to some other site. The single-owner Worker (no
// `env.CONTROL`) is unchanged.
//
// The control database only knows who the sites are: it holds no visitor data.
// The Worker's side of this (findSite, tenantEnv, forEachSite) lives in worker.js, because the
// Worker is deployed as one file with no imports; only the control database's steps are here.

export const CONTROL_MIGRATIONS = [
  {
    name: '0100_sites',
    statements: [
      // status: active, suspended (taken down, data kept) or closed. salt and admin_key_hash are per site.
      "CREATE TABLE sites (site_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, salt TEXT NOT NULL, admin_key_hash TEXT NOT NULL, settings TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL)",
      // Each origin belongs to exactly one site. kind: site (visitors' pages) or admin (the editor).
      'CREATE TABLE site_origins (origin TEXT PRIMARY KEY, site_id TEXT NOT NULL, kind TEXT NOT NULL)',
      'CREATE INDEX site_origins_by_site ON site_origins (site_id)',
    ],
  },
  {
    // Which website address shows which site, and which published copy (rev) is live there. A host belongs to one site.
    name: '0101_domains',
    statements: [
      'CREATE TABLE domains (host TEXT PRIMARY KEY, site_id TEXT NOT NULL, rev TEXT NOT NULL DEFAULT \'\', updated INTEGER NOT NULL)',
      'CREATE INDEX domains_by_site ON domains (site_id)',
    ],
  },
];
