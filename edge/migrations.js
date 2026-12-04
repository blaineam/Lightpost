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
  {
    // Members areas and customer accounts: people who sign in to a site, what they may open, what they bought.
    // Named 0020 so other features' steps can be added beside it; the Helper runs whichever a database lacks.
    name: '0020_members',
    statements: [
      "CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, pw_salt TEXT NOT NULL DEFAULT '', pw_hash TEXT NOT NULL DEFAULT '', profile TEXT NOT NULL DEFAULT '{}', joined INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT '')",
      // What a member holds: a tier (ordered levels), a group or a product. `until` 0 means no end; `source` says who gave it.
      "CREATE TABLE member_access (member_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, until INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'manual', ref TEXT NOT NULL DEFAULT '', PRIMARY KEY (member_id, kind, name, source))",
      // One open sign-in link and code per member, stored only as hashes.
      'CREATE TABLE member_logins (member_id INTEGER PRIMARY KEY, link_hash TEXT NOT NULL, code_hash TEXT NOT NULL, kind TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, extra TEXT NOT NULL DEFAULT \'\')',
      'CREATE INDEX member_logins_by_link ON member_logins (link_hash)',
      'CREATE TABLE member_sessions (hash TEXT PRIMARY KEY, member_id INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)',
      'CREATE INDEX member_sessions_by_member ON member_sessions (member_id)',
      'CREATE TABLE member_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
      // Locked pages, sections and files. The words and bytes live only here and are served only to people who may see them.
      "CREATE TABLE member_content (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, rule TEXT NOT NULL, type TEXT NOT NULL DEFAULT '', html TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '', chunks INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL)",
      'CREATE TABLE member_chunks (id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, n))',
      // Who opened what and when. No address and no browser string.
      'CREATE TABLE member_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, member_id INTEGER NOT NULL, what TEXT NOT NULL, target TEXT NOT NULL)',
      'CREATE INDEX member_log_by_member ON member_log (member_id, id)',
      "CREATE TABLE member_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL, provider TEXT NOT NULL, ref TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, product TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (provider, ref))",
      'CREATE INDEX member_orders_by_member ON member_orders (member_id, id)',
      "CREATE TABLE member_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL, provider TEXT NOT NULL, ext TEXT NOT NULL, customer TEXT NOT NULL DEFAULT '', plan TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, renews INTEGER NOT NULL DEFAULT 0, cancel_at_end INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, UNIQUE (provider, ext))",
      'CREATE INDEX member_subs_by_member ON member_subs (member_id)',
    ],
  },
  {
    name: '0021_play',
    statements: [
      // What visitors answered in a poll, quiz, survey or game. `voter` is a hash, never the visitor's own note.
      "CREATE TABLE play_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, play_id TEXT NOT NULL, kind TEXT NOT NULL, voter TEXT NOT NULL, answers TEXT NOT NULL, score INTEGER, max INTEGER, result TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL)",
      'CREATE INDEX play_by_play ON play_entries (play_id, id)',
      // One vote each in a poll.
      "CREATE UNIQUE INDEX play_one_vote ON play_entries (play_id, voter) WHERE kind = 'poll'",
      // A poll's running totals, so live results are one small read.
      'CREATE TABLE play_tally (play_id TEXT NOT NULL, choice TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (play_id, choice))',
    ],
  },
  {
    // Subscriber publications: a private feed per member (kept only as a hash) and the details a feed needs about a locked post.
    name: '0022_member_feed',
    statements: [
      "ALTER TABLE members ADD COLUMN feed_hash TEXT NOT NULL DEFAULT ''",
      'CREATE INDEX members_by_feed ON members (feed_hash)',
      "ALTER TABLE member_content ADD COLUMN meta TEXT NOT NULL DEFAULT ''",
    ],
  },
  {
    // Gift codes: single-use vouchers that open a membership for a while. Only a hash of each code is kept.
    name: '0023_member_gifts',
    statements: [
      "CREATE TABLE member_gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, code_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT NOT NULL, days INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, expires INTEGER NOT NULL DEFAULT 0, redeemed_by INTEGER NOT NULL DEFAULT 0, redeemed_at INTEGER NOT NULL DEFAULT 0)",
    ],
  },
  {
    // Booking follow-ups: the language a guest used (for email), a reminder sent once, and a waiting list for full times, sold-out tickets and full events.
    name: '0024_booking_followups',
    statements: [
      "ALTER TABLE bookings ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'",
      'ALTER TABLE bookings ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0',
      "ALTER TABLE rsvps ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'",
      'ALTER TABLE rsvps ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0',
      "ALTER TABLE orders ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'",
      'ALTER TABLE orders ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0',
      // kind is booking, rsvp or tickets; item is the day and time, nothing, or the ticket type. One place in line per email.
      "CREATE TABLE waitlist (id INTEGER PRIMARY KEY AUTOINCREMENT, cfg TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, quantity INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'en', at INTEGER NOT NULL, notified INTEGER NOT NULL DEFAULT 0)",
      'CREATE UNIQUE INDEX waitlist_one_each ON waitlist (cfg, kind, item, email)',
    ],
  },
  {
    // A personal link for each RSVP, so a guest can look at their answer and change it. Only a hash is kept.
    name: '0025_rsvp_links',
    statements: [
      "ALTER TABLE rsvps ADD COLUMN token_hash TEXT NOT NULL DEFAULT ''",
      'CREATE INDEX rsvps_by_token ON rsvps (cfg, token_hash)',
    ],
  },
  {
    // Course progress: which lessons (locked posts) a member has marked done.
    name: '0026_member_progress',
    statements: [
      'CREATE TABLE member_progress (member_id INTEGER NOT NULL, content_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (member_id, content_id))',
    ],
  },
  {
    // Which end date of a fixed-term access has been reminded about, so the daily reminder says it once.
    name: '0027_member_access_reminded',
    statements: ["ALTER TABLE member_access ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0"],
  },
  {
    // A seat or table the owner gives each RSVP, shown to the guest on their personal link.
    name: '0028_rsvp_seats',
    statements: ["ALTER TABLE rsvps ADD COLUMN seat TEXT NOT NULL DEFAULT ''"],
  },
  {
    // Members-only comments on a page or a post: who said what, and whether the owner has let it show.
    name: '0029_member_comments',
    statements: [
      "CREATE TABLE member_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT NOT NULL, member_id INTEGER NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'visible')",
      'CREATE INDEX member_comments_by_thread ON member_comments (thread, status, id)',
      'CREATE INDEX member_comments_by_member ON member_comments (member_id)',
    ],
  },
];
