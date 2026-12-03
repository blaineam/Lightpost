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
// / NEWSLETTER_KEY (optional).

export const VERSION = 1;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Requests allowed per visitor hash per hour, by what they do. */
export const LIMITS = { form: 10, newsletter: 5, visit: 600, ticket: 5, reply: 30, read: 120 };
/** Largest request bodies, in characters. */
export const MAX = { form: 20_000, newsletter: 2_000, visit: 2_000, ticket: 20_000, reply: 10_000, admin: 20_000 };

// Every statement the Worker runs, in one place (a fake database in the tests is keyed on these).
export const SQL = {
  RATE_PRUNE: 'DELETE FROM rate WHERE window < ?',
  RATE_HIT: 'INSERT INTO rate (key, window, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window',
  RATE_GET: 'SELECT count FROM rate WHERE key = ?',
  FORM_ADD: 'INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)',
  FORM_FORWARDED: 'UPDATE forms SET forwarded = 1 WHERE id = ?',
  FORM_LIST: "SELECT id, form_id, fields, at, forwarded FROM forms WHERE (? = '' OR form_id = ?) ORDER BY id DESC LIMIT ?",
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

export default { fetch: (request, env, ctx) => handle(request, env, ctx) };
