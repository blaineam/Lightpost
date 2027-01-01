import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import worker, { TENANT_SETTINGS, forEachSite, handle, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const KEYS = { alpha: `lp_${'a'.repeat(43)}`, beta: `lp_${'b'.repeat(43)}` };
const ORIGINS = { alpha: 'https://alpha.example', beta: 'https://beta.example' };

/** A hosted platform with two sites, each with its own database, salt, key and origins. */
async function platform({ extraSites = [] } = {}) {
  const CONTROL = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  const dbs = {};
  const TENANT_DB = (id) => (dbs[id] ??= sqliteD1(DatabaseSync, MIGRATIONS));
  const add = async (id, { status = 'active', settings = {}, origins = [] } = {}) => {
    await CONTROL.prepare('INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, id, status, `salt-${id}`, await sha256(KEYS[id] ?? `lp_${id}`.padEnd(30, 'x')), JSON.stringify(settings), NOW).run();
    for (const [origin, kind] of origins) await CONTROL.prepare('INSERT INTO site_origins (origin, site_id, kind) VALUES (?, ?, ?)').bind(origin, id, kind).run();
  };
  await add('alpha', { origins: [[ORIGINS.alpha, 'site'], ['https://edit.alpha.example', 'admin']] });
  await add('beta', { settings: { RETENTION_DAYS: 30, SECRET: 'never copied' }, origins: [[ORIGINS.beta, 'site']] });
  for (const [id, options] of extraSites) await add(id, options);
  const env = { CONTROL, TENANT_DB, STRIPE_KEY: 'platform-secret' };
  const call = (method, path, { origin, key, site, body, e = env } = {}) => handle(new Request(`https://edge.example${path}`, {
    method,
    headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), ...(site && { 'x-lp-site': site }), 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' },
    ...(body && { body: JSON.stringify(body) }),
  }), e, {}, { now: NOW });
  return { env, call, dbs, CONTROL };
}

const post = (c, who, message) => c.call('POST', '/f/contact', { origin: ORIGINS[who], body: { fields: { Message: message } } });
const read = (c, who) => c.call('GET', '/admin/forms', { origin: null, key: KEYS[who], site: who });

test('two sites never see each other\'s form posts', async () => {
  const c = await platform();
  assert.equal((await post(c, 'alpha', 'for alpha')).status, 201);
  assert.equal((await post(c, 'beta', 'for beta')).status, 201);
  const a = JSON.stringify(await (await read(c, 'alpha')).json());
  const b = JSON.stringify(await (await read(c, 'beta')).json());
  assert.match(a, /for alpha/); assert.doesNotMatch(a, /for beta/);
  assert.match(b, /for beta/); assert.doesNotMatch(b, /for alpha/);
  // Each site's rows are in its own database.
  assert.equal(Object.keys(c.dbs).sort().join(), 'alpha,beta');
});

test('one site\'s admin key does not open another site', async () => {
  const c = await platform();
  await post(c, 'beta', 'private');
  const wrong = await c.call('GET', '/admin/forms', { origin: null, key: KEYS.alpha, site: 'beta' });
  assert.equal(wrong.status, 401);
  // Nor from the other site's own origin.
  const fromOrigin = await c.call('GET', '/admin/forms', { origin: ORIGINS.beta, key: KEYS.alpha });
  assert.equal(fromOrigin.status, 401);
  assert.equal((await c.call('GET', '/admin/forms', { origin: null, key: KEYS.beta, site: 'beta' })).status, 200);
});

test('a site\'s own page is not allowed to call as another site, and the editor origin is admin only', async () => {
  const c = await platform();
  const crossed = await c.call('POST', '/f/contact', { origin: 'https://evil.example', body: { fields: { Message: 'x' } } });
  assert.equal(crossed.status, 403);
  // alpha's editor origin may preflight admin calls but not public ones.
  assert.equal((await c.call('OPTIONS', '/admin/forms', { origin: 'https://edit.alpha.example' })).status, 204);
  assert.equal((await c.call('OPTIONS', '/f/contact', { origin: 'https://edit.alpha.example' })).status, 403);
  // Another site's origin never gets alpha's headers.
  const beta = await post(c, 'beta', 'x');
  assert.equal(beta.headers.get('access-control-allow-origin'), ORIGINS.beta);
});

test('no match is a refusal, never a fallback to some site', async () => {
  const c = await platform();
  assert.equal((await c.call('POST', '/f/contact', { body: { fields: { Message: 'x' } } })).status, 403);
  assert.equal((await c.call('GET', '/admin/forms', { origin: null, key: KEYS.alpha })).status, 403);
  assert.equal((await c.call('GET', '/admin/forms', { origin: null, key: KEYS.alpha, site: 'nope-nope' })).status, 403);
  assert.equal((await c.call('GET', '/admin/forms', { origin: null, key: KEYS.alpha, site: 'Bad Id!' })).status, 403);
  assert.equal((await c.call('OPTIONS', '/f/contact', { origin: 'https://unknown.example' })).status, 403);
  // The health check needs no site.
  assert.equal((await c.call('GET', '/')).status, 200);
});

test('a suspended site is refused and its data is kept', async () => {
  const c = await platform({ extraSites: [['gamma', { status: 'suspended', origins: [['https://gamma.example', 'site']] }]] });
  const res = await c.call('POST', '/f/contact', { origin: 'https://gamma.example', body: { fields: { Message: 'x' } } });
  assert.equal(res.status, 403);
  assert.equal((await c.call('GET', '/admin/forms', { origin: null, key: 'x'.repeat(30), site: 'gamma' })).status, 403);
  assert.equal(c.dbs.gamma, undefined);
});

test('a site is built from its own settings only: salts differ and platform secrets are not copied', async () => {
  const c = await platform();
  const seen = [];
  const spy = { ...c.env, TENANT_DB: (id) => { seen.push(id); return c.env.TENANT_DB(id); } };
  await post({ call: (m, p, o) => c.call(m, p, { ...o, e: spy }) }, 'alpha', 'hi');
  assert.deepEqual(seen, ['alpha']);
  // The same visitor on the same day is a different hash on each site.
  await post(c, 'alpha', 'one'); await post(c, 'beta', 'one');
  const hash = async (id) => (await c.dbs[id].prepare('SELECT key FROM rate ORDER BY key').all()).results.map((r) => r.key).join();
  assert.notEqual(await hash('alpha'), await hash('beta'));
  assert.deepEqual(TENANT_SETTINGS, ['RETENTION_DAYS', 'WEBHOOK_URL']);
});

test('a control database that fails refuses everyone', async () => {
  const c = await platform();
  const broken = { ...c.env, CONTROL: { prepare: () => { throw new Error('down'); } } };
  assert.equal((await c.call('POST', '/f/contact', { origin: ORIGINS.alpha, body: { fields: { Message: 'x' } }, e: broken })).status, 403);
  const half = { ...c.env, TENANT_DB: () => { throw new Error('no database'); } };
  assert.equal((await c.call('POST', '/f/contact', { origin: ORIGINS.alpha, body: { fields: { Message: 'x' } }, e: half })).status, 403);
});

test('the daily job runs once for each active site and one failure does not stop the rest', async () => {
  const c = await platform({ extraSites: [['gamma', { status: 'suspended' }]] });
  const ran = [];
  const done = await forEachSite(c.env, async (e) => { ran.push(e.SITE_ID); if (e.SITE_ID === 'alpha') throw new Error('boom'); });
  assert.deepEqual(ran, ['alpha', 'beta']);
  assert.deepEqual(done, ['beta']);
  let waited;
  await worker.scheduled({}, c.env, { waitUntil: (p) => { waited = p; } });
  assert.deepEqual(await waited, ['alpha', 'beta']);
});

test('a single-owner Worker is unchanged without a control database', async () => {
  const single = { DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 's', ADMIN_KEY_HASH: await sha256(KEYS.alpha), SITE_ORIGINS: ORIGINS.alpha };
  const res = await handle(new Request('https://edge.example/f/contact', { method: 'POST', headers: { origin: ORIGINS.alpha, 'content-type': 'application/json' }, body: JSON.stringify({ fields: { Message: 'hi' } }) }), single, {}, { now: NOW });
  assert.equal(res.status, 201);
  let waited;
  await worker.scheduled({}, single, { waitUntil: (p) => { waited = p; } });
  await waited;
});

test('every migration step is only ever added, and every table has a key', () => {
  assert.deepEqual(CONTROL_MIGRATIONS.map((m) => m.name), ['0100_sites', '0101_domains', '0102_accounts', '0103_billing', '0104_identity', '0105_quota', '0106_domain_claims', '0107_domain_recheck', '0108_moderation', '0109_notices', '0110_terms', '0111_invites', '0112_approvals', '0113_takedown_status', '0114_lapsed_at', '0115_signup_confirm']);
  const names = CONTROL_MIGRATIONS.flatMap((m) => m.statements).filter((s) => s.startsWith('CREATE TABLE'));
  for (const sql of names) assert.match(sql, /PRIMARY KEY/);
});
