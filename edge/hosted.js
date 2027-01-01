// Lightpost Hosted entry point: the edge Worker (worker.js) with one Durable Object per site.
//
// Each site's data lives in its own Durable Object's SQLite (class SiteDb), reached through
// `siteDatabase(env.SITE_DB, siteId)`, which looks like the D1 database the Worker already speaks.
// Nothing here is deployed by the Helper: the platform's own account runs this file (bundled), and
// the single-file `worker.js` stays untouched for people who host the edge themselves.
//
// Bindings: CONTROL (D1, the sites list: tenancy.js), SITE_DB (Durable Object namespace of SiteDb),
// PLATFORM_KEY_HASH (secret, sha-256 hex of the key the backup job uses), PLATFORM_HOST (the platform's
// own host name; any other host is a customer's website), and the storage that holds published sites:
// S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_KEY_ID, S3_SECRET (IDrive e2, Backblaze B2 or any S3-compatible
// service). Not R2. LICENSING_URL and LICENSING_KEY (the shared Licensing service: billing and who has paid; this Worker holds no payment key). Optional: CRYPT_KEY (rclone-crypt key, scripts/crypt-key.mjs). Routes: /account/* (passkey sign-in, project storage; accounts.js, needs RP_ID and ACCOUNT_ORIGINS, CNAME_TARGET (the proxied name customers point at), DOH_URL, CF_API_TOKEN + CF_ZONE_ID (optional: Cloudflare for SaaS hostnames), RESERVED_DOMAINS), /platform/* with the
// platform key (sites, backups; see provision.js) and /publish/* with a site's own key.

import worker, { handle, forEachSite, sha256 } from './worker.js';
import { serveSite } from './serve.js';
import { account } from './accounts.js';
import { recheckDomains } from './domains.js';
import { moderation, report } from './moderation.js';
import { termsRoute } from './legal.js';
import { assetRoute, funnelRoute, robotsRoute } from './funnel.js';
import { approvePage, confirmPage, expireRequests, signupRoutes } from './approvals.js';
import { inviteRoutes } from './invites.js';
import { FUNNEL_PAGES } from '../engine/funnel.js';
import { confirmEmail, deliverNotices, mailTest } from './notify.js';
import { syncAll } from './licensing.js';
import { provision, publish } from './provision.js';
import { MIGRATIONS, MIGRATION_DONE, MIGRATION_LIST, MIGRATION_TABLE } from './migrations.js';

const READ_STATEMENT = /^\s*(?:select|with|pragma)\b/i;
const RETURNING = /\sreturning\s/i;
const READS = { test: (sql) => READ_STATEMENT.test(sql) || RETURNING.test(sql) };
const INSERT = /^\s*insert\b/i;

/** One site's database: SQLite inside a Durable Object, migrated on first use. */
export class SiteDb {
  constructor(state) {
    this.state = state;
    this.sql = state.storage.sql;
    state.blockConcurrencyWhile(async () => this.migrate());
  }

  migrate() {
    this.sql.exec(MIGRATION_TABLE);
    const done = new Set(this.sql.exec(MIGRATION_LIST).toArray().map((r) => r.name));
    for (const migration of MIGRATIONS.filter((m) => !done.has(m.name))) {
      this.state.storage.transactionSync(() => {
        for (const statement of migration.statements) this.sql.exec(statement);
        this.sql.exec(MIGRATION_DONE, migration.name);
      });
    }
  }

  /** One statement, answered the way D1 answers: `results` and `meta.changes` / `meta.last_row_id`. */
  exec(sql, args = []) {
    const results = this.sql.exec(sql, ...args).toArray();
    if (READS.test(sql)) return { results, meta: { changes: 0, last_row_id: 0 } };
    // `rowsWritten` counts index rows too, so the number of rows changed is asked of SQLite itself.
    const changes = this.sql.exec('SELECT changes() AS n').toArray()[0].n;
    const last = INSERT.test(sql) ? this.sql.exec('SELECT last_insert_rowid() AS id').toArray()[0].id : 0;
    return { results: [], meta: { changes, last_row_id: last } };
  }

  /** Several statements, all or nothing, like D1's batch. */
  batch(statements) {
    return this.state.storage.transactionSync(() => statements.map(([sql, args]) => this.exec(sql, args)));
  }

  /** Every table's rows, for the backup job. Held in memory: sites are small. */
  dump() {
    const names = this.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
    return Object.fromEntries(names.map(({ name }) => [name, this.sql.exec(`SELECT * FROM "${name}"`).toArray()]));
  }
}

/** A D1-shaped database over one site's Durable Object. */
export function siteDatabase(namespace, siteId) {
  const stub = () => namespace.get(namespace.idFromName(siteId));
  const prepare = (sql) => {
    let args = [];
    const self = {
      sql,
      bind: (...values) => { args = values; return self; },
      args: () => args,
      run: async () => stub().exec(sql, args),
      first: async () => (await self.run()).results[0] ?? null,
      all: async () => self.run(),
    };
    return self;
  };
  return { prepare, batch: async (list) => stub().batch(list.map((s) => [s.sql, s.args()])) };
}

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const SITE = /^[a-z0-9][a-z0-9-]{2,39}$/;

/** The backup job's two calls: which sites exist, and one site's rows. Only with the platform key. */
async function platform(request, env, url) {
  const key = /^Bearer (\S{20,200})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  const good = Boolean(env.PLATFORM_KEY_HASH) && (await sha256(key)) === env.PLATFORM_KEY_HASH;
  if (!good) return json(401, { error: 'unauthorized' });
  if (url.pathname === '/platform/mail-test' && request.method === 'POST') return mailTest(request, env);
  const signups = await signupRoutes(request, env, url, Date.now());
  if (signups) return signups;
  const invited = await inviteRoutes(request, env, url, Date.now());
  if (invited) return invited;
  const made = await provision(request, env, url);
  if (made) return made;
  const moderated = await moderation(request, env, url);
  if (moderated) return moderated;
  if (url.pathname === '/platform/sites') {
    return json(200, { sites: (await env.CONTROL.prepare('SELECT site_id FROM sites ORDER BY site_id').all()).results.map((r) => r.site_id) });
  }
  const id = /^\/platform\/export\/([^/]+)$/.exec(url.pathname)?.[1] ?? '';
  if (!SITE.test(id)) return json(404, { error: 'not_found' });
  const known = await env.CONTROL.prepare('SELECT site_id FROM sites WHERE site_id = ?').bind(id).first();
  if (!known) return json(404, { error: 'not_found' });
  const stub = env.SITE_DB.get(env.SITE_DB.idFromName(id));
  return json(200, { site: id, tables: await stub.dump() });
}

const withTenants = (env) => ({ ...env, TENANT_DB: (id) => siteDatabase(env.SITE_DB, id) });

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    // A safety net for routes: a name in our own zone (say the main website) that is not this service's own host goes straight
    // on to its normal origin, so a mistaken catch-all route can never take that site down.
    const host = url.hostname.toLowerCase();
    const zone = String(env.OWN_ZONE ?? '').toLowerCase();
    if (zone && (host === zone || host.endsWith(`.${zone}`)) && host !== env.PLATFORM_HOST && host !== env.CNAME_TARGET) return fetch(request);
    // Visitors' requests arrive on each customer's own domain; the API and the backup calls on the platform's.
    if (env.PLATFORM_HOST && url.hostname.toLowerCase() !== env.PLATFORM_HOST) return serveSite(request, env, { waitUntil: ctx?.waitUntil?.bind(ctx) });
    if (url.pathname.startsWith('/platform/')) return platform(request, env, url);
    if (Object.hasOwn(FUNNEL_PAGES, url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname)) return funnelRoute(request, env, url);
    if (url.pathname.startsWith('/approve/')) return approvePage(request, env, url, Date.now());
    if (url.pathname.startsWith('/confirm/')) return confirmPage(request, env, url, Date.now());
    if (url.pathname.startsWith('/assets/')) return assetRoute(request, url);
    if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') return robotsRoute(request, url);
    if (url.pathname === '/report') return report(request, env, Date.now());
    if (url.pathname === '/terms' || url.pathname === '/acceptable-use') return termsRoute(request, env, url);
    if (url.pathname === '/notice/confirm' && request.method === 'GET') return confirmEmail(request, env, url);
    if (url.pathname.startsWith('/account/')) return account(request, env, url);
    if (url.pathname.startsWith('/publish/')) return publish(request, env, url).then((r) => r ?? new Response('Not found', { status: 404 }));
    return handle(request, withTenants(env), ctx);
  },
  scheduled: async (event, env, ctx) => { await worker.scheduled(event, withTenants(env), ctx); const now = Date.now(); await syncAll(env, now); await recheckDomains(env, now); await expireRequests(env, now); await deliverNotices(env, now); },
};

export { forEachSite };
