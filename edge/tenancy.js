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
  {
    // Accounts: passkeys only, no passwords. A user may own sites; a site's project is stored per site.
    name: '0102_accounts',
    statements: [
      'CREATE TABLE users (user_id TEXT PRIMARY KEY, recovery_hash TEXT NOT NULL, created INTEGER NOT NULL)',
      'CREATE TABLE credentials (cred_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, x TEXT NOT NULL, y TEXT NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL)',
      'CREATE INDEX credentials_by_user ON credentials (user_id)',
      'CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL)',
      'CREATE INDEX sessions_by_expiry ON sessions (expires)',
      // One use each; kind is register or login; extra is new or add for registrations.
      'CREATE TABLE challenges (challenge TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL DEFAULT \'\', extra TEXT NOT NULL DEFAULT \'\', expires INTEGER NOT NULL)',
      'CREATE TABLE site_owners (site_id TEXT PRIMARY KEY, user_id TEXT NOT NULL)',
      'CREATE INDEX site_owners_by_user ON site_owners (user_id)',
      'CREATE TABLE projects (site_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, blob_key TEXT NOT NULL, size INTEGER NOT NULL, updated INTEGER NOT NULL)',
      // Request counts per minute under a salted hash of the caller: no address is kept, and old windows are pruned.
      'CREATE TABLE rate (key TEXT PRIMARY KEY, window INTEGER NOT NULL, n INTEGER NOT NULL)',
    ],
  },
  {
    // Billing is the shared Licensing service's job (Stripe Managed Payments lives there). Here we only
    // remember which Licensing account is this user's; no card, plan or price is stored.
    name: '0103_billing',
    statements: [
      'CREATE TABLE billing (user_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, created INTEGER NOT NULL)',
    ],
  },
  {
    // Identity verification is Stripe Identity through the Licensing service; once verified it is final,
    // so the outcome is remembered here (the document itself never reaches us).
    name: '0104_identity',
    statements: ['ALTER TABLE billing ADD COLUMN verified INTEGER NOT NULL DEFAULT 0'],
  },
  {
    // Fair-use limits: what each site stores (so the oldest copies can be tidied) and how much it serves a month.
    // Only byte counts are kept, never who asked.
    name: '0105_quota',
    statements: [
      'CREATE TABLE site_files (site_id TEXT NOT NULL, rev TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (site_id, rev, path))',
      'CREATE TABLE traffic (site_id TEXT NOT NULL, month TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (site_id, month))',
    ],
  },
  {
    // A customer's own domain: a claim is pending until a DNS record only the domain's owner can add is seen.
    name: '0106_domain_claims',
    statements: [
      'CREATE TABLE domain_claims (host TEXT NOT NULL, site_id TEXT NOT NULL, token TEXT NOT NULL, created INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, cf_id TEXT, PRIMARY KEY (host, site_id))',
      'CREATE INDEX domain_claims_by_site ON domain_claims (site_id)',
    ],
  },
  {
    // The daily recheck of verified domains: when each was last looked at and how many looks in a row missed the proof.
    name: '0107_domain_recheck',
    statements: [
      'ALTER TABLE domain_claims ADD COLUMN checked INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE domain_claims ADD COLUMN misses INTEGER NOT NULL DEFAULT 0',
    ],
  },
  {
    // Reports from the public, takedowns the operator applies, and an append-only record of what was done and by whom.
    name: '0108_moderation',
    statements: [
      'CREATE TABLE reports (report_id TEXT PRIMARY KEY, site_id TEXT, host TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, details TEXT NOT NULL, contact TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT \'open\')',
      'CREATE INDEX reports_open ON reports (status, created)',
      'CREATE TABLE takedowns (takedown_id TEXT PRIMARY KEY, site_id TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, report_id TEXT, note TEXT NOT NULL, created INTEGER NOT NULL, restored INTEGER, counter TEXT, counter_at INTEGER)',
      'CREATE INDEX takedowns_by_site ON takedowns (site_id, restored)',
      'CREATE TABLE audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, site_id TEXT NOT NULL, detail TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL)',
    ],
  },
  {
    // An optional, confirmed address for notices (takedowns, domain problems), and the queue of notices to send.
    name: '0109_notices',
    statements: [
      'CREATE TABLE notice_contacts (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, lang TEXT NOT NULL, token_hash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)',
      'CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL DEFAULT \'pending\')',
      'CREATE INDEX outbox_pending ON outbox (state, created)',
    ],
  },
  {
    // Which version of the terms each account accepted, and when (recorded when they confirm before paying).
    name: '0110_terms',
    statements: ['CREATE TABLE terms_accepted (user_id TEXT NOT NULL, version TEXT NOT NULL, accepted_at INTEGER NOT NULL, PRIMARY KEY (user_id, version))'],
  },
  {
    // Invite-only sign-up: owner-issued codes (only a hash is kept), and which accounts may pay and create sites. Every
    // account that exists when this step runs is allowed, so turning invites on never locks out an account already made.
    name: '0111_invites',
    statements: [
      'CREATE TABLE invites (invite_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created INTEGER NOT NULL, used_by TEXT, used_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0)',
      'CREATE TABLE invite_grants (user_id TEXT PRIMARY KEY, invite_id TEXT, created INTEGER NOT NULL)',
      'INSERT INTO invite_grants (user_id, invite_id, created) SELECT user_id, NULL, created FROM users',
    ],
  },
  {
    // Approval-only sign-up: an account exists at once but is usable only once the owner approves it. The email is kept so the
    // owner can decide and the person can be told; a rejected address is blocked from asking again.
    name: '0112_approvals',
    statements: [
      'CREATE TABLE signup_requests (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, email_hash TEXT NOT NULL UNIQUE, lang TEXT NOT NULL, status TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, decided INTEGER)',
      'CREATE INDEX signup_requests_status ON signup_requests (status, created)',
      'CREATE TABLE signup_blocks (email_hash TEXT PRIMARY KEY, created INTEGER NOT NULL)',
    ],
  },
  {
    // A site with a whole-site takedown in force is suspended, whatever its plan was doing when the takedown was made.
    name: '0113_takedown_status',
    statements: ["UPDATE sites SET status = 'suspended' WHERE status IN ('active', 'lapsed') AND site_id IN (SELECT site_id FROM takedowns WHERE path = '' AND restored IS NULL)"],
  },
  {
    // When a site's plan ended: it stays online, read-only, for 30 days from then. Sites already lapsed start counting today.
    name: '0114_lapsed_at',
    statements: [
      'ALTER TABLE sites ADD COLUMN lapsed_at INTEGER',
      "UPDATE sites SET lapsed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'lapsed'",
    ],
  },
  {
    // An address waits here until the person confirms it with the link sent to it; only then does it become a request. Requests from
    // before this step stay as they are, marked as not confirmed.
    name: '0115_signup_confirm',
    statements: [
      'CREATE TABLE signup_confirmations (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, lang TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)',
      'ALTER TABLE signup_requests ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0',
    ],
  },
];
