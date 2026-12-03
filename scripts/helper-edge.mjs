// Puts Lightpost's edge Worker (edge/worker.js) into the owner's own Cloudflare account:
// a D1 database, the Worker with its settings and secrets, and a web address for it. It
// takes the Cloudflare client as an argument, so it runs the same in tests as for real.
// Nothing is sent anywhere but api.cloudflare.com.

import { cleanHost, isApex } from '../studio/js/domain.js';
import { PROVIDER_NAMES } from '../edge/worker.js';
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

/**
 * Create or update the edge Worker.
 *
 * Resolves with { url, adminKey, name, updated }. `adminKey` is shown to the owner once;
 * only its hash is kept. Updating an existing Worker keeps its key (and its secrets)
 * unless `rotateKey` is set, and then `adminKey` is null.
 */
export async function deployEdge({
  cloudflare, source, siteOrigins, adminOrigins = [], webhookUrl = '', newsletter = null,
  name = 'lightpost-edge', domain = '', accountId = '', rotateKey = false, report = () => {}, bytes = random,
}) {
  const sites = origins(siteOrigins);
  if (!sites.length) throw new EdgeError('Type the address of your website, like https://rosasbakery.com.', 'origin');
  const admins = origins(adminOrigins);
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) throw new EdgeError('The Worker name can only use small letters, numbers and dashes.', 'name');
  const hook = String(webhookUrl ?? '').trim();
  if (hook && !isHttps(hook)) throw new EdgeError('The webhook address must start with https://.', 'webhook');
  const mail = cleanNewsletter(newsletter);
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

    report('Making the database…');
    const database = await cloudflare.database(account, `${name}-db`) ?? await cloudflare.createDatabase(account, `${name}-db`);
    const databaseId = database.uuid;
    await cloudflare.query(account, databaseId, MIGRATION_TABLE);
    const applied = new Set((await cloudflare.query(account, databaseId, MIGRATION_LIST)).map((row) => row.name));
    for (const migration of MIGRATIONS.filter((m) => !applied.has(m.name))) {
      for (const sql of migration.statements) await cloudflare.query(account, databaseId, sql);
      await cloudflare.query(account, databaseId, MIGRATION_DONE, [migration.name]);
    }

    report('Putting the Worker online…');
    const updated = (await cloudflare.workers(account)).includes(name);
    const fresh = !updated || rotateKey;
    const adminKey = fresh ? `lp_${base64url(bytes(32))}` : null;
    const text = (n, value) => ({ type: 'plain_text', name: n, text: value });
    const secret = (n, value) => ({ type: 'secret_text', name: n, text: value });
    const bindings = [
      { type: 'd1', name: 'DB', id: databaseId },
      text('SITE_ORIGINS', sites.join(',')),
      ...(admins.length ? [text('ADMIN_ORIGINS', admins.join(','))] : []),
      ...(hook ? [text('WEBHOOK_URL', hook)] : []),
      ...(mail ? [text('NEWSLETTER_PROVIDER', mail.provider), text('NEWSLETTER_TARGET', mail.target), secret('NEWSLETTER_KEY', mail.key)] : []),
      ...(fresh ? [secret('ADMIN_KEY_HASH', await sha256(adminKey)), secret('SALT', base64url(bytes(32)))] : []),
    ];
    await cloudflare.uploadWorker(account, name, { source, bindings, keepBindings: fresh ? [] : ['secret_text'] });

    report('Giving it a web address…');
    let url;
    if (zone) {
      await cloudflare.attachDomain(account, { hostname: host, service: name, zoneId: zone.id });
      url = `https://${host}`;
    } else {
      const subdomain = await cloudflare.workersSubdomain(account) ?? await cloudflare.setWorkersSubdomain(account, `lightpost-${base64url(bytes(5)).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`);
      await cloudflare.enableWorkersDev(account, name);
      url = `https://${name}.${subdomain}.workers.dev`;
    }
    return { url, adminKey, name, updated };
  } catch (error) {
    if (error.code === 'permission') throw new EdgeError('The token cannot manage Workers and databases. Make a new one with the button in this section and paste it again.', 'permission');
    throw error;
  }
}
