// Lightpost edge: the one small Cloudflare Worker behind a Lightpost website. It takes form
// posts, newsletter sign-ups, visit pings and help-desk tickets, because a static website
// cannot. It runs in the owner's own Cloudflare account with the owner's own D1 database;
// nothing here talks to any server of Lightpost's. See docs/edge-api.md for the contract.
//
// One plain ES module, no dependencies. It also runs in Node with a fake D1 and fetch.
//
// Privacy: no address is stored and nothing is logged. Visitors are only ever a hash of
// address and browser salted with a secret and the day, so it cannot be matched across
// days or reversed.
//
// Bindings: DB (D1), ADMIN_KEY_HASH (sha-256 hex of the admin key), SALT (secret),
// SITE_ORIGINS (comma separated, the websites allowed to call), ADMIN_ORIGINS (more places
// the editor runs, optional), WEBHOOK_URL (optional), NEWSLETTER_PROVIDER / NEWSLETTER_TARGET
// / NEWSLETTER_KEY (optional), RETENTION_DAYS (optional: forms, closed help requests, quiz and survey
// answers and the members' activity log older than this many days are deleted once a day; sign-ups, poll votes and
// accounts are never deleted this way).


export const VERSION = 1;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Requests allowed per visitor hash per hour, by what they do. */
export const LIMITS = { form: 10, newsletter: 5, visit: 600, ticket: 5, reply: 30, read: 120, book: 5, rsvp: 10, order: 5, gift: 20, wait: 5, notify: 10, play: 30, playRead: 300 };
/** Largest request bodies, in characters. */
export const MAX = { form: 20_000, newsletter: 2_000, visit: 2_000, ticket: 20_000, reply: 10_000, admin: 20_000, book: 4_000, rsvp: 10_000, order: 2_000, gift: 3_000, wait: 2_000, play: 10_000 };

// Every statement the Worker runs, in one place (a fake database in the tests is keyed on these).
export const SQL = {
  RATE_PRUNE: 'DELETE FROM rate WHERE window < ?',
  RATE_HIT: 'INSERT INTO rate (key, window, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window',
  RATE_GET: 'SELECT count FROM rate WHERE key = ?',
  FORM_ADD: 'INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)',
  FORM_FORWARDED: 'UPDATE forms SET forwarded = 1 WHERE id = ?',
  FORM_LIST: "SELECT id, form_id, fields, at, forwarded FROM forms WHERE (? = '' OR form_id = ?) ORDER BY id DESC LIMIT ?",
  CHECK_MIGRATIONS: 'SELECT name FROM _migrations ORDER BY name',
  CHECK_TABLES: "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('forms', 'subscribers', 'tickets', 'daily')",
  PERSON_FORMS: "SELECT id, form_id, fields, at FROM forms WHERE fields LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 500",
  PERSON_FORMS_DELETE: "DELETE FROM forms WHERE fields LIKE ? ESCAPE '\\'",
  PERSON_SUBS: 'SELECT email, name, consent, consent_at, source, status FROM subscribers WHERE email = ?',
  PERSON_TICKETS: 'SELECT id, name, subject, status, at, updated FROM tickets WHERE email = ? ORDER BY id',
  PERSON_MESSAGES: 'SELECT m.ticket, m.from_owner, m.body, m.at FROM messages m JOIN tickets t ON t.id = m.ticket WHERE t.email = ? ORDER BY m.id',
  PERSON_MESSAGES_DELETE: 'DELETE FROM messages WHERE ticket IN (SELECT id FROM tickets WHERE email = ?)',
  PERSON_TICKETS_DELETE: 'DELETE FROM tickets WHERE email = ?',
  PERSON_BOOKINGS: 'SELECT cfg, day, time, resource, name, phone, note, status, at FROM bookings WHERE email = ? ORDER BY id',
  PERSON_BOOKINGS_DELETE: 'DELETE FROM bookings WHERE email = ?',
  PERSON_RSVPS: 'SELECT cfg, name, attending, guests, party, note, at FROM rsvps WHERE email = ? ORDER BY id',
  PERSON_RSVPS_DELETE: 'DELETE FROM rsvps WHERE email = ?',
  PERSON_ORDERS: 'SELECT cfg, type, quantity, name, status, checked_in, at FROM orders WHERE email = ? ORDER BY id',
  PERSON_ORDERS_DELETE: 'DELETE FROM orders WHERE email = ?',
  PERSON_CLAIMS: 'SELECT cfg, item, quantity, kind, name, note, at FROM claims WHERE email = ? ORDER BY id',
  PERSON_CLAIMS_DELETE: 'DELETE FROM claims WHERE email = ?',
  PERSON_MEMBERS: 'SELECT id, name, status, profile, joined, source FROM members WHERE email = ?',
  PERSON_COMMENTS: 'SELECT c.thread, c.body, c.at, c.status FROM member_comments c JOIN members m ON m.id = c.member_id WHERE m.email = ? ORDER BY c.id',
  PLAY_EXPIRE: "DELETE FROM play_entries WHERE kind != 'poll' AND at < ?",
  MEMBER_LOG_EXPIRE: 'DELETE FROM member_log WHERE at < ?',
  SESSIONS_EXPIRE: 'DELETE FROM member_sessions WHERE expires < ?',
  LOGINS_EXPIRE: 'DELETE FROM member_logins WHERE expires < ?',
  FORM_EXPIRE: 'DELETE FROM forms WHERE at < ?',
  MESSAGES_EXPIRE: "DELETE FROM messages WHERE ticket IN (SELECT id FROM tickets WHERE status = 'closed' AND updated < ?)",
  TICKETS_EXPIRE: "DELETE FROM tickets WHERE status = 'closed' AND updated < ?",
  FORM_DELETE: 'DELETE FROM forms WHERE id = ?',
  SUB_ADD: "INSERT OR IGNORE INTO subscribers (email, name, consent, consent_at, source, status) VALUES (?, ?, ?, ?, ?, 'pending')",
  SUB_GET: 'SELECT status FROM subscribers WHERE email = ?',
  SUB_STATUS: 'UPDATE subscribers SET status = ? WHERE email = ?',
  SUB_LIST: 'SELECT email, name, consent, consent_at, source, status FROM subscribers ORDER BY consent_at DESC LIMIT ?',
  SUB_DELETE: 'DELETE FROM subscribers WHERE email = ?',
  SEEN_ADD: 'INSERT OR IGNORE INTO seen (day, kind, key, visitor) VALUES (?, ?, ?, ?)',
  SEEN_PRUNE: 'DELETE FROM seen WHERE day < ?',
  DAILY_HIT: 'INSERT INTO daily (day, kind, key, views, visitors) VALUES (?, ?, ?, 1, ?) ON CONFLICT(day, kind, key) DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors',
  DAILY_SINCE: 'SELECT day, kind, key, views, visitors FROM daily WHERE day >= ?',
  RECENT_ADD: 'INSERT INTO recent (at, visitor, path) VALUES (?, ?, ?)',
  RECENT_PRUNE: 'DELETE FROM recent WHERE at < ?',
  LIVE_COUNT: 'SELECT COUNT(DISTINCT visitor) AS n FROM recent WHERE at >= ?',
  TICKET_ADD: "INSERT INTO tickets (token_hash, email, name, subject, status, at, updated) VALUES (?, ?, ?, ?, 'open', ?, ?)",
  MESSAGE_ADD: 'INSERT INTO messages (ticket, from_owner, body, at) VALUES (?, ?, ?, ?)',
  TICKET_BY_TOKEN: 'SELECT id, subject, status, at FROM tickets WHERE token_hash = ?',
  TICKET_BY_ID: 'SELECT id, email, name, subject, status, at, updated FROM tickets WHERE id = ?',
  TICKET_MESSAGES: 'SELECT from_owner, body, at FROM messages WHERE ticket = ? ORDER BY id',
  TICKET_LIST: "SELECT t.id, t.email, t.name, t.subject, t.status, t.at, t.updated, (SELECT COUNT(*) FROM messages m WHERE m.ticket = t.id) AS messages, (SELECT m.from_owner FROM messages m WHERE m.ticket = t.id ORDER BY m.id DESC LIMIT 1) AS last_owner FROM tickets t WHERE (? = 'all' OR t.status = ?) ORDER BY t.updated DESC LIMIT ?",
  TICKET_STATUS: 'UPDATE tickets SET status = ?, updated = ? WHERE id = ?',
  // Polls, quizzes, surveys and games. A poll's one-vote-each rule is a unique index, so `OR IGNORE` is the check.
  PLAY_ADD: 'INSERT OR IGNORE INTO play_entries (play_id, kind, voter, answers, score, max, result, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  PLAY_TALLY: 'INSERT INTO play_tally (play_id, choice, n) VALUES (?, ?, 1) ON CONFLICT(play_id, choice) DO UPDATE SET n = n + 1',
  PLAY_TALLY_DOWN: 'UPDATE play_tally SET n = MAX(n - 1, 0) WHERE play_id = ? AND choice = ?',
  PLAY_TALLY_GET: 'SELECT choice, n FROM play_tally WHERE play_id = ?',
  PLAY_TALLY_CLEAR: 'DELETE FROM play_tally WHERE play_id = ?',
  PLAY_TOTAL: "SELECT COUNT(*) AS n FROM play_entries WHERE play_id = ? AND kind = 'poll'",
  PLAY_LIST: 'SELECT id, kind, answers, score, max, result, at FROM play_entries WHERE play_id = ? ORDER BY id DESC LIMIT ?',
  PLAY_TOP: "SELECT json_extract(answers, '$.nick') AS nick, score, max FROM play_entries WHERE play_id = ? AND kind = 'quiz' AND score IS NOT NULL AND json_extract(answers, '$.nick') IS NOT NULL AND json_extract(answers, '$.nick') != '' ORDER BY score DESC, id ASC LIMIT 10",
  PLAY_BOARD_CLEAR: "UPDATE play_entries SET answers = json_remove(answers, '$.nick') WHERE play_id = ? AND kind = 'quiz' AND json_extract(answers, '$.nick') IS NOT NULL",
  PLAY_NICK_CLEAR: "UPDATE play_entries SET answers = json_remove(answers, '$.nick') WHERE id = ? AND play_id = ?",
  PLAY_COUNT: 'SELECT COUNT(*) AS n FROM play_entries WHERE play_id = ?',
  PLAY_SUMMARY: 'SELECT play_id, kind, COUNT(*) AS total, MAX(at) AS last FROM play_entries GROUP BY play_id, kind ORDER BY last DESC LIMIT 200',
  PLAY_GET: 'SELECT id, kind, answers FROM play_entries WHERE id = ? AND play_id = ?',
  PLAY_DELETE: 'DELETE FROM play_entries WHERE id = ? AND play_id = ?',
  PLAY_CLEAR: 'DELETE FROM play_entries WHERE play_id = ?',
};

class HttpError extends Error {
  constructor(status, code, headers = {}, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
    this.extra = extra;
  }
}
const fail = (status, code, headers, extra) => { throw new HttpError(status, code, headers, extra); };

// ---- small helpers --------------------------------------------------------------------

const encoder = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
export const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const list = (value) => String(value ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
const isHttps = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };
const clean = (text) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

/** A trimmed string of 1..max characters (0 when `optional`), or a 400. */
function str(value, max, { optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return '';
    fail(400, 'bad_request');
  }
  if (typeof value !== 'string') fail(400, 'bad_request');
  const text = clean(value).trim();
  if (!text && !optional) fail(400, 'bad_request');
  if (text.length > max) fail(400, 'bad_request');
  return text;
}

const email = (value) => {
  const text = str(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) fail(400, 'bad_request');
  return text;
};

/** The body as text, stopping as soon as it is clearly too long instead of reading all of it. */
async function readText(request, max) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    // A character takes at most four bytes, so more than this cannot fit.
    if (bytes > max * 4) { await reader.cancel(); fail(413, 'too_large'); }
    text += decoder.decode(value, { stream: true });
    if (text.length > max) { await reader.cancel(); fail(413, 'too_large'); }
  }
  return text + decoder.decode();
}

async function readBody(request, max, { form = false } = {}) {
  if (Number(request.headers.get('content-length') ?? 0) > max) fail(413, 'too_large');
  const text = await readText(request, max);
  if (text.length > max) fail(413, 'too_large');
  if (form && (request.headers.get('content-type') ?? '').startsWith('application/x-www-form-urlencoded')) {
    const fields = Object.fromEntries(new URLSearchParams(text));
    const { _hp, ...rest } = fields;
    return { fields: rest, _hp };
  }
  let data;
  try { data = JSON.parse(text); } catch { fail(400, 'bad_request'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'bad_request');
  return data;
}

// ---- database -------------------------------------------------------------------------

const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();
const one = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
const rows = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;
const batch = (env, statements) => env.DB.batch(statements.map(([sql, ...args]) => env.DB.prepare(sql).bind(...args)));

/** The visitor as a hash that changes every day and cannot be turned back into an address. */
const visitorHash = async (request, env, now, extra = '') => sha256(`${env.SALT}|${dayOf(now)}|${request.headers.get('cf-connecting-ip') ?? ''}|${extra}`).then((h) => h.slice(0, 32));

async function limit(request, env, now, scope) {
  const key = `${scope}:${await visitorHash(request, env, now)}`;
  const window = Math.floor(now / HOUR);
  const [, , counted] = await batch(env, [[SQL.RATE_PRUNE, window], [SQL.RATE_HIT, key, window], [SQL.RATE_GET, key]]);
  if (counted.results[0].count > LIMITS[scope]) fail(429, 'rate_limited', { 'retry-after': String(Math.ceil(((window + 1) * HOUR - now) / 1000)) });
}

// ---- sending things on ----------------------------------------------------------------

async function send(fetch, request) {
  try {
    const response = await fetch(request.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...request.headers },
      body: JSON.stringify(request.body),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Each newsletter service as the requests it needs, in order. */
export const PROVIDERS = {
  mailchimp: ({ email: address, name }, target, key) => [{
    url: `https://${/^[a-z0-9]+$/.test(key.split('-').pop()) ? key.split('-').pop() : 'invalid'}.api.mailchimp.com/3.0/lists/${encodeURIComponent(target)}/members`,
    headers: { authorization: `Basic ${btoa(`lightpost:${key}`)}` },
    body: { email_address: address, status: 'subscribed', ...(name && { merge_fields: { FNAME: name } }) },
  }],
  buttondown: ({ email: address }, target, key) => [{
    url: 'https://api.buttondown.com/v1/subscribers',
    headers: { authorization: `Token ${key}` },
    body: { email_address: address },
  }],
  kit: ({ email: address, name }, target, key) => {
    const headers = { 'x-kit-api-key': key };
    return [
      { url: 'https://api.kit.com/v4/subscribers', headers, body: { email_address: address, ...(name && { first_name: name }) } },
      ...(target ? [{ url: `https://api.kit.com/v4/forms/${encodeURIComponent(target)}/subscribers`, headers, body: { email_address: address } }] : []),
    ];
  },
  mailerlite: ({ email: address, name }, target, key) => [{
    url: 'https://connect.mailerlite.com/api/subscribers',
    headers: { authorization: `Bearer ${key}` },
    body: { email: address, ...(name && { fields: { name } }), ...(target && { groups: [target] }) },
  }],
  // A plain address of the owner's: any automation, or Shoutfetti's public sign-up endpoint.
  webhook: (subscriber, target, key) => [{ url: target, headers: key ? { authorization: `Bearer ${key}` } : {}, body: subscriber }],
  shoutfetti: (subscriber, target, key) => [{ url: target, headers: key ? { authorization: `Bearer ${key}` } : {}, body: subscriber }],
};

/** What each service is called to the owner. */
export const PROVIDER_NAMES = { mailchimp: 'Mailchimp', buttondown: 'Buttondown', kit: 'Kit', mailerlite: 'MailerLite', webhook: 'Webhook', shoutfetti: 'Shoutfetti' };

async function forwardSubscriber(env, fetch, subscriber) {
  const provider = PROVIDERS[env.NEWSLETTER_PROVIDER];
  if (!provider) return 'stored';
  const target = env.NEWSLETTER_TARGET ?? '';
  const key = env.NEWSLETTER_KEY ?? '';
  const webhookLike = env.NEWSLETTER_PROVIDER === 'webhook' || env.NEWSLETTER_PROVIDER === 'shoutfetti';
  if (webhookLike ? !isHttps(target) : !key) return 'failed';
  for (const request of provider(subscriber, target, key)) {
    if (!await send(fetch, request)) return 'failed';
  }
  return 'sent';
}

/** Tell the owner's webhook, if there is one. It never makes the visitor's request fail. */
async function notify(env, fetch, payload) {
  if (!isHttps(env.WEBHOOK_URL ?? '')) return false;
  return send(fetch, { url: env.WEBHOOK_URL, headers: {}, body: payload });
}

/** Finish work after answering when the platform lets us, otherwise before. */
const later = async (ctx, work) => (ctx.waitUntil ? ctx.waitUntil(work) : work);

// ---- public endpoints -----------------------------------------------------------------

async function postForm({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.form, { form: true });
  if (data._hp) return [200, { ok: true }];
  const fields = {};
  const entries = Object.entries(data.fields ?? {});
  if (!entries.length || entries.length > 30) fail(400, 'bad_request');
  for (const [name, value] of entries) {
    if (!/^[A-Za-z0-9_ -]{1,40}$/.test(name)) fail(400, 'bad_request');
    fields[name] = str(typeof value === 'number' || typeof value === 'boolean' ? String(value) : value, 5000, { optional: true });
  }
  if (!Object.values(fields).some(Boolean)) fail(400, 'bad_request');
  await limit(request, env, now, 'form');
  const { meta } = await run(env, SQL.FORM_ADD, params.id, JSON.stringify(fields), now);
  await later(ctx, notify(env, fetch, { type: 'form', formId: params.id, fields, at: now }).then((sent) => sent && run(env, SQL.FORM_FORWARDED, meta.last_row_id)));
  return [201, { ok: true }];
}

async function postNewsletter({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.newsletter);
  if (data._hp) return [200, { ok: true }];
  if (data.consent !== true) fail(400, 'consent_required');
  const subscriber = {
    email: email(data.email),
    name: str(data.name, 100, { optional: true }),
    consent: str(data.consentText, 300, { optional: true }) || 'Agreed on the sign-up form',
    source: str(data.source, 100, { optional: true }),
    at: now,
  };
  await limit(request, env, now, 'newsletter');
  const { meta } = await run(env, SQL.SUB_ADD, subscriber.email, subscriber.name, subscriber.consent, now, subscriber.source);
  // A repeat sign-up is answered exactly like a new one; it is only passed on again if it failed before.
  if (meta.changes === 1 || (await one(env, SQL.SUB_GET, subscriber.email)).status === 'failed') {
    await later(ctx, forwardSubscriber(env, fetch, subscriber).then((status) => run(env, SQL.SUB_STATUS, status, subscriber.email)));
  }
  return [201, { ok: true }];
}

const BOT = /bot|crawl|spider|slurp|preview|headless/i;

async function postVisit({ request, env, now }) {
  const data = await readBody(request, MAX.visit);
  const agent = request.headers.get('user-agent') ?? '';
  if (BOT.test(agent)) return [204];
  const path = str(data.path, 200);
  if (!path.startsWith('/')) fail(400, 'bad_request');
  let referrer = '';
  if (data.referrer) {
    try { referrer = new URL(str(data.referrer, 500)).hostname.slice(0, 100); } catch { fail(400, 'bad_request'); }
  }
  const origin = request.headers.get('origin') ?? '';
  if (referrer && origin.endsWith(`//${referrer}`)) referrer = '';
  const country = String(request.cf?.country ?? request.headers.get('cf-ipcountry') ?? '').toUpperCase();
  await limit(request, env, now, 'visit');
  const visitor = await visitorHash(request, env, now, agent);
  const day = dayOf(now);
  const keys = [['all', ''], ['page', path.split(/[?#]/)[0]], ['referrer', referrer], ['country', /^[A-Z]{2}$/.test(country) ? country : 'XX']];
  const added = await batch(env, [...keys.map(([kind, key]) => [SQL.SEEN_ADD, day, kind, key, visitor]), [SQL.RECENT_ADD, now, visitor, keys[1][1]], [SQL.RECENT_PRUNE, now - HOUR], [SQL.SEEN_PRUNE, day]]);
  await batch(env, keys.map(([kind, key], i) => [SQL.DAILY_HIT, day, kind, key, added[i].meta.changes]));
  return [204];
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

async function ticketOf(env, token) {
  const ticket = TOKEN.test(token) ? await one(env, SQL.TICKET_BY_TOKEN, await sha256(token)) : null;
  return ticket ?? fail(404, 'not_found');
}

const messages = async (env, id) => (await rows(env, SQL.TICKET_MESSAGES, id)).map((m) => ({ from: m.from_owner ? 'owner' : 'visitor', body: m.body, at: m.at }));

async function postTicket({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.ticket);
  if (data._hp) return [200, { ok: true }];
  const ticket = { email: email(data.email), name: str(data.name, 100, { optional: true }), subject: str(data.subject, 150), message: str(data.message, 5000) };
  await limit(request, env, now, 'ticket');
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const { meta } = await run(env, SQL.TICKET_ADD, await sha256(token), ticket.email, ticket.name, ticket.subject, now, now);
  await run(env, SQL.MESSAGE_ADD, meta.last_row_id, 0, ticket.message, now);
  await later(ctx, notify(env, fetch, { type: 'ticket', id: meta.last_row_id, ...ticket, at: now }));
  return [201, { ok: true, token }];
}

const PLAY_KINDS = ['poll', 'quiz', 'survey', 'picker', 'memory', 'wordgame'];
const playAnswers = (value) => {
  const entries = Object.entries(value ?? {});
  if (!value || typeof value !== 'object' || Array.isArray(value) || entries.length > 60) fail(400, 'bad_request');
  const out = {};
  for (const [name, answer] of entries) {
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(name)) fail(400, 'bad_request');
    if (Array.isArray(answer)) {
      if (answer.length > 30) fail(400, 'bad_request');
      out[name] = answer.map((x) => str(typeof x === 'number' ? String(x) : x, 200));
    } else out[name] = str(typeof answer === 'number' ? String(answer) : answer, 2000, { optional: true });
  }
  return out;
};
const playInt = (value) => {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 100_000) fail(400, 'bad_request');
  return value;
};

/** One finished poll, quiz, survey or game from a visitor. A poll keeps one vote for each browser. */
async function postPlay({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.play);
  if (data._hp) return [200, { ok: true }];
  if (!PLAY_KINDS.includes(data.kind)) fail(400, 'bad_request');
  const answers = playAnswers(data.answers ?? {});
  const score = playInt(data.score);
  const max = playInt(data.max);
  const result = str(data.result, 100, { optional: true });
  if (score !== null && max !== null && score > max) fail(400, 'bad_request');
  if ('nick' in answers) {
    // A name for the top scores: one short line of plain text, or nothing.
    const nick = typeof answers.nick === 'string' ? answers.nick.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20) : '';
    if (nick && data.kind === 'quiz') answers.nick = nick;
    else delete answers.nick;
  }
  if (data.kind === 'poll') {
    const choices = answers.c;
    if (!Array.isArray(choices) || !choices.length || choices.length > 12 || new Set(choices).size !== choices.length || !choices.every((c) => /^\d{1,2}$/.test(c))) fail(400, 'bad_request');
  }
  await limit(request, env, now, 'play');
  // The visitor's own random note, hashed with the poll, so it is not kept as it came and cannot link two polls.
  const note = typeof data.voter === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(data.voter) ? data.voter : `day:${await visitorHash(request, env, now)}`;
  const voter = (await sha256(`${env.SALT}|play|${params.id}|${note}`)).slice(0, 32);
  const { meta } = await run(env, SQL.PLAY_ADD, params.id, data.kind, voter, JSON.stringify(answers), score, max, result, now);
  if (meta.changes !== 1) return [200, { ok: true, duplicate: true }];
  if (data.kind === 'poll') await batch(env, answers.c.map((choice) => [SQL.PLAY_TALLY, params.id, choice]));
  if (data.kind === 'survey') await later(ctx, notify(env, fetch, { type: 'survey', playId: params.id, answers, at: now }));
  return [201, { ok: true }];
}

/** A poll's running totals, for showing live results. */
async function playResults({ env, request, now, params }) {
  await limit(request, env, now, 'playRead');
  const counts = {};
  for (const row of await rows(env, SQL.PLAY_TALLY_GET, params.id)) counts[row.choice] = row.n;
  return [200, { total: (await one(env, SQL.PLAY_TOTAL, params.id)).n, counts }];
}

/** A quiz's best scores, for a top-scores board: names the visitors chose to give, best first. */
async function playTop({ env, request, now, params }) {
  await limit(request, env, now, 'playRead');
  return [200, { items: (await rows(env, SQL.PLAY_TOP, params.id)).map((r) => ({ nick: r.nick, score: r.score, max: r.max })) }];
}

async function getTicket({ env, params, request, now }) {
  await limit(request, env, now, 'read');
  const ticket = await ticketOf(env, params.token);
  return [200, { subject: ticket.subject, status: ticket.status, at: ticket.at, messages: await messages(env, ticket.id) }];
}

async function replyTicket({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.reply);
  const message = str(data.message, 5000);
  await limit(request, env, now, 'reply');
  const ticket = await ticketOf(env, params.token);
  await run(env, SQL.MESSAGE_ADD, ticket.id, 0, message, now);
  await run(env, SQL.TICKET_STATUS, 'open', now, ticket.id);
  await later(ctx, notify(env, fetch, { type: 'ticket-reply', id: ticket.id, subject: ticket.subject, message, at: now }));
  return [201, { ok: true }];
}

// ---- admin endpoints ------------------------------------------------------------------

const top = (found, kind, count = 10) => {
  const sums = new Map();
  for (const row of found.filter((r) => r.kind === kind)) {
    const entry = sums.get(row.key) ?? { views: 0, visitors: 0 };
    entry.views += row.views;
    entry.visitors += row.visitors;
    sums.set(row.key, entry);
  }
  return [...sums].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.views - a.views || a.key.localeCompare(b.key)).slice(0, count);
};
const named = (items, name) => items.map(({ key, views, visitors }) => ({ [name]: key, views, visitors }));

async function live({ env, now }) {
  const found = await rows(env, SQL.DAILY_SINCE, dayOf(now));
  const [all] = top(found, 'all');
  return [200, {
    now,
    live: (await one(env, SQL.LIVE_COUNT, now - 5 * MINUTE)).n,
    today: { views: all?.views ?? 0, visitors: all?.visitors ?? 0 },
    topPages: named(top(found, 'page'), 'path'),
    topReferrers: named(top(found, 'referrer'), 'referrer'),
    topCountries: named(top(found, 'country'), 'country'),
  }];
}

async function stats({ env, now, url }) {
  const days = Math.min(90, Math.max(1, Math.floor(Number(url.searchParams.get('days'))) || 30));
  const since = dayOf(now - (days - 1) * DAY);
  const found = await rows(env, SQL.DAILY_SINCE, since);
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayOf(now - i * DAY);
    const row = found.find((r) => r.day === day && r.kind === 'all');
    series.push({ day, views: row?.views ?? 0, visitors: row?.visitors ?? 0 });
  }
  return [200, { days: series, topPages: named(top(found, 'page'), 'path'), topReferrers: named(top(found, 'referrer'), 'referrer'), topCountries: named(top(found, 'country'), 'country') }];
}

/** What is set up, without any secret: for the Helper's self-test. */
async function adminCheck({ env }) {
  const kept = Number(env.RETENTION_DAYS);
  // A real read, so a database that was never migrated shows up here and not on a visitor's first message.
  const tables = (await rows(env, SQL.CHECK_TABLES)).length;
  // Which database updates have been applied, so the Helper can say when one is missing.
  const migrations = await rows(env, SQL.CHECK_MIGRATIONS).then((found) => found.map((x) => x.name), () => []);
  return [200, {
    ok: true,
    version: VERSION,
    database: tables > 0,
    migrations,
    sites: list(env.SITE_ORIGINS).length,
    editors: list(env.ADMIN_ORIGINS).length,
    webhook: Boolean(env.WEBHOOK_URL),
    newsletter: env.NEWSLETTER_PROVIDER ? String(env.NEWSLETTER_PROVIDER) : '',
    keepDays: Number.isFinite(kept) && kept >= 1 ? kept : 0,
    mail: env.MAIL_PROVIDER ? String(env.MAIL_PROVIDER) : '',
    // Only the domain after the @, so the Helper can look up its public mail records. Never the full address.
    mailDomain: /@([a-z0-9.-]+\.[a-z]{2,})>?\s*$/i.exec(String(env.MAIL_FROM ?? ''))?.[1]?.toLowerCase() ?? '',
    stripe: Boolean(env.STRIPE_WEBHOOK_SECRET),
    gumroad: Boolean(env.GUMROAD_SECRET),
    // How the daily round went the last time it ran (`null` before the first run), so a job that keeps failing shows up.
    cron: await lastRound(env),
  }];
}

const count = (url, fallback = 50) => Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get('limit'))) || fallback));

async function adminForms({ env, url }) {
  const formId = url.searchParams.get('formId') ?? '';
  const found = await rows(env, SQL.FORM_LIST, formId, formId, count(url));
  return [200, { items: found.map((f) => ({ id: f.id, formId: f.form_id, fields: JSON.parse(f.fields), at: f.at, forwarded: f.forwarded === 1 })) }];
}

async function adminDeleteForm({ env, params }) {
  const { meta } = await run(env, SQL.FORM_DELETE, Number(params.id));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

/**
 * Everything the server holds about one email address, or its removal: for a person who asks what you
 * know about them or asks you to forget them. Messages typed into a form are found by their text.
 * A member's account goes only when asked for (`members: true`); otherwise it is reported and stays.
 */
const personPattern = (address) => `%${address.replace(/[\\%_]/g, '\\$&')}%`;

async function person({ env, request }) {
  const address = email((await readBody(request, MAX.admin)).email);
  const find = (sql, ...args) => rows(env, sql, ...args);
  const [forms, subscribers, tickets, messages, bookings, rsvps, orders, claims, members, comments] = await Promise.all([
    find(SQL.PERSON_FORMS, personPattern(address)), find(SQL.PERSON_SUBS, address), find(SQL.PERSON_TICKETS, address), find(SQL.PERSON_MESSAGES, address),
    find(SQL.PERSON_BOOKINGS, address), find(SQL.PERSON_RSVPS, address), find(SQL.PERSON_ORDERS, address), find(SQL.PERSON_CLAIMS, address), find(SQL.PERSON_MEMBERS, address), find(SQL.PERSON_COMMENTS, address),
  ]);
  return [200, {
    email: address,
    forms: forms.map((f) => ({ id: f.id, formId: f.form_id, fields: JSON.parse(f.fields), at: f.at })),
    subscribers: subscribers.map((x) => ({ name: x.name, consent: x.consent, at: x.consent_at, source: x.source, status: x.status })),
    tickets: tickets.map((t) => ({ id: t.id, name: t.name, subject: t.subject, status: t.status, at: t.at, updated: t.updated, messages: messages.filter((m) => m.ticket === t.id).map((m) => ({ from: m.from_owner ? 'owner' : 'visitor', body: m.body, at: m.at })) })),
    bookings, rsvps, orders, claims,
    members: members.map((m) => ({ id: m.id, name: m.name, status: m.status, joined: m.joined, source: m.source })),
    comments: comments.map((c) => ({ thread: c.thread, body: c.body, at: c.at, status: c.status })),
  }];
}

async function erasePerson({ env, request, fetch }) {
  const data = await readBody(request, MAX.admin);
  const address = email(data.email);
  const count = async (sql, ...args) => (await run(env, sql, ...args)).meta.changes;
  // The account goes first: if a subscription still bills, nothing at all is erased (409) and the owner sorts that out.
  const accounts = await rows(env, SQL.PERSON_MEMBERS, address);
  const comments = data.members === true ? (await rows(env, SQL.PERSON_COMMENTS, address)).length : 0;
  if (data.members === true) for (const member of accounts) await removeMember(env, fetch, member);
  const deleted = {
    members: data.members === true ? accounts.length : 0,
    // The comments go with the account, through the same removal a member's own "delete my account" uses.
    comments,
    forms: await count(SQL.PERSON_FORMS_DELETE, personPattern(address)),
    subscribers: await count(SQL.SUB_DELETE, address),
    // A request's messages go first, so none are left without their request.
    messages: await count(SQL.PERSON_MESSAGES_DELETE, address),
    tickets: await count(SQL.PERSON_TICKETS_DELETE, address),
    bookings: await count(SQL.PERSON_BOOKINGS_DELETE, address),
    rsvps: await count(SQL.PERSON_RSVPS_DELETE, address),
    orders: await count(SQL.PERSON_ORDERS_DELETE, address),
    claims: await count(SQL.PERSON_CLAIMS_DELETE, address),
  };
  return [200, { ok: true, deleted, membersKept: data.members === true ? 0 : accounts.length }];
}

async function adminSubscribers({ env, url }) {
  const found = await rows(env, SQL.SUB_LIST, count(url, 200));
  return [200, { items: found.map((s) => ({ email: s.email, name: s.name, consent: s.consent, at: s.consent_at, source: s.source, status: s.status })) }];
}

const playItem = (e) => ({ id: e.id, kind: e.kind, answers: JSON.parse(e.answers), score: e.score, max: e.max, result: e.result, at: e.at });

async function adminPlays({ env }) {
  const found = await rows(env, SQL.PLAY_SUMMARY);
  return [200, { items: found.map((p) => ({ playId: p.play_id, kind: p.kind, total: p.total, last: p.last })) }];
}

async function adminPlay({ env, params, url }) {
  const found = await rows(env, SQL.PLAY_LIST, params.id, Math.min(1000, Math.max(1, Math.floor(Number(url.searchParams.get('limit'))) || 500)));
  return [200, { playId: params.id, total: (await one(env, SQL.PLAY_COUNT, params.id)).n, items: found.map(playItem) }];
}

async function adminDeletePlay({ env, params }) {
  const entry = await one(env, SQL.PLAY_GET, Number(params.entry), params.id) ?? fail(404, 'not_found');
  await run(env, SQL.PLAY_DELETE, entry.id, params.id);
  if (entry.kind === 'poll') await batch(env, [].concat(JSON.parse(entry.answers).c ?? []).map((choice) => [SQL.PLAY_TALLY_DOWN, params.id, choice]));
  return [200, { ok: true }];
}

/** Takes one name off the top scores board; the answer and its score stay. */
async function adminRemoveNick({ env, params }) {
  const entry = await one(env, SQL.PLAY_GET, Number(params.entry), params.id) ?? fail(404, 'not_found');
  await run(env, SQL.PLAY_NICK_CLEAR, entry.id, params.id);
  return [200, { ok: true }];
}

async function adminClearPlay({ env, params }) {
  await batch(env, [[SQL.PLAY_CLEAR, params.id], [SQL.PLAY_TALLY_CLEAR, params.id]]);
  return [200, { ok: true }];
}

/** Empties a quiz's top scores board but keeps every answer and score. */
async function adminResetBoard({ env, params }) {
  await run(env, SQL.PLAY_BOARD_CLEAR, params.id);
  return [200, { ok: true }];
}

async function exportPlay({ env, url }) {
  const id = url.searchParams.get('playId') ?? '';
  const found = (await rows(env, SQL.PLAY_LIST, id, 10000)).map(playItem);
  const names = [...new Set(found.flatMap((e) => Object.keys(e.answers)))];
  return [200, table(['id', 'received', 'kind', ...names, 'score', 'out of', 'result'], found.map((e) => [e.id, stamp(e.at), e.kind, ...names.map((n) => [].concat(e.answers[n] ?? '').join('; ')), e.score ?? '', e.max ?? '', e.result]))];
}

async function adminDeleteSubscriber({ env, params }) {
  const { meta } = await run(env, SQL.SUB_DELETE, decodeURIComponent(params.email).toLowerCase());
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

// A spreadsheet runs text that starts with = + - @ as a formula, so a visitor's words are made plain first.
const cell = (value) => {
  const text = String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const table = (head, body) => ({ csv: `${[head, ...body].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n` });
const stamp = (at) => new Date(at).toISOString();

async function exportForms({ env, url }) {
  const formId = url.searchParams.get('formId') ?? '';
  const found = (await rows(env, SQL.FORM_LIST, formId, formId, 10000)).map((f) => ({ ...f, fields: JSON.parse(f.fields) }));
  const names = [...new Set(found.flatMap((f) => Object.keys(f.fields)))];
  return [200, table(['id', 'form', 'received', ...names], found.map((f) => [f.id, f.form_id, stamp(f.at), ...names.map((n) => f.fields[n])]))];
}

async function exportSubscribers({ env }) {
  const found = await rows(env, SQL.SUB_LIST, 100000);
  return [200, table(['email', 'name', 'agreed to', 'agreed on', 'page', 'status'], found.map((s) => [s.email, s.name, s.consent, stamp(s.consent_at), s.source, s.status]))];
}

const ticketSummary = (t) => ({ id: t.id, email: t.email, name: t.name, subject: t.subject, status: t.status, at: t.at, updated: t.updated });

async function adminTickets({ env, url }) {
  const status = ['open', 'closed'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'all';
  const found = await rows(env, SQL.TICKET_LIST, status, status, count(url));
  return [200, { items: found.map((t) => ({ ...ticketSummary(t), messages: t.messages, awaitingReply: t.status === 'open' && t.last_owner === 0 })) }];
}

async function adminTicket({ env, params }) {
  const ticket = await one(env, SQL.TICKET_BY_ID, Number(params.id)) ?? fail(404, 'not_found');
  return [200, { ...ticketSummary(ticket), messages: await messages(env, ticket.id) }];
}

async function adminReply({ request, env, now, params }) {
  const message = str((await readBody(request, MAX.admin)).message, 5000);
  const ticket = await one(env, SQL.TICKET_BY_ID, Number(params.id)) ?? fail(404, 'not_found');
  await run(env, SQL.MESSAGE_ADD, ticket.id, 1, message, now);
  await run(env, SQL.TICKET_STATUS, 'open', now, ticket.id);
  return [201, { ok: true }];
}

const setStatus = (status) => async ({ env, now, params }) => {
  const ticket = await one(env, SQL.TICKET_BY_ID, Number(params.id)) ?? fail(404, 'not_found');
  await run(env, SQL.TICKET_STATUS, status, now, ticket.id);
  return [200, { ok: true }];
};

// ---- booking, events, tickets and a gift registry -------------------------------------
//
// The owner describes each one in the editor (opening hours, ticket types, registry items) and
// sends it here (`POST /admin/cfg/<kind>/<id>`); the Worker is the only place that counts, so
// nobody can book a full slot, take the last ticket or reserve a gift twice. Payment is never
// handled: a paid ticket just carries the owner's own payment link.

export const BOOK_SQL = {
  CFG_SET: 'INSERT INTO cfg (kind, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated = excluded.updated',
  CFG_GET: 'SELECT data FROM cfg WHERE kind = ? AND id = ?',
  CFG_LIST: "SELECT kind, id, data, updated FROM cfg WHERE (? = '' OR kind = ?) ORDER BY kind, id",
  CFG_DELETE: 'DELETE FROM cfg WHERE kind = ? AND id = ?',
  BOOKED: "SELECT day, time, resource, COUNT(*) AS n FROM bookings WHERE cfg = ? AND status = 'booked' AND day >= ? AND day <= ? GROUP BY day, time, resource",
  BOOKING_ADD: "INSERT OR IGNORE INTO bookings (cfg, day, time, resource, name, email, phone, note, token_hash, status, at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'booked', ? WHERE (SELECT COUNT(*) FROM bookings WHERE cfg = ? AND day = ? AND time = ? AND resource = ? AND status = 'booked') < ? AND (SELECT COUNT(*) FROM bookings WHERE cfg = ? AND email = ? AND status = 'booked' AND day >= ?) < ?",
  BOOKING_BY_TOKEN: 'SELECT id, day, time, resource, status, name, email, lang FROM bookings WHERE cfg = ? AND token_hash = ?',
  BOOKING_LANG: 'UPDATE bookings SET lang = ? WHERE token_hash = ?',
  BOOKING_MOVE: "UPDATE OR IGNORE bookings SET day = ?, time = ?, resource = ?, reminded = 0 WHERE id = ? AND status = 'booked' AND (SELECT COUNT(*) FROM bookings WHERE cfg = ? AND day = ? AND time = ? AND resource = ? AND status = 'booked' AND id <> ?) < ?",
  BOOKED_AT: "SELECT COUNT(*) AS n FROM bookings WHERE cfg = ? AND day = ? AND time = ? AND status = 'booked'",
  BOOKING_DUE: "SELECT id, day, time, name, email, lang, token_hash FROM bookings WHERE cfg = ? AND status = 'booked' AND reminded = 0 AND day >= ? AND day <= ? AND (day > ? OR time > ?) ORDER BY day, time LIMIT 500",
  BOOKING_REMINDED: 'UPDATE bookings SET reminded = 1 WHERE id = ?',
  BOOKING_BY_ID: 'SELECT id, cfg, day, time, status FROM bookings WHERE id = ?',
  BOOKING_STATUS: 'UPDATE bookings SET status = ? WHERE id = ?',
  BOOKING_LIST: "SELECT id, cfg, day, time, resource, name, email, phone, note, status, at FROM bookings WHERE (? = '' OR cfg = ?) AND day >= ? ORDER BY day, time, id LIMIT ?",
  RSVP_SET: "INSERT INTO rsvps (cfg, email, name, attending, guests, party, note, at, updated) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR ? = 0 OR (SELECT COALESCE(SUM(guests), 0) FROM rsvps WHERE cfg = ? AND attending = 'yes' AND email <> ?) + ? <= ? ON CONFLICT(cfg, email) DO UPDATE SET name = excluded.name, attending = excluded.attending, guests = excluded.guests, party = excluded.party, note = excluded.note, updated = excluded.updated",
  RSVP_LANG: 'UPDATE rsvps SET lang = ? WHERE cfg = ? AND email = ?',
  RSVP_ONE: 'SELECT attending, guests, token_hash FROM rsvps WHERE cfg = ? AND email = ?',
  RSVP_TOKEN: 'UPDATE rsvps SET token_hash = ? WHERE cfg = ? AND email = ?',
  RSVP_MINE: 'SELECT name, email, attending, party, note, seat FROM rsvps WHERE cfg = ? AND token_hash = ?',
  RSVP_DUE: "SELECT id, name, email, lang FROM rsvps WHERE cfg = ? AND attending = 'yes' AND reminded = 0 LIMIT 500",
  RSVP_REMINDED: 'UPDATE rsvps SET reminded = 1 WHERE id = ?',
  RSVP_TOTAL: "SELECT COALESCE(SUM(guests), 0) AS n FROM rsvps WHERE cfg = ? AND attending = 'yes'",
  RSVP_SEAT: 'UPDATE rsvps SET seat = ? WHERE id = ?',
  RSVP_LIST: "SELECT id, cfg, email, name, attending, guests, party, note, seat, at, updated FROM rsvps WHERE (? = '' OR cfg = ?) ORDER BY name COLLATE NOCASE, id LIMIT ?",
  RSVP_BY_ID: 'SELECT cfg, attending FROM rsvps WHERE id = ?',
  RSVP_DELETE: 'DELETE FROM rsvps WHERE id = ?',
  ORDER_ADD: "INSERT INTO orders (cfg, type, quantity, name, email, code, token_hash, status, at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR (SELECT COALESCE(SUM(quantity), 0) FROM orders WHERE cfg = ? AND type = ? AND status <> 'cancelled') + ? <= ?",
  ORDER_LANG: 'UPDATE orders SET lang = ? WHERE token_hash = ?',
  ORDER_DUE: "SELECT id, name, email, lang FROM orders WHERE cfg = ? AND status IN ('confirmed', 'paid') AND reminded = 0 LIMIT 500",
  ORDER_REMINDED: 'UPDATE orders SET reminded = 1 WHERE id = ?',
  ORDER_SOLD: "SELECT type, SUM(quantity) AS n FROM orders WHERE cfg = ? AND status <> 'cancelled' GROUP BY type",
  ORDER_BY_TOKEN: 'SELECT id, type, quantity, code, status, checked_in FROM orders WHERE cfg = ? AND token_hash = ?',
  ORDER_BY_ID: 'SELECT id, cfg, type, status, quantity FROM orders WHERE id = ?',
  ORDER_BY_CODE: "SELECT id, cfg, type, quantity, name, email, code, status, checked_in FROM orders WHERE code = ? AND (? = '' OR cfg = ?)",
  ORDER_STATUS: 'UPDATE orders SET status = ? WHERE id = ?',
  ORDER_TRANSFER: 'UPDATE orders SET name = ?, email = ?, code = ?, token_hash = ?, lang = ?, reminded = 0 WHERE id = ?',
  ORDER_CHECKIN: 'UPDATE orders SET checked_in = ? WHERE id = ?',
  ORDER_LIST: "SELECT id, cfg, type, quantity, name, email, code, status, checked_in, at FROM orders WHERE (? = '' OR cfg = ?) ORDER BY name COLLATE NOCASE, id LIMIT ?",
  WAIT_ADD: 'INSERT OR IGNORE INTO waitlist (cfg, kind, item, quantity, name, email, lang, at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM waitlist WHERE cfg = ? AND kind = ? AND item = ?) < 200',
  WAIT_NEXT: 'SELECT id, quantity, name, email, lang FROM waitlist WHERE cfg = ? AND kind = ? AND item = ? AND notified = 0 ORDER BY id LIMIT 1',
  WAIT_NOTIFIED: 'UPDATE waitlist SET notified = ? WHERE id = ?',
  WAIT_LIST: "SELECT id, cfg, kind, item, quantity, name, email, at, notified FROM waitlist WHERE (? = '' OR cfg = ?) ORDER BY cfg, kind, item, id LIMIT ?",
  WAIT_DELETE: 'DELETE FROM waitlist WHERE id = ?',
  NOTIFY_RSVP: "SELECT email, MIN(lang) AS lang FROM rsvps WHERE cfg = ? AND (? = 'all' OR attending = 'yes') GROUP BY email ORDER BY email LIMIT 500",
  NOTIFY_TICKETS: "SELECT email, MIN(lang) AS lang FROM orders WHERE cfg = ? AND status <> 'cancelled' AND (? = 'all' OR status IN ('confirmed', 'paid')) GROUP BY email ORDER BY email LIMIT 500",
  NOTIFY_BOOKING: "SELECT email, MIN(lang) AS lang FROM bookings WHERE cfg = ? AND status = 'booked' AND day >= ? GROUP BY email ORDER BY email LIMIT 500",
  NOTIFY_ADD: "INSERT INTO member_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = CAST(member_settings.value AS INTEGER) + CAST(excluded.value AS INTEGER)",
  NOTIFY_GET: 'SELECT value FROM member_settings WHERE key = ?',
  CAL_GEN: 'SELECT value FROM member_settings WHERE key = ?',
  CLAIM_ADD: 'INSERT INTO claims (cfg, item, quantity, kind, name, email, note, token_hash, at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COALESCE(SUM(quantity), 0) FROM claims WHERE cfg = ? AND item = ?) + ? <= ?',
  CLAIM_TOTALS: 'SELECT item, kind, SUM(quantity) AS n FROM claims WHERE cfg = ? GROUP BY item, kind',
  CLAIM_BY_TOKEN: 'SELECT id, item, quantity, kind FROM claims WHERE cfg = ? AND token_hash = ?',
  CLAIM_OWNER: 'SELECT id, kind FROM claims WHERE id = ?',
  CLAIM_KIND: 'UPDATE claims SET kind = ? WHERE id = ?',
  CLAIM_DELETE: 'DELETE FROM claims WHERE id = ?',
  CLAIM_LIST: "SELECT id, cfg, item, quantity, kind, name, email, note, at FROM claims WHERE (? = '' OR cfg = ?) ORDER BY item, id LIMIT ?",
};

const KINDS = ['booking', 'rsvp', 'tickets', 'registry'];
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const realDay = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && dayOf(Date.parse(`${value}T00:00:00Z`)) === value;
const plusDays = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY);
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The day and minute it is by the wall clock in a place (an IANA name such as Europe/Paris). */
export function wall(ms, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** A whole number from min to max, or the fallback when missing, or a 400. */
const whole = (value, min, max, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (!Number.isInteger(value) || value < min || value > max) fail(400, 'bad_request');
  return value;
};
const items = (value, max) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) fail(400, 'bad_request');
  return value;
};
const key = (value) => {
  if (typeof value !== 'string' || !KEY.test(value)) fail(400, 'bad_request');
  return value;
};
const unique = (list, name) => {
  if (new Set(list.map((x) => x[name])).size !== list.length) fail(400, 'bad_request');
  return list;
};
const link = (value) => {
  const text = str(value, 500, { optional: true });
  if (text && !isHttps(text)) fail(400, 'bad_request');
  return text;
};

const eventDay = (value) => {
  const text = str(value, 10, { optional: true });
  if (text && !realDay(text)) fail(400, 'bad_request');
  return text;
};

/** What each kind of setup may contain. Anything else is dropped, anything wrong is a 400. */
const CONFIGS = {
  booking(data) {
    const zone = str(data.zone, 60);
    try { wall(0, zone); } catch { fail(400, 'bad_request'); }
    const hours = {};
    for (const [weekday, ranges] of Object.entries(data.hours ?? {})) {
      if (!/^[0-6]$/.test(weekday)) fail(400, 'bad_request');
      hours[weekday] = items(ranges, 3).map((range) => {
        const [from, to] = items(range, 2);
        if (!CLOCK.test(from) || !CLOCK.test(to) || minutesOf(from) >= minutesOf(to)) fail(400, 'bad_request');
        return [from, to];
      });
    }
    const closed = items(data.closed, 200).map((day) => (realDay(day) ? day : fail(400, 'bad_request')));
    const resources = items(data.resources, 20).map((name) => str(name, 60));
    unique(resources.map((name) => ({ name })), 'name');
    return {
      title: str(data.title, 100, { optional: true }),
      page: link(data.page),
      zone,
      slot: whole(data.slot, 5, 480, 30),
      hours,
      closed,
      resources,
      capacity: whole(data.capacity, 1, 50, 1),
      lead: whole(data.lead, 0, 720, 0),
      ahead: whole(data.ahead, 1, 365, 60),
    };
  },
  rsvp(data) {
    const meals = items(data.meals, 12).map((name) => str(name, 60));
    unique(meals.map((name) => ({ name })), 'name');
    const deadline = str(data.deadline, 10, { optional: true });
    if (deadline && !realDay(deadline)) fail(400, 'bad_request');
    return { title: str(data.title, 100, { optional: true }), page: link(data.page), date: eventDay(data.date), capacity: whole(data.capacity, 0, 100000, 0), maxGuests: whole(data.maxGuests, 1, 20, 1), meals, deadline };
  },
  tickets(data) {
    const types = unique(items(data.types, 20).map((type) => ({
      key: key(type.key),
      name: str(type.name, 60),
      price: str(type.price, 30, { optional: true }),
      free: type.free === true,
      limit: whole(type.limit, 0, 100000, 0),
      perOrder: whole(type.perOrder, 1, 20, 10),
      payUrl: link(type.payUrl),
    })), 'key');
    return { title: str(data.title, 100, { optional: true }), page: link(data.page), date: eventDay(data.date), types };
  },
  registry(data) {
    const gifts = unique(items(data.items, 200).map((gift) => ({
      key: key(gift.key),
      name: str(gift.name, 100),
      url: link(gift.url),
      price: str(gift.price, 30, { optional: true }),
      wanted: whole(gift.wanted, 1, 1000, 1),
      group: gift.group === true,
    })), 'key');
    return { title: str(data.title, 100, { optional: true }), items: gifts };
  },
};

async function loadConfig(env, kind, id) {
  const row = await one(env, BOOK_SQL.CFG_GET, kind, id);
  return row ? JSON.parse(row.data) : fail(404, 'not_found');
}

/** A secret that opens one booking, order or gift, kept only as a hash. */
async function secret() {
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return [token, await sha256(token)];
}

/** The stored form of a secret from a visitor, or a 404 when it cannot be one. */
const hashed = (value) => (TOKEN.test(value) ? sha256(value) : fail(404, 'not_found'));
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/**
 * `length` letters chosen evenly from `alphabet`. A byte that falls in the uneven tail (when 256 is not a multiple of the alphabet's
 * size) is thrown away and drawn again, so no letter is more likely than another.
 */
export function randomLetters(alphabet, length) {
  const limit = 256 - (256 % alphabet.length);
  let out = '';
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
    }
  }
  return out;
}
const checkInCode = () => randomLetters(CODE_LETTERS, 8);

// -- appointments and rooms --

/** The start times of one day's slots, from the opening hours. */
function daySlots(config, day) {
  if (config.closed.includes(day)) return [];
  const times = [];
  for (const [from, to] of config.hours[weekdayOf(day)] ?? []) {
    for (let at = minutesOf(from); at + config.slot <= minutesOf(to); at += config.slot) times.push(clock(at));
  }
  return times;
}

/** Slots people can still book: not in the past (after the lead time) and not beyond how far ahead the owner allows. */
function openFrom(config, now) {
  const earliest = wall(now + config.lead * HOUR, config.zone);
  const today = wall(now, config.zone).day;
  return { earliest, last: plusDays(today, config.ahead), today };
}

const rooms = (config) => (config.resources.length ? config.resources : ['']);

async function getBooking({ env, params, now, request, url }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'booking', params.id);
  const { earliest, last, today } = openFrom(config, now);
  const asked = url.searchParams.get('from');
  const from = realDay(asked) && asked > today ? asked : today;
  const span = Math.min(31, Math.max(1, Math.floor(Number(url.searchParams.get('days'))) || 14));
  const to = [plusDays(from, span - 1), last].sort()[0];
  const taken = new Map((await rows(env, BOOK_SQL.BOOKED, params.id, from, to)).map((r) => [`${r.day}|${r.time}|${r.resource}`, r.n]));
  const days = [];
  for (let day = from; day <= to; day = plusDays(day, 1)) {
    const slots = daySlots(config, day)
      .filter((time) => day > earliest.day || (day === earliest.day && minutesOf(time) >= earliest.minutes))
      .map((time) => {
        const open = rooms(config).map((name) => ({ name, left: config.capacity - (taken.get(`${day}|${time}|${name}`) ?? 0) }));
        return { time, left: open.reduce((sum, r) => sum + r.left, 0), ...(config.resources.length && { rooms: open }) };
      });
    days.push({ day, slots });
  }
  return [200, { title: config.title, slot: config.slot, zone: config.zone, resources: config.resources, days }];
}

/** Whether a day and time can be booked now. A day that is no day, or a room that does not exist, is a 400 first. */
function slotOpen(config, now, day, time, resource) {
  if (!realDay(day) || !rooms(config).includes(resource)) fail(400, 'bad_request');
  const { earliest, last } = openFrom(config, now);
  return daySlots(config, day).includes(time) && day <= last && (day > earliest.day || (day === earliest.day && minutesOf(time) >= earliest.minutes));
}

const guestLang = (data) => lang(data.lang);

async function postBooking({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.book);
  if (data._hp) return [200, { ok: true }];
  const person = { name: str(data.name, 100), email: email(data.email), phone: str(data.phone, 40, { optional: true }), note: str(data.note, 1000, { optional: true }) };
  const day = str(data.day, 10);
  const time = str(data.time, 5);
  const resource = str(data.resource, 60, { optional: true });
  await limit(request, env, now, 'book');
  const config = await loadConfig(env, 'booking', params.id);
  if (!slotOpen(config, now, day, time, resource)) fail(409, 'unavailable');
  const [token, hash] = await secret();
  const { meta } = await run(env, BOOK_SQL.BOOKING_ADD, params.id, day, time, resource, person.name, person.email, person.phone, person.note, hash, now, params.id, day, time, resource, config.capacity, params.id, person.email, openFrom(config, now).today, 5);
  if (!meta.changes) fail(409, 'unavailable');
  await run(env, BOOK_SQL.BOOKING_LANG, guestLang(data), hash);
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'booking', id: params.id, day, time, resource, ...person, at: now }),
    mailGuest(env, fetch, 'booked', { config, to: person.email, lang: guestLang(data), when: `${day} ${time}`, hash: `#manage=${token}` }),
  ]));
  return [201, { ok: true, token, day, time, resource }];
}

async function getMyBooking({ request, env, now, params }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'booking', params.id);
  const booking = await one(env, BOOK_SQL.BOOKING_BY_TOKEN, params.id, await hashed(params.token));
  if (booking?.status !== 'booked') fail(404, 'not_found');
  return [200, { title: config.title, slot: config.slot, zone: config.zone, resources: config.resources, day: booking.day, time: booking.time, resource: booking.resource, name: booking.name }];
}

async function cancelBooking({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.reply);
  await limit(request, env, now, 'read');
  const booking = await one(env, BOOK_SQL.BOOKING_BY_TOKEN, params.id, await hashed(data.token));
  if (booking?.status !== 'booked') fail(404, 'not_found');
  await run(env, BOOK_SQL.BOOKING_STATUS, 'cancelled', booking.id);
  await later(ctx, openUp(env, fetch, now, 'booking', params.id, `${booking.day}|${booking.time}`));
  return [200, { ok: true }];
}

/** A guest picks another time for the booking they hold. The old time is freed and the next in line is told. */
async function moveBooking({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.book);
  const day = str(data.day, 10);
  const time = str(data.time, 5);
  const resource = str(data.resource, 60, { optional: true });
  await limit(request, env, now, 'book');
  const config = await loadConfig(env, 'booking', params.id);
  const booking = await one(env, BOOK_SQL.BOOKING_BY_TOKEN, params.id, await hashed(data.token));
  if (booking?.status !== 'booked') fail(404, 'not_found');
  if (!slotOpen(config, now, day, time, resource)) fail(409, 'unavailable');
  const { meta } = await run(env, BOOK_SQL.BOOKING_MOVE, day, time, resource, booking.id, params.id, day, time, resource, booking.id, config.capacity);
  if (!meta.changes) fail(409, 'unavailable');
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'booking-moved', id: params.id, from: `${booking.day} ${booking.time}`, day, time, resource, name: booking.name, email: booking.email, at: now }),
    mailGuest(env, fetch, 'booked', { config, to: booking.email, lang: booking.lang, when: `${day} ${time}`, hash: `#manage=${data.token}` }),
    openUp(env, fetch, now, 'booking', params.id, `${booking.day}|${booking.time}`),
  ]));
  return [200, { ok: true, day, time, resource }];
}

// -- email to guests, and the waiting list --

/** A confirmation, a reminder or "a place opened up", in the guest's language. It is skipped when no page link or email service is set up. */
async function mailGuest(env, fetch, kind, { config, to, lang: language, when = '', hash = '', code = '' }) {
  if (!config.page) return false;
  const link = `${config.page.split('#')[0]}${hash}`;
  const [subject, text] = MAIL_TEXT[kind][lang(language)].map((part) => part
    .replaceAll('{title}', config.title || new URL(config.page).hostname).replaceAll('{when}', when).replaceAll('{code}', code).replaceAll('{link}', link));
  return sendMail(env, fetch, { to, subject, text });
}

/** Whether there is room again for the next person in line: a time with a free place, enough people left, enough tickets left. */
async function roomFor(env, config, kind, id, item, entry) {
  if (kind === 'booking') {
    const [day, time] = item.split('|');
    return (await one(env, BOOK_SQL.BOOKED_AT, id, day, time)).n < rooms(config).length * config.capacity;
  }
  if (kind === 'rsvp') return config.capacity > 0 && (await one(env, BOOK_SQL.RSVP_TOTAL, id)).n < config.capacity;
  const type = config.types.find((t) => t.key === item);
  return Boolean(type) && type.limit > 0 && ((await soldOf(env, id)).get(item) ?? 0) + entry.quantity <= type.limit;
}

/** A place may have opened: tell the first person waiting for it (once), by email and to the owner's webhook. */
async function openUp(env, fetch, now, kind, id, item) {
  const entry = await one(env, BOOK_SQL.WAIT_NEXT, id, kind, item);
  const row = entry && await one(env, BOOK_SQL.CFG_GET, kind, id);
  if (!row) return false;
  const config = JSON.parse(row.data);
  if (!(await roomFor(env, config, kind, id, item, entry))) return false;
  await run(env, BOOK_SQL.WAIT_NOTIFIED, now, entry.id);
  await Promise.all([
    notify(env, fetch, { type: 'waitlist-open', kind, id, item, name: entry.name, email: entry.email, at: now }),
    mailGuest(env, fetch, 'spot', { config, to: entry.email, lang: entry.lang }),
  ]);
  return true;
}

/** Someone asks to be told when a full time, a sold-out ticket or a full event has room. */
async function postWait({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.wait);
  if (data._hp) return [200, { ok: true }];
  const person = { name: str(data.name, 100), email: email(data.email), quantity: whole(data.quantity, 1, 20, 1) };
  const item = str(data.item, 60, { optional: true });
  await limit(request, env, now, 'wait');
  const config = await loadConfig(env, params.kind, params.id);
  const known = params.kind === 'booking' ? /^\d{4}-\d\d-\d\d\|\d\d:\d\d$/.test(item) && daySlots(config, item.slice(0, 10)).includes(item.slice(11))
    : params.kind === 'tickets' ? config.types.some((t) => t.key === item)
      : item === '';
  if (!known) fail(400, 'bad_request');
  const { meta } = await run(env, BOOK_SQL.WAIT_ADD, params.id, params.kind, item, person.quantity, person.name, person.email, guestLang(data), now, params.id, params.kind, item);
  // Asking twice for the same thing is fine: the place in line is kept.
  if (meta.changes) await later(ctx, notify(env, fetch, { type: 'waitlist', kind: params.kind, id: params.id, item, ...person, at: now }));
  return [meta.changes ? 201 : 200, { ok: true }];
}

// -- RSVPs --

async function getRsvp({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'rsvp', params.id);
  const attending = (await one(env, BOOK_SQL.RSVP_TOTAL, params.id)).n;
  return [200, { ...config, attending, full: config.capacity > 0 && attending >= config.capacity }];
}

/** What a guest sent about their answer: yes, no or maybe, the people with them, and a note. */
const parseRsvp = (data) => ({
  attending: ['yes', 'no', 'maybe'].includes(data.attending) ? data.attending : fail(400, 'bad_request'),
  people: items(data.party, 20).map((p) => ({ name: str(p?.name, 100), meal: str(p?.meal, 60, { optional: true }) })),
  note: str(data.note, 1000, { optional: true }),
});

/** Keep an answer. The first answer from an address gets a personal link (its secret is returned once); answering again keeps it. */
async function saveRsvp({ env, ctx, now, fetch, id, data, mine, answer: { attending, people } }) {
  const config = await loadConfig(env, 'rsvp', id);
  if (config.deadline && dayOf(now) > config.deadline) fail(409, 'closed');
  // The person answering is always first; each extra person is a plus-one, up to what the owner allows.
  const party = attending === 'no' ? [] : [{ name: mine.name, meal: str(data.meal, 60, { optional: true }) }, ...people];
  if (party.length > config.maxGuests || party.some((p) => p.meal && !config.meals.includes(p.meal))) fail(400, 'bad_request');
  const guests = attending === 'yes' ? party.length : 0;
  const before = await one(env, BOOK_SQL.RSVP_ONE, id, mine.email);
  const { meta } = await run(env, BOOK_SQL.RSVP_SET, id, mine.email, mine.name, attending, guests, JSON.stringify(party), mine.note, now, now, config.capacity, guests, id, mine.email, guests, config.capacity);
  if (!meta.changes) fail(409, 'full');
  await run(env, BOOK_SQL.RSVP_LANG, guestLang(data), id, mine.email);
  let token = '';
  if (!before?.token_hash) {
    const [secretToken, hash] = await secret();
    await run(env, BOOK_SQL.RSVP_TOKEN, hash, id, mine.email);
    token = secretToken;
  }
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'rsvp', id, attending, guests, ...mine, party, at: now }),
    // The first answer is emailed back with the personal link to it, so the guest need not save the page.
    token ? mailGuest(env, fetch, 'answered', { config, to: mine.email, lang: guestLang(data), hash: `#rsvp=${token}` }) : false,
    // Someone who had said yes and now cannot (or is bringing fewer) leaves room for the next in line.
    before?.attending === 'yes' && guests < before.guests ? openUp(env, fetch, now, 'rsvp', id, '') : false,
  ]));
  return [201, { ok: true, ...(token && { token }) }];
}

async function postRsvp({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.rsvp);
  if (data._hp) return [200, { ok: true }];
  const answer = parseRsvp(data);
  const mine = { name: str(data.name, 100), email: email(data.email), note: answer.note };
  await limit(request, env, now, 'rsvp');
  return saveRsvp({ env, ctx, now, fetch, id: params.id, data, mine, answer });
}

/** A guest's own answer, from their personal link. */
async function getMyRsvp({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'rsvp', params.id);
  const mine = await one(env, BOOK_SQL.RSVP_MINE, params.id, await hashed(params.token)) ?? fail(404, 'not_found');
  return [200, { ...mine, party: JSON.parse(mine.party), maxGuests: config.maxGuests, meals: config.meals }];
}

/** The same guest changes their answer: their name and address stay as they were. */
async function changeRsvp({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.rsvp);
  const answer = parseRsvp(data);
  await limit(request, env, now, 'rsvp');
  const found = await one(env, BOOK_SQL.RSVP_MINE, params.id, await hashed(data.token)) ?? fail(404, 'not_found');
  const [status, body] = await saveRsvp({ env, ctx, now, fetch, id: params.id, data, mine: { name: found.name, email: found.email, note: answer.note }, answer });
  return [status, body];
}

// -- tickets --

const soldOf = async (env, id) => new Map((await rows(env, BOOK_SQL.ORDER_SOLD, id)).map((r) => [r.type, r.n]));

async function getTickets({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'tickets', params.id);
  const sold = await soldOf(env, params.id);
  return [200, { title: config.title, types: config.types.map((t) => ({ ...t, left: t.limit ? Math.max(0, t.limit - (sold.get(t.key) ?? 0)) : null })) }];
}

async function postOrder({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.order);
  if (data._hp) return [200, { ok: true }];
  const order = { type: str(data.type, 40), quantity: whole(data.quantity, 1, 20, 1), name: str(data.name, 100), email: email(data.email) };
  await limit(request, env, now, 'order');
  const config = await loadConfig(env, 'tickets', params.id);
  const type = config.types.find((t) => t.key === order.type) ?? fail(400, 'bad_request');
  if (order.quantity > type.perOrder) fail(400, 'bad_request');
  const [token, hash] = await secret();
  const code = checkInCode();
  const status = type.free ? 'confirmed' : 'unpaid';
  const { meta } = await run(env, BOOK_SQL.ORDER_ADD, params.id, type.key, order.quantity, order.name, order.email, code, hash, status, now, type.limit, params.id, type.key, order.quantity, type.limit);
  if (!meta.changes) fail(409, 'sold_out');
  await run(env, BOOK_SQL.ORDER_LANG, guestLang(data), hash);
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'order', id: params.id, ticket: type.name, ...order, status, at: now }),
    // The ticket is emailed too, with its code and the link back to it.
    mailGuest(env, fetch, 'ticket', { config, to: order.email, lang: guestLang(data), hash: `#ticket=${token}`, code }),
  ]));
  return [201, { ok: true, token, code, status, payUrl: status === 'unpaid' ? type.payUrl : '' }];
}

async function getOrder({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const order = await one(env, BOOK_SQL.ORDER_BY_TOKEN, params.id, await hashed(params.token)) ?? fail(404, 'not_found');
  const type = (await loadConfig(env, 'tickets', params.id)).types.find((t) => t.key === order.type);
  return [200, { ticket: type?.name ?? order.type, quantity: order.quantity, code: order.code, status: order.status, payUrl: order.status === 'unpaid' ? type?.payUrl ?? '' : '' }];
}

/**
 * A guest gives their ticket back from their own link. Free and not-yet-paid orders can; a paid one cannot, because the owner
 * took the money by their own means and must put it right themselves. The tickets go back and the next in line is told.
 */
async function cancelOrder({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.reply);
  await limit(request, env, now, 'read');
  const order = await one(env, BOOK_SQL.ORDER_BY_TOKEN, params.id, await hashed(data.token));
  if (!order || order.status === 'cancelled') fail(404, 'not_found');
  if (order.status === 'paid') fail(409, 'paid');
  await run(env, BOOK_SQL.ORDER_STATUS, 'cancelled', order.id);
  await run(env, BOOK_SQL.ORDER_CHECKIN, 0, order.id);
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'order-cancelled', id: params.id, ticket: order.type, quantity: order.quantity, at: now }),
    openUp(env, fetch, now, 'tickets', params.id, order.type),
  ]));
  return [200, { ok: true }];
}

/**
 * A guest hands their ticket to someone else from their own link. The ticket gets a new holder, a new code and a new link, so the old
 * QR code and link stop working at once; the new holder is emailed the ticket. It works for free, unpaid and paid tickets (no money
 * moves), but not for one that was already checked in or cancelled.
 */
async function transferOrder({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.order);
  await limit(request, env, now, 'order');
  const order = await one(env, BOOK_SQL.ORDER_BY_TOKEN, params.id, await hashed(data.token));
  if (!order || order.status === 'cancelled') fail(404, 'not_found');
  if (order.checked_in > 0) fail(409, 'used');
  const holder = { name: str(data.name, 100), email: email(data.email) };
  // A ticket can be handed on only so often, and one address can be written to only so often, so this is no way to send mail to strangers.
  await limitBy(env, now, 'transfer', `ticket:${order.id}`);
  await limitBy(env, now, 'transferto', holder.email.toLowerCase());
  const config = await loadConfig(env, 'tickets', params.id);
  const [token, hash] = await secret();
  const code = checkInCode();
  await run(env, BOOK_SQL.ORDER_TRANSFER, holder.name, holder.email, code, hash, guestLang(data), order.id);
  await later(ctx, Promise.all([
    notify(env, fetch, { type: 'order-transferred', id: params.id, ticket: order.type, quantity: order.quantity, name: holder.name, at: now }),
    mailGuest(env, fetch, 'ticket', { config, to: holder.email, lang: guestLang(data), hash: `#ticket=${token}`, code }),
  ]));
  return [200, { ok: true }];
}

// -- gift registry --

async function giftTotals(env, id) {
  const totals = new Map();
  for (const row of await rows(env, BOOK_SQL.CLAIM_TOTALS, id)) totals.set(row.item, { ...totals.get(row.item), [row.kind]: row.n });
  return totals;
}

async function getRegistry({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'registry', params.id);
  const totals = await giftTotals(env, params.id);
  // Only counts are public, never who chose what: a gift can stay a surprise.
  return [200, {
    title: config.title,
    items: config.items.map((gift) => {
      const { reserved = 0, purchased = 0, pledged = 0 } = totals.get(gift.key) ?? {};
      // A group gift is never used up: people keep chipping in, and only how many is shown.
      return { ...gift, reserved, purchased, pledged, left: gift.group ? 1 : Math.max(0, gift.wanted - reserved - purchased) };
    }),
  }];
}

async function postClaim({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.gift);
  if (data._hp) return [200, { ok: true }];
  const claim = { kind: ['reserved', 'purchased', 'pledged'].includes(data.kind) ? data.kind : fail(400, 'bad_request'), quantity: whole(data.quantity, 1, 1000, 1), name: str(data.name, 100), email: email(data.email), note: str(data.note, 500, { optional: true }) };
  await limit(request, env, now, 'gift');
  const gift = (await loadConfig(env, 'registry', params.id)).items.find((g) => g.key === params.item) ?? fail(404, 'not_found');
  // A group gift is only chipped in on, and an ordinary gift only reserved or bought.
  if ((claim.kind === 'pledged') !== gift.group) fail(400, 'bad_request');
  const [token, hash] = await secret();
  const { meta } = await run(env, BOOK_SQL.CLAIM_ADD, params.id, gift.key, gift.group ? 1 : claim.quantity, claim.kind, claim.name, claim.email, claim.note, hash, now, params.id, gift.key, gift.group ? 1 : claim.quantity, gift.group ? 1_000_000 : gift.wanted);
  if (!meta.changes) fail(409, 'taken');
  await later(ctx, notify(env, fetch, { type: 'gift', id: params.id, item: gift.name, ...claim, at: now }));
  return [201, { ok: true, token }];
}

/** Guests change their mind with the secret from when they chose: reserved becomes purchased, or the gift is released. */
async function changeClaim({ request, env, now, params }) {
  const data = await readBody(request, MAX.reply);
  await limit(request, env, now, 'gift');
  const claim = await one(env, BOOK_SQL.CLAIM_BY_TOKEN, params.id, await hashed(data.token)) ?? fail(404, 'not_found');
  if (data.kind === 'released') await run(env, BOOK_SQL.CLAIM_DELETE, claim.id);
  else if (data.kind === 'purchased' && claim.kind !== 'pledged') await run(env, BOOK_SQL.CLAIM_KIND, 'purchased', claim.id);
  else fail(400, 'bad_request');
  return [200, { ok: true }];
}

// -- admin: setup, lists, check-in and spreadsheets --

const kindOf = (value) => (KINDS.includes(value) ? value : fail(404, 'not_found'));

async function adminSetConfig({ request, env, now, params }) {
  const data = await readBody(request, MAX.admin);
  await run(env, BOOK_SQL.CFG_SET, kindOf(params.kind), params.id, JSON.stringify(CONFIGS[params.kind](data)), now);
  return [200, { ok: true }];
}

async function adminConfigs({ env, url }) {
  const kind = url.searchParams.get('kind') ?? '';
  return [200, { items: (await rows(env, BOOK_SQL.CFG_LIST, kind, kind)).map((c) => ({ kind: c.kind, id: c.id, config: JSON.parse(c.data), updated: c.updated })) }];
}

async function adminDeleteConfig({ env, params }) {
  const { meta } = await run(env, BOOK_SQL.CFG_DELETE, kindOf(params.kind), params.id);
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

/** The plain line at the foot of every message to guests: why they are getting it, and from whom. Sent in the guest's language. */
const NOTE_TEXT = {
  rsvp: {
    en: ["You are getting this email because you replied to the invitation for {title}.", "This message is only about that event and comes from {site}. Reply to this email to reach them."],
    de: ["Du bekommst diese E-Mail, weil du auf die Einladung zu {title} geantwortet hast.", "Diese Nachricht betrifft nur diese Veranstaltung und kommt von {site}. Antworte auf diese E-Mail, um sie zu erreichen."],
    es: ["Recibes este correo porque respondiste a la invitación a {title}.", "Este mensaje trata solo de ese evento y lo envía {site}. Responde a este correo para contactarles."],
    fr: ["Vous recevez cet e-mail parce que vous avez répondu à l’invitation à {title}.", "Ce message concerne uniquement cet événement et provient de {site}. Répondez à cet e-mail pour les joindre."],
    it: ["Ricevi questa email perché hai risposto all’invito a {title}.", "Questo messaggio riguarda solo quell’evento e arriva da {site}. Rispondi a questa email per contattarli."],
    ja: ["このメールは、{title} への招待に回答されたためお送りしています。", "このメッセージはそのイベントに関するものだけで、{site} から送られています。このメールに返信すると連絡できます。"],
    ko: ["{title} 초대에 답하셨기 때문에 이 이메일을 받으셨습니다.", "이 메시지는 해당 행사에 관한 내용만 담고 있으며 {site}에서 보냈습니다. 이 이메일에 답장하면 연락할 수 있습니다."],
    'pt-BR': ["Você recebe este e-mail porque respondeu ao convite para {title}.", "Esta mensagem é só sobre esse evento e vem de {site}. Responda a este e-mail para falar com eles."],
    'zh-Hans': ["你收到此邮件，是因为你回复了 {title} 的邀请。", "此消息仅与该活动有关，由 {site} 发送。回复此邮件即可联系对方。"],
  },
  tickets: {
    en: ["You are getting this email because you have a ticket for {title}.", "This message is only about that event and comes from {site}. Reply to this email to reach them."],
    de: ["Du bekommst diese E-Mail, weil du ein Ticket für {title} hast.", "Diese Nachricht betrifft nur diese Veranstaltung und kommt von {site}. Antworte auf diese E-Mail, um sie zu erreichen."],
    es: ["Recibes este correo porque tienes una entrada para {title}.", "Este mensaje trata solo de ese evento y lo envía {site}. Responde a este correo para contactarles."],
    fr: ["Vous recevez cet e-mail parce que vous avez un billet pour {title}.", "Ce message concerne uniquement cet événement et provient de {site}. Répondez à cet e-mail pour les joindre."],
    it: ["Ricevi questa email perché hai un biglietto per {title}.", "Questo messaggio riguarda solo quell’evento e arriva da {site}. Rispondi a questa email per contattarli."],
    ja: ["このメールは、{title} のチケットをお持ちのためお送りしています。", "このメッセージはそのイベントに関するものだけで、{site} から送られています。このメールに返信すると連絡できます。"],
    ko: ["{title} 티켓을 가지고 계셔서 이 이메일을 받으셨습니다.", "이 메시지는 해당 행사에 관한 내용만 담고 있으며 {site}에서 보냈습니다. 이 이메일에 답장하면 연락할 수 있습니다."],
    'pt-BR': ["Você recebe este e-mail porque tem um ingresso para {title}.", "Esta mensagem é só sobre esse evento e vem de {site}. Responda a este e-mail para falar com eles."],
    'zh-Hans': ["你收到此邮件，是因为你持有 {title} 的门票。", "此消息仅与该活动有关，由 {site} 发送。回复此邮件即可联系对方。"],
  },
  booking: {
    en: ["You are getting this email because you booked with {title}.", "This message is only about that event and comes from {site}. Reply to this email to reach them."],
    de: ["Du bekommst diese E-Mail, weil du bei {title} gebucht hast.", "Diese Nachricht betrifft nur diese Veranstaltung und kommt von {site}. Antworte auf diese E-Mail, um sie zu erreichen."],
    es: ["Recibes este correo porque hiciste una reserva con {title}.", "Este mensaje trata solo de ese evento y lo envía {site}. Responde a este correo para contactarles."],
    fr: ["Vous recevez cet e-mail parce que vous avez réservé auprès de {title}.", "Ce message concerne uniquement cet événement et provient de {site}. Répondez à cet e-mail pour les joindre."],
    it: ["Ricevi questa email perché hai prenotato con {title}.", "Questo messaggio riguarda solo quell’evento e arriva da {site}. Rispondi a questa email per contattarli."],
    ja: ["このメールは、{title} でご予約いただいたためお送りしています。", "このメッセージはそのイベントに関するものだけで、{site} から送られています。このメールに返信すると連絡できます。"],
    ko: ["{title}에 예약하셔서 이 이메일을 받으셨습니다.", "이 메시지는 해당 행사에 관한 내용만 담고 있으며 {site}에서 보냈습니다. 이 이메일에 답장하면 연락할 수 있습니다."],
    'pt-BR': ["Você recebe este e-mail porque fez uma reserva com {title}.", "Esta mensagem é só sobre esse evento e vem de {site}. Responda a este e-mail para falar com eles."],
    'zh-Hans': ["你收到此邮件，是因为你在 {title} 预约过。", "此消息仅与该活动有关，由 {site} 发送。回复此邮件即可联系对方。"],
  },
};

// -- a message from the owner to the people on a list --

/** The most people one site may write to in a day, whatever the lists are (a server can raise it with NOTIFY_DAILY_MAX). */
const NOTIFY_DAILY = 1000;

/**
 * One email from the owner to everyone on one of their lists (the people coming, the people with a ticket, the people with an
 * upcoming booking). It goes out one by one from the owner's own email service, so nobody sees anyone else; up to 500 people.
 */
async function adminNotify({ request, env, now, fetch }) {
  const data = await readBody(request, MAX.admin);
  // The people come only from this section's own list, never from the request: nothing in the body can name a recipient.
  const kind = ['booking', 'rsvp', 'tickets'].includes(data.kind) ? data.kind : fail(400, 'bad_request');
  const id = key(data.id);
  const subject = str(data.subject, 150).replace(/[\r\n]+/g, ' ');
  const text = str(data.message, 5000);
  const replyTo = email(data.replyTo);
  const config = await loadConfig(env, kind, id);
  if (!mailReady(env)) fail(409, 'mail_not_ready');
  // At most ten sends an hour for the whole site, and a set number of people a day.
  await limitBy(env, now, 'notify', 'site');
  const audience = data.audience === 'all' ? 'all' : 'some';
  const list = kind === 'rsvp' ? await rows(env, BOOK_SQL.NOTIFY_RSVP, id, audience)
    : kind === 'tickets' ? await rows(env, BOOK_SQL.NOTIFY_TICKETS, id, audience)
      : await rows(env, BOOK_SQL.NOTIFY_BOOKING, id, wall(now, config.zone).day);
  const day = `notify:${dayOf(now)}`;
  const cap = Number(env.NOTIFY_DAILY_MAX) > 0 ? Number(env.NOTIFY_DAILY_MAX) : NOTIFY_DAILY;
  await run(env, BOOK_SQL.NOTIFY_ADD, day, String(list.length));
  if (Number((await one(env, BOOK_SQL.NOTIFY_GET, day)).value) > cap) {
    await run(env, BOOK_SQL.NOTIFY_ADD, day, String(-list.length));
    fail(429, 'daily_limit');
  }
  const site = (await settings(env)).siteName || (config.page ? new URL(config.page).hostname : '') || config.title || id;
  const name = config.title || site;
  let sent = 0;
  for (const { email: to, lang: language } of list) {
    const [why, tail] = NOTE_TEXT[kind][lang(language)].map((part) => part.replaceAll('{title}', name).replaceAll('{site}', site));
    if (await sendMail(env, fetch, { to, replyTo, subject: `[${site}] ${subject}`, text: `${text}\n\n--\n${why}\n${tail}` })) sent++;
  }
  return [200, { ok: true, sent, total: list.length }];
}

// -- the owner's calendar: a private address a calendar app can subscribe to --

/** The secret in a calendar address. It cannot be guessed, and changes if the server's SALT does. */
const calendarToken = async (env, id) => {
  const turn = Number((await one(env, BOOK_SQL.CAL_GEN, `calendar:${id}`))?.value ?? 0);
  return hmac(env.SALT, turn ? `calendar|${id}|${turn}` : `calendar|${id}`);
};
const icsText = (text) => String(text ?? '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const icsLine = (line) => (line.length <= 70 ? line : `${line.slice(0, 70)}${line.slice(70).match(/.{1,69}/g).map((part) => `\r\n ${part}`).join('')}`);

async function adminCalendar({ env, url }) {
  const id = key(forId(url));
  await loadConfig(env, 'booking', id);
  return [200, { path: `/cal/${id}/${await calendarToken(env, id)}.ics` }];
}

/** A new secret for the calendar address: the old address stops working at once. */
async function rotateCalendar({ env, url }) {
  const id = key(forId(url));
  await loadConfig(env, 'booking', id);
  const turn = Number((await one(env, BOOK_SQL.CAL_GEN, `calendar:${id}`))?.value ?? 0) + 1;
  await run(env, SQL.MSET_PUT, `calendar:${id}`, String(turn));
  return [200, { path: `/cal/${id}/${await calendarToken(env, id)}.ics` }];
}

/** Upcoming bookings as a calendar file, for the owner's phone or computer. Opened by the secret address alone. */
async function calendarFeed({ env, now, params, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'booking', params.id);
  if (!(await safeEqual(params.token, await calendarToken(env, params.id)))) fail(404, 'not_found');
  const from = plusDays(wall(now, config.zone).day, -1);
  const events = (await rows(env, BOOK_SQL.BOOKING_LIST, params.id, params.id, from, 1000)).filter((b) => b.status === 'booked').map((b) => {
    const start = Date.parse(`${b.day}T${b.time}:00Z`);
    const local = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, 15);
    return ['BEGIN:VEVENT', `UID:booking-${b.id}-${params.id}@lightpost`, `DTSTAMP:${local(now)}Z`, `DTSTART:${local(start)}`, `DTEND:${local(start + config.slot * 60000)}`,
      icsLine(`SUMMARY:${icsText(b.resource ? `${b.name} · ${b.resource}` : b.name)}`), icsLine(`DESCRIPTION:${icsText([b.email, b.phone, b.note].filter(Boolean).join('\n'))}`), 'END:VEVENT'].join('\r\n');
  });
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lightpost//Bookings//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(config.title || params.id)}`, `X-WR-TIMEZONE:${config.zone}`, ...events, 'END:VCALENDAR', ''].join('\r\n');
  return [200, { binary: body, headers: { 'content-type': 'text/calendar; charset=utf-8' } }];
}

const forId = (url) => url.searchParams.get('id') ?? '';

async function adminBookings({ env, url }) {
  const id = forId(url);
  const from = realDay(url.searchParams.get('from')) ? url.searchParams.get('from') : '0000-00-00';
  return [200, { items: await rows(env, BOOK_SQL.BOOKING_LIST, id, id, from, count(url, 200)) }];
}

async function cancelAdminBooking({ env, ctx, now, fetch, params }) {
  const booking = await one(env, BOOK_SQL.BOOKING_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.BOOKING_STATUS, 'cancelled', booking.id);
  if (booking.status === 'booked') await later(ctx, openUp(env, fetch, now, 'booking', booking.cfg, `${booking.day}|${booking.time}`));
  return [200, { ok: true }];
}

const parties = (list) => list.map((r) => ({ ...r, party: JSON.parse(r.party) }));

async function adminRsvps({ env, url }) {
  const id = forId(url);
  const found = parties(await rows(env, BOOK_SQL.RSVP_LIST, id, id, count(url, 200)));
  return [200, { items: found, attending: found.filter((r) => r.attending === 'yes').reduce((sum, r) => sum + r.guests, 0) }];
}

/** Where a guest sits: a seat or a table, in the owner's words. It shows on the guest's personal link. */
async function adminSeat({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  const seat = str(data.seat, 60, { optional: true });
  const found = await one(env, BOOK_SQL.RSVP_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.RSVP_SEAT, seat, Number(params.n));
  return [200, { ok: true, cfg: found.cfg, seat }];
}

async function adminDeleteRsvp({ env, ctx, now, fetch, params }) {
  const found = await one(env, BOOK_SQL.RSVP_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.RSVP_DELETE, Number(params.n));
  if (found.attending === 'yes') await later(ctx, openUp(env, fetch, now, 'rsvp', found.cfg, ''));
  return [200, { ok: true }];
}

async function adminOrders({ env, url }) {
  const id = forId(url);
  return [200, { items: await rows(env, BOOK_SQL.ORDER_LIST, id, id, count(url, 200)) }];
}

const orderStatus = (status) => async ({ env, ctx, now, fetch, params }) => {
  const order = await one(env, BOOK_SQL.ORDER_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.ORDER_STATUS, status, order.id);
  if (status === 'cancelled') {
    await run(env, BOOK_SQL.ORDER_CHECKIN, 0, order.id);
    if (order.status !== 'cancelled') await later(ctx, openUp(env, fetch, now, 'tickets', order.cfg, order.type));
  }
  return [200, { ok: true }];
};

/** Let some or all of an order's people in; a count past the order, or on a cancelled order, is refused. */
async function checkIn(env, order, people) {
  const total = Number.isInteger(people) ? people : order.quantity;
  if (order.status === 'cancelled' || total < 0 || total > order.quantity) fail(400, 'bad_request');
  await run(env, BOOK_SQL.ORDER_CHECKIN, total, order.id);
  return [200, { ok: true, checkedIn: total, quantity: order.quantity }];
}

async function adminCheckIn({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  const order = await one(env, BOOK_SQL.ORDER_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  return checkIn(env, order, data.people);
}

/** At the door: a code typed or scanned finds the order, and a first call lets everyone in. */
async function adminCheckInCode({ request, env }) {
  const data = await readBody(request, MAX.admin);
  const id = str(data.id, 40, { optional: true });
  const order = await one(env, BOOK_SQL.ORDER_BY_CODE, str(data.code, 24).replace(/[^A-Za-z0-9]/g, '').toUpperCase(), id, id) ?? fail(404, 'not_found');
  const [status, body] = await checkIn(env, order, data.people);
  return [status, { ...body, name: order.name, type: order.type, status: order.status, already: order.checked_in }];
}

async function adminClaims({ env, url }) {
  const id = forId(url);
  return [200, { items: await rows(env, BOOK_SQL.CLAIM_LIST, id, id, count(url, 200)) }];
}

/** The owner marks a reserved gift as bought (it arrived, or they saw it was bought); a chip-in for a group gift stays a pledge. */
async function adminClaimBought({ env, params }) {
  const claim = await one(env, BOOK_SQL.CLAIM_OWNER, Number(params.n)) ?? fail(404, 'not_found');
  if (claim.kind === 'pledged') fail(409, 'pledged');
  await run(env, BOOK_SQL.CLAIM_KIND, 'purchased', claim.id);
  return [200, { ok: true }];
}
async function adminDeleteClaim({ env, params }) {
  const { meta } = await run(env, BOOK_SQL.CLAIM_DELETE, Number(params.n));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

async function adminWaitlist({ env, url }) {
  const id = forId(url);
  return [200, { items: await rows(env, BOOK_SQL.WAIT_LIST, id, id, count(url, 200)) }];
}

async function adminDeleteWait({ env, params }) {
  const { meta } = await run(env, BOOK_SQL.WAIT_DELETE, Number(params.n));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

const exportOf = (head, load, line) => async ({ env, url }) => {
  const id = forId(url);
  return [200, table(head, (await load(env, id)).map(line))];
};

const exportBookings = exportOf(['id', 'page', 'day', 'time', 'room', 'name', 'email', 'phone', 'note', 'status', 'booked'],
  (env, id) => rows(env, BOOK_SQL.BOOKING_LIST, id, id, '0000-00-00', 10000),
  (b) => [b.id, b.cfg, b.day, b.time, b.resource, b.name, b.email, b.phone, b.note, b.status, stamp(b.at)]);

const exportRsvps = exportOf(['page', 'name', 'email', 'answer', 'guests', 'people and meals', 'seat or table', 'note', 'answered'],
  (env, id) => rows(env, BOOK_SQL.RSVP_LIST, id, id, 10000),
  (r) => [r.cfg, r.name, r.email, r.attending, r.guests, JSON.parse(r.party).map((p) => (p.meal ? `${p.name} (${p.meal})` : p.name)).join('; '), r.seat, r.note, stamp(r.updated)]);

const exportOrders = exportOf(['page', 'code', 'name', 'email', 'ticket', 'people', 'status', 'checked in', 'ordered'],
  (env, id) => rows(env, BOOK_SQL.ORDER_LIST, id, id, 10000),
  (o) => [o.cfg, o.code, o.name, o.email, o.type, o.quantity, o.status, o.checked_in, stamp(o.at)]);

const exportWaitlist = exportOf(['page', 'for', 'item', 'how many', 'name', 'email', 'asked', 'told'],
  (env, id) => rows(env, BOOK_SQL.WAIT_LIST, id, id, 10000),
  (w) => [w.cfg, w.kind, w.item, w.quantity, w.name, w.email, stamp(w.at), w.notified ? stamp(w.notified) : '']);

/**
 * One line for each person who chose gifts, for writing thank-you notes: who they are, and what they gave (a reservation is marked
 * as one, since it may not have been bought yet). Gift names come from the setup, the key if the setup is gone.
 */
export const thanksRows = (claims, names) => {
  const people = new Map();
  for (const c of claims) {
    const who = people.get(c.email) ?? { name: c.name, email: c.email, gifts: [] };
    const gift = names.get(`${c.cfg}|${c.item}`) ?? c.item;
    who.gifts.push(`${gift}${c.quantity > 1 ? ` ×${c.quantity}` : ''}${c.kind === 'purchased' ? '' : ` (${c.kind === 'pledged' ? 'chipped in' : 'reserved'}${c.kind === 'pledged' && c.note ? `: ${c.note}` : ''})`}`);
    people.set(c.email, who);
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
};

async function exportThanks({ env, url }) {
  const id = forId(url);
  const names = new Map();
  for (const row of await rows(env, BOOK_SQL.CFG_LIST, 'registry', 'registry')) {
    for (const gift of JSON.parse(row.data).items) names.set(`${row.id}|${gift.key}`, gift.name);
  }
  const people = thanksRows(await rows(env, BOOK_SQL.CLAIM_LIST, id, id, 10000), names);
  return [200, table(['name', 'email', 'gifts'], people.map((p) => [p.name, p.email, p.gifts.join('; ')]))];
}

const exportRegistry = exportOf(['page', 'gift', 'how many', 'status', 'name', 'email', 'note', 'chosen'],
  (env, id) => rows(env, BOOK_SQL.CLAIM_LIST, id, id, 10000),
  (c) => [c.cfg, c.item, c.quantity, c.kind, c.name, c.email, c.note, stamp(c.at)]);

// ---- routing --------------------------------------------------------------------------

const P = (pattern) => new RegExp(`^${pattern}$`);
// ---- members: sign-in, locked content, orders and subscriptions -----------------------
//
// Visitors who sign up to the owner's site. Sign-in is passwordless (an emailed link or a
// one-time code), with an optional password. A session is a random secret kept only as a
// hash. Locked pages, sections and files live only in the database and are handed out only
// to a member who may open them: the published page carries a placeholder, never the words.
// Payments are never taken here: the owner's payment provider tells this Worker (a signed
// webhook) who paid, who renewed and who left, and access follows. See docs/edge-api.md.
// Bindings added: MAIL_PROVIDER / MAIL_KEY / MAIL_FROM / MAIL_TARGET, STRIPE_WEBHOOK_SECRET,
// GUMROAD_SECRET, HOOK_SECRET, STRIPE_KEY, MANAGE_URL_STRIPE, MANAGE_URL_GUMROAD (all optional).

const GRACE = 3 * DAY;
const SESSION_LIFE = 30 * DAY;
const LOGIN_LIFE = 15 * MINUTE;
const INVITE_LIFE = 7 * DAY;
const KEEP_LOG = 180 * DAY;
const PBKDF2_ROUNDS = 100_000; // the most a Worker allows
const SESSION_COOKIE = '__Host-lp_session';
const LANGS = ['en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans'];
const MEMBER_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NAME = /^[a-z0-9][a-z0-9-]{0,29}$/;
const ACCESS_KINDS = ['tier', 'group', 'product'];

Object.assign(LIMITS, { transfer: 3, transferto: 3, login: 10, mail: 5, verify: 20, pwfail: 10, mread: 240, mwrite: 60, hook: 600, content: 300, feed: 60, redeem: 20, giftfail: 10, comments: 120 });
Object.assign(MAX, { member: 5_000, hook: 200_000, content: 800_000, import: 400_000 });

export const MEMBER_SQL = {
  MEMBER_BY_EMAIL: 'SELECT id, email, name, status, pw_salt, pw_hash, profile, joined, seen FROM members WHERE email = ?',
  MEMBER_BY_ID: 'SELECT id, email, name, status, pw_salt, pw_hash, profile, joined, seen FROM members WHERE id = ?',
  MEMBER_ADD: 'INSERT OR IGNORE INTO members (email, name, status, joined, source) VALUES (?, ?, ?, ?, ?)',
  MEMBER_UPSERT: "INSERT INTO members (email, name, status, joined, source) VALUES (?, ?, 'active', ?, 'import') ON CONFLICT(email) DO UPDATE SET name = CASE WHEN excluded.name != '' THEN excluded.name ELSE name END",
  MEMBER_COUNT: 'SELECT COUNT(*) AS n FROM members',
  MEMBER_EDIT: 'UPDATE members SET name = ?, status = ?, email = ? WHERE id = ?',
  MEMBER_PROFILE: 'UPDATE members SET name = ?, profile = ? WHERE id = ?',
  MEMBER_SEEN: "UPDATE members SET seen = ?, status = CASE WHEN status = 'pending' THEN 'active' ELSE status END WHERE id = ?",
  MEMBER_PASSWORD: 'UPDATE members SET pw_salt = ?, pw_hash = ? WHERE id = ?',
  MEMBER_EMAIL: 'UPDATE members SET email = ? WHERE id = ?',
  MEMBER_LIST: "SELECT id, email, name, status, joined, seen, source FROM members WHERE (? = '' OR email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\') ORDER BY id DESC LIMIT ? OFFSET ?",
  MEMBER_DELETE: 'DELETE FROM members WHERE id = ?',
  MEMBER_ERASE: [
    'DELETE FROM member_access WHERE member_id = ?', 'DELETE FROM member_logins WHERE member_id = ?', 'DELETE FROM member_sessions WHERE member_id = ?',
    'DELETE FROM member_orders WHERE member_id = ?', 'DELETE FROM member_subs WHERE member_id = ?', 'DELETE FROM member_log WHERE member_id = ?', 'DELETE FROM member_progress WHERE member_id = ?', 'DELETE FROM member_comments WHERE member_id = ?',
    // A redeemed code stays used, with nobody's id on it.
    'UPDATE member_gifts SET redeemed_by = -1 WHERE redeemed_by = ?',
  ],
  ACCESS_OF: 'SELECT kind, name, until, source FROM member_access WHERE member_id = ?',
  ACCESS_RANGE: 'SELECT member_id, kind, name, until, source FROM member_access WHERE member_id >= ? AND member_id <= ?',
  ACCESS_SET: 'INSERT OR REPLACE INTO member_access (member_id, kind, name, until, source, ref) VALUES (?, ?, ?, ?, ?, ?)',
  ACCESS_SET_BY_EMAIL: 'INSERT OR REPLACE INTO member_access (member_id, kind, name, until, source, ref) VALUES ((SELECT id FROM members WHERE email = ?), ?, ?, ?, ?, \'\')',
  ACCESS_REVOKE: 'DELETE FROM member_access WHERE member_id = ? AND kind = ? AND name = ?',
  ACCESS_REVOKE_REF: 'DELETE FROM member_access WHERE member_id = ? AND source = ? AND ref = ?',
  LOGIN_SET: 'INSERT OR REPLACE INTO member_logins (member_id, link_hash, code_hash, kind, expires, tries, extra) VALUES (?, ?, ?, ?, ?, 0, ?)',
  LOGIN_BY_LINK: 'SELECT member_id, kind, expires, extra FROM member_logins WHERE link_hash = ?',
  LOGIN_OF: 'SELECT member_id, code_hash, kind, expires, tries, extra FROM member_logins WHERE member_id = ?',
  LOGIN_TRY: 'UPDATE member_logins SET tries = tries + 1 WHERE member_id = ?',
  LOGIN_DELETE: 'DELETE FROM member_logins WHERE member_id = ?',
  SESSION_ADD: 'INSERT INTO member_sessions (hash, member_id, created, expires) VALUES (?, ?, ?, ?)',
  SESSION_GET: 'SELECT member_id, expires FROM member_sessions WHERE hash = ?',
  SESSION_DELETE: 'DELETE FROM member_sessions WHERE hash = ?',
  SESSION_DELETE_OTHERS: 'DELETE FROM member_sessions WHERE member_id = ? AND hash != ?',
  SESSION_DELETE_ALL: 'DELETE FROM member_sessions WHERE member_id = ?',
  SESSION_PRUNE: 'DELETE FROM member_sessions WHERE expires < ?',
  MSET_ALL: 'SELECT key, value FROM member_settings',
  MSET_PUT: 'INSERT OR REPLACE INTO member_settings (key, value) VALUES (?, ?)',
  MSET_ONE: 'SELECT value FROM member_settings WHERE key = ?',
  CONTENT_GET: 'SELECT id, kind, title, rule, type, html, chunks, size FROM member_content WHERE id = ?',
  CONTENT_SET: 'INSERT OR REPLACE INTO member_content (id, kind, title, rule, type, html, source, chunks, size, updated, meta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  CONTENT_POSTS: "SELECT id, title, rule, html, meta FROM member_content WHERE kind = 'post' ORDER BY updated DESC LIMIT 200",
  MEMBER_FEED_SET: 'UPDATE members SET feed_hash = ? WHERE id = ?',
  MEMBER_BY_FEED: "SELECT id, email, name, status, joined FROM members WHERE feed_hash = ? AND feed_hash != ''",
  CONTENT_LIST: 'SELECT id, kind, title, rule, type, chunks, size, updated FROM member_content ORDER BY id',
  CONTENT_SOURCE: 'SELECT id, kind, title, rule, source FROM member_content WHERE id = ?',
  CONTENT_DELETE: 'DELETE FROM member_content WHERE id = ?',
  CHUNK_SET: 'INSERT OR REPLACE INTO member_chunks (id, n, data) VALUES (?, ?, ?)',
  CHUNKS_GET: 'SELECT data FROM member_chunks WHERE id = ? ORDER BY n',
  CHUNKS_DELETE: 'DELETE FROM member_chunks WHERE id = ?',
  LOG_ADD: 'INSERT INTO member_log (at, member_id, what, target) VALUES (?, ?, ?, ?)',
  LOG_PRUNE: 'DELETE FROM member_log WHERE at < ?',
  LOG_LIST: "SELECT l.id, l.at, l.member_id, m.email, l.what, l.target FROM member_log l LEFT JOIN members m ON m.id = l.member_id WHERE (? = 0 OR l.member_id = ?) AND (? = '' OR l.target = ?) ORDER BY l.id DESC LIMIT ?",
  MORDER_ADD: 'INSERT OR IGNORE INTO member_orders (member_id, provider, ref, alt, title, product, amount, currency, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ORDERS_OF: 'SELECT id, provider, title, product, amount, currency, status, at FROM member_orders WHERE member_id = ? ORDER BY id DESC LIMIT 200',
  ORDER_FIND: 'SELECT id, member_id, product, provider, status FROM member_orders WHERE provider = ? AND (ref = ? OR (alt != \'\' AND alt = ?))',
  MORDER_STATUS: 'UPDATE member_orders SET status = ? WHERE id = ?',
  SUB_UPSERT: "INSERT INTO member_subs (member_id, provider, ext, customer, plan, status, renews, cancel_at_end, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(provider, ext) DO UPDATE SET status = excluded.status, cancel_at_end = excluded.cancel_at_end, renews = CASE WHEN excluded.renews > 0 THEN excluded.renews ELSE renews END, plan = CASE WHEN excluded.plan != '' THEN excluded.plan ELSE plan END, customer = CASE WHEN excluded.customer != '' THEN excluded.customer ELSE customer END",
  SUB_BY_EXT: 'SELECT id, member_id, plan, customer, renews, status FROM member_subs WHERE provider = ? AND ext = ?',
  SUBS_OF: 'SELECT id, provider, ext, customer, plan, status, renews, cancel_at_end, at FROM member_subs WHERE member_id = ? ORDER BY id DESC',
  SUB_OF: 'SELECT id, provider, ext, customer, plan FROM member_subs WHERE member_id = ? AND id = ?',
  SUB_FLAG: 'UPDATE member_subs SET cancel_at_end = ? WHERE id = ?',
  SUBS_BILLING: "SELECT id, provider, ext FROM member_subs WHERE member_id = ? AND status IN ('active', 'past_due') AND cancel_at_end = 0",
  PROGRESS_OF: "SELECT p.content_id AS id, c.title, p.at FROM member_progress p JOIN member_content c ON c.id = p.content_id WHERE p.member_id = ? ORDER BY p.at DESC LIMIT 500",
  PROGRESS_SET: 'INSERT OR IGNORE INTO member_progress (member_id, content_id, at) VALUES (?, ?, ?)',
  PROGRESS_CLEAR: 'DELETE FROM member_progress WHERE member_id = ? AND content_id = ?',
  EXPIRING_DUE: "SELECT a.member_id, m.email FROM member_access a JOIN members m ON m.id = a.member_id WHERE a.until > ? AND a.until <= ? AND a.reminded != a.until AND a.source IN ('manual', 'gift', 'import') AND m.status != 'blocked' GROUP BY a.member_id ORDER BY MIN(a.until) LIMIT 50",
  EXPIRING_SOONEST: "SELECT MIN(until) AS until FROM member_access WHERE member_id = ? AND until > ? AND until <= ? AND reminded != until AND source IN ('manual', 'gift', 'import')",
  EXPIRING_MARK: "UPDATE member_access SET reminded = until WHERE member_id = ? AND until > ? AND until <= ? AND source IN ('manual', 'gift', 'import')",
  COMMENTS_OF: "SELECT c.id, c.member_id, c.body, c.at, m.name FROM member_comments c JOIN members m ON m.id = c.member_id WHERE c.thread = ? AND c.status = 'visible' AND m.status != 'blocked' ORDER BY c.id LIMIT 300",
  COMMENT_ADD: 'INSERT INTO member_comments (thread, member_id, body, at, status) VALUES (?, ?, ?, ?, ?)',
  COMMENT_RECENT: 'SELECT COUNT(*) AS n FROM member_comments WHERE member_id = ? AND at > ?',
  COMMENT_OWN_DELETE: 'DELETE FROM member_comments WHERE id = ? AND member_id = ?',
  COMMENTS_LIST_MINE: 'SELECT id, thread, body, at, status FROM member_comments WHERE member_id = ? ORDER BY id DESC LIMIT 100',
  COMMENTS_MINE: 'SELECT thread, body, at, status FROM member_comments WHERE member_id = ? ORDER BY id DESC LIMIT 500',
  COMMENTS_ADMIN: 'SELECT c.id, c.thread, c.body, c.at, c.status, m.email FROM member_comments c LEFT JOIN members m ON m.id = c.member_id WHERE (? = \'\' OR c.status = ?) ORDER BY c.id DESC LIMIT ?',
  COMMENT_STATUS: 'UPDATE member_comments SET status = ? WHERE id = ?',
  COMMENT_DELETE: 'DELETE FROM member_comments WHERE id = ?',
  GIFT_ADD: 'INSERT INTO member_gifts (code_hash, kind, name, days, note, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?)',
  GIFT_TAKE: 'UPDATE member_gifts SET redeemed_by = ?, redeemed_at = ? WHERE code_hash = ? AND redeemed_by = 0 AND (expires = 0 OR expires > ?) RETURNING id, kind, name, days',
  GIFT_LIST: 'SELECT g.id, g.kind, g.name, g.days, g.note, g.created, g.expires, g.redeemed_by, g.redeemed_at, m.email AS redeemer FROM member_gifts g LEFT JOIN members m ON m.id = g.redeemed_by ORDER BY g.id DESC LIMIT 200',
  GIFT_DELETE: 'DELETE FROM member_gifts WHERE id = ? AND redeemed_by = 0',
};
Object.assign(SQL, MEMBER_SQL);

// ---- what an email says, in each language the editor speaks ---------------------------
// {site} the website's name, {link} the sign-in link, {code} the one-time code, {minutes} how long it lasts.

const MAIL_TEXT = {
  login: {
    en: ['Your sign-in link for {site}', 'Open this link to sign in to {site}:\n\n{link}\n\nOr type this code: {code}\n\nIt works once and stops working in {minutes} minutes. If you did not ask for it, you can ignore this message.'],
    de: ['Dein Anmeldelink für {site}', 'Öffne diesen Link, um dich bei {site} anzumelden:\n\n{link}\n\nOder gib diesen Code ein: {code}\n\nEr gilt einmal und läuft in {minutes} Minuten ab. Wenn du ihn nicht angefordert hast, ignoriere diese Nachricht.'],
    es: ['Tu enlace para entrar en {site}', 'Abre este enlace para entrar en {site}:\n\n{link}\n\nO escribe este código: {code}\n\nSolo sirve una vez y caduca en {minutes} minutos. Si no lo pediste, ignora este mensaje.'],
    fr: ['Votre lien de connexion pour {site}', 'Ouvrez ce lien pour vous connecter à {site} :\n\n{link}\n\nOu saisissez ce code : {code}\n\nIl ne sert qu’une fois et expire dans {minutes} minutes. Si vous ne l’avez pas demandé, ignorez ce message.'],
    it: ['Il tuo link di accesso a {site}', 'Apri questo link per accedere a {site}:\n\n{link}\n\nOppure inserisci questo codice: {code}\n\nVale una volta sola e scade tra {minutes} minuti. Se non l’hai chiesto, ignora questo messaggio.'],
    ja: ['{site} のログインリンク', '次のリンクを開くと {site} にログインできます:\n\n{link}\n\nまたはこのコードを入力してください: {code}\n\n1回のみ有効で、{minutes}分後に無効になります。心当たりがない場合は、このメッセージを無視してください。'],
    ko: ['{site} 로그인 링크', '아래 링크를 열면 {site}에 로그인할 수 있습니다:\n\n{link}\n\n또는 이 코드를 입력하세요: {code}\n\n한 번만 사용할 수 있으며 {minutes}분 후 만료됩니다. 요청하지 않으셨다면 이 메시지를 무시하세요.'],
    'pt-BR': ['Seu link de acesso a {site}', 'Abra este link para entrar em {site}:\n\n{link}\n\nOu digite este código: {code}\n\nFunciona uma vez e expira em {minutes} minutos. Se você não pediu, ignore esta mensagem.'],
    'zh-Hans': ['{site} 的登录链接', '打开此链接即可登录 {site}：\n\n{link}\n\n或输入此验证码：{code}\n\n仅可使用一次，{minutes} 分钟后失效。如果这不是你本人的操作，请忽略此邮件。'],
  },
  invite: {
    en: ['You are invited to {site}', 'You have been invited to join {site}. Open this link to set up your account:\n\n{link}\n\nOr type this code: {code}\n\nThe link works once and stops working in 7 days.'],
    de: ['Du bist zu {site} eingeladen', 'Du wurdest zu {site} eingeladen. Öffne diesen Link, um dein Konto einzurichten:\n\n{link}\n\nOder gib diesen Code ein: {code}\n\nDer Link gilt einmal und läuft in 7 Tagen ab.'],
    es: ['Te invitamos a {site}', 'Te han invitado a unirte a {site}. Abre este enlace para crear tu cuenta:\n\n{link}\n\nO escribe este código: {code}\n\nEl enlace sirve una vez y caduca en 7 días.'],
    fr: ['Vous êtes invité(e) sur {site}', 'Vous avez été invité(e) à rejoindre {site}. Ouvrez ce lien pour créer votre compte :\n\n{link}\n\nOu saisissez ce code : {code}\n\nLe lien ne sert qu’une fois et expire dans 7 jours.'],
    it: ['Sei invitato a {site}', 'Sei stato invitato a unirti a {site}. Apri questo link per creare il tuo account:\n\n{link}\n\nOppure inserisci questo codice: {code}\n\nIl link vale una volta sola e scade tra 7 giorni.'],
    ja: ['{site} への招待', '{site} に招待されました。次のリンクを開いてアカウントを設定してください:\n\n{link}\n\nまたはこのコードを入力してください: {code}\n\nリンクは1回のみ有効で、7日後に無効になります。'],
    ko: ['{site}에 초대되었습니다', '{site}에 초대되었습니다. 아래 링크를 열어 계정을 설정하세요:\n\n{link}\n\n또는 이 코드를 입력하세요: {code}\n\n링크는 한 번만 사용할 수 있으며 7일 후 만료됩니다.'],
    'pt-BR': ['Você foi convidado para {site}', 'Você foi convidado para {site}. Abra este link para criar sua conta:\n\n{link}\n\nOu digite este código: {code}\n\nO link funciona uma vez e expira em 7 dias.'],
    'zh-Hans': ['邀请你加入 {site}', '你被邀请加入 {site}。打开此链接即可设置账户：\n\n{link}\n\n或输入此验证码：{code}\n\n链接仅可使用一次，7 天后失效。'],
  },
  email: {
    en: ['Confirm your new email for {site}', 'Open this link to confirm this address for your {site} account:\n\n{link}\n\nOr type this code: {code}\n\nIf you did not ask for this, ignore this message and nothing changes.'],
    de: ['Bestätige deine neue E-Mail-Adresse für {site}', 'Öffne diesen Link, um diese Adresse für dein Konto bei {site} zu bestätigen:\n\n{link}\n\nOder gib diesen Code ein: {code}\n\nWenn du das nicht angefordert hast, ignoriere diese Nachricht; es ändert sich nichts.'],
    es: ['Confirma tu nuevo correo para {site}', 'Abre este enlace para confirmar esta dirección en tu cuenta de {site}:\n\n{link}\n\nO escribe este código: {code}\n\nSi no lo pediste, ignora este mensaje y no cambiará nada.'],
    fr: ['Confirmez votre nouvelle adresse pour {site}', 'Ouvrez ce lien pour confirmer cette adresse pour votre compte {site} :\n\n{link}\n\nOu saisissez ce code : {code}\n\nSi vous ne l’avez pas demandé, ignorez ce message : rien ne change.'],
    it: ['Conferma il tuo nuovo indirizzo per {site}', 'Apri questo link per confermare questo indirizzo per il tuo account {site}:\n\n{link}\n\nOppure inserisci questo codice: {code}\n\nSe non l’hai chiesto, ignora questo messaggio: non cambierà nulla.'],
    ja: ['{site} の新しいメールアドレスの確認', '{site} のアカウントにこのアドレスを使うには、次のリンクを開いてください:\n\n{link}\n\nまたはこのコードを入力してください: {code}\n\n心当たりがない場合は無視してください。何も変更されません。'],
    ko: ['{site}의 새 이메일 확인', '{site} 계정에 이 주소를 사용하려면 아래 링크를 여세요:\n\n{link}\n\n또는 이 코드를 입력하세요: {code}\n\n요청하지 않으셨다면 무시하세요. 아무것도 바뀌지 않습니다.'],
    'pt-BR': ['Confirme seu novo e-mail para {site}', 'Abra este link para confirmar este endereço na sua conta de {site}:\n\n{link}\n\nOu digite este código: {code}\n\nSe você não pediu, ignore esta mensagem e nada muda.'],
    'zh-Hans': ['确认你在 {site} 的新邮箱', '打开此链接，将此邮箱用于你的 {site} 账户：\n\n{link}\n\n或输入此验证码：{code}\n\n如果这不是你本人的操作，请忽略此邮件，账户不会有任何变化。'],
  },
  gift: {
    en: ["A gift for you from {site}", "Someone has given you a membership at {site}.{note}\n\nTo use it, sign in at {link} and enter this gift code in \"Redeem a gift code\":\n\n{code}\n\nThe code works once."],
    de: ["Ein Geschenk für dich von {site}", "Jemand hat dir eine Mitgliedschaft bei {site} geschenkt.{note}\n\nMelde dich zum Einlösen unter {link} an und gib diesen Geschenkcode unter „Geschenkcode einlösen“ ein:\n\n{code}\n\nDer Code gilt einmal."],
    es: ["Un regalo para ti de {site}", "Alguien te ha regalado una membresía en {site}.{note}\n\nPara usarla, entra en {link} e introduce este código de regalo en «Canjear un código de regalo»:\n\n{code}\n\nEl código sirve una sola vez."],
    fr: ["Un cadeau pour vous de la part de {site}", "Quelqu’un vous offre un abonnement à {site}.{note}\n\nPour en profiter, connectez-vous sur {link} et saisissez ce code cadeau dans « Utiliser un code cadeau » :\n\n{code}\n\nLe code ne sert qu’une fois."],
    it: ["Un regalo per te da {site}", "Qualcuno ti ha regalato un abbonamento a {site}.{note}\n\nPer usarlo, accedi su {link} e inserisci questo codice regalo in «Riscatta un codice regalo»:\n\n{code}\n\nIl codice vale una volta sola."],
    ja: ["{site} からのギフト", "{site} のメンバーシップがプレゼントされました。{note}\n\n使うには {link} にログインし、「ギフトコードを使う」に次のコードを入力してください:\n\n{code}\n\nコードは1回のみ有効です。"],
    ko: ["{site}에서 보낸 선물", "누군가 {site} 멤버십을 선물했습니다.{note}\n\n사용하려면 {link}에 로그인한 뒤 '선물 코드 사용'에 아래 코드를 입력하세요:\n\n{code}\n\n코드는 한 번만 사용할 수 있습니다."],
    'pt-BR': ["Um presente para você de {site}", "Alguém lhe deu uma assinatura de {site}.{note}\n\nPara usar, entre em {link} e digite este código de presente em “Resgatar um código de presente”:\n\n{code}\n\nO código funciona uma vez."],
    'zh-Hans': ["来自 {site} 的礼物", "有人送了你 {site} 的会员资格。{note}\n\n请在 {link} 登录，并在“兑换礼品码”中输入以下礼品码：\n\n{code}\n\n礼品码仅可使用一次。"],
  },
  booked: {
    en: ["Your booking: {title}", "You are booked for {when}.\n\nTo see it, change the time or cancel it, open this link:\n\n{link}"],
    de: ["Deine Buchung: {title}", "Du bist für {when} gebucht.\n\nUm sie anzusehen, die Zeit zu ändern oder zu stornieren, öffne diesen Link:\n\n{link}"],
    es: ["Tu reserva: {title}", "Tienes una reserva para {when}.\n\nPara verla, cambiar la hora o cancelarla, abre este enlace:\n\n{link}"],
    fr: ["Votre réservation : {title}", "Vous êtes inscrit(e) pour {when}.\n\nPour la consulter, changer l’heure ou l’annuler, ouvrez ce lien :\n\n{link}"],
    it: ["La tua prenotazione: {title}", "Sei prenotato per {when}.\n\nPer vederla, cambiare l’orario o annullarla, apri questo link:\n\n{link}"],
    ja: ["ご予約: {title}", "{when} のご予約を承りました。\n\n予約の確認、時間の変更、キャンセルは次のリンクから:\n\n{link}"],
    ko: ["예약 안내: {title}", "{when}에 예약되었습니다.\n\n예약을 확인하거나 시간을 변경하거나 취소하려면 아래 링크를 여세요:\n\n{link}"],
    'pt-BR': ["Sua reserva: {title}", "Você está agendado para {when}.\n\nPara ver, mudar o horário ou cancelar, abra este link:\n\n{link}"],
    'zh-Hans': ["你的预约：{title}", "你已预约 {when}。\n\n如需查看、改期或取消，请打开此链接：\n\n{link}"],
  },
  remind: {
    en: ["Reminder: {title}", "A friendly reminder: {title} is on {when}.\n\nSee the details here:\n\n{link}"],
    de: ["Erinnerung: {title}", "Eine freundliche Erinnerung: {title} findet am {when} statt.\n\nEinzelheiten findest du hier:\n\n{link}"],
    es: ["Recordatorio: {title}", "Un recordatorio: {title} es el {when}.\n\nConsulta los detalles aquí:\n\n{link}"],
    fr: ["Rappel : {title}", "Un petit rappel : {title} a lieu le {when}.\n\nTous les détails ici :\n\n{link}"],
    it: ["Promemoria: {title}", "Un promemoria: {title} è il {when}.\n\nTrovi i dettagli qui:\n\n{link}"],
    ja: ["リマインダー: {title}", "{title} は {when} に行われます。\n\n詳細はこちら:\n\n{link}"],
    ko: ["알림: {title}", "{title}이(가) {when}에 있습니다.\n\n자세한 내용은 여기에서 확인하세요:\n\n{link}"],
    'pt-BR': ["Lembrete: {title}", "Um lembrete: {title} acontece em {when}.\n\nVeja os detalhes aqui:\n\n{link}"],
    'zh-Hans': ["提醒：{title}", "温馨提醒：{title} 将于 {when} 举行。\n\n详情请见：\n\n{link}"],
  },
  spot: {
    en: ["A place opened up: {title}", "Good news: a place has opened up for {title}.\n\nIt goes to whoever takes it first:\n\n{link}"],
    de: ["Ein Platz ist frei geworden: {title}", "Gute Nachricht: Für {title} ist ein Platz frei geworden.\n\nEr geht an die Person, die ihn zuerst nimmt:\n\n{link}"],
    es: ["Se liberó un lugar: {title}", "Buenas noticias: se ha liberado un lugar para {title}.\n\nSe lo queda quien lo tome primero:\n\n{link}"],
    fr: ["Une place s’est libérée : {title}", "Bonne nouvelle : une place s’est libérée pour {title}.\n\nElle revient à la première personne qui la prend :\n\n{link}"],
    it: ["Si è liberato un posto: {title}", "Buone notizie: si è liberato un posto per {title}.\n\nVa a chi lo prende per primo:\n\n{link}"],
    ja: ["空きが出ました: {title}", "{title} に空きが出ました。\n\n先に申し込まれた方が優先です:\n\n{link}"],
    ko: ["자리가 났습니다: {title}", "{title}에 자리가 났습니다.\n\n먼저 신청하는 분께 돌아갑니다:\n\n{link}"],
    'pt-BR': ["Surgiu uma vaga: {title}", "Boa notícia: surgiu uma vaga para {title}.\n\nFica com quem pegar primeiro:\n\n{link}"],
    'zh-Hans': ["有空位了：{title}", "好消息：{title} 有空位了。\n\n先到先得：\n\n{link}"],
  },
  answered: {
    en: ["Your answer: {title}", "Thank you. We have your answer for {title}.\n\nTo look at it or change it, open this link:\n\n{link}"],
    de: ["Deine Antwort: {title}", "Danke. Wir haben deine Antwort für {title}.\n\nUm sie anzusehen oder zu ändern, öffne diesen Link:\n\n{link}"],
    es: ["Tu respuesta: {title}", "Gracias. Hemos recibido tu respuesta para {title}.\n\nPara verla o cambiarla, abre este enlace:\n\n{link}"],
    fr: ["Votre réponse : {title}", "Merci. Nous avons bien reçu votre réponse pour {title}.\n\nPour la consulter ou la modifier, ouvrez ce lien :\n\n{link}"],
    it: ["La tua risposta: {title}", "Grazie. Abbiamo ricevuto la tua risposta per {title}.\n\nPer vederla o cambiarla, apri questo link:\n\n{link}"],
    ja: ["ご回答: {title}", "ありがとうございます。{title} へのご回答を受け付けました。\n\n確認・変更は次のリンクから:\n\n{link}"],
    ko: ["답변 안내: {title}", "감사합니다. {title}에 대한 답변을 받았습니다.\n\n확인하거나 변경하려면 아래 링크를 여세요:\n\n{link}"],
    'pt-BR': ["Sua resposta: {title}", "Obrigado. Recebemos sua resposta para {title}.\n\nPara ver ou mudar, abra este link:\n\n{link}"],
    'zh-Hans': ["你的回复：{title}", "谢谢。我们已收到你对 {title} 的回复。\n\n如需查看或更改，请打开此链接：\n\n{link}"],
  },
  ticket: {
    en: ["Your ticket: {title}", "Thank you. Your ticket code for {title} is {code}. Show it at the door.\n\nTo see your ticket again, open this link:\n\n{link}"],
    de: ["Dein Ticket: {title}", "Danke. Dein Ticketcode für {title} lautet {code}. Zeige ihn am Eingang vor.\n\nUm dein Ticket wieder zu sehen, öffne diesen Link:\n\n{link}"],
    es: ["Tu entrada: {title}", "Gracias. El código de tu entrada para {title} es {code}. Muéstralo en la puerta.\n\nPara volver a ver tu entrada, abre este enlace:\n\n{link}"],
    fr: ["Votre billet : {title}", "Merci. Le code de votre billet pour {title} est {code}. Présentez-le à l’entrée.\n\nPour revoir votre billet, ouvrez ce lien :\n\n{link}"],
    it: ["Il tuo biglietto: {title}", "Grazie. Il codice del tuo biglietto per {title} è {code}. Mostralo all’ingresso.\n\nPer rivedere il biglietto, apri questo link:\n\n{link}"],
    ja: ["チケット: {title}", "ありがとうございます。{title} のチケットコードは {code} です。入口でご提示ください。\n\nチケットをもう一度見るには次のリンクを開いてください:\n\n{link}"],
    ko: ["티켓 안내: {title}", "감사합니다. {title} 티켓 코드는 {code}입니다. 입구에서 보여 주세요.\n\n티켓을 다시 보려면 아래 링크를 여세요:\n\n{link}"],
    'pt-BR': ["Seu ingresso: {title}", "Obrigado. O código do seu ingresso para {title} é {code}. Mostre na entrada.\n\nPara ver o ingresso de novo, abra este link:\n\n{link}"],
    'zh-Hans': ["你的门票：{title}", "谢谢。你在 {title} 的门票代码是 {code}，请在入口出示。\n\n如需再次查看门票，请打开此链接：\n\n{link}"],
  },
};

// What a member is told when a payment event changes their membership: welcome, a failed payment, the end.
const NOTICE_TEXT = {
  expiring: {
    en: ["Your access to {site} ends in {days} days", "Your access to {site} ends in {days} days. To keep it, renew or get in touch with the site:\n\n{link}"],
    de: ["Dein Zugang zu {site} endet in {days} Tagen", "Dein Zugang zu {site} endet in {days} Tagen. Um ihn zu behalten, verlängere ihn oder melde dich bei der Website:\n\n{link}"],
    es: ["Tu acceso a {site} termina en {days} días", "Tu acceso a {site} termina en {days} días. Para conservarlo, renuévalo o ponte en contacto con el sitio:\n\n{link}"],
    fr: ["Votre accès à {site} se termine dans {days} jours", "Votre accès à {site} se termine dans {days} jours. Pour le conserver, renouvelez-le ou contactez le site :\n\n{link}"],
    it: ["Il tuo accesso a {site} termina tra {days} giorni", "Il tuo accesso a {site} termina tra {days} giorni. Per mantenerlo, rinnovalo o contatta il sito:\n\n{link}"],
    ja: ["{site} へのアクセスはあと{days}日で終了します", "{site} へのアクセスはあと{days}日で終了します。継続するには更新するか、サイトにお問い合わせください:\n\n{link}"],
    ko: ["{site} 이용 권한이 {days}일 후 종료됩니다", "{site} 이용 권한이 {days}일 후 종료됩니다. 계속 이용하려면 갱신하거나 사이트에 문의하세요:\n\n{link}"],
    'pt-BR': ["Seu acesso a {site} termina em {days} dias", "Seu acesso a {site} termina em {days} dias. Para mantê-lo, renove ou entre em contato com o site:\n\n{link}"],
    'zh-Hans': ["你对 {site} 的访问权限将在 {days} 天后结束", "你对 {site} 的访问权限将在 {days} 天后结束。如需保留，请续期或联系网站：\n\n{link}"],
  },
  welcome: {
    en: ["Welcome to {site}", "Thank you. Your membership at {site} is now active. Sign in to see what is open to you:\n\n{link}"],
    de: ["Willkommen bei {site}", "Danke. Deine Mitgliedschaft bei {site} ist jetzt aktiv. Melde dich an, um zu sehen, was dir offensteht:\n\n{link}"],
    es: ["Te damos la bienvenida a {site}", "Gracias. Tu membresía en {site} ya está activa. Entra para ver a qué tienes acceso:\n\n{link}"],
    fr: ["Bienvenue sur {site}", "Merci. Votre abonnement à {site} est maintenant actif. Connectez-vous pour voir ce qui vous est ouvert :\n\n{link}"],
    it: ["Benvenuto su {site}", "Grazie. Il tuo abbonamento a {site} è ora attivo. Accedi per vedere cosa ti è aperto:\n\n{link}"],
    ja: ["{site} へようこそ", "ありがとうございます。{site} のメンバーシップが有効になりました。ログインして、利用できる内容をご覧ください:\n\n{link}"],
    ko: ["{site}에 오신 것을 환영합니다", "감사합니다. {site} 멤버십이 활성화되었습니다. 로그인해서 이용할 수 있는 내용을 확인하세요:\n\n{link}"],
    'pt-BR': ["Boas-vindas a {site}", "Obrigado. Sua assinatura de {site} agora está ativa. Entre para ver o que está liberado para você:\n\n{link}"],
    'zh-Hans': ["欢迎加入 {site}", "谢谢。你在 {site} 的会员资格已生效。登录即可查看向你开放的内容：\n\n{link}"],
  },
  failed: {
    en: ["Your payment for {site} did not go through", "We could not take your latest payment for {site}. Your access stays open for a few days. Please update your payment details from your account:\n\n{link}"],
    de: ["Deine Zahlung für {site} ist nicht durchgegangen", "Wir konnten deine letzte Zahlung für {site} nicht einziehen. Dein Zugang bleibt noch einige Tage offen. Bitte aktualisiere deine Zahlungsdaten in deinem Konto:\n\n{link}"],
    es: ["No se pudo procesar tu pago de {site}", "No pudimos cobrar tu último pago de {site}. Tu acceso seguirá abierto unos días. Actualiza tus datos de pago desde tu cuenta:\n\n{link}"],
    fr: ["Votre paiement pour {site} n’a pas abouti", "Nous n’avons pas pu prélever votre dernier paiement pour {site}. Votre accès reste ouvert quelques jours. Mettez à jour vos moyens de paiement depuis votre compte :\n\n{link}"],
    it: ["Il pagamento per {site} non è andato a buon fine", "Non siamo riusciti a incassare il tuo ultimo pagamento per {site}. Il tuo accesso resta aperto per qualche giorno. Aggiorna i dati di pagamento dal tuo account:\n\n{link}"],
    ja: ["{site} のお支払いが完了しませんでした", "{site} の最新のお支払いを受け付けられませんでした。アクセスは数日間そのままご利用いただけます。アカウントからお支払い情報を更新してください:\n\n{link}"],
    ko: ["{site} 결제가 완료되지 않았습니다", "{site}의 최근 결제를 처리하지 못했습니다. 접근 권한은 며칠 더 유지됩니다. 계정에서 결제 정보를 업데이트해 주세요:\n\n{link}"],
    'pt-BR': ["Seu pagamento de {site} não foi concluído", "Não conseguimos cobrar seu último pagamento de {site}. Seu acesso continua aberto por alguns dias. Atualize seus dados de pagamento na sua conta:\n\n{link}"],
    'zh-Hans': ["你在 {site} 的付款未成功", "我们无法收取你在 {site} 的最新一笔款项。你的访问权限还会保留几天。请在账户中更新付款信息：\n\n{link}"],
  },
  ended: {
    en: ["Your membership at {site} has ended", "Your membership at {site} has ended. You are welcome back any time:\n\n{link}"],
    de: ["Deine Mitgliedschaft bei {site} ist beendet", "Deine Mitgliedschaft bei {site} ist beendet. Du bist jederzeit wieder willkommen:\n\n{link}"],
    es: ["Tu membresía en {site} ha terminado", "Tu membresía en {site} ha terminado. Serás bienvenido de nuevo cuando quieras:\n\n{link}"],
    fr: ["Votre abonnement à {site} est terminé", "Votre abonnement à {site} est terminé. Vous serez toujours le bienvenu :\n\n{link}"],
    it: ["Il tuo abbonamento a {site} è terminato", "Il tuo abbonamento a {site} è terminato. Sarai sempre il benvenuto:\n\n{link}"],
    ja: ["{site} のメンバーシップが終了しました", "{site} のメンバーシップが終了しました。いつでもまたお越しください:\n\n{link}"],
    ko: ["{site} 멤버십이 종료되었습니다", "{site} 멤버십이 종료되었습니다. 언제든 다시 오세요:\n\n{link}"],
    'pt-BR': ["Sua assinatura de {site} terminou", "Sua assinatura de {site} terminou. Você é bem-vindo de volta a qualquer momento:\n\n{link}"],
    'zh-Hans': ["你在 {site} 的会员资格已结束", "你在 {site} 的会员资格已结束。欢迎随时回来：\n\n{link}"],
  },
};

/** Each email service as the request it needs. The Worker never sends mail any other way. */
export const MAILERS = {
  resend: (mail, env) => ({ url: 'https://api.resend.com/emails', headers: { authorization: `Bearer ${env.MAIL_KEY}` }, body: { from: env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, ...(mail.replyTo && { reply_to: mail.replyTo }) } }),
  postmark: (mail, env) => ({ url: 'https://api.postmarkapp.com/email', headers: { 'x-postmark-server-token': env.MAIL_KEY }, body: { From: env.MAIL_FROM, To: mail.to, Subject: mail.subject, TextBody: mail.text, ...(mail.replyTo && { ReplyTo: mail.replyTo }) } }),
  brevo: (mail, env) => ({ url: 'https://api.brevo.com/v3/smtp/email', headers: { 'api-key': env.MAIL_KEY }, body: { sender: { email: env.MAIL_FROM }, to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text, ...(mail.replyTo && { replyTo: { email: mail.replyTo } }) } }),
  // Any automation of the owner's (Zapier, Make, n8n) that sends the message.
  webhook: (mail, env) => ({ url: env.MAIL_TARGET, headers: env.MAIL_KEY ? { authorization: `Bearer ${env.MAIL_KEY}` } : {}, body: { type: 'member-mail', ...mail } }),
};
export const MAIL_NAMES = { resend: 'Resend', postmark: 'Postmark', brevo: 'Brevo', webhook: 'Webhook' };

const mailReady = (env) => {
  const kind = env.MAIL_PROVIDER;
  if (!MAILERS[kind]) return false;
  return kind === 'webhook' ? isHttps(env.MAIL_TARGET ?? '') : Boolean(env.MAIL_KEY && env.MAIL_FROM);
};

async function sendMail(env, fetch, mail) {
  if (!mailReady(env)) return false;
  return send(fetch, MAILERS[env.MAIL_PROVIDER](mail, env));
}

// ---- small helpers --------------------------------------------------------------------

const randomToken = (bytes = 32) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
const code = () => randomLetters(MEMBER_CODE_LETTERS, 8);
/** What a person typed back, ignoring case, spaces and dashes. */
const typedCode = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const safeEqual = async (a, b) => same(await sha256(String(a)), await sha256(String(b)));

async function hmac(key, text) {
  const imported = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', imported, encoder.encode(text)));
}

async function stretch(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: PBKDF2_ROUNDS }, key, 256));
}

const json = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
const lang = (value) => (LANGS.includes(value) ? value : 'en');
const pathOf = (value, fallback) => (typeof value === 'string' && /^\/[A-Za-z0-9\-._~/]{0,120}$/.test(value) && !value.includes('//') ? value : fallback);
const like = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** Limits by something other than the visitor's address, such as an email address. */
async function limitBy(env, now, scope, id) {
  const key = `${scope}:${await sha256(`${env.SALT}|${id}`)}`;
  const window = Math.floor(now / HOUR);
  const [, , counted] = await batch(env, [[SQL.RATE_PRUNE, window], [SQL.RATE_HIT, key, window], [SQL.RATE_GET, key]]);
  if (counted.results[0].count > LIMITS[scope]) fail(429, 'rate_limited', { 'retry-after': String(Math.ceil(((window + 1) * HOUR - now) / 1000)) });
}

async function settings(env) {
  const found = Object.fromEntries((await rows(env, SQL.MSET_ALL)).map((r) => [r.key, r.value]));
  return {
    signup: found.signup !== 'closed',
    accountPath: pathOf(found.accountPath, '/account/'),
    siteName: String(found.siteName ?? '').slice(0, 100),
    tiers: json(found.tiers, []),
    plans: json(found.plans, []),
    language: lang(found.language),
    notices: found.notices !== 'off',
    moderate: found.moderate === 'on',
  };
}

const publicMember = (m) => ({ email: m.email, name: m.name, status: m.status, joined: m.joined, hasPassword: Boolean(m.pw_hash), profile: json(m.profile, {}) });

/** The address a sign-in link points at: the page that asked for it, which must be one of the owner's. */
const siteBase = (request, env) => {
  const sites = list(env.SITE_ORIGINS);
  const origin = request.headers.get('origin');
  return origin && sites.includes(origin) ? origin : sites[0];
};

// ---- who may open what ----------------------------------------------------------------

const cleanRule = (rule) => {
  const mode = rule?.mode;
  const name = String(rule?.name ?? '').trim().toLowerCase();
  // When it opens: not before a date, and/or a number of days after the member joined (a drip course).
  const when = {};
  if (rule?.from !== undefined && rule.from !== 0) {
    if (!Number.isInteger(rule.from) || rule.from < 0 || rule.from > 4e12) fail(400, 'bad_request');
    when.from = rule.from;
  }
  if (rule?.drip !== undefined && rule.drip !== 0) {
    if (!Number.isInteger(rule.drip) || rule.drip < 0 || rule.drip > 3650) fail(400, 'bad_request');
    when.drip = rule.drip;
  }
  if (mode === 'members') return { mode, name: '', ...when };
  const names = name.split(',').map((x) => x.trim());
  if (!ACCESS_KINDS.includes(mode) || names.length > 10 || !names.every((x) => NAME.test(x))) fail(400, 'bad_request');
  return { mode, name: names.join(','), ...when };
};

/** The details a feed item needs: its address on the site, its day, a short summary and who wrote it. */
function cleanPostMeta(meta) {
  const out = { url: str(meta?.url, 300), date: str(meta?.date, 10, { optional: true }), summary: str(meta?.summary, 600, { optional: true }), author: str(meta?.author, 100, { optional: true }) };
  if (!out.url.startsWith('/') || (out.date && !/^\d{4}-\d{2}-\d{2}$/.test(out.date))) fail(400, 'bad_request');
  return JSON.stringify(out);
}

/** When this member may open it: `{ ok: true }`, or the time it opens. */
function released(rule, member, now) {
  const at = Math.max(rule.from ?? 0, rule.drip ? member.joined + rule.drip * DAY : 0);
  return at > now ? { ok: false, at } : { ok: true };
}

/** Can someone holding `held` (live grants) open what `rule` guards? */
function permits(rule, held, config) {
  if (rule.mode === 'members') return true;
  const names = rule.name.split(',');
  if (rule.mode === 'tier') {
    const best = Math.max(-1, ...held.filter((a) => a.kind === 'tier').map((a) => config.tiers.findIndex((t) => t.id === a.name)));
    return names.some((name) => { const need = config.tiers.findIndex((t) => t.id === name); return need >= 0 && best >= need; });
  }
  return held.some((a) => a.kind === rule.mode && names.includes(a.name));
}

const unexpired = (access, now) => access.filter((a) => !a.until || a.until > now);

// ---- sessions -------------------------------------------------------------------------

async function startSession(env, now, memberId) {
  const token = randomToken();
  const signed = `s1.${token}.${(await hmac(`${env.SALT}|session`, token)).slice(0, 22)}`;
  await run(env, SQL.SESSION_ADD, await sha256(signed), memberId, now, now + SESSION_LIFE);
  return signed;
}

const cookieOf = (request) => {
  const found = (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return found ? found.slice(SESSION_COOKIE.length + 1) : '';
};

/** The signed-in member, or null. `viaCookie` is set when the session came from the cookie. */
async function who(request, env, now) {
  const header = /^Bearer (s1\.[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{22})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  const token = header ?? cookieOf(request);
  const parts = /^s1\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{22})$/.exec(token);
  // A forged or damaged token is turned away before the database is asked.
  if (!parts || !same((await hmac(`${env.SALT}|session`, parts[1])).slice(0, 22), parts[2])) return null;
  const hash = await sha256(token);
  const found = await one(env, SQL.SESSION_GET, hash);
  if (!found || found.expires <= now) return null;
  const member = await one(env, SQL.MEMBER_BY_ID, found.member_id);
  if (!member || member.status !== 'active') return null;
  return { member, hash, viaCookie: !header, csrf: (await hmac(`${env.SALT}|csrf`, hash)).slice(0, 32) };
}

/** A route for signed-in members. A cookie session also has to prove the request is the page's own. */
const signedIn = (fn) => async (context) => {
  const found = await who(context.request, context.env, context.now);
  if (!found) fail(401, 'signin_required');
  if (found.viaCookie && context.request.method !== 'GET' && !same(context.request.headers.get('x-lp-csrf') ?? '', found.csrf)) fail(403, 'csrf');
  return fn({ ...context, ...found });
};

/** Can the edge's own cookie be sent from this website? Only when both belong to the same site. */
function sameSite(request, env) {
  const origin = request.headers.get('origin') ?? '';
  let site;
  try { site = new URL(origin).hostname.replace(/^www\./, ''); } catch { return false; }
  const edge = new URL(request.url).hostname;
  return edge === site || edge.endsWith(`.${site}`);
}

const cookie = (value, maxAge) => `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;

async function signIn(request, env, now, member, wantsCookie) {
  const token = await startSession(env, now, member.id);
  await run(env, SQL.MEMBER_SEEN, now, member.id);
  await run(env, SQL.LOG_ADD, now, member.id, 'login', '');
  await batch(env, [[SQL.SESSION_PRUNE, now], [SQL.LOG_PRUNE, now - KEEP_LOG]]);
  const csrf = (await hmac(`${env.SALT}|csrf`, await sha256(token))).slice(0, 32);
  const viaCookie = wantsCookie === true && sameSite(request, env);
  const body = { ok: true, csrf, expires: now + SESSION_LIFE, member: publicMember({ ...member, status: 'active' }), ...(!viaCookie && { session: token }) };
  return [200, body, viaCookie ? { 'set-cookie': cookie(token, SESSION_LIFE / 1000) } : {}];
}

// ---- sign-in links and codes ----------------------------------------------------------

/** Make a link and a code for a member, store only their hashes, and email them. */
async function sendSignIn(env, fetch, { member, base, path, lang: language, kind, extra = '', now, to = member.email }) {
  const link = randomToken();
  const typed = code();
  const life = kind === 'invite' ? INVITE_LIFE : LOGIN_LIFE;
  await run(env, SQL.LOGIN_SET, member.id, await sha256(link), await sha256(`${env.SALT}|${member.email}|${typed}`), kind, now + life, extra);
  const sets = await settings(env);
  const [subject, text] = MAIL_TEXT[kind][lang(language)].map((part) => part
    .replaceAll('{site}', sets.siteName || new URL(base).hostname).replaceAll('{minutes}', String(life / MINUTE))
    .replaceAll('{link}', `${base}${pathOf(path, sets.accountPath)}#lp=${link}`).replaceAll('{code}', `${typed.slice(0, 4)}-${typed.slice(4)}`));
  return sendMail(env, fetch, { to, subject, text });
}

async function memberLogin({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.member);
  if (data._hp) return [202, { ok: true }];
  const address = email(data.email);
  await limit(request, env, now, 'login');
  if (typeof data.password === 'string' && data.password) return passwordLogin(request, env, now, address, data);
  await limitBy(env, now, 'mail', address);
  const name = str(data.name, 100, { optional: true });
  const base = siteBase(request, env);
  const options = { base, path: data.next, lang: data.lang, kind: 'login', now };
  // Every answer is the same "check your email", and the work happens after it, so nothing shows whether the address is known.
  await later(ctx, (async () => {
    let member = await one(env, SQL.MEMBER_BY_EMAIL, address);
    if (!member) {
      if (!(await settings(env)).signup) return;
      await run(env, SQL.MEMBER_ADD, address, name, 'pending', now, 'signup');
      member = await one(env, SQL.MEMBER_BY_EMAIL, address);
    }
    if (member.status !== 'blocked') await sendSignIn(env, fetch, { ...options, member });
  })());
  return [202, { ok: true }];
}

async function passwordLogin(request, env, now, address, data) {
  await limitBy(env, now, 'pwfail', address);
  const member = await one(env, SQL.MEMBER_BY_EMAIL, address);
  const known = member?.status === 'active' && member.pw_hash;
  // The same work is done whether or not the address has a password, so the time taken tells nothing.
  const tried = await stretch(data.password.slice(0, 200), known ? member.pw_salt : 'lightpost-no-such-member');
  if (!known || !same(tried, member.pw_hash)) fail(401, 'invalid_login');
  return signIn(request, env, now, member, data.cookie);
}

async function memberVerify({ request, env, now }) {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'verify');
  let found;
  let member;
  if (typeof data.token === 'string') {
    if (!TOKEN.test(data.token)) fail(401, 'invalid_token');
    found = await one(env, SQL.LOGIN_BY_LINK, await sha256(data.token));
    member = found && await one(env, SQL.MEMBER_BY_ID, found.member_id);
  } else {
    const address = email(data.email);
    await limitBy(env, now, 'pwfail', address);
    member = await one(env, SQL.MEMBER_BY_EMAIL, address);
    found = member && await one(env, SQL.LOGIN_OF, member.id);
    // The code is hashed for every address, known or not, so the time taken tells nothing.
    const guess = await sha256(`${env.SALT}|${address}|${typedCode(data.code)}`);
    if (found) {
      const good = found.tries < 5 && same(guess, found.code_hash);
      if (!good) {
        await run(env, SQL.LOGIN_TRY, member.id);
        found = null;
      }
    }
  }
  // Unknown, used, expired, wrong and blocked all look the same.
  if (!found || found.expires <= now || member.status === 'blocked') fail(401, 'invalid_token');
  await run(env, SQL.LOGIN_DELETE, member.id);
  if (found.kind === 'email') {
    try { await run(env, SQL.MEMBER_EMAIL, found.extra, member.id); } catch { fail(401, 'invalid_token'); }
    member = { ...member, email: found.extra };
  }
  return signIn(request, env, now, member, data.cookie);
}

const memberLogout = signedIn(async ({ env, hash, member, now }) => {
  await run(env, SQL.SESSION_DELETE, hash);
  await run(env, SQL.LOG_ADD, now, member.id, 'logout', '');
  return [200, { ok: true }, { 'set-cookie': cookie('', 0) }];
});

const memberLogoutAll = signedIn(async ({ env, member }) => {
  await run(env, SQL.SESSION_DELETE_ALL, member.id);
  return [200, { ok: true }, { 'set-cookie': cookie('', 0) }];
});

// ---- the member's own account ---------------------------------------------------------

async function accessOf(env, memberId, now) {
  const config = await settings(env);
  const held = unexpired(await rows(env, SQL.ACCESS_OF, memberId), now);
  return held.map((a) => ({ kind: a.kind, name: a.name, label: a.kind === 'tier' ? config.tiers.find((t) => t.id === a.name)?.label ?? a.name : a.name, until: a.until }));
}

const memberMe = signedIn(async ({ request, env, member, csrf, now }) => {
  await limit(request, env, now, 'mread');
  return [200, { member: publicMember(member), access: await accessOf(env, member.id, now), csrf }];
});

const memberSave = signedIn(async ({ request, env, member, now }) => {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'mwrite');
  const entries = Object.entries(data.profile && typeof data.profile === 'object' && !Array.isArray(data.profile) ? data.profile : {});
  if (entries.length > 10) fail(400, 'bad_request');
  const profile = {};
  for (const [name, value] of entries) {
    if (!/^[A-Za-z0-9_ -]{1,40}$/.test(name)) fail(400, 'bad_request');
    profile[name] = str(value, 200, { optional: true });
  }
  await run(env, SQL.MEMBER_PROFILE, str(data.name, 100, { optional: true }), JSON.stringify(profile), member.id);
  return [200, { ok: true }];
});

const memberPassword = signedIn(async ({ request, env, member, hash, now }) => {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'mwrite');
  const password = str(data.password, 200);
  if (password.length < 10) fail(400, 'weak_password');
  // Changing a password needs the old one; a first password needs only the session.
  if (member.pw_hash) {
    await limitBy(env, now, 'pwfail', member.email);
    if (typeof data.current !== 'string' || !same(await stretch(data.current.slice(0, 200), member.pw_salt), member.pw_hash)) fail(401, 'invalid_login');
  }
  const salt = randomToken(16);
  await run(env, SQL.MEMBER_PASSWORD, salt, await stretch(password, salt), member.id);
  await run(env, SQL.SESSION_DELETE_OTHERS, member.id, hash);
  return [200, { ok: true }];
});

const memberEmail = signedIn(async ({ request, env, ctx, member, now, fetch }) => {
  const data = await readBody(request, MAX.member);
  const address = email(data.email);
  await limitBy(env, now, 'mail', member.email);
  const base = siteBase(request, env);
  await later(ctx, (async () => {
    // The answer is the same whether or not the address is taken.
    if (await one(env, SQL.MEMBER_BY_EMAIL, address)) return;
    await sendSignIn(env, fetch, { member, base, path: data.next, lang: data.lang, kind: 'email', extra: address, now, to: address });
  })());
  return [202, { ok: true }];
});

/**
 * Takes a member's account and everything attached to it out. A card must not keep being charged:
 * what this Worker can stop it stops, and it refuses (409) if anything else still bills.
 */
async function removeMember(env, fetch, member) {
  let billing = 0;
  for (const sub of await rows(env, SQL.SUBS_BILLING, member.id)) {
    if (sub.provider === 'stripe' && env.STRIPE_KEY && await stripe(env, fetch, `subscriptions/${encodeURIComponent(sub.ext)}`, { cancel_at_period_end: 'true' })) await run(env, SQL.SUB_FLAG, 1, sub.id);
    else billing += 1;
  }
  if (billing) fail(409, 'subscription_active');
  await batch(env, [...SQL.MEMBER_ERASE.map((sql) => [sql, member.id]), [SQL.MEMBER_DELETE, member.id]]);
}

/** Everything held about the member, for them to keep: no hashes, no keys, nothing about anyone else. */
const memberExport = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mread');
  const day = (at) => (at ? new Date(at).toISOString() : '');
  return [200, {
    exported: day(now),
    about: 'This is what this site\'s own server holds about you. It does not include records kept by the site owner\'s payment provider or email service, or backups, which those services and the owner clear on their own schedule.',
    account: { email: member.email, name: member.name, joined: day(member.joined), lastSeen: day(member.seen), profile: json(member.profile, {}), hasPassword: Boolean(member.pw_hash) },
    access: (await rows(env, SQL.ACCESS_OF, member.id)).map((a) => ({ kind: a.kind, name: a.name, until: day(a.until), from: a.source })),
    orders: (await rows(env, SQL.ORDERS_OF, member.id)).map((o) => ({ title: o.title, amount: o.amount, currency: o.currency, status: o.status, at: day(o.at) })),
    subscriptions: (await rows(env, SQL.SUBS_OF, member.id)).map((s) => ({ plan: s.plan, status: s.status, renews: day(s.renews), endsAtPeriodEnd: s.cancel_at_end === 1, since: day(s.at) })),
    comments: (await rows(env, SQL.COMMENTS_MINE, member.id)).map((c) => ({ page: c.thread, text: c.body, at: day(c.at), shown: c.status === 'visible' })),
    lessonsDone: (await rows(env, SQL.PROGRESS_OF, member.id)).map((p) => ({ title: p.title, at: day(p.at) })),
    activity: (await rows(env, SQL.LOG_LIST, member.id, member.id, '', '', 200)).map((l) => ({ at: day(l.at), what: l.what, target: l.target })),
  }, { 'content-disposition': 'attachment; filename="my-data.json"' }];
});

const memberErase = signedIn(async ({ env, member, request, now, fetch }) => {
  const data = await readBody(request, MAX.member);
  if (data.confirm !== true) fail(400, 'bad_request');
  await limit(request, env, now, 'mwrite');
  await removeMember(env, fetch, member);
  return [200, { ok: true }, { 'set-cookie': cookie('', 0) }];
});

/** Which lessons (locked posts) this member has marked done. */
const memberProgress = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mread');
  return [200, { items: (await rows(env, SQL.PROGRESS_OF, member.id)).map((p) => ({ id: p.id, title: p.title, at: p.at })) }];
});

/** Mark a lesson done, or not done. Only a lesson this member may open can be marked, so ids cannot be probed. */
const memberProgressSet = signedIn(async ({ request, env, member, now }) => {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'mwrite');
  const item = typeof data.id === 'string' ? await one(env, SQL.CONTENT_GET, data.id) : null;
  if (!item || item.kind !== 'post') fail(404, 'not_found');
  const rule = json(item.rule, { mode: 'members', name: '' });
  const config = await settings(env);
  if (!permits(rule, unexpired(await rows(env, SQL.ACCESS_OF, member.id), now), config) || !released(rule, member, now).ok) fail(404, 'not_found');
  await run(env, data.done === false ? SQL.PROGRESS_CLEAR : SQL.PROGRESS_SET, ...(data.done === false ? [member.id, item.id] : [member.id, item.id, now]));
  return [200, { ok: true }];
});

const memberOrders = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mread');
  const found = await rows(env, SQL.ORDERS_OF, member.id);
  const files = (await rows(env, SQL.CONTENT_LIST)).filter((c) => c.kind === 'file').map((c) => ({ id: c.id, title: c.title, rule: json(c.rule, {}) }));
  const held = unexpired(await rows(env, SQL.ACCESS_OF, member.id), now);
  const config = await settings(env);
  // An order's product is the plan key it came with, and the owner's plan list says which product that grants.
  const products = (o) => [o.product, ...config.plans.filter((p) => p.plan === o.product && p.kind === 'product').map((p) => p.name)];
  return [200, {
    items: found.map((o) => ({
      id: o.id, title: o.title, amount: o.amount, currency: o.currency, status: o.status, at: o.at,
      // A paid order lists the files its product opens; a refunded one lists none.
      downloads: o.status === 'paid' ? files.filter((f) => f.rule.mode === 'product' && f.rule.name.split(',').some((n) => products(o).includes(n)) && permits(f.rule, held, config)).map((f) => ({ id: f.id, title: f.title })) : [],
    })),
  }];
});

// ---- subscriptions --------------------------------------------------------------------

const manageUrl = (env, provider) => {
  const url = provider === 'stripe' ? env.MANAGE_URL_STRIPE : provider === 'gumroad' ? env.MANAGE_URL_GUMROAD : '';
  return isHttps(url ?? '') ? url : '';
};

const memberSubs = signedIn(async ({ env, member }) => [200, {
  items: (await rows(env, SQL.SUBS_OF, member.id)).map((s) => ({
    id: s.id, provider: s.provider, plan: s.plan, status: s.status, renews: s.renews, cancelAtEnd: s.cancel_at_end === 1,
    // Cancel and resume are made here only when the owner gave this Worker the provider's key; otherwise the provider's own page does it.
    direct: s.provider === 'stripe' && Boolean(env.STRIPE_KEY), manage: Boolean(manageUrl(env, s.provider) || (s.provider === 'stripe' && env.STRIPE_KEY && s.customer)),
  })),
}]);

/** One call to the owner's payment provider with the owner's own key. */
async function stripe(env, fetch, path, form) {
  try {
    const response = await fetch(`https://api.stripe.com/v1/${path}`, { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_KEY}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

const subscriptionOf = async (env, member, id) => (await one(env, SQL.SUB_OF, member.id, id)) ?? fail(404, 'not_found');

const changeSub = (cancel) => signedIn(async ({ env, request, member, params, now, fetch }) => {
  await limit(request, env, now, 'mwrite');
  const sub = await subscriptionOf(env, member, Number(params.id));
  if (sub.provider === 'stripe' && env.STRIPE_KEY) {
    if (!await stripe(env, fetch, `subscriptions/${encodeURIComponent(sub.ext)}`, { cancel_at_period_end: String(cancel) })) fail(502, 'provider_error');
    await run(env, SQL.SUB_FLAG, cancel ? 1 : 0, sub.id);
    return [200, { ok: true, mode: 'done' }];
  }
  const url = manageUrl(env, sub.provider);
  return url ? [200, { ok: true, mode: 'link', url }] : fail(404, 'no_portal');
});

const subPortal = signedIn(async ({ env, request, member, params, now, fetch }) => {
  await limit(request, env, now, 'mwrite');
  const sub = await subscriptionOf(env, member, Number(params.id));
  if (sub.provider === 'stripe' && env.STRIPE_KEY && sub.customer) {
    const made = await stripe(env, fetch, 'billing_portal/sessions', { customer: sub.customer, return_url: request.headers.get('origin') ?? '' });
    if (!isHttps(made?.url ?? '')) fail(502, 'provider_error');
    return [200, { ok: true, url: made.url }];
  }
  const url = manageUrl(env, sub.provider);
  return url ? [200, { ok: true, url }] : fail(404, 'no_portal');
});

// ---- locked content -------------------------------------------------------------------

const base64Bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function memberContent({ request, env, now, params }) {
  await limit(request, env, now, 'content');
  const item = await one(env, SQL.CONTENT_GET, params.id) ?? fail(404, 'not_found');
  const rule = json(item.rule, { mode: 'members', name: '' });
  const config = await settings(env);
  const found = await who(request, env, now);
  const need = { mode: rule.mode, name: rule.name, label: rule.mode === 'tier' ? rule.name.split(',').map((n) => config.tiers.find((t) => t.id === n)?.label ?? n).join(', ') : rule.name };
  if (!found) fail(401, 'signin_required', {}, { need });
  const held = unexpired(await rows(env, SQL.ACCESS_OF, found.member.id), now);
  if (!permits(rule, held, config)) {
    await run(env, SQL.LOG_ADD, now, found.member.id, 'denied', item.id);
    fail(403, 'upgrade_required', {}, { need });
  }
  const opens = released(rule, found.member, now);
  if (!opens.ok) fail(403, 'not_yet', {}, { need, available: opens.at });
  await run(env, SQL.LOG_ADD, now, found.member.id, item.kind === 'file' ? 'download' : 'view', item.id);
  if (item.kind !== 'file') return [200, { kind: item.kind, title: item.title, html: item.html }];
  const parts = (await rows(env, SQL.CHUNKS_GET, item.id)).map((c) => base64Bytes(c.data));
  if (parts.length !== item.chunks) fail(404, 'not_found');
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { bytes.set(p, at); return at + p.length; }, 0);
  const safe = /^(image\/(png|jpeg|webp|gif|avif)|application\/pdf|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/.test(item.type);
  return [200, {
    binary: bytes,
    headers: {
      'content-type': safe ? item.type : 'application/octet-stream',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(item.title.replace(/[\\/"]/g, '_'))}`,
      'content-security-policy': "default-src 'none'; sandbox",
    },
  }];
}

// ---- a private feed for each subscriber ------------------------------------------------

const xmlText = (text) => String(text ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/** A member's own feed address. The secret in it is shown once and kept only as a hash; asking again makes a new one and ends the old. */
const memberFeedMake = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mwrite');
  const token = randomToken();
  await run(env, SQL.MEMBER_FEED_SET, await sha256(token), member.id);
  return [200, { ok: true, url: `${new URL(request.url).origin}/m/feed/${token}` }];
});

const memberFeedStop = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mwrite');
  await run(env, SQL.MEMBER_FEED_SET, '', member.id);
  return [200, { ok: true }];
});

/** The posts this member may read and that have come out, as a feed reader wants them. */
async function memberFeed({ request, env, now, params }) {
  await limit(request, env, now, 'feed');
  const member = TOKEN.test(params.token) ? await one(env, SQL.MEMBER_BY_FEED, await sha256(params.token)) : null;
  if (!member || member.status !== 'active') fail(404, 'not_found');
  const config = await settings(env);
  const held = unexpired(await rows(env, SQL.ACCESS_OF, member.id), now);
  const base = siteBase(request, env);
  const posts = (await rows(env, SQL.CONTENT_POSTS)).map((p) => ({ ...p, rule: json(p.rule, { mode: 'members', name: '' }), meta: json(p.meta, {}) }))
    .filter((p) => permits(p.rule, held, config) && released(p.rule, member, now).ok).slice(0, 50);
  await run(env, SQL.LOG_ADD, now, member.id, 'feed', '');
  const items = posts.map((p) => {
    const link = `${base}${p.meta.url ?? '/'}`;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(p.meta.date ?? '') ? new Date(`${p.meta.date}T00:00:00Z`).toUTCString() : '';
    return `    <item>\n      <title>${xmlText(p.title)}</title>\n      <link>${xmlText(link)}</link>\n      <guid isPermaLink="true">${xmlText(link)}</guid>${day ? `\n      <pubDate>${day}</pubDate>` : ''}${p.meta.author ? `\n      <author>${xmlText(p.meta.author)}</author>` : ''}\n      <description>${xmlText(p.meta.summary ?? '')}</description>\n      <content:encoded><![CDATA[${p.html.replaceAll(']]>', ']]]]><![CDATA[>')}]]></content:encoded>\n    </item>`;
  });
  const name = config.siteName || new URL(base).hostname;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">\n  <channel>\n    <title>${xmlText(name)}</title>\n    <link>${xmlText(base)}</link>\n    <description>${xmlText(name)}</description>\n${items.join('\n')}\n  </channel>\n</rss>\n`;
  // The address is a secret, so the feed is not to be cached, indexed or passed on in a Referer header.
  return [200, { binary: encoder.encode(xml), headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } }];
}

// ---- payment provider webhooks --------------------------------------------------------

const PERIOD = { monthly: 31 * DAY, quarterly: 92 * DAY, biannually: 183 * DAY, yearly: 366 * DAY, every_two_years: 732 * DAY };

/** Stripe's events, as the few things this Worker acts on. */
function stripeEvent(event) {
  const o = event?.data?.object ?? {};
  const price = o.lines?.data?.[0]?.price?.id ?? o.items?.data?.[0]?.price?.id ?? '';
  const common = { provider: 'stripe', customer: String(o.customer ?? ''), currency: String(o.currency ?? '') };
  switch (event?.type) {
    case 'checkout.session.completed':
      if (o.payment_status === 'unpaid') return null;
      return { ...common, type: 'paid', email: o.customer_details?.email ?? o.customer_email ?? '', ref: o.id, alt: String(o.payment_intent ?? ''), sub: String(o.subscription ?? ''), plan: o.metadata?.plan ?? '', product: o.metadata?.product ?? o.metadata?.plan ?? '', title: o.metadata?.title ?? o.metadata?.plan ?? '', amount: o.amount_total ?? 0, order: !o.subscription };
    case 'invoice.paid':
      return { ...common, type: 'paid', email: o.customer_email ?? '', ref: o.id, sub: String(o.subscription ?? ''), plan: price, product: price, title: price, amount: o.amount_paid ?? 0, renews: (o.lines?.data?.[0]?.period?.end ?? 0) * 1000, order: true };
    case 'invoice.payment_failed':
      return { ...common, type: 'failed', sub: String(o.subscription ?? '') };
    case 'customer.subscription.updated':
      return { ...common, type: ['canceled', 'unpaid', 'incomplete_expired'].includes(o.status) ? 'end' : 'update', sub: o.id, plan: price, status: o.status === 'past_due' ? 'past_due' : 'active', renews: (o.current_period_end ?? 0) * 1000, cancelAtEnd: o.cancel_at_period_end === true };
    case 'customer.subscription.deleted':
      return { ...common, type: 'end', sub: o.id, plan: price };
    case 'charge.refunded':
      return { ...common, type: 'refund', alt: String(o.payment_intent ?? ''), ref: '' };
    default:
      return null;
  }
}

/** Gumroad's "ping": a form post with the sale in it. */
function gumroadEvent(form) {
  const plan = form.product_permalink || form.product_id || '';
  const at = Date.parse(form.sale_timestamp ?? '') || 0;
  const common = { provider: 'gumroad', email: String(form.email ?? '').toLowerCase(), ref: form.sale_id || form.subscription_id || '', sub: form.subscription_id ?? '', plan, product: plan, title: form.product_name ?? plan, amount: Number(form.price) || 0, currency: String(form.currency ?? '').toLowerCase(), customer: '' };
  switch (form.resource_name || 'sale') {
    case 'sale': {
      if (form.refunded === 'true') return { ...common, type: 'refund' };
      const span = PERIOD[form.recurrence];
      return { ...common, type: 'paid', order: true, ...(span && { renews: (at || Date.now()) + span }) };
    }
    case 'refunded': case 'dispute': return { ...common, type: 'refund' };
    case 'cancellation': return { ...common, type: 'update', cancelAtEnd: true, status: 'active' };
    case 'subscription_ended': return { ...common, type: 'end' };
    case 'subscription_restarted': case 'subscription_updated': return { ...common, type: 'update', cancelAtEnd: false, status: 'active' };
    default: return null;
  }
}

/** The plain form any other provider (through an automation) can send. */
function plainEvent(data) {
  if (!['paid', 'failed', 'update', 'end', 'refund'].includes(data.type)) return null;
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
  const number = (value) => (Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
  return {
    provider: 'hook', type: data.type, email: text(data.email, 254).toLowerCase(), ref: text(data.ref, 200), alt: '', sub: text(data.sub, 200), customer: '',
    plan: text(data.plan, 200), product: text(data.product ?? data.plan, 200), title: text(data.title ?? data.plan, 150), amount: number(data.amount), currency: text(data.currency, 10).toLowerCase(),
    renews: number(data.renews), cancelAtEnd: data.cancelAtEnd === true, status: data.status === 'past_due' ? 'past_due' : 'active', order: data.type === 'paid' && data.ref !== undefined,
  };
}

/** Make the member's access, orders and subscription match what the provider says. */
/** Returns the notice the member should get ("welcome", "failed" or "ended"), or nothing; a repeated event gives none. */
async function applyEvent(env, now, ev) {
  const config = await settings(env);
  const sub = ev.sub ? await one(env, SQL.SUB_BY_EXT, ev.provider, ev.sub) : null;
  let memberId = sub?.member_id ?? 0;
  if (!memberId && ev.type === 'refund') memberId = (await one(env, SQL.ORDER_FIND, ev.provider, ev.ref ?? '', ev.alt ?? ''))?.member_id ?? 0;
  const address = String(ev.email ?? '').trim().toLowerCase();
  if (!memberId && address.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    await run(env, SQL.MEMBER_ADD, address, '', 'active', now, ev.provider);
    memberId = (await one(env, SQL.MEMBER_BY_EMAIL, address)).id;
  }
  if (!memberId) return null;
  const plan = ev.plan || sub?.plan || '';
  const grants = config.plans.filter((p) => p.plan === plan);
  const status = ev.type === 'failed' ? 'past_due' : ev.type === 'end' || ev.type === 'refund' ? 'cancelled' : ev.status ?? 'active';
  // A subscription keeps access until its paid period ends plus a few days; each renewal moves that date on.
  const until = ev.renews ? ev.renews + GRACE : ev.sub ? now + 35 * DAY : 0;

  let notice = null;
  const held = unexpired(await rows(env, SQL.ACCESS_OF, memberId), now);
  if (ev.type === 'refund') {
    const order = await one(env, SQL.ORDER_FIND, ev.provider, ev.ref ?? '', ev.alt ?? '');
    if (order && order.status !== 'refunded' && plan) notice = 'ended';
    if (order) {
      await run(env, SQL.MORDER_STATUS, 'refunded', order.id);
      await run(env, SQL.ACCESS_REVOKE_REF, memberId, ev.provider, order.product);
    }
    if (plan) await run(env, SQL.ACCESS_REVOKE_REF, memberId, ev.provider, plan);
  } else if (ev.type === 'end') {
    if (plan && sub?.status !== 'cancelled' && grants.some((g) => held.some((a) => a.kind === g.kind && a.name === g.name))) notice = 'ended';
    if (plan) await run(env, SQL.ACCESS_REVOKE_REF, memberId, ev.provider, plan);
  } else if (ev.type === 'paid' || ev.type === 'update') {
    if (ev.type === 'paid' && ev.order && ev.ref) await run(env, SQL.MORDER_ADD, memberId, ev.provider, ev.ref, ev.alt ?? '', ev.title || plan || 'Order', plan || ev.product || '', ev.amount ?? 0, ev.currency ?? '', 'paid', now);
    // The first time a plan opens something the member did not have, they are welcomed; a repeated event finds it open already.
    if (ev.type === 'paid' && grants.some((g) => !held.some((a) => a.kind === g.kind && a.name === g.name))) notice = 'welcome';
    // A change that carries no new paid-until date leaves access as it was.
    for (const g of ev.type === 'paid' || ev.renews ? grants : []) await run(env, SQL.ACCESS_SET, memberId, g.kind, g.name, until, ev.provider, plan);
  }
  if (ev.type === 'failed' && sub?.status !== 'past_due') notice = 'failed';
  if (ev.sub) await run(env, SQL.SUB_UPSERT, memberId, ev.provider, ev.sub, ev.customer ?? '', plan, status, ev.renews ?? 0, ev.cancelAtEnd ? 1 : 0, now);
  return notice ? { memberId, notice } : null;
}

/** Tell the member, in the owner's language, if the owner has not turned notices off. */
async function sendNotice(env, fetch, request, { memberId, notice }) {
  const sets = await settings(env);
  const member = await one(env, SQL.MEMBER_BY_ID, memberId);
  if (!sets.notices || !member || member.status === 'blocked') return false;
  const base = siteBase(request, env);
  const [subject, text] = NOTICE_TEXT[notice][sets.language].map((part) => part.replaceAll('{site}', sets.siteName || new URL(base).hostname).replaceAll('{link}', `${base}${sets.accountPath}`));
  return sendMail(env, fetch, { to: member.email, subject, text });
}

/** The signature header Stripe sends, and the same form for the plain hook: t=<seconds>,v1=<hmac of "t.body">. */
async function signedBody(request, secretKey, now) {
  const text = await request.text();
  if (text.length > MAX.hook) fail(413, 'too_large');
  const parts = Object.fromEntries((request.headers.get('stripe-signature') ?? request.headers.get('x-lightpost-signature') ?? '').split(',').map((p) => p.trim().split('=')));
  const stamp = Number(parts.t);
  if (!Number.isFinite(stamp) || Math.abs(now / 1000 - stamp) > 300) fail(401, 'unauthorized');
  const expected = await hmac(secretKey, `${parts.t}.${text}`);
  if (!same(expected, String(parts.v1 ?? ''))) fail(401, 'unauthorized');
  return text;
}

async function memberWebhook({ request, env, ctx, now, params, fetch }) {
  await limit(request, env, now, 'hook');
  let ev;
  if (params.provider === 'gumroad') {
    // Gumroad's ping carries no signature, so the address itself holds the secret.
    if (!env.GUMROAD_SECRET || !await safeEqual(params.secret ?? '', env.GUMROAD_SECRET)) fail(401, 'unauthorized');
    const text = await request.text();
    if (text.length > MAX.hook) fail(413, 'too_large');
    ev = gumroadEvent(Object.fromEntries(new URLSearchParams(text)));
  } else {
    const key = params.provider === 'stripe' ? env.STRIPE_WEBHOOK_SECRET : env.HOOK_SECRET;
    if (!key) fail(404, 'not_found');
    const body = json(await signedBody(request, key, now), null);
    if (!body || typeof body !== 'object') fail(400, 'bad_request');
    ev = params.provider === 'stripe' ? stripeEvent(body) : plainEvent(body);
  }
  const told = ev ? await applyEvent(env, now, ev) : null;
  if (told) await later(ctx, sendNotice(env, fetch, request, told));
  // A valid message is always answered "received", so the provider does not keep retrying what is of no interest.
  return [200, { ok: true, received: Boolean(ev) }];
}

// ---- comments --------------------------------------------------------------------------

const COMMENT_MAX = 2000;
const COMMENT_PER_HOUR = 20;
const threadOf = (value) => pathOf(value, null) ?? fail(400, 'bad_request');

/** The visible comments on a page or post, for signed-in members only. Names, never addresses. */
const memberComments = signedIn(async ({ request, env, member, url, now }) => {
  await limit(request, env, now, 'comments');
  const found = await rows(env, SQL.COMMENTS_OF, threadOf(url.searchParams.get('thread')));
  const sets = await settings(env);
  return [200, { moderated: sets.moderate, items: found.map((c) => ({ id: c.id, name: c.name || '', body: c.body, at: c.at, mine: c.member_id === member.id })) }];
});

/** Add a comment. When the owner moderates, it waits to be approved; the member is told either way. */
const memberCommentAdd = signedIn(async ({ request, env, member, now }) => {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'mwrite');
  const thread = threadOf(data.thread);
  const body = str(data.body, COMMENT_MAX).trim();
  if (!body) fail(400, 'bad_request');
  if ((await one(env, SQL.COMMENT_RECENT, member.id, now - HOUR)).n >= COMMENT_PER_HOUR) fail(429, 'rate_limited', { 'retry-after': '3600' });
  const waiting = (await settings(env)).moderate;
  await run(env, SQL.COMMENT_ADD, thread, member.id, body, now, waiting ? 'pending' : 'visible');
  return [201, { ok: true, pending: waiting }];
});

/** The caller's own comments, with whether each shows, so they can see and take down what they said. */
const memberCommentsMine = signedIn(async ({ request, env, member, now }) => {
  await limit(request, env, now, 'mread');
  return [200, { items: (await rows(env, SQL.COMMENTS_LIST_MINE, member.id)).map((c) => ({ id: c.id, thread: c.thread, text: c.body, at: c.at, status: c.status })) }];
});

const memberCommentDelete = signedIn(async ({ request, env, member, params, now }) => {
  await limit(request, env, now, 'mwrite');
  await run(env, SQL.COMMENT_OWN_DELETE, Number(params.id), member.id);
  return [200, { ok: true }];
});

async function adminComments({ env, url }) {
  const status = ['visible', 'pending', 'hidden'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : '';
  return [200, { items: (await rows(env, SQL.COMMENTS_ADMIN, status, status, count(url, 100))).map((c) => ({ id: c.id, thread: c.thread, body: c.body, at: c.at, status: c.status, email: c.email ?? '' })) }];
}

async function adminCommentSet({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  if (!['visible', 'hidden'].includes(data.status)) fail(400, 'bad_request');
  const { meta } = await run(env, SQL.COMMENT_STATUS, data.status, Number(params.id));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

async function adminCommentDelete({ env, params }) {
  await run(env, SQL.COMMENT_DELETE, Number(params.id));
  return [200, { ok: true }];
}

// ---- gift codes -----------------------------------------------------------------------

const GIFT_LETTERS = 12;
const giftCode = () => randomLetters(MEMBER_CODE_LETTERS, GIFT_LETTERS);
const giftHash = async (env, text) => sha256(`${env.SALT}|gift|${typedCode(text)}`);

/** Redeem a gift code. Unknown, used and expired codes all answer the same, and wrong guesses are counted per member. */
const memberRedeem = signedIn(async ({ request, env, member, now }) => {
  const data = await readBody(request, MAX.member);
  await limit(request, env, now, 'redeem');
  await limitBy(env, now, 'giftfail', member.email);
  const text = typedCode(data.code);
  if (text.length !== GIFT_LETTERS) fail(404, 'invalid_code');
  const hash = await giftHash(env, text);
  const gift = await one(env, SQL.GIFT_TAKE, member.id, now, hash, now);
  if (!gift) fail(404, 'invalid_code');
  const have = (await rows(env, SQL.ACCESS_OF, member.id)).find((a) => a.kind === gift.kind && a.name === gift.name);
  // A gift adds to what the member already has: days run on from the end of a membership still open, and a permanent one stays permanent.
  const until = !gift.days || (have && have.until === 0) ? 0 : Math.max(now, have?.until ?? 0) + gift.days * DAY;
  await run(env, SQL.ACCESS_SET, member.id, gift.kind, gift.name, until, 'gift', `gift:${gift.id}`);
  await run(env, SQL.LOG_ADD, now, member.id, 'gift', String(gift.id));
  return [200, { ok: true, access: await accessOf(env, member.id, now) }];
});

// ---- the owner's admin calls ----------------------------------------------------------

const when = (ms) => (ms ? new Date(ms).toISOString() : '');
const memberId = (params) => Number(params.id);

async function memberRow(env, id) {
  return (await one(env, SQL.MEMBER_BY_ID, id)) ?? fail(404, 'not_found');
}

const summary = (m, access) => ({ id: m.id, email: m.email, name: m.name, status: m.status, joined: m.joined, seen: m.seen, source: m.source, access: access.map((a) => ({ kind: a.kind, name: a.name, until: a.until, source: a.source })) });

async function adminMembers({ env, url }) {
  const q = (url.searchParams.get('q') ?? '').slice(0, 100);
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset'))) || 0);
  const found = await rows(env, SQL.MEMBER_LIST, q, like(q), like(q), count(url, 50), offset);
  const access = found.length ? await rows(env, SQL.ACCESS_RANGE, Math.min(...found.map((m) => m.id)), Math.max(...found.map((m) => m.id))) : [];
  return [200, { items: found.map((m) => summary(m, access.filter((a) => a.member_id === m.id))), total: (await one(env, SQL.MEMBER_COUNT)).n }];
}

async function adminMember({ env, params, now }) {
  const m = await memberRow(env, memberId(params));
  return [200, {
    ...summary(m, await rows(env, SQL.ACCESS_OF, m.id)),
    orders: await rows(env, SQL.ORDERS_OF, m.id), subscriptions: (await rows(env, SQL.SUBS_OF, m.id)).map((s) => ({ id: s.id, provider: s.provider, plan: s.plan, status: s.status, renews: s.renews, cancelAtEnd: s.cancel_at_end === 1 })),
    log: (await rows(env, SQL.LOG_LIST, m.id, m.id, '', '', 50)).map((l) => ({ at: l.at, what: l.what, target: l.target })), now,
  }];
}

async function adminAddMember({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.admin);
  const address = email(data.email);
  await run(env, SQL.MEMBER_ADD, address, str(data.name, 100, { optional: true }), 'pending', now, 'owner');
  const member = await one(env, SQL.MEMBER_BY_EMAIL, address);
  for (const kind of ACCESS_KINDS) {
    if (data[kind]) await run(env, SQL.ACCESS_SET, member.id, kind, cleanRule({ mode: kind, name: data[kind] }).name, 0, 'manual', '');
  }
  if (data.invite === true) await later(ctx, sendSignIn(env, fetch, { member, base: siteBase(request, env), path: data.next, lang: data.lang, kind: 'invite', now }));
  return [201, { ok: true, id: member.id }];
}

async function adminEditMember({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  const m = await memberRow(env, memberId(params));
  const status = ['active', 'pending', 'blocked'].includes(data.status) ? data.status : m.status;
  try {
    await run(env, SQL.MEMBER_EDIT, data.name === undefined ? m.name : str(data.name, 100, { optional: true }), status, data.email === undefined ? m.email : email(data.email), m.id);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    fail(409, 'exists');
  }
  // Blocking ends every open session at once.
  if (status === 'blocked') await run(env, SQL.SESSION_DELETE_ALL, m.id);
  return [200, { ok: true }];
}

async function adminDeleteMember({ env, params }) {
  const m = await memberRow(env, memberId(params));
  await batch(env, [...SQL.MEMBER_ERASE.map((sql) => [sql, m.id]), [SQL.MEMBER_DELETE, m.id]]);
  return [200, { ok: true }];
}

async function adminGrant({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  const m = await memberRow(env, memberId(params));
  if (!ACCESS_KINDS.includes(data.kind)) fail(400, 'bad_request');
  const until = data.until === undefined || data.until === null || data.until === '' ? 0 : Date.parse(String(data.until));
  if (!Number.isFinite(until) || until < 0) fail(400, 'bad_request');
  await run(env, SQL.ACCESS_SET, m.id, data.kind, cleanRule({ mode: data.kind, name: data.name }).name, until, 'manual', '');
  return [200, { ok: true }];
}

async function adminRevoke({ request, env, params }) {
  const data = await readBody(request, MAX.admin);
  const m = await memberRow(env, memberId(params));
  if (!ACCESS_KINDS.includes(data.kind)) fail(400, 'bad_request');
  await run(env, SQL.ACCESS_REVOKE, m.id, data.kind, cleanRule({ mode: data.kind, name: data.name }).name);
  return [200, { ok: true }];
}

async function adminInvite({ request, env, ctx, params, now, fetch }) {
  const data = await readBody(request, MAX.admin);
  const ids = params.id ? [memberId(params)] : (Array.isArray(data.ids) ? data.ids : []);
  if (!ids.length || ids.length > 25 || !ids.every((id) => Number.isInteger(id))) fail(400, 'bad_request');
  const base = siteBase(request, env);
  let sent = 0;
  for (const id of ids) {
    const member = params.id ? await memberRow(env, id) : await one(env, SQL.MEMBER_BY_ID, id);
    if (member && member.status !== 'blocked') {
      await later(ctx, sendSignIn(env, fetch, { member, base, path: data.next, lang: data.lang, kind: 'invite', now }));
      sent += 1;
    }
  }
  return [200, { ok: true, sent, mail: mailReady(env) }];
}

// A small spreadsheet reader: quoted cells, doubled quotes, commas or semicolons, any line ending.
function parseCsv(text) {
  const out = [];
  let row = [];
  let cellText = '';
  let quoted = false;
  const delimiter = (text.split(/\r?\n/, 1)[0].match(/;/g) ?? []).length > (text.split(/\r?\n/, 1)[0].match(/,/g) ?? []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cellText += '"'; i++; } else if (c === '"') quoted = false; else cellText += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(cellText); cellText = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cellText);
      cellText = '';
      if (row.some((x) => x.trim())) out.push(row);
      row = [];
    } else cellText += c;
  }
  row.push(cellText);
  if (row.some((x) => x.trim())) out.push(row);
  return out;
}

const IMPORT_INVITES = 50;

async function adminImport({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.import);
  const table2 = parseCsv(str(data.csv, MAX.import));
  const head = (table2.shift() ?? []).map((x) => x.trim().toLowerCase());
  const at = (name) => head.indexOf(name);
  if (at('email') < 0) fail(400, 'bad_request');
  if (table2.length > 2000) fail(413, 'too_large');
  const errors = [];
  const statements = [];
  const addresses = [];
  let valid = 0;
  const before = (await one(env, SQL.MEMBER_COUNT)).n;
  table2.forEach((cells, i) => {
    const get = (name) => (at(name) < 0 ? '' : String(cells[at(name)] ?? '').trim());
    const address = get('email').toLowerCase();
    try {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) throw new Error('email');
      const grants = [];
      for (const kind of ACCESS_KINDS) {
        for (const name of get(kind).split(/[;|]/).map((x) => x.trim()).filter(Boolean)) grants.push([kind, cleanRule({ mode: kind, name }).name]);
      }
      const until = get('until') ? Date.parse(get('until')) : 0;
      if (!Number.isFinite(until)) throw new Error('until');
      statements.push([SQL.MEMBER_UPSERT, address, clean(get('name')).slice(0, 100), now]);
      for (const [kind, name] of grants) statements.push([SQL.ACCESS_SET_BY_EMAIL, address, kind, name, until, 'import']);
      addresses.push(address);
      valid += 1;
    } catch {
      errors.push({ row: i + 2 });
    }
  });
  for (let i = 0; i < statements.length; i += 80) await batch(env, statements.slice(i, i + 80));
  const added = (await one(env, SQL.MEMBER_COUNT)).n - before;
  // Asked to, invite the people who are new here (not those already members), a few at a time: each is one email sent by the owner's mail service.
  let invited = 0;
  let waiting = 0;
  if (data.invite === true) {
    const base = siteBase(request, env);
    const fresh = [];
    for (const address of new Set(addresses)) {
      const member = await one(env, SQL.MEMBER_BY_EMAIL, address);
      if (member && member.joined === now && member.status !== 'blocked') fresh.push(member);
    }
    waiting = Math.max(0, fresh.length - IMPORT_INVITES);
    invited = fresh.length - waiting;
    await later(ctx, (async () => { for (const member of fresh.slice(0, IMPORT_INVITES)) await sendSignIn(env, fetch, { member, base, path: data.next, lang: data.lang, kind: 'invite', now }); })());
  }
  return [200, { ok: true, added, updated: valid - added, errors: errors.slice(0, 50), skipped: errors.length, invited, notInvited: waiting }];
}

async function exportMembers({ env }) {
  const found = await rows(env, SQL.MEMBER_LIST, '', '', '', 100000, 0);
  const access = found.length ? await rows(env, SQL.ACCESS_RANGE, 0, Number.MAX_SAFE_INTEGER) : [];
  const names = (m, kind) => access.filter((a) => a.member_id === m.id && a.kind === kind).map((a) => a.name).join(';');
  return [200, table(['email', 'name', 'status', 'joined', 'last sign-in', 'tier', 'group', 'product', 'source'], found.map((m) => [m.email, m.name, m.status, when(m.joined), when(m.seen), names(m, 'tier'), names(m, 'group'), names(m, 'product'), m.source]))];
}

async function adminLog({ env, url }) {
  const member = Math.floor(Number(url.searchParams.get('member'))) || 0;
  const target = (url.searchParams.get('target') ?? '').slice(0, 100);
  const found = await rows(env, SQL.LOG_LIST, member, member, target, target, count(url, 100));
  return [200, { items: found.map((l) => ({ id: l.id, at: l.at, memberId: l.member_id, email: l.email ?? '', what: l.what, target: l.target })) }];
}

async function exportLog({ env }) {
  const found = await rows(env, SQL.LOG_LIST, 0, 0, '', '', 100000);
  return [200, table(['when', 'member', 'what', 'target'], found.map((l) => [when(l.at), l.email ?? '', l.what, l.target]))];
}

async function adminSettings({ env }) {
  const config = await settings(env);
  return [200, { ...config, mail: mailReady(env), mailer: mailReady(env) ? env.MAIL_PROVIDER : '', stripe: Boolean(env.STRIPE_WEBHOOK_SECRET), gumroad: Boolean(env.GUMROAD_SECRET), hook: Boolean(env.HOOK_SECRET) }];
}

async function adminSaveSettings({ request, env }) {
  const data = await readBody(request, MAX.admin);
  const puts = [];
  if (data.signup !== undefined) puts.push(['signup', data.signup === false ? 'closed' : 'open']);
  if (data.accountPath !== undefined) puts.push(['accountPath', pathOf(data.accountPath, null) ?? fail(400, 'bad_request')]);
  if (data.siteName !== undefined) puts.push(['siteName', str(data.siteName, 100, { optional: true })]);
  if (data.notices !== undefined) puts.push(['notices', data.notices === false ? 'off' : 'on']);
  if (data.moderate !== undefined) puts.push(['moderate', data.moderate === true ? 'on' : 'off']);
  if (data.language !== undefined) puts.push(['language', lang(data.language)]);
  if (data.tiers !== undefined) {
    if (!Array.isArray(data.tiers) || data.tiers.length > 20) fail(400, 'bad_request');
    const tiers = data.tiers.map((t) => ({ id: String(t?.id ?? '').toLowerCase(), label: str(t?.label, 60) }));
    if (!tiers.every((t) => NAME.test(t.id)) || new Set(tiers.map((t) => t.id)).size !== tiers.length) fail(400, 'bad_request');
    puts.push(['tiers', JSON.stringify(tiers)]);
  }
  if (data.plans !== undefined) {
    if (!Array.isArray(data.plans) || data.plans.length > 100) fail(400, 'bad_request');
    const plans = data.plans.map((p) => ({ plan: str(p?.plan, 200), kind: p?.kind, name: cleanRule({ mode: p?.kind, name: p?.name }).name }));
    puts.push(['plans', JSON.stringify(plans)]);
  }
  if (puts.length) await batch(env, puts.map(([key, value]) => [SQL.MSET_PUT, key, value]));
  return [200, { ok: true }];
}

async function adminContentList({ env }) {
  return [200, { items: (await rows(env, SQL.CONTENT_LIST)).map((c) => ({ id: c.id, kind: c.kind, title: c.title, rule: json(c.rule, {}), type: c.type, size: c.size, complete: c.kind !== 'file' || c.chunks > 0, updated: c.updated })) }];
}

const CONTENT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;

async function adminContentPut({ request, env, params, now }) {
  const data = await readBody(request, MAX.content);
  if (!CONTENT_ID.test(params.id) || !['page', 'section', 'post', 'file'].includes(data.kind)) fail(400, 'bad_request');
  const rule = JSON.stringify(cleanRule(data.rule));
  const title = str(data.title, 150);
  // A post also says where it lives and when it came out, for the private feed.
  const meta = data.kind === 'post' ? cleanPostMeta(data.meta) : '';
  if (data.kind !== 'file') {
    const html = str(data.html, MAX.content);
    const source = str(data.source, MAX.content, { optional: true });
    await run(env, SQL.CHUNKS_DELETE, params.id);
    await run(env, SQL.CONTENT_SET, params.id, data.kind, title, rule, '', html, source, 0, html.length, now, meta);
    return [200, { ok: true }];
  }
  // A file arrives in pieces of base64: piece 0 starts it afresh, and it can be opened once all have come.
  const total = data.total;
  const n = data.n;
  if (!Number.isInteger(total) || total < 1 || total > 8 || !Number.isInteger(n) || n < 0 || n >= total) fail(400, 'bad_request');
  const piece = str(data.data, MAX.content);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(piece)) fail(400, 'bad_request');
  if (n === 0) await run(env, SQL.CHUNKS_DELETE, params.id);
  await run(env, SQL.CHUNK_SET, params.id, n, piece);
  const done = (await rows(env, SQL.CHUNKS_GET, params.id)).length;
  await run(env, SQL.CONTENT_SET, params.id, 'file', title, rule, str(data.type, 100, { optional: true }), '', '', done === total ? total : 0, Math.floor(piece.length * 0.75) * total, now, '');
  return [200, { ok: true, complete: done === total }];
}

async function adminContentSource({ env, params }) {
  const item = await one(env, SQL.CONTENT_SOURCE, params.id) ?? fail(404, 'not_found');
  return [200, { id: item.id, kind: item.kind, title: item.title, rule: json(item.rule, {}), source: item.source }];
}

async function adminContentDelete({ env, params }) {
  await one(env, SQL.CONTENT_GET, params.id) ?? fail(404, 'not_found');
  await run(env, SQL.CHUNKS_DELETE, params.id);
  await run(env, SQL.CONTENT_DELETE, params.id);
  return [200, { ok: true }];
}

const MEMBER_ROUTES = [
  { method: 'POST', path: P('/m/login'), run: memberLogin },
  { method: 'POST', path: P('/m/verify'), run: memberVerify },
  { method: 'POST', path: P('/m/logout'), run: memberLogout },
  { method: 'POST', path: P('/m/logout-all'), run: memberLogoutAll },
  { method: 'GET', path: P('/m/me'), run: memberMe },
  { method: 'POST', path: P('/m/me'), run: memberSave },
  { method: 'DELETE', path: P('/m/me'), run: memberErase },
  { method: 'POST', path: P('/m/password'), run: memberPassword },
  { method: 'POST', path: P('/m/email'), run: memberEmail },
  { method: 'GET', path: P('/m/orders'), run: memberOrders },
  { method: 'GET', path: P('/m/subscriptions'), run: memberSubs },
  { method: 'POST', path: P('/m/subscriptions/(?<id>\\d{1,15})/cancel'), run: changeSub(true) },
  { method: 'POST', path: P('/m/subscriptions/(?<id>\\d{1,15})/resume'), run: changeSub(false) },
  { method: 'POST', path: P('/m/subscriptions/(?<id>\\d{1,15})/portal'), run: subPortal },
  { method: 'POST', path: P('/m/redeem'), run: memberRedeem },
  { method: 'GET', path: P('/m/export'), run: memberExport },
  { method: 'GET', path: P('/m/comments'), run: memberComments },
  { method: 'GET', path: P('/m/comments/mine'), run: memberCommentsMine },
  { method: 'POST', path: P('/m/comments'), run: memberCommentAdd },
  { method: 'DELETE', path: P('/m/comments/(?<id>\\d{1,15})'), run: memberCommentDelete },
  { method: 'GET', path: P('/m/progress'), run: memberProgress },
  { method: 'POST', path: P('/m/progress'), run: memberProgressSet },
  { method: 'GET', path: P('/m/c/(?<id>[A-Za-z0-9][A-Za-z0-9_.-]{0,79})'), run: memberContent },
  { method: 'POST', path: P('/m/feed'), run: memberFeedMake },
  { method: 'DELETE', path: P('/m/feed'), run: memberFeedStop },
  { method: 'GET', path: P('/m/feed/(?<token>[^/]+)'), hook: true, run: memberFeed },
  { method: 'POST', path: P('/m/hook/gumroad/(?<secret>[A-Za-z0-9_-]{16,200})'), hook: true, run: (c) => memberWebhook({ ...c, params: { ...c.params, provider: 'gumroad' } }) },
  { method: 'POST', path: P('/m/hook/(?<provider>stripe|hook)'), hook: true, run: memberWebhook },
  { method: 'GET', path: P('/admin/members'), admin: true, run: adminMembers },
  { method: 'POST', path: P('/admin/members'), admin: true, run: adminAddMember },
  { method: 'POST', path: P('/admin/members/import'), admin: true, run: adminImport },
  { method: 'POST', path: P('/admin/members/invite'), admin: true, run: adminInvite },
  { method: 'GET', path: P('/admin/members/settings'), admin: true, run: adminSettings },
  { method: 'POST', path: P('/admin/members/settings'), admin: true, run: adminSaveSettings },
  { method: 'POST', path: P('/admin/members/gifts'), admin: true, run: adminGiftMake },
  { method: 'GET', path: P('/admin/members/gifts'), admin: true, run: adminGiftList },
  { method: 'DELETE', path: P('/admin/members/gifts/(?<id>\\d{1,15})'), admin: true, run: adminGiftDelete },
  { method: 'POST', path: P('/admin/members/test-mail'), admin: true, run: adminTestMail },
  { method: 'GET', path: P('/admin/members/comments'), admin: true, run: adminComments },
  { method: 'POST', path: P('/admin/members/comments/(?<id>\\d{1,15})'), admin: true, run: adminCommentSet },
  { method: 'DELETE', path: P('/admin/members/comments/(?<id>\\d{1,15})'), admin: true, run: adminCommentDelete },
  { method: 'GET', path: P('/admin/members/log'), admin: true, run: adminLog },
  { method: 'GET', path: P('/admin/members/content'), admin: true, run: adminContentList },
  { method: 'PUT', path: P('/admin/members/content/(?<id>[^/]{1,80})'), admin: true, run: adminContentPut },
  { method: 'GET', path: P('/admin/members/content/(?<id>[^/]{1,80})'), admin: true, run: adminContentSource },
  { method: 'DELETE', path: P('/admin/members/content/(?<id>[^/]{1,80})'), admin: true, run: adminContentDelete },
  { method: 'GET', path: P('/admin/members/(?<id>\\d{1,15})'), admin: true, run: adminMember },
  { method: 'POST', path: P('/admin/members/(?<id>\\d{1,15})'), admin: true, run: adminEditMember },
  { method: 'DELETE', path: P('/admin/members/(?<id>\\d{1,15})'), admin: true, run: adminDeleteMember },
  { method: 'POST', path: P('/admin/members/(?<id>\\d{1,15})/grant'), admin: true, run: adminGrant },
  { method: 'POST', path: P('/admin/members/(?<id>\\d{1,15})/revoke'), admin: true, run: adminRevoke },
  { method: 'POST', path: P('/admin/members/(?<id>\\d{1,15})/invite'), admin: true, run: adminInvite },
  { method: 'GET', path: P('/admin/export/members'), admin: true, run: exportMembers },
  { method: 'GET', path: P('/admin/export/access-log'), admin: true, run: exportLog },
];

/** Make gift codes. They are shown once, here, and kept only as hashes. */
async function adminGiftMake({ request, env, ctx, now, fetch }) {
  const data = await readBody(request, MAX.admin);
  const rule = cleanRule({ mode: data.kind, name: data.name });
  if (rule.mode === 'members' || rule.name.includes(',')) fail(400, 'bad_request');
  const count = Number.isInteger(data.count) ? data.count : 1;
  const days = data.days === undefined ? 0 : data.days;
  const valid = data.validDays === undefined ? 0 : data.validDays;
  if (count < 1 || count > 100 || !Number.isInteger(days) || days < 0 || days > 3650 || !Number.isInteger(valid) || valid < 0 || valid > 3650) fail(400, 'bad_request');
  const to = data.to ? email(data.to) : '';
  if (to && count !== 1) fail(400, 'bad_request');
  const note = str(data.note, 300, { optional: true });
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const text = giftCode();
    await run(env, SQL.GIFT_ADD, await giftHash(env, text), rule.mode, rule.name, days, note, now, valid ? now + valid * DAY : 0);
    codes.push(`${text.slice(0, 4)}-${text.slice(4, 8)}-${text.slice(8)}`);
  }
  if (to) {
    const sets = await settings(env);
    const base = siteBase(request, env);
    const [subject, body] = MAIL_TEXT.gift[lang(data.lang)].map((part) => part.replaceAll('{site}', sets.siteName || new URL(base).hostname)
      .replaceAll('{link}', `${base}${sets.accountPath}`).replaceAll('{code}', codes[0]).replaceAll('{note}', note ? `\n\n${note}` : ''));
    await later(ctx, sendMail(env, fetch, { to, subject, text: body }));
  }
  return [201, { ok: true, codes }];
}

/** Send one message through the owner's mail service, so setting it up can be checked without a real sign-in. */
async function adminTestMail({ request, env, fetch }) {
  const data = await readBody(request, MAX.admin);
  const to = email(data.to);
  const sets = await settings(env);
  const [subject, text] = MAIL_TEXT.login[sets.language].map((part) => part.replaceAll('{site}', sets.siteName || new URL(siteBase(request, env)).hostname).replaceAll('{link}', '(a test: there is no link)').replaceAll('{code}', 'TEST-TEST').replaceAll('{minutes}', '15'));
  const sent = mailReady(env) && await sendMail(env, fetch, { to, subject, text });
  return [200, { ok: true, configured: mailReady(env), sent: Boolean(sent) }];
}

async function adminGiftList({ env }) {
  return [200, { items: (await rows(env, SQL.GIFT_LIST)).map((g) => ({ id: g.id, kind: g.kind, name: g.name, days: g.days, note: g.note, created: g.created, expires: g.expires, redeemed: g.redeemed_at, by: g.redeemed_by === -1 ? '' : g.redeemer ?? '' })) }];
}

async function adminGiftDelete({ env, params }) {
  await run(env, SQL.GIFT_DELETE, Number(params.id));
  return [200, { ok: true }];
}

export const ROUTES = [
  { method: 'GET', path: P('/'), open: true, run: () => [200, { ok: true, name: 'lightpost-edge', version: VERSION }] },
  { method: 'POST', path: P('/f/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postForm },
  { method: 'POST', path: P('/n'), run: postNewsletter },
  { method: 'POST', path: P('/v'), run: postVisit },
  { method: 'POST', path: P('/t'), run: postTicket },
  { method: 'POST', path: P('/p/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postPlay },
  { method: 'GET', path: P('/p/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/results'), run: playResults },
  { method: 'GET', path: P('/p/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/top'), run: playTop },
  { method: 'GET', path: P('/t/(?<token>[^/]+)'), run: getTicket },
  { method: 'POST', path: P('/t/(?<token>[^/]+)/reply'), run: replyTicket },
  { method: 'GET', path: P('/live'), admin: true, run: live },
  { method: 'GET', path: P('/admin/check'), admin: true, run: adminCheck },
  { method: 'GET', path: P('/admin/stats'), admin: true, run: stats },
  { method: 'GET', path: P('/admin/forms'), admin: true, run: adminForms },
  { method: 'GET', path: P('/admin/export/forms'), admin: true, run: exportForms },
  { method: 'GET', path: P('/admin/export/subscribers'), admin: true, run: exportSubscribers },
  // The address is in the body, never in the web address, where logs, history and caches would keep it.
  { method: 'POST', path: P('/admin/person/export'), admin: true, run: person },
  { method: 'POST', path: P('/admin/person/erase'), admin: true, run: erasePerson },
  { method: 'GET', path: P('/admin/export/play'), admin: true, run: exportPlay },
  { method: 'GET', path: P('/admin/play'), admin: true, run: adminPlays },
  { method: 'GET', path: P('/admin/play/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), admin: true, run: adminPlay },
  { method: 'DELETE', path: P('/admin/play/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), admin: true, run: adminClearPlay },
  { method: 'DELETE', path: P('/admin/play/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/board'), admin: true, run: adminResetBoard },
  { method: 'DELETE', path: P('/admin/play/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<entry>\\d{1,15})/name'), admin: true, run: adminRemoveNick },
  { method: 'DELETE', path: P('/admin/play/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<entry>\\d{1,15})'), admin: true, run: adminDeletePlay },
  { method: 'DELETE', path: P('/admin/forms/(?<id>\\d{1,15})'), admin: true, run: adminDeleteForm },
  { method: 'GET', path: P('/admin/subscribers'), admin: true, run: adminSubscribers },
  { method: 'DELETE', path: P('/admin/subscribers/(?<email>[^/]+)'), admin: true, run: adminDeleteSubscriber },
  { method: 'GET', path: P('/admin/tickets'), admin: true, run: adminTickets },
  { method: 'GET', path: P('/admin/tickets/(?<id>\\d{1,15})'), admin: true, run: adminTicket },
  { method: 'POST', path: P('/admin/tickets/(?<id>\\d{1,15})/reply'), admin: true, run: adminReply },
  { method: 'POST', path: P('/admin/tickets/(?<id>\\d{1,15})/close'), admin: true, run: setStatus('closed') },
  { method: 'POST', path: P('/admin/tickets/(?<id>\\d{1,15})/reopen'), admin: true, run: setStatus('open') },
  { method: 'GET', path: P('/b/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getBooking },
  { method: 'POST', path: P('/b/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postBooking },
  { method: 'POST', path: P('/b/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/cancel'), run: cancelBooking },
  { method: 'POST', path: P('/b/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/move'), run: moveBooking },
  { method: 'GET', path: P('/b/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<token>[^/]+)'), run: getMyBooking },
  { method: 'GET', path: P('/cal/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<token>[0-9a-f]{64})\\.ics'), open: true, run: calendarFeed },
  { method: 'POST', path: P('/wait/(?<kind>booking|rsvp|tickets)/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postWait },
  { method: 'GET', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getRsvp },
  { method: 'GET', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<token>[^/]+)'), run: getMyRsvp },
  { method: 'POST', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/change'), run: changeRsvp },
  { method: 'POST', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postRsvp },
  { method: 'GET', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getTickets },
  { method: 'POST', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postOrder },
  { method: 'GET', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<token>[^/]+)'), run: getOrder },
  { method: 'POST', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/cancel'), run: cancelOrder },
  { method: 'POST', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/transfer'), run: transferOrder },
  { method: 'GET', path: P('/gift/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getRegistry },
  { method: 'POST', path: P('/gift/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/item/(?<item>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postClaim },
  { method: 'POST', path: P('/gift/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/change'), run: changeClaim },
  { method: 'GET', path: P('/admin/cfg'), admin: true, run: adminConfigs },
  { method: 'POST', path: P('/admin/cfg/(?<kind>[a-z]{1,20})/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), admin: true, run: adminSetConfig },
  { method: 'DELETE', path: P('/admin/cfg/(?<kind>[a-z]{1,20})/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), admin: true, run: adminDeleteConfig },
  { method: 'GET', path: P('/admin/bookings'), admin: true, run: adminBookings },
  { method: 'POST', path: P('/admin/bookings/(?<n>\\d{1,15})/cancel'), admin: true, run: cancelAdminBooking },
  { method: 'GET', path: P('/admin/rsvps'), admin: true, run: adminRsvps },
  { method: 'DELETE', path: P('/admin/rsvps/(?<n>\\d{1,15})'), admin: true, run: adminDeleteRsvp },
  { method: 'POST', path: P('/admin/rsvps/(?<n>\\d{1,15})/seat'), admin: true, run: adminSeat },
  { method: 'GET', path: P('/admin/orders'), admin: true, run: adminOrders },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/paid'), admin: true, run: orderStatus('paid') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/unpaid'), admin: true, run: orderStatus('unpaid') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/cancel'), admin: true, run: orderStatus('cancelled') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/checkin'), admin: true, run: adminCheckIn },
  { method: 'POST', path: P('/admin/checkin'), admin: true, run: adminCheckInCode },
  { method: 'POST', path: P('/admin/notify'), admin: true, run: adminNotify },
  { method: 'GET', path: P('/admin/calendar'), admin: true, run: adminCalendar },
  { method: 'POST', path: P('/admin/calendar/rotate'), admin: true, run: rotateCalendar },
  { method: 'GET', path: P('/admin/waitlist'), admin: true, run: adminWaitlist },
  { method: 'DELETE', path: P('/admin/waitlist/(?<n>\\d{1,15})'), admin: true, run: adminDeleteWait },
  { method: 'GET', path: P('/admin/claims'), admin: true, run: adminClaims },
  { method: 'POST', path: P('/admin/claims/(?<n>\\d{1,15})/bought'), admin: true, run: adminClaimBought },
  { method: 'DELETE', path: P('/admin/claims/(?<n>\\d{1,15})'), admin: true, run: adminDeleteClaim },
  { method: 'GET', path: P('/admin/export/bookings'), admin: true, run: exportBookings },
  { method: 'GET', path: P('/admin/export/rsvps'), admin: true, run: exportRsvps },
  { method: 'GET', path: P('/admin/export/orders'), admin: true, run: exportOrders },
  { method: 'GET', path: P('/admin/export/waitlist'), admin: true, run: exportWaitlist },
  { method: 'GET', path: P('/admin/export/registry'), admin: true, run: exportRegistry },
  { method: 'GET', path: P('/admin/export/thanks'), admin: true, run: exportThanks },
  ...MEMBER_ROUTES,
];

// ---- Hosted: many sites, each in its own world (see docs/pro/ARCHITECTURE.md; control steps in tenancy.js) ----
export const CONTROL_SQL = {
  BY_ORIGIN: 'SELECT s.site_id, s.status, s.salt, s.admin_key_hash, s.settings FROM site_origins o JOIN sites s ON s.site_id = o.site_id WHERE o.origin = ?',
  BY_ID: 'SELECT site_id, status, salt, admin_key_hash, settings FROM sites WHERE site_id = ?',
  ORIGINS: 'SELECT origin, kind FROM site_origins WHERE site_id = ? ORDER BY origin',
  ACTIVE: "SELECT site_id FROM sites WHERE status = 'active' ORDER BY site_id",
};

/** The only per-site settings a site may hold here; secrets are never kept in the control database. */
export const TENANT_SETTINGS = ['RETENTION_DAYS', 'WEBHOOK_URL'];

const SITE_ID = /^[a-z0-9][a-z0-9-]{2,39}$/;

/** Which site a request is for, or null. Throws nothing; the caller refuses a null. */
export async function findSite(env, request, url) {
  const origin = (request.headers.get('origin') ?? '').replace(/\/+$/, '');
  if (origin) {
    const row = await env.CONTROL.prepare(CONTROL_SQL.BY_ORIGIN).bind(origin).first();
    return row ?? null;
  }
  // No Origin: a script or a payment provider's webhook says which site it means; the site's own
  // key or signature still has to prove it.
  const id = request.headers.get('x-lp-site') ?? url.searchParams.get('site') ?? '';
  if (!SITE_ID.test(id)) return null;
  return (await env.CONTROL.prepare(CONTROL_SQL.BY_ID).bind(id).first()) ?? null;
}

/** The environment one site's request runs in: built from that site alone. */
export async function tenantEnv(env, site) {
  const origins = (await env.CONTROL.prepare(CONTROL_SQL.ORIGINS).bind(site.site_id).all()).results;
  const settings = JSON.parse(site.settings);
  const out = {
    DB: env.TENANT_DB(site.site_id),
    SALT: site.salt,
    ADMIN_KEY_HASH: site.admin_key_hash,
    SITE_ORIGINS: origins.filter((o) => o.kind === 'site').map((o) => o.origin).join(','),
    ADMIN_ORIGINS: origins.filter((o) => o.kind === 'admin').map((o) => o.origin).join(','),
    SITE_ID: site.site_id,
  };
  for (const key of TENANT_SETTINGS) if (settings[key] !== undefined) out[key] = String(settings[key]);
  return out;
}

/** Run `job(tenantEnvironment)` for every active site, one at a time; one site failing never stops the rest. */
export async function forEachSite(env, job) {
  const ids = (await env.CONTROL.prepare(CONTROL_SQL.ACTIVE).all()).results;
  const done = [];
  for (const { site_id } of ids) {
    const site = await env.CONTROL.prepare(CONTROL_SQL.BY_ID).bind(site_id).first();
    try {
      await job(await tenantEnv(env, site));
      done.push(site_id);
    } catch { /* nothing is logged: what went wrong may hold what a visitor typed */ }
  }
  return done;
}

const isAdminPath = (path) => path === '/live' || path.startsWith('/admin/');

async function isAdmin(request, env) {
  const match = /^Bearer (\S{20,200})$/.exec(request.headers.get('authorization') ?? '');
  return Boolean(match) && same(await sha256(match[1]), String(env.ADMIN_KEY_HASH ?? ''));
}

/** Answer one request. `options` lets tests set the clock and the network. */
export async function handle(request, env, ctx = {}, { now = Date.now(), fetch = globalThis.fetch } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const admin = isAdminPath(url.pathname);
  // Hosted: one site per request, in an environment made from that site alone (edge/tenancy.js).
  const hosted = Boolean(env.CONTROL);
  let site = null;
  if (hosted) {
    // A control database that cannot answer refuses everyone: it never falls back to another site.
    const platform = env;
    site = await findSite(platform, request, url).catch(() => null);
    env = (site && site.status === 'active' && await tenantEnv(platform, site).catch(() => null)) || { SITE_ORIGINS: '', ADMIN_ORIGINS: '' };
  }
  const allowed = [...list(env.SITE_ORIGINS), ...(admin ? list(env.ADMIN_ORIGINS) : [])];
  const cors = origin && allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, x-lp-csrf', 'access-control-allow-credentials': 'true', 'access-control-max-age': '86400', vary: 'origin' }
    : { vary: 'origin' };
  const reply = (status, data, extra = {}) => new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { ...(status !== 204 && { 'content-type': 'application/json' }), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors, ...extra },
  });

  try {
    if (request.method === 'OPTIONS') return cors['access-control-allow-origin'] ? reply(204) : reply(403, { error: 'forbidden' });
    let params = {};
    const route = ROUTES.find((r) => {
      const match = r.method === request.method && r.path.exec(url.pathname);
      if (match) params = match.groups ?? {};
      return Boolean(match);
    });
    if (!route) fail(404, 'not_found');
    if (!route.open) {
      if (site && site.status !== 'active') fail(403, 'suspended');
      if (hosted && !env.SITE_ID) fail(403, 'forbidden');
      if (!env.DB || !env.SALT) fail(500, 'not_configured');
      // The browser always says where a request comes from; a visitor's page must be one of the owner's.
      // A payment provider's webhook is not from a page: it proves itself by its signature instead.
      if (!route.hook && (admin ? origin && !cors['access-control-allow-origin'] : !cors['access-control-allow-origin'])) fail(403, 'forbidden');
      if (admin && !await isAdmin(request, env)) fail(401, 'unauthorized');
    }
    const [status, data, extra] = await route.run({ request, env, ctx, now, fetch, params, url });
    if (data?.binary) return new Response(data.binary, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors, ...data.headers } });
    if (data?.csv !== undefined) return new Response(data.csv, { status, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${url.pathname.split('/').pop()}.csv"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors } });
    return reply(status, data, extra);
  } catch (error) {
    if (error instanceof HttpError) return reply(error.status, { ...error.extra, error: error.code }, error.headers);
    // Nothing is logged: what went wrong may contain what a visitor typed.
    return reply(500, { error: 'server' });
  }
}

/** The daily tidy-up: only when the owner chose how long to keep things. */
export async function cleanup(env, now = Date.now()) {
  if (!env.DB) return false;
  // Sign-ins and links that have run out are of no use to anyone, so they go whatever the owner chose.
  await run(env, SQL.SESSIONS_EXPIRE, now);
  await run(env, SQL.LOGINS_EXPIRE, now);
  const days = Number(env.RETENTION_DAYS);
  if (!Number.isFinite(days) || days < 1) return false;
  const cutoff = now - days * DAY;
  await run(env, SQL.FORM_EXPIRE, cutoff);
  // A ticket's messages go first, so none are left without their request.
  await run(env, SQL.MESSAGES_EXPIRE, cutoff);
  await run(env, SQL.TICKETS_EXPIRE, cutoff);
  // Who opened what in the members area, and what people answered in quizzes and surveys. A poll's votes stay: they are what stops a second vote.
  await run(env, SQL.MEMBER_LOG_EXPIRE, cutoff);
  await run(env, SQL.PLAY_EXPIRE, cutoff);
  return true;
}

/**
 * Send each guest one reminder the day before: a booking's day, or the event's date when the owner set one.
 * Needs an email service and the page link in the setup; run it daily (the same schedule as cleanup).
 */
export async function remind(env, now = Date.now(), fetch = globalThis.fetch) {
  if (!env.DB || !mailReady(env)) return 0;
  let sent = 0;
  const deliver = async (config, row, kind, when, hash, mark) => {
    if (await mailGuest(env, fetch, kind, { config, to: row.email, lang: row.lang, when, hash })) {
      await run(env, mark, row.id);
      sent++;
    }
  };
  for (const row of await rows(env, BOOK_SQL.CFG_LIST, '', '')) {
    // One set-up that cannot be read (or has a time zone that does not exist) must not stop everyone else's reminders.
    try {
      const config = JSON.parse(row.data);
      if (!config.page) continue;
      const { day: today, minutes } = wall(now, config.zone ?? 'UTC');
      const tomorrow = plusDays(today, 1);
      // A reminder that the mail cap held back yesterday goes out today, while the day is still ahead.
      if (row.kind === 'booking') {
        const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        for (const b of await rows(env, BOOK_SQL.BOOKING_DUE, row.id, today, tomorrow, today, time)) await deliver(config, b, 'remind', `${b.day} ${b.time}`, '', BOOK_SQL.BOOKING_REMINDED);
      } else if (config.date === tomorrow || config.date === today) {
        const [due, mark] = row.kind === 'rsvp' ? [BOOK_SQL.RSVP_DUE, BOOK_SQL.RSVP_REMINDED] : [BOOK_SQL.ORDER_DUE, BOOK_SQL.ORDER_REMINDED];
        for (const guest of await rows(env, due, row.id)) await deliver(config, guest, 'remind', config.date, '', mark);
      }
    } catch { /* the next set-up is still read */ }
  }
  return sent;
}

/** Emails one round may send: under the 50 outside calls a free Worker gets, with room for the rest of the round. */
const MAIL_PER_ROUND = 40;

/** The jobs the daily schedule runs. Each stands alone: one that fails never stops the others. */
export const DAILY = {
  cleanup: (env, now) => cleanup(env, now),
  remind: (env, now, fetch) => remind(env, now, fetch),
  expiring: (env, now, fetch) => expiring(env, now, fetch),
};

/**
 * Run every daily job, each on its own, and note how each went: whether it finished, and how many it did when it counts.
 * A failure is noted by its kind only (never its text, which could hold an address), and the note is never allowed to fail the round.
 */
export async function daily(env, now = Date.now(), fetch = globalThis.fetch, jobs = DAILY) {
  // A Worker may make only so many outside calls in one run (50 on the free plan), and every email is one. Past the cap a call is refused
  // at once, so the message counts as not sent and is tried again by the next round, instead of failing half way.
  const cap = Number(env.DAILY_MAIL_MAX);
  const max = Number.isInteger(cap) && cap >= 1 ? cap : MAIL_PER_ROUND;
  let used = 0;
  let held = 0;
  const limited = (...args) => {
    if (used >= max) { held += 1; return Promise.reject(new Error('cap')); }
    used += 1;
    return fetch(...args);
  };
  const jobsDone = {};
  await Promise.all(Object.entries(jobs).map(async ([name, job]) => {
    try {
      const done = await job(env, now, limited);
      jobsDone[name] = typeof done === 'number' ? { ok: true, count: done } : { ok: true };
    } catch (error) {
      jobsDone[name] = { ok: false, error: String(error?.name ?? 'Error').replace(/[^A-Za-z0-9]/g, '').slice(0, 40) || 'Error' };
    }
  }));
  const round = { at: now, jobs: jobsDone, ...(held && { held }) };
  try { await run(env, SQL.MSET_PUT, 'cron:last', JSON.stringify(round)); } catch { /* the note is a courtesy: the jobs have already run */ }
  return round;
}

async function lastRound(env) {
  try {
    const found = await one(env, SQL.MSET_ONE, 'cron:last');
    return found ? json(found.value, null) : null;
  } catch {
    return null;
  }
}

const EXPIRING_DAYS = 3;

/**
 * Tell people whose fixed-term access (given by the owner, a gift code or an import) ends within three days, once per end date.
 * Access that comes from a subscription renews by itself, so it is left alone. Run daily with the rest of the cron.
 */
export async function expiring(env, now = Date.now(), fetch = globalThis.fetch) {
  if (!env.DB || !mailReady(env)) return 0;
  const sets = await settings(env);
  const origin = list(env.SITE_ORIGINS)[0];
  if (!sets.notices || !origin) return 0;
  const until = now + EXPIRING_DAYS * DAY;
  let sent = 0;
  for (const due of await rows(env, SQL.EXPIRING_DUE, now, until)) {
    const soonest = (await one(env, SQL.EXPIRING_SOONEST, due.member_id, now, until)).until;
    const days = Math.max(1, Math.ceil((soonest - now) / DAY));
    const [subject, text] = NOTICE_TEXT.expiring[sets.language].map((part) => part.replaceAll('{site}', sets.siteName || new URL(origin).hostname)
      .replaceAll('{days}', String(days)).replaceAll('{link}', `${origin}${sets.accountPath}`));
    // Marked only once the message was handed over, so a mail service that is down is tried again tomorrow.
    if (await sendMail(env, fetch, { to: due.email, subject, text })) {
      await run(env, SQL.EXPIRING_MARK, due.member_id, now, until);
      sent += 1;
    }
  }
  return sent;
}

export default {
  fetch: (request, env, ctx) => handle(request, env, ctx),
  scheduled: (event, env, ctx) => ctx.waitUntil(env.CONTROL ? forEachSite(env, (siteEnv) => daily(siteEnv)) : daily(env)),
};
