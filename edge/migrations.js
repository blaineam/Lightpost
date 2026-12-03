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
  {
    name: '0002_booking_events',
    statements: [
      // What the owner set up (opening hours, ticket types, registry items), sent from the editor. kind is booking, rsvp, tickets or registry.
      'CREATE TABLE cfg (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (kind, id))',
      'CREATE TABLE bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, cfg TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL, resource TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, note TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL, at INTEGER NOT NULL)',
      'CREATE INDEX bookings_by_slot ON bookings (cfg, day, time)',
      // One person books a slot once, whichever room they pick.
      "CREATE UNIQUE INDEX bookings_one_each ON bookings (cfg, day, time, email) WHERE status = 'booked'",
      'CREATE TABLE rsvps (id INTEGER PRIMARY KEY AUTOINCREMENT, cfg TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, attending TEXT NOT NULL, guests INTEGER NOT NULL, party TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (cfg, email))',
      'CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, cfg TEXT NOT NULL, type TEXT NOT NULL, quantity INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, code TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL, checked_in INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)',
      'CREATE INDEX orders_by_type ON orders (cfg, type)',
      'CREATE TABLE claims (id INTEGER PRIMARY KEY AUTOINCREMENT, cfg TEXT NOT NULL, item TEXT NOT NULL, quantity INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, at INTEGER NOT NULL)',
      'CREATE INDEX claims_by_item ON claims (cfg, item)',
    ],
  },
];
