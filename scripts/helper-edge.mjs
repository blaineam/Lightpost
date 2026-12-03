// Puts Lightpost's edge Worker (edge/worker.js) into the owner's own Cloudflare account:
// a D1 database, the Worker with its settings and secrets, and a web address for it. It
// takes the Cloudflare client as an argument, so it runs the same in tests as for real.
// Nothing is sent anywhere but api.cloudflare.com.

import { cleanHost, isApex } from '../studio/js/domain.js';
import { MAIL_NAMES, PROVIDER_NAMES } from '../edge/worker.js';
import { MIGRATIONS, MIGRATION_DONE, MIGRATION_LIST, MIGRATION_TABLE } from '../edge/migrations.js';

export class EdgeError extends Error {
  constructor(message, code = '') {
    super(message);
    this.name = 'EdgeError';
    this.code = code;
  }
}

/** The newsletter services the Worker can send a new subscriber to. */
export const NEWSLETTER_PROVIDERS = Object.keys(PROVIDER_NAMES);

const random = (bytes) => crypto.getRandomValues(new Uint8Array(bytes));
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** A website address as the browser sends it in `Origin`: https (or local http), no path. */
export function cleanOrigin(input) {
  let url;
  try { url = new URL(String(input).trim()); } catch { return ''; }
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  return url.protocol === 'https:' || local ? url.origin : '';
}

const origins = (input) => {
  const parts = (Array.isArray(input) ? input : String(input ?? '').split(/[\s,]+/)).map((x) => String(x).trim()).filter(Boolean);
  const cleaned = parts.map(cleanOrigin);
  if (cleaned.includes('')) throw new EdgeError('One of the website addresses is not valid. Use the https:// form, like https://rosasbakery.com.', 'origin');
  return [...new Set(cleaned)];
};

const isHttps = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };

/** The newsletter settings checked, or an error in plain words. `null` means keep subscribers here only. */
export function cleanNewsletter(input) {
  if (!input?.provider) return null;
  const { provider } = input;
  const target = String(input.target ?? '').trim();
  const key = String(input.key ?? '').trim();
  if (!NEWSLETTER_PROVIDERS.includes(provider)) throw new EdgeError('That newsletter service is not supported.', 'newsletter');
  if (provider === 'webhook' || provider === 'shoutfetti') {
    if (!isHttps(target)) throw new EdgeError('This newsletter service needs a web address that starts with https://.', 'newsletter');
  } else if (!key) {
    throw new EdgeError('This newsletter service needs its key.', 'newsletter');
  } else if (provider === 'mailchimp' && (!target || !key.includes('-'))) {
    throw new EdgeError('Mailchimp needs your list id and your API key.', 'newsletter');
  }
  return { provider, target, key };
}

/** The email services that can send members their sign-in links. */
export const MAIL_PROVIDERS = Object.keys(MAIL_NAMES);

const SECRET_WORD = /^[A-Za-z0-9_\-.:]{8,200}$/;

/**
 * The members settings checked, or an error in plain words. `null` means leave them as they are.
 * Anything left empty is not sent, so what the Worker already holds is kept.
 */
export function cleanMembers(input) {
  if (!input) return null;
  const text = (value) => String(value ?? '').trim();
  const out = { mail: null, secrets: {}, links: {} };
  const provider = text(input.mailProvider);
  if (provider) {
    if (!MAIL_PROVIDERS.includes(provider)) throw new EdgeError('That email service is not supported.', 'members');
    const key = text(input.mailKey);
    const from = text(input.mailFrom);
    const target = text(input.mailTarget);
    if (provider === 'webhook' ? !isHttps(target) : !from || !key) {
      throw new EdgeError(provider === 'webhook' ? 'The email webhook needs a web address that starts with https://.' : 'This email service needs the key and the address the emails come from.', 'members');
    }
    out.mail = { provider, key, from, target };
  }
  const names = { stripeWebhookSecret: 'STRIPE_WEBHOOK_SECRET', stripeKey: 'STRIPE_KEY', gumroadSecret: 'GUMROAD_SECRET', hookSecret: 'HOOK_SECRET' };
  for (const [field, binding] of Object.entries(names)) {
    const value = text(input[field]);
    if (!value) continue;
    // Gumroad's secret is part of an address, so it has to be at least 16 plain characters.
    if (!SECRET_WORD.test(value) || (field === 'gumroadSecret' && value.length < 16)) throw new EdgeError('A payment secret uses only letters, numbers and - _ . : (Gumroad’s at least 16 of them).', 'members');
    out.secrets[binding] = value;
  }
  for (const [field, binding] of [['manageStripe', 'MANAGE_URL_STRIPE'], ['manageGumroad', 'MANAGE_URL_GUMROAD']]) {
    const value = text(input[field]);
    if (!value) continue;
    if (!isHttps(value)) throw new EdgeError('A link to a billing page must start with https://.', 'members');
    out.links[binding] = value;
  }
  return out;
}

/**
 * Create or update the edge Worker.
 *
 * Resolves with { url, adminKey, name, updated }. `adminKey` is shown to the owner once;
 * only its hash is kept. Updating an existing Worker keeps its key (and its secrets)
 * unless `rotateKey` is set, and then `adminKey` is null.
 */
export async function deployEdge({
  cloudflare, source, siteOrigins, adminOrigins = [], webhookUrl = '', newsletter = null,
  name = 'lightpost-edge', domain = '', accountId = '', rotateKey = false, retentionDays = '', forget = false, confirm = false, readLimit = 20_000, report = () => {}, bytes = random, members = null,
}) {
  const asked = origins(siteOrigins);
  const admins = origins(adminOrigins);
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) throw new EdgeError('The Worker name can only use small letters, numbers and dashes.', 'name');
  const keepText = String(retentionDays ?? '').trim();
  const keep = keepText === '' ? 0 : Number(keepText);
  if (keepText !== '' && !(Number.isInteger(keep) && keep >= 1 && keep <= 3650)) throw new EdgeError('Type a number of days between 1 and 3650, or leave it empty to keep everything.', 'retention');
  const hook = String(webhookUrl ?? '').trim();
  if (hook && !isHttps(hook)) throw new EdgeError('The webhook address must start with https://.', 'webhook');
  const mail = cleanNewsletter(newsletter);
  const people = cleanMembers(members);
  const host = domain ? cleanHost(domain) : '';
  if (domain && !host) throw new EdgeError('Type a domain like rosasbakery.com.', 'domain');

  try {
    report('Finding your Cloudflare account…');
    const account = accountId || (await cloudflare.accounts())[0]?.id;
    if (!account) throw new EdgeError('The token cannot see a Cloudflare account. Make a new one with the button.', 'account');
    let zone = null;
    if (host) {
      zone = await cloudflare.zone(isApex(host) ? host : host.split('.').slice(1).join('.'));
      if (zone?.status !== 'active') throw new EdgeError('That domain is not active at Cloudflare yet, so the Worker cannot use an address on it.', 'zone');
    }

    const updated = (await cloudflare.workers(account)).includes(name);
    // What an update keeps: every plain setting the form leaves empty (unless told to forget), and every secret.
    // If the current settings cannot be read exactly as expected, stop here: nothing has been changed yet.
    const existing = updated ? await currentSettings(cloudflare, account, name, readLimit, report) : [];
    const before = forget ? [] : existing;
    const was = (n) => before.find((b) => b.name === n)?.text ?? '';
    const sites = asked.length ? asked : origins(was('SITE_ORIGINS'));
    if (!sites.length) throw new EdgeError('Type the address of your website, like https://rosasbakery.com.', 'origin');
    const text = (n, value) => ({ type: 'plain_text', name: n, text: value });
    const secret = (n, value) => ({ type: 'secret_text', name: n, text: value });
    const settings = [
      text('SITE_ORIGINS', sites.join(',')),
      ...(admins.length ? [text('ADMIN_ORIGINS', admins.join(','))] : []),
      ...(hook ? [text('WEBHOOK_URL', hook)] : []),
      ...(keep ? [text('RETENTION_DAYS', String(keep))] : []),
      ...(mail ? [text('NEWSLETTER_PROVIDER', mail.provider), text('NEWSLETTER_TARGET', mail.target), secret('NEWSLETTER_KEY', mail.key)] : []),
      ...(people?.mail ? [text('MAIL_PROVIDER', people.mail.provider), text('MAIL_FROM', people.mail.from), text('MAIL_TARGET', people.mail.target), ...(people.mail.key ? [secret('MAIL_KEY', people.mail.key)] : [])] : []),
      ...Object.entries(people?.secrets ?? {}).map(([binding, value]) => secret(binding, value)),
      ...Object.entries(people?.links ?? {}).map(([binding, value]) => text(binding, value)),
    ];
    const given = new Set(settings.map((b) => b.name));
    const carried = before.filter((b) => !given.has(b.name)).map((b) => text(b.name, b.text));
    // An update says what it will keep, change and clear before it touches anything, and waits to be told to go on.
    if (updated && !confirm) return { needsConfirm: true, name, updated, plan: planOf(existing, settings, carried, forget, rotateKey) };

    report('Making the database…');
    const database = await cloudflare.database(account, `${name}-db`) ?? await cloudflare.createDatabase(account, `${name}-db`);
    const databaseId = database.uuid;
    await cloudflare.query(account, databaseId, MIGRATION_TABLE);
    const applied = new Set((await cloudflare.query(account, databaseId, MIGRATION_LIST)).map((row) => row.name));
    for (const migration of MIGRATIONS.filter((m) => !applied.has(m.name))) {
      for (const sql of migration.statements) {
        // A step that stopped half way is run again from its start: what it already made is not an error.
        try {
          await cloudflare.query(account, databaseId, sql);
        } catch (error) {
          if (!/already exists|duplicate column name/i.test(`${error.detail ?? ''} ${error.message}`)) throw error;
        }
      }
      await cloudflare.query(account, databaseId, MIGRATION_DONE, [migration.name]);
    }

    report('Putting the Worker online…');
    // A new admin key replaces only the key. The salt stays: calendar links, sign-ins, one vote each and gift codes depend on it.
    const rotate = !updated || rotateKey;
    const adminKey = rotate ? `lp_${base64url(bytes(32))}` : null;
    const bindings = [
      { type: 'd1', name: 'DB', id: databaseId },
      ...settings,
      ...(rotate ? [secret('ADMIN_KEY_HASH', await sha256(adminKey))] : []),
      ...(!updated ? [secret('SALT', base64url(bytes(32)))] : []),
      ...carried,
    ];
    await cloudflare.uploadWorker(account, name, { source, bindings, keepBindings: updated ? ['secret_text'] : [] });

    // The daily round (tidying old things when the owner chose to, reminders, expired sign-ins) always runs; it does nothing that is not set up.
    await cloudflare.setSchedule(account, name, ['17 3 * * *']);

    report('Giving it a web address…');
    // Every server also has its workers.dev address, which the editor can always reach.
    const subdomain = await cloudflare.workersSubdomain(account) ?? await cloudflare.setWorkersSubdomain(account, `lightpost-${base64url(bytes(5)).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`);
    await cloudflare.enableWorkersDev(account, name);
    const adminUrl = `https://${name}.${subdomain}.workers.dev`;
    let url = adminUrl;
    if (zone) {
      await cloudflare.attachDomain(account, { hostname: host, service: name, zoneId: zone.id });
      url = `https://${host}`;
    }
    return { url, adminUrl, adminKey, name, updated };
  } catch (error) {
    if (error.code === 'permission') throw new EdgeError('The token cannot manage Workers and databases. Make a new one with the button in this section and paste it again.', 'permission');
    throw error;
  }
}

/** The Worker's current settings, or a stop with a plain message. A wrong or partial read must never be mistaken for "no settings". */
async function currentSettings(cloudflare, account, name, limit, report) {
  report('Reading your server’s settings…');
  const stop = () => new EdgeError('Your server’s current settings could not be read, so nothing was changed. Try again in a moment.', 'settings');
  let timer;
  let found;
  try {
    found = await Promise.race([cloudflare.workerBindings(account, name), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), limit); })]);
  } catch {
    throw stop();
  } finally {
    clearTimeout(timer);
  }
  const fine = (b) => b && typeof b === 'object' && typeof b.name === 'string' && b.name !== '' && typeof b.type === 'string' && (b.type !== 'plain_text' || typeof b.text === 'string');
  if (!Array.isArray(found) || !found.every(fine) || !found.some((b) => b.type === 'd1')) throw stop();
  return found.filter((b) => b.type === 'plain_text');
}

const SETTING_NAMES = {
  SITE_ORIGINS: 'Website addresses', ADMIN_ORIGINS: 'Editor addresses', WEBHOOK_URL: 'Webhook', RETENTION_DAYS: 'How long things are kept',
  NEWSLETTER_PROVIDER: 'Sign-up service', NEWSLETTER_TARGET: 'Sign-up service', MAIL_PROVIDER: 'Mail service', MAIL_FROM: 'Mail service', MAIL_TARGET: 'Mail service',
};
const nameOf = (binding) => SETTING_NAMES[binding] ?? binding;

/** What an update will keep, change, add and clear, by plain names (never the values, which may be private). */
function planOf(existing, settings, carried, forget, rotateKey) {
  const list = (names) => [...new Set(names.map(nameOf))].sort();
  const old = new Map(existing.map((b) => [b.name, b.text]));
  const mine = settings.filter((b) => b.type === 'plain_text');
  const given = new Set(mine.map((b) => b.name));
  return {
    kept: list([...carried.map((b) => b.name), ...mine.filter((b) => old.get(b.name) === b.text).map((b) => b.name)]),
    changed: list(mine.filter((b) => old.has(b.name) && old.get(b.name) !== b.text).map((b) => b.name)),
    added: list(mine.filter((b) => !old.has(b.name)).map((b) => b.name)),
    cleared: forget ? list(existing.filter((b) => !given.has(b.name)).map((b) => b.name)) : [],
    newKey: rotateKey,
  };
}

/**
 * The self-test: is the Worker there, does the admin key open it, and is it set up the way the owner
 * chose? Answers a list of plain facts; the page words them.
 */
export async function selfTest({ fetch, edgeUrl, key, dns = null }) {
  const origin = edgeOriginOf(edgeUrl);
  if (!origin) throw new EdgeError('Type the address of your Lightpost server, like https://lightpost-edge.you.workers.dev.', 'origin');
  let health;
  try {
    const response = await fetch(`${origin}/`, { method: 'GET' });
    health = response.ok ? await response.json() : null;
  } catch { health = null; }
  if (health?.name !== 'lightpost-edge') throw new EdgeError('Your server did not answer. Check the address.', 'unreachable');
  const result = { version: health.version, key: null, settings: null };
  if (String(key ?? '').trim()) {
    const response = await fetch(`${origin}/admin/check`, { method: 'GET', headers: { authorization: `Bearer ${String(key).trim()}` } }).catch(() => null);
    if (response?.status === 401) throw new EdgeError('That admin key is not right.', 'key');
    result.key = Boolean(response?.ok);
    result.settings = response?.ok ? await response.json() : null;
    if (dns && result.settings?.mailDomain) result.mailDns = await mailDns({ fetch: dns, domain: result.settings.mailDomain, provider: result.settings.mail });
    // Updates this version of the Worker needs that the database has not had yet.
    if (result.settings) result.settings.pending = MIGRATIONS.map((m) => m.name).filter((n) => !(result.settings.migrations ?? []).includes(n));
  }
  return result;
}

const TXT = async (fetch, name) => {
  const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, { headers: { accept: 'application/dns-json' } });
  if (!response.ok) throw new Error('dns');
  return ((await response.json()).Answer ?? []).filter((a) => a.type === 16).map((a) => String(a.data).replace(/^"|"$/g, '').replace(/"\s*"/g, ''));
};

/**
 * Are the public records that keep member mail out of spam in place? SPF and DMARC for the sending
 * domain, and DKIM where the service's record names are the same for everyone (Resend, Brevo). Answers null when DNS cannot be asked.
 */
/** The DKIM record names a mail service uses for every account. Postmark gives each account its own, so it is not here. */
const DKIM_SELECTORS = { resend: ['resend'], brevo: ['brevo1', 'brevo2'] };

export async function mailDns({ fetch, domain, provider = '' }) {
  try {
    const spf = (await TXT(fetch, domain)).filter((t) => /^v=spf1\b/i.test(t)).length;
    const dmarc = (await TXT(fetch, `_dmarc.${domain}`)).some((t) => /^v=DMARC1\b/i.test(t));
    const selectors = DKIM_SELECTORS[provider];
    let dkim = 'unknown';
    if (selectors) {
      const found = await Promise.all(selectors.map(async (name) => (await TXT(fetch, `${name}._domainkey.${domain}`)).some((t) => /\bp=/.test(t))));
      dkim = found.every(Boolean) ? 'ok' : 'missing';
    }
    return { domain, spf: spf === 1 ? 'ok' : spf ? 'many' : 'missing', dmarc: dmarc ? 'ok' : 'missing', dkim };
  } catch {
    return null;
  }
}

/** The https origin of a server address, or ''. */
export function edgeOriginOf(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return url.protocol === 'https:' && !url.username ? url.origin : '';
  } catch {
    return '';
  }
}

const ACTIONS = {
  forms: ['GET', () => '/admin/export/forms'],
  subscribers: ['GET', () => '/admin/export/subscribers'],
  tickets: ['GET', () => '/admin/tickets?status=all&limit=50'],
  ticket: ['GET', (id) => `/admin/tickets/${id}`],
  reply: ['POST', (id) => `/admin/tickets/${id}/reply`],
  close: ['POST', (id) => `/admin/tickets/${id}/close`],
  reopen: ['POST', (id) => `/admin/tickets/${id}/reopen`],
  testMail: ['POST', () => '/admin/members/test-mail'],
  personExport: ['POST', () => '/admin/person/export'],
  personErase: ['POST', () => '/admin/person/erase'],
};

/**
 * Reads the owner's own server with their admin key, for the Helper's downloads and help requests.
 * Answers `{ csv }` for the two spreadsheets and the server's own JSON for everything else.
 */
export async function readInbox({ fetch, edgeUrl, key, action, id = '', message = '', to = '', email = '', members = false }) {
  const origin = edgeOriginOf(edgeUrl);
  if (!origin) throw new EdgeError('Type the address of your Lightpost server, like https://lightpost-edge.you.workers.dev.', 'origin');
  if (!String(key ?? '').trim()) throw new EdgeError('Type your admin key.', 'key');
  const [method, path] = ACTIONS[action] ?? [];
  if (action === 'testMail' && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(to).trim())) throw new EdgeError('Type your own email address, to send the test to.', 'request');
  const person = action === 'personExport' || action === 'personErase';
  if (person && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(email).trim())) throw new EdgeError('Type their email address.', 'request');
  const needsId = ['ticket', 'reply', 'close', 'reopen'].includes(action);
  if (!path || (needsId && !/^\d{1,15}$/.test(String(id)))) throw new EdgeError('That request could not be found.', 'request');
  let response;
  try {
    response = await fetch(`${origin}${path(id)}`, {
      method,
      headers: { authorization: `Bearer ${String(key).trim()}`, ...((person || ['reply', 'testMail'].includes(action)) && { 'content-type': 'application/json' }) },
      ...(action === 'reply' && { body: JSON.stringify({ message: String(message) }) }),
      ...(action === 'testMail' && { body: JSON.stringify({ to: String(to).trim() }) }),
      ...(person && { body: JSON.stringify({ email: String(email).trim(), ...(action === 'personErase' && { members: members === true }) }) }),
    });
  } catch {
    throw new EdgeError('Your server did not answer. Check the address.', 'unreachable');
  }
  if (response.status === 401) throw new EdgeError('That admin key is not right.', 'key');
  if (response.status === 409 && action === 'personErase') throw new EdgeError('A subscription still bills this member, so nothing was erased. End it first.', 'subscription');
  if (!response.ok) throw new EdgeError('Your server did not answer. Check the address.', 'unreachable');
  return action === 'forms' || action === 'subscribers' ? { csv: await response.text() } : response.json();
}
