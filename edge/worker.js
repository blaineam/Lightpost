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
// / NEWSLETTER_KEY (optional), RETENTION_DAYS (optional: forms and closed help requests older
// than this many days are deleted once a day; sign-ups are never deleted this way).

export const VERSION = 1;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Requests allowed per visitor hash per hour, by what they do. */
export const LIMITS = { form: 10, newsletter: 5, visit: 600, ticket: 5, reply: 30, read: 120, book: 5, rsvp: 10, order: 5, gift: 20 };
/** Largest request bodies, in characters. */
export const MAX = { form: 20_000, newsletter: 2_000, visit: 2_000, ticket: 20_000, reply: 10_000, admin: 20_000, book: 4_000, rsvp: 10_000, order: 2_000, gift: 3_000 };

// Every statement the Worker runs, in one place (a fake database in the tests is keyed on these).
export const SQL = {
  RATE_PRUNE: 'DELETE FROM rate WHERE window < ?',
  RATE_HIT: 'INSERT INTO rate (key, window, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window',
  RATE_GET: 'SELECT count FROM rate WHERE key = ?',
  FORM_ADD: 'INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)',
  FORM_FORWARDED: 'UPDATE forms SET forwarded = 1 WHERE id = ?',
  FORM_LIST: "SELECT id, form_id, fields, at, forwarded FROM forms WHERE (? = '' OR form_id = ?) ORDER BY id DESC LIMIT ?",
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
};

class HttpError extends Error {
  constructor(status, code, headers = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}
const fail = (status, code, headers) => { throw new HttpError(status, code, headers); };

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

async function readBody(request, max, { form = false } = {}) {
  if (Number(request.headers.get('content-length') ?? 0) > max) fail(413, 'too_large');
  const text = await request.text();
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

async function adminSubscribers({ env, url }) {
  const found = await rows(env, SQL.SUB_LIST, count(url, 200));
  return [200, { items: found.map((s) => ({ email: s.email, name: s.name, consent: s.consent, at: s.consent_at, source: s.source, status: s.status })) }];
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
  BOOKING_BY_TOKEN: 'SELECT id, day, time, resource, status FROM bookings WHERE cfg = ? AND token_hash = ?',
  BOOKING_BY_ID: 'SELECT id, status FROM bookings WHERE id = ?',
  BOOKING_STATUS: 'UPDATE bookings SET status = ? WHERE id = ?',
  BOOKING_LIST: "SELECT id, cfg, day, time, resource, name, email, phone, note, status, at FROM bookings WHERE (? = '' OR cfg = ?) AND day >= ? ORDER BY day, time, id LIMIT ?",
  RSVP_SET: "INSERT INTO rsvps (cfg, email, name, attending, guests, party, note, at, updated) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR ? = 0 OR (SELECT COALESCE(SUM(guests), 0) FROM rsvps WHERE cfg = ? AND attending = 'yes' AND email <> ?) + ? <= ? ON CONFLICT(cfg, email) DO UPDATE SET name = excluded.name, attending = excluded.attending, guests = excluded.guests, party = excluded.party, note = excluded.note, updated = excluded.updated",
  RSVP_TOTAL: "SELECT COALESCE(SUM(guests), 0) AS n FROM rsvps WHERE cfg = ? AND attending = 'yes'",
  RSVP_LIST: "SELECT id, cfg, email, name, attending, guests, party, note, at, updated FROM rsvps WHERE (? = '' OR cfg = ?) ORDER BY name COLLATE NOCASE, id LIMIT ?",
  RSVP_DELETE: 'DELETE FROM rsvps WHERE id = ?',
  ORDER_ADD: "INSERT INTO orders (cfg, type, quantity, name, email, code, token_hash, status, at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR (SELECT COALESCE(SUM(quantity), 0) FROM orders WHERE cfg = ? AND type = ? AND status <> 'cancelled') + ? <= ?",
  ORDER_SOLD: "SELECT type, SUM(quantity) AS n FROM orders WHERE cfg = ? AND status <> 'cancelled' GROUP BY type",
  ORDER_BY_TOKEN: 'SELECT id, type, quantity, code, status FROM orders WHERE cfg = ? AND token_hash = ?',
  ORDER_BY_ID: 'SELECT id, status, quantity FROM orders WHERE id = ?',
  ORDER_BY_CODE: "SELECT id, cfg, type, quantity, name, email, code, status, checked_in FROM orders WHERE code = ? AND (? = '' OR cfg = ?)",
  ORDER_STATUS: 'UPDATE orders SET status = ? WHERE id = ?',
  ORDER_CHECKIN: 'UPDATE orders SET checked_in = ? WHERE id = ?',
  ORDER_LIST: "SELECT id, cfg, type, quantity, name, email, code, status, checked_in, at FROM orders WHERE (? = '' OR cfg = ?) ORDER BY name COLLATE NOCASE, id LIMIT ?",
  CLAIM_ADD: 'INSERT INTO claims (cfg, item, quantity, kind, name, email, note, token_hash, at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COALESCE(SUM(quantity), 0) FROM claims WHERE cfg = ? AND item = ?) + ? <= ?',
  CLAIM_TOTALS: 'SELECT item, kind, SUM(quantity) AS n FROM claims WHERE cfg = ? GROUP BY item, kind',
  CLAIM_BY_TOKEN: 'SELECT id, item, quantity, kind FROM claims WHERE cfg = ? AND token_hash = ?',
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
    return { title: str(data.title, 100, { optional: true }), capacity: whole(data.capacity, 0, 100000, 0), maxGuests: whole(data.maxGuests, 1, 20, 1), meals, deadline };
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
    return { title: str(data.title, 100, { optional: true }), types };
  },
  registry(data) {
    const gifts = unique(items(data.items, 200).map((gift) => ({
      key: key(gift.key),
      name: str(gift.name, 100),
      url: link(gift.url),
      price: str(gift.price, 30, { optional: true }),
      wanted: whole(gift.wanted, 1, 1000, 1),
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
const checkInCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');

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

async function postBooking({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.book);
  if (data._hp) return [200, { ok: true }];
  const person = { name: str(data.name, 100), email: email(data.email), phone: str(data.phone, 40, { optional: true }), note: str(data.note, 1000, { optional: true }) };
  const day = str(data.day, 10);
  const time = str(data.time, 5);
  const resource = str(data.resource, 60, { optional: true });
  await limit(request, env, now, 'book');
  const config = await loadConfig(env, 'booking', params.id);
  const { earliest, last, today } = openFrom(config, now);
  if (!realDay(day) || !rooms(config).includes(resource)) fail(400, 'bad_request');
  const open = daySlots(config, day).includes(time) && day <= last && (day > earliest.day || (day === earliest.day && minutesOf(time) >= earliest.minutes));
  if (!open) fail(409, 'unavailable');
  const [token, hash] = await secret();
  const { meta } = await run(env, BOOK_SQL.BOOKING_ADD, params.id, day, time, resource, person.name, person.email, person.phone, person.note, hash, now, params.id, day, time, resource, config.capacity, params.id, person.email, today, 5);
  if (!meta.changes) fail(409, 'unavailable');
  await later(ctx, notify(env, fetch, { type: 'booking', id: params.id, day, time, resource, ...person, at: now }));
  return [201, { ok: true, token, day, time, resource }];
}

async function cancelBooking({ request, env, now, params }) {
  const data = await readBody(request, MAX.reply);
  await limit(request, env, now, 'read');
  const booking = await one(env, BOOK_SQL.BOOKING_BY_TOKEN, params.id, await hashed(data.token));
  if (booking?.status !== 'booked') fail(404, 'not_found');
  await run(env, BOOK_SQL.BOOKING_STATUS, 'cancelled', booking.id);
  return [200, { ok: true }];
}

// -- RSVPs --

async function getRsvp({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const config = await loadConfig(env, 'rsvp', params.id);
  const attending = (await one(env, BOOK_SQL.RSVP_TOTAL, params.id)).n;
  return [200, { ...config, attending, full: config.capacity > 0 && attending >= config.capacity }];
}

async function postRsvp({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.rsvp);
  if (data._hp) return [200, { ok: true }];
  const attending = ['yes', 'no', 'maybe'].includes(data.attending) ? data.attending : fail(400, 'bad_request');
  const people = items(data.party, 20).map((p) => ({ name: str(p?.name, 100), meal: str(p?.meal, 60, { optional: true }) }));
  const mine = { name: str(data.name, 100), email: email(data.email), note: str(data.note, 1000, { optional: true }) };
  await limit(request, env, now, 'rsvp');
  const config = await loadConfig(env, 'rsvp', params.id);
  if (config.deadline && dayOf(now) > config.deadline) fail(409, 'closed');
  // The person answering is always first; each extra person is a plus-one, up to what the owner allows.
  const party = attending === 'no' ? [] : [{ name: mine.name, meal: str(data.meal, 60, { optional: true }) }, ...people];
  if (party.length > config.maxGuests || party.some((p) => p.meal && !config.meals.includes(p.meal))) fail(400, 'bad_request');
  const guests = attending === 'yes' ? party.length : 0;
  const { meta } = await run(env, BOOK_SQL.RSVP_SET, params.id, mine.email, mine.name, attending, guests, JSON.stringify(party), mine.note, now, now, config.capacity, guests, params.id, mine.email, guests, config.capacity);
  if (!meta.changes) fail(409, 'full');
  await later(ctx, notify(env, fetch, { type: 'rsvp', id: params.id, attending, guests, ...mine, party, at: now }));
  return [201, { ok: true }];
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
  const type = (await loadConfig(env, 'tickets', params.id)).types.find((t) => t.key === order.type) ?? fail(400, 'bad_request');
  if (order.quantity > type.perOrder) fail(400, 'bad_request');
  const [token, hash] = await secret();
  const code = checkInCode();
  const status = type.free ? 'confirmed' : 'unpaid';
  const { meta } = await run(env, BOOK_SQL.ORDER_ADD, params.id, type.key, order.quantity, order.name, order.email, code, hash, status, now, type.limit, params.id, type.key, order.quantity, type.limit);
  if (!meta.changes) fail(409, 'sold_out');
  await later(ctx, notify(env, fetch, { type: 'order', id: params.id, ticket: type.name, ...order, status, at: now }));
  return [201, { ok: true, token, code, status, payUrl: status === 'unpaid' ? type.payUrl : '' }];
}

async function getOrder({ env, params, now, request }) {
  await limit(request, env, now, 'read');
  const order = await one(env, BOOK_SQL.ORDER_BY_TOKEN, params.id, await hashed(params.token)) ?? fail(404, 'not_found');
  const type = (await loadConfig(env, 'tickets', params.id)).types.find((t) => t.key === order.type);
  return [200, { ticket: type?.name ?? order.type, quantity: order.quantity, code: order.code, status: order.status, payUrl: order.status === 'unpaid' ? type?.payUrl ?? '' : '' }];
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
      const { reserved = 0, purchased = 0 } = totals.get(gift.key) ?? {};
      return { ...gift, reserved, purchased, left: Math.max(0, gift.wanted - reserved - purchased) };
    }),
  }];
}

async function postClaim({ request, env, ctx, now, fetch, params }) {
  const data = await readBody(request, MAX.gift);
  if (data._hp) return [200, { ok: true }];
  const claim = { kind: ['reserved', 'purchased'].includes(data.kind) ? data.kind : fail(400, 'bad_request'), quantity: whole(data.quantity, 1, 1000, 1), name: str(data.name, 100), email: email(data.email), note: str(data.note, 500, { optional: true }) };
  await limit(request, env, now, 'gift');
  const gift = (await loadConfig(env, 'registry', params.id)).items.find((g) => g.key === params.item) ?? fail(404, 'not_found');
  const [token, hash] = await secret();
  const { meta } = await run(env, BOOK_SQL.CLAIM_ADD, params.id, gift.key, claim.quantity, claim.kind, claim.name, claim.email, claim.note, hash, now, params.id, gift.key, claim.quantity, gift.wanted);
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
  else if (data.kind === 'purchased') await run(env, BOOK_SQL.CLAIM_KIND, 'purchased', claim.id);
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

const forId = (url) => url.searchParams.get('id') ?? '';

async function adminBookings({ env, url }) {
  const id = forId(url);
  const from = realDay(url.searchParams.get('from')) ? url.searchParams.get('from') : '0000-00-00';
  return [200, { items: await rows(env, BOOK_SQL.BOOKING_LIST, id, id, from, count(url, 200)) }];
}

async function cancelAdminBooking({ env, params }) {
  const booking = await one(env, BOOK_SQL.BOOKING_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.BOOKING_STATUS, 'cancelled', booking.id);
  return [200, { ok: true }];
}

const parties = (list) => list.map((r) => ({ ...r, party: JSON.parse(r.party) }));

async function adminRsvps({ env, url }) {
  const id = forId(url);
  const found = parties(await rows(env, BOOK_SQL.RSVP_LIST, id, id, count(url, 200)));
  return [200, { items: found, attending: found.filter((r) => r.attending === 'yes').reduce((sum, r) => sum + r.guests, 0) }];
}

async function adminDeleteRsvp({ env, params }) {
  const { meta } = await run(env, BOOK_SQL.RSVP_DELETE, Number(params.n));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

async function adminOrders({ env, url }) {
  const id = forId(url);
  return [200, { items: await rows(env, BOOK_SQL.ORDER_LIST, id, id, count(url, 200)) }];
}

const orderStatus = (status) => async ({ env, params }) => {
  const order = await one(env, BOOK_SQL.ORDER_BY_ID, Number(params.n)) ?? fail(404, 'not_found');
  await run(env, BOOK_SQL.ORDER_STATUS, status, order.id);
  if (status === 'cancelled') await run(env, BOOK_SQL.ORDER_CHECKIN, 0, order.id);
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
  const order = await one(env, BOOK_SQL.ORDER_BY_CODE, str(data.code, 16).toUpperCase(), id, id) ?? fail(404, 'not_found');
  const [status, body] = await checkIn(env, order, data.people);
  return [status, { ...body, name: order.name, type: order.type, status: order.status, already: order.checked_in }];
}

async function adminClaims({ env, url }) {
  const id = forId(url);
  return [200, { items: await rows(env, BOOK_SQL.CLAIM_LIST, id, id, count(url, 200)) }];
}

async function adminDeleteClaim({ env, params }) {
  const { meta } = await run(env, BOOK_SQL.CLAIM_DELETE, Number(params.n));
  return meta.changes ? [200, { ok: true }] : fail(404, 'not_found');
}

const exportOf = (head, load, line) => async ({ env, url }) => {
  const id = forId(url);
  return [200, table(head, (await load(env, id)).map(line))];
};

const exportBookings = exportOf(['id', 'page', 'day', 'time', 'room', 'name', 'email', 'phone', 'note', 'status', 'booked'],
  (env, id) => rows(env, BOOK_SQL.BOOKING_LIST, id, id, '0000-00-00', 10000),
  (b) => [b.id, b.cfg, b.day, b.time, b.resource, b.name, b.email, b.phone, b.note, b.status, stamp(b.at)]);

const exportRsvps = exportOf(['page', 'name', 'email', 'answer', 'guests', 'people and meals', 'note', 'answered'],
  (env, id) => rows(env, BOOK_SQL.RSVP_LIST, id, id, 10000),
  (r) => [r.cfg, r.name, r.email, r.attending, r.guests, JSON.parse(r.party).map((p) => (p.meal ? `${p.name} (${p.meal})` : p.name)).join('; '), r.note, stamp(r.updated)]);

const exportOrders = exportOf(['page', 'code', 'name', 'email', 'ticket', 'people', 'status', 'checked in', 'ordered'],
  (env, id) => rows(env, BOOK_SQL.ORDER_LIST, id, id, 10000),
  (o) => [o.cfg, o.code, o.name, o.email, o.type, o.quantity, o.status, o.checked_in, stamp(o.at)]);

const exportRegistry = exportOf(['page', 'gift', 'how many', 'status', 'name', 'email', 'note', 'chosen'],
  (env, id) => rows(env, BOOK_SQL.CLAIM_LIST, id, id, 10000),
  (c) => [c.cfg, c.item, c.quantity, c.kind, c.name, c.email, c.note, stamp(c.at)]);

// ---- routing --------------------------------------------------------------------------

const P = (pattern) => new RegExp(`^${pattern}$`);
const ROUTES = [
  { method: 'GET', path: P('/'), open: true, run: () => [200, { ok: true, name: 'lightpost-edge', version: VERSION }] },
  { method: 'POST', path: P('/f/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postForm },
  { method: 'POST', path: P('/n'), run: postNewsletter },
  { method: 'POST', path: P('/v'), run: postVisit },
  { method: 'POST', path: P('/t'), run: postTicket },
  { method: 'GET', path: P('/t/(?<token>[^/]+)'), run: getTicket },
  { method: 'POST', path: P('/t/(?<token>[^/]+)/reply'), run: replyTicket },
  { method: 'GET', path: P('/live'), admin: true, run: live },
  { method: 'GET', path: P('/admin/stats'), admin: true, run: stats },
  { method: 'GET', path: P('/admin/forms'), admin: true, run: adminForms },
  { method: 'GET', path: P('/admin/export/forms'), admin: true, run: exportForms },
  { method: 'GET', path: P('/admin/export/subscribers'), admin: true, run: exportSubscribers },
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
  { method: 'GET', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getRsvp },
  { method: 'POST', path: P('/rsvp/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postRsvp },
  { method: 'GET', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: getTickets },
  { method: 'POST', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})'), run: postOrder },
  { method: 'GET', path: P('/tix/(?<id>[A-Za-z0-9][A-Za-z0-9_-]{0,39})/(?<token>[^/]+)'), run: getOrder },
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
  { method: 'GET', path: P('/admin/orders'), admin: true, run: adminOrders },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/paid'), admin: true, run: orderStatus('paid') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/unpaid'), admin: true, run: orderStatus('unpaid') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/cancel'), admin: true, run: orderStatus('cancelled') },
  { method: 'POST', path: P('/admin/orders/(?<n>\\d{1,15})/checkin'), admin: true, run: adminCheckIn },
  { method: 'POST', path: P('/admin/checkin'), admin: true, run: adminCheckInCode },
  { method: 'GET', path: P('/admin/claims'), admin: true, run: adminClaims },
  { method: 'DELETE', path: P('/admin/claims/(?<n>\\d{1,15})'), admin: true, run: adminDeleteClaim },
  { method: 'GET', path: P('/admin/export/bookings'), admin: true, run: exportBookings },
  { method: 'GET', path: P('/admin/export/rsvps'), admin: true, run: exportRsvps },
  { method: 'GET', path: P('/admin/export/orders'), admin: true, run: exportOrders },
  { method: 'GET', path: P('/admin/export/registry'), admin: true, run: exportRegistry },
];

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
  const allowed = [...list(env.SITE_ORIGINS), ...(admin ? list(env.ADMIN_ORIGINS) : [])];
  const cors = origin && allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '86400', vary: 'origin' }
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
      if (!env.DB || !env.SALT) fail(500, 'not_configured');
      // The browser always says where a request comes from; a visitor's page must be one of the owner's.
      if (admin ? origin && !cors['access-control-allow-origin'] : !cors['access-control-allow-origin']) fail(403, 'forbidden');
      if (admin && !await isAdmin(request, env)) fail(401, 'unauthorized');
    }
    const [status, data] = await route.run({ request, env, ctx, now, fetch, params, url });
    if (data?.csv !== undefined) return new Response(data.csv, { status, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${url.pathname.split('/').pop()}.csv"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors } });
    return reply(status, data);
  } catch (error) {
    if (error instanceof HttpError) return reply(error.status, { error: error.code }, error.headers);
    // Nothing is logged: what went wrong may contain what a visitor typed.
    return reply(500, { error: 'server' });
  }
}

/** The daily tidy-up: only when the owner chose how long to keep things. */
export async function cleanup(env, now = Date.now()) {
  const days = Number(env.RETENTION_DAYS);
  if (!env.DB || !Number.isFinite(days) || days < 1) return false;
  const cutoff = now - days * DAY;
  await run(env, SQL.FORM_EXPIRE, cutoff);
  // A ticket's messages go first, so none are left without their request.
  await run(env, SQL.MESSAGES_EXPIRE, cutoff);
  await run(env, SQL.TICKETS_EXPIRE, cutoff);
  return true;
}

export default {
  fetch: (request, env, ctx) => handle(request, env, ctx),
  scheduled: (event, env, ctx) => ctx.waitUntil(cleanup(env)),
};
