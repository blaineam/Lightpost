// The edge database, as steps that are only ever added to, never edited. The Helper runs
// the ones a database has not had yet; `name` is what it remembers. One statement each,
// because Cloudflare's query endpoint takes one at a time.

/** How the Helper remembers which steps a database has had. */
export const MIGRATION_TABLE = 'CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)';
export const MIGRATION_LIST = 'SELECT name FROM _migrations';
export const MIGRATION_DONE = 'INSERT INTO _migrations (name) VALUES (?)';

export const MIGRATIONS = [
  {
    name: '0001_init',
    statements: [
      // Per-visitor-hash request counts for one hour at a time, to slow down abuse.
      'CREATE TABLE rate (key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL)',
      'CREATE TABLE forms (id INTEGER PRIMARY KEY AUTOINCREMENT, form_id TEXT NOT NULL, fields TEXT NOT NULL, at INTEGER NOT NULL, forwarded INTEGER NOT NULL DEFAULT 0)',
      'CREATE INDEX forms_by_form ON forms (form_id, id)',
      'CREATE TABLE subscribers (email TEXT PRIMARY KEY, name TEXT NOT NULL, consent TEXT NOT NULL, consent_at INTEGER NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL)',
      // Who was here in the last hour, for the live count. No address, only a hash that changes daily.
      'CREATE TABLE recent (at INTEGER NOT NULL, visitor TEXT NOT NULL, path TEXT NOT NULL)',
      'CREATE INDEX recent_by_time ON recent (at)',
      // Which visitor hash already counted for a page, referrer or country today.
      'CREATE TABLE seen (day TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY (day, kind, key, visitor))',
      'CREATE TABLE daily (day TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, views INTEGER NOT NULL, visitors INTEGER NOT NULL, PRIMARY KEY (day, kind, key))',
      'CREATE TABLE tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL, updated INTEGER NOT NULL)',
      'CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER NOT NULL, from_owner INTEGER NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL)',
      'CREATE INDEX messages_by_ticket ON messages (ticket, id)',
    ],
  },
];
