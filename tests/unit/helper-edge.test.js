import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCloudflare, tokenUrl } from '../../scripts/cloudflare.mjs';
import { EdgeError, MAIL_PROVIDERS, NEWSLETTER_PROVIDERS, cleanMembers, cleanNewsletter, cleanOrigin, deployEdge, mailDns, readInbox, selfTest } from '../../scripts/helper-edge.mjs';
import { createRoutes, describe } from '../../scripts/helper-routes.mjs';
import { helperPage } from '../../scripts/helper-page.mjs';
import { MIGRATIONS } from '../../edge/migrations.js';
import { nodeFiles } from '../helpers.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const BASE = 'https://api.cloudflare.com/client/v4';
const counter = () => { let n = 0; return (size) => new Uint8Array(size).fill(++n); };

/** A fake Cloudflare account: remembers the database, its rows and the uploaded Worker. */
function fakeAccount({ workers = [], subdomain = 'rosa', zones = {}, database = null, fail = null, failSql = null, existing = [], failSettings = 0 } = {}) {
  const state = { calls: [], queries: [], upload: null, applied: [], database, workers: [...workers], subdomain, domains: [], enabled: [], schedules: [], existing };
  const fetch = async (url, init = {}) => {
    const path = url.replace(BASE, '');
    const method = init.method ?? 'GET';
    state.calls.push(`${method} ${path}`);
    if (fail) return json({ success: false, errors: [{ message: 'nope' }] }, fail);
    if (path.endsWith('/schedules')) { state.schedules.push(JSON.parse(init.body)); return json({ success: true, result: {} }); }
    if (path === '/accounts') return json({ success: true, result: [{ id: 'acc' }] });
    if (path.startsWith('/zones?name=')) { const z = zones[decodeURIComponent(path.split('=')[1])]; return json({ success: true, result: z ? [z] : [] }); }
    if (path.startsWith('/accounts/acc/d1/database?name=')) return json({ success: true, result: state.database ? [state.database] : [{ name: 'other', uuid: 'x' }] });
    if (path === '/accounts/acc/d1/database') { state.database = { name: JSON.parse(init.body).name, uuid: 'db1' }; return json({ success: true, result: state.database }); }
    if (path === '/accounts/acc/d1/database/db1/query') {
      const { sql, params } = JSON.parse(init.body);
      state.queries.push(sql);
      if (failSql && failSql[0].test(sql)) return json({ success: false, errors: [{ message: failSql[1] }] }, 400);
      if (/^SELECT name FROM _migrations/.test(sql)) return json({ success: true, result: [{ results: state.applied.map((name) => ({ name })) }] });
      if (/^INSERT INTO _migrations/.test(sql)) state.applied.push(params[0]);
      return json({ success: true, result: [{}] });
    }
    if (path === '/accounts/acc/workers/scripts' && method === 'GET') return json({ success: true, result: state.workers.map((id) => ({ id })) });
    if (path.endsWith('/settings') && method === 'GET') return failSettings ? json({ success: false, errors: [{ message: 'nope' }] }, failSettings) : json({ success: true, result: { bindings: state.existing } });
    if (path.startsWith('/accounts/acc/workers/scripts/') && method === 'PUT') {
      state.upload = { form: init.body, headers: init.headers };
      return json({ success: true, result: {} });
    }
    if (path === '/accounts/acc/workers/subdomain' && method === 'GET') return state.subdomain ? json({ success: true, result: { subdomain: state.subdomain } }) : json({ success: false, errors: [{ message: 'none' }] }, 404);
    if (path === '/accounts/acc/workers/subdomain') { state.subdomain = JSON.parse(init.body).subdomain; return json({ success: true, result: { subdomain: state.subdomain } }); }
    if (path.endsWith('/subdomain')) { state.enabled.push(path); return json({ success: true, result: {} }); }
    if (path === '/accounts/acc/workers/domains') { state.domains.push(JSON.parse(init.body)); return json({ success: true, result: {} }); }
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { state, fetch, cloudflare: createCloudflare({ token: 'T', fetch }) };
}

const uploaded = async (state) => ({
  metadata: JSON.parse(await state.upload.form.get('metadata').text()),
  source: await state.upload.form.get('worker.js').text(),
});
const base = { source: 'export default {}', siteOrigins: 'https://rosasbakery.com/', bytes: counter() };

test('the token link for the edge Worker adds Workers and D1; the domain link is unchanged', () => {
  const keys = (options) => JSON.parse(new URL(tokenUrl(options)).searchParams.get('permissionGroupKeys')).map((g) => g.key);
  assert.deepEqual(keys(), ['zone', 'dns', 'registrar_domains']);
  assert.deepEqual(keys({ edge: true }), ['zone', 'dns', 'registrar_domains', 'workers_scripts', 'd1']);
});

test('deploy: a new account gets a database, migrations, a Worker with its settings and a workers.dev address', async () => {
  const { state, cloudflare } = fakeAccount();
  const steps = [];
  const result = await deployEdge({
    ...base, cloudflare, adminOrigins: ['http://localhost:4000'], webhookUrl: 'https://hooks.example/in',
    newsletter: { provider: 'buttondown', target: '', key: 'bd' }, report: (s) => steps.push(s),
  });
  assert.equal(result.url, 'https://lightpost-edge.rosa.workers.dev');
  assert.equal(result.adminUrl, result.url);
  assert.match(result.adminKey, /^lp_[A-Za-z0-9_-]{43}$/);
  assert.equal(result.updated, false);
  assert.equal(steps.length, 4);
  assert.equal(state.queries.filter((q) => q.startsWith('CREATE TABLE ')).length, 1 + MIGRATIONS.flatMap((m) => m.statements).filter((s) => s.startsWith('CREATE TABLE')).length);
  assert.deepEqual(state.applied, MIGRATIONS.map((m) => m.name));

  const { metadata, source } = await uploaded(state);
  assert.equal(source, 'export default {}');
  assert.equal(metadata.main_module, 'worker.js');
  assert.deepEqual(metadata.observability, { enabled: false }, 'Cloudflare is told not to keep request logs');
  assert.equal(metadata.keep_bindings, undefined);
  const named = Object.fromEntries(metadata.bindings.map((b) => [b.name, b]));
  assert.deepEqual(named.DB, { type: 'd1', name: 'DB', id: 'db1' });
  assert.equal(named.SITE_ORIGINS.text, 'https://rosasbakery.com');
  assert.equal(named.ADMIN_ORIGINS.text, 'http://localhost:4000');
  assert.equal(named.WEBHOOK_URL.text, 'https://hooks.example/in');
  assert.equal(named.NEWSLETTER_KEY.type, 'secret_text');
  // Only a hash of the key is sent.
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(result.adminKey)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(named.ADMIN_KEY_HASH.text, hash);
  assert.equal(JSON.stringify(metadata).includes(result.adminKey), false);
  assert.equal(named.SALT.type, 'secret_text');
  assert.deepEqual(state.enabled, ['/accounts/acc/workers/scripts/lightpost-edge/subdomain']);
  assert.deepEqual(state.schedules, [[{ cron: '17 3 * * *' }]], 'the daily round always runs; it does nothing that is not set up');
  assert.equal(named.RETENTION_DAYS, undefined);
});

test('deploy: choosing a workers.dev name when the account has none, and a custom address on the owner’s domain', async () => {
  const first = fakeAccount({ subdomain: null });
  const made = await deployEdge({ ...base, cloudflare: first.cloudflare });
  assert.match(made.url, /^https:\/\/lightpost-edge\.lightpost-[a-z0-9]+\.workers\.dev$/);

  const custom = fakeAccount({ zones: { 'rosasbakery.com': { id: 'z1', status: 'active' } } });
  const result = await deployEdge({ ...base, cloudflare: custom.cloudflare, domain: 'edge.rosasbakery.com', name: 'my-edge' });
  assert.equal(result.url, 'https://edge.rosasbakery.com');
  assert.equal(result.adminUrl, 'https://my-edge.rosa.workers.dev', 'the editor can always use the workers.dev address');
  assert.deepEqual(custom.state.enabled, ['/accounts/acc/workers/scripts/my-edge/subdomain']);
  assert.deepEqual(custom.state.domains, [{ hostname: 'edge.rosasbakery.com', service: 'my-edge', zone_id: 'z1', environment: 'production' }]);
  const apex = await deployEdge({ ...base, cloudflare: custom.cloudflare, domain: 'rosasbakery.com' });
  assert.equal(apex.url, 'https://rosasbakery.com');

  const inactive = fakeAccount({ zones: { 'rosasbakery.com': { id: 'z1', status: 'pending' } } });
  await assert.rejects(deployEdge({ ...base, cloudflare: inactive.cloudflare, domain: 'edge.rosasbakery.com' }), { code: 'zone' });
  await assert.rejects(deployEdge({ ...base, cloudflare: fakeAccount().cloudflare, domain: 'edge.rosasbakery.com' }), { code: 'zone' });
});

test('deploy: an update keeps the key and the secrets, a database that exists is reused, migrations are not repeated', async () => {
  const { state, cloudflare } = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' } });
  state.applied.push(...MIGRATIONS.map((m) => m.name));
  state.existing = [{ type: 'd1', name: 'DB', id: 'db1' }, { type: 'plain_text', name: 'SITE_ORIGINS', text: 'https://rosasbakery.com' }];
  const result = await deployEdge({ ...base, cloudflare, confirm: true });
  assert.equal(result.adminKey, null);
  assert.equal(result.updated, true);
  assert.equal(state.calls.some((c) => c === 'POST /accounts/acc/d1/database'), false);
  assert.equal(state.queries.some((q) => q.startsWith('CREATE TABLE ') && !q.includes('_migrations')), false);
  const { metadata } = await uploaded(state);
  assert.deepEqual(metadata.keep_bindings, ['secret_text']);
  assert.deepEqual(metadata.bindings.map((b) => b.name), ['DB', 'SITE_ORIGINS']);

  const rotated = await deployEdge({ ...base, cloudflare, rotateKey: true, confirm: true });
  assert.match(rotated.adminKey, /^lp_/);
  assert.equal((await uploaded(state)).metadata.bindings.some((b) => b.name === 'ADMIN_KEY_HASH'), true);
});

test('deploy: checks everything before touching Cloudflare, in plain words', async () => {
  const { cloudflare, state } = fakeAccount();
  const bad = (options, code) => assert.rejects(deployEdge({ ...base, cloudflare, ...options }), (error) => error instanceof EdgeError && error.code === code);
  await bad({ siteOrigins: 'rosasbakery.com' }, 'origin');
  await bad({ siteOrigins: 'http://rosasbakery.com' }, 'origin');
  await bad({ adminOrigins: ['nope'] }, 'origin');
  await bad({ name: 'Bad Name' }, 'name');
  await bad({ retentionDays: '0' }, 'retention');
  await bad({ retentionDays: '1.5' }, 'retention');
  await bad({ retentionDays: '4000' }, 'retention');
  await bad({ retentionDays: 'soon' }, 'retention');
  await bad({ webhookUrl: 'http://x.example' }, 'webhook');
  await bad({ webhookUrl: 'nonsense' }, 'webhook');
  await bad({ domain: '!!' }, 'domain');
  await bad({ newsletter: { provider: 'carrier-pigeon' } }, 'newsletter');
  assert.deepEqual(state.calls, []);
  assert.equal((await deployEdge({ ...base, siteOrigins: ['https://a.example', 'http://localhost:3000', 'https://a.example/x'], cloudflare, webhookUrl: undefined, adminOrigins: undefined })).updated, false);
  assert.equal((await uploaded(state)).metadata.bindings.find((b) => b.name === 'SITE_ORIGINS').text, 'https://a.example,http://localhost:3000');
  assert.equal(cleanOrigin('https://a.example/path?x'), 'https://a.example');
  assert.equal(cleanOrigin('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(cleanOrigin('ftp://a.example'), '');
});

test('newsletter settings: each service asks for what it needs', () => {
  assert.equal(cleanNewsletter(null), null);
  assert.equal(cleanNewsletter({ provider: '' }), null);
  assert.deepEqual(cleanNewsletter({ provider: 'kit', target: ' 7 ', key: ' k ' }), { provider: 'kit', target: '7', key: 'k' });
  assert.deepEqual(cleanNewsletter({ provider: 'webhook', target: 'https://h.example/x' }), { provider: 'webhook', target: 'https://h.example/x', key: '' });
  assert.throws(() => cleanNewsletter({ provider: 'shoutfetti', target: 'http://h.example' }), { code: 'newsletter' });
  assert.throws(() => cleanNewsletter({ provider: 'webhook', target: 'x' }), { code: 'newsletter' });
  assert.throws(() => cleanNewsletter({ provider: 'kit' }), { code: 'newsletter' });
  assert.throws(() => cleanNewsletter({ provider: 'mailchimp', target: '', key: 'abc-us1' }), { code: 'newsletter' });
  assert.throws(() => cleanNewsletter({ provider: 'mailchimp', target: 'l', key: 'abc' }), { code: 'newsletter' });
  assert.deepEqual(NEWSLETTER_PROVIDERS, ['mailchimp', 'buttondown', 'kit', 'mailerlite', 'webhook', 'shoutfetti']);
});

test('deploy: a token without the new permissions, or no account, says so plainly', async () => {
  await assert.rejects(deployEdge({ ...base, cloudflare: fakeAccount({ fail: 403 }).cloudflare }), (e) => e.code === 'permission' && /Workers and databases/.test(e.message));
  await assert.rejects(deployEdge({ ...base, cloudflare: fakeAccount({ fail: 500 }).cloudflare }), (e) => e.name === 'CloudflareError');
  const empty = createCloudflare({ token: 'T', fetch: async () => json({ success: true, result: [] }) });
  await assert.rejects(deployEdge({ ...base, cloudflare: empty }), { code: 'account' });
  const given = fakeAccount();
  assert.equal((await deployEdge({ ...base, cloudflare: given.cloudflare, accountId: 'acc' })).updated, false);
  assert.equal(given.state.calls.includes('GET /accounts'), false);
});

test('Cloudflare client: a failed workers.dev lookup other than "none yet" is an error; uploads send form data', async () => {
  const broken = createCloudflare({ token: 'T', fetch: async () => json({ success: false, errors: [{ message: 'down' }] }, 500) });
  await assert.rejects(broken.workersSubdomain('acc'), { status: 500 });
  const seen = [];
  const cf = createCloudflare({ token: 'T', fetch: async (url, init) => { seen.push(init); return json({ success: true, result: [] }); } });
  await cf.uploadWorker('acc', 'w', { source: 'x', bindings: [] });
  assert.equal(seen[0].body instanceof FormData, true);
  assert.equal(seen[0].headers['content-type'], undefined);
  assert.equal((await cf.query('acc', 'db', 'SELECT 1')).length, 0);
});

test('route: deploys with the Worker text the app hands it, streams progress in the person’s language, and ends with a result or an error', async () => {
  const account = fakeAccount();
  const routes = createRoutes({ fetch: account.fetch, files: nodeFiles, edgeSource: async () => 'worker text' });
  const sent = [];
  await routes.edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://rosasbakery.com', lang: 'de' }, (m) => sent.push(m));
  assert.equal(sent[0].report, 'Dein Cloudflare-Konto wird gesucht…');
  assert.match(sent.at(-1).result.adminKey, /^lp_/);
  assert.equal(await account.state.upload.form.get('worker.js').text(), 'worker text');

  const failed = [];
  await routes.edgeDeploy({ siteOrigins: '', lang: 'fr', rotateKey: true }, (m) => failed.push(m));
  assert.match(failed.at(-1).error, /adresse de votre site/);
});

test('the Helper page has the edge section, with its words, its route and the extra-permission link', () => {
  const links = { template: 'https://t', github: 'https://g', cloudflare: 'https://c', cloudflareEdge: 'https://edge-token' };
  const html = helperPage({ secret: 'S', nonce: 'N', links });
  assert.match(html, /href="https:\/\/edge-token"/);
  assert.match(html, /id="edgeGo"/);
  assert.match(html, /\/api\/edge\/deploy/);
  assert.match(html, /<option value="shoutfetti">Shoutfetti<\/option>/);
  assert.match(html, /Your admin key\. It is shown only once/);
  assert.match(html, /\/api\/edge\/inbox/);
  assert.match(html, /id="inboxTickets"/);
  assert.match(html, /id="edgeAdmin"/);
  assert.match(html, /id="edgeDomain"/);
  assert.match(html, /id="edgeForget"/);
  assert.match(html, /needsConfirm/);
  assert.match(html, /Go ahead and update/);
  assert.match(html, /id="inboxTest"/);
  assert.match(html, /id="personFind"/);
  assert.match(html, /id="personErase"/);
  assert.match(html, /id="personMembers"/);
  assert.match(html, /\/api\/edge\/test/);
  assert.match(helperPage({ secret: 'S', nonce: 'N', links: { template: 'x', github: 'y', cloudflare: 'https://plain' } }), /href="https:\/\/plain"/);
});


const edge = 'https://lightpost-edge.rosa.workers.dev';
const server = (log = []) => async (url, init) => {
  log.push({ url, method: init.method, auth: init.headers.authorization, body: init.body });
  if (init.headers.authorization !== 'Bearer lp_ok') return new Response('{}', { status: 401 });
  if (url.includes('/export/')) return new Response('a,b\r\n', { status: 200, headers: { 'content-type': 'text/csv' } });
  if (url.includes('/boom')) return new Response('{}', { status: 500 });
  return json({ ok: true, url });
};

test('reading the inbox from the Helper: spreadsheets as text, tickets as the server’s own answer', async () => {
  const log = [];
  const call = (options) => readInbox({ fetch: server(log), edgeUrl: ` ${edge}/ignored `, key: ' lp_ok ', ...options });
  assert.deepEqual(await call({ action: 'forms' }), { csv: 'a,b\r\n' });
  assert.deepEqual(await call({ action: 'subscribers' }), { csv: 'a,b\r\n' });
  assert.equal((await call({ action: 'tickets' })).url, `${edge}/admin/tickets?status=all&limit=50`);
  assert.equal((await call({ action: 'ticket', id: 7 })).url, `${edge}/admin/tickets/7`);
  await call({ action: 'reply', id: '7', message: 'Hi' });
  await call({ action: 'close', id: '7' });
  await call({ action: 'reopen', id: '7' });
  assert.deepEqual(log.map((c) => [c.method, c.url.replace(edge, '')]), [
    ['GET', '/admin/export/forms'], ['GET', '/admin/export/subscribers'], ['GET', '/admin/tickets?status=all&limit=50'], ['GET', '/admin/tickets/7'],
    ['POST', '/admin/tickets/7/reply'], ['POST', '/admin/tickets/7/close'], ['POST', '/admin/tickets/7/reopen'],
  ]);
  assert.equal(log[0].auth, 'Bearer lp_ok');
  assert.equal(log[4].body, JSON.stringify({ message: 'Hi' }));
});

test('a test member email goes only to the address the owner typed, and only when it looks like one', async () => {
  const log = [];
  const call = (options) => readInbox({ fetch: server(log), edgeUrl: edge, key: 'lp_ok', action: 'testMail', ...options });
  await call({ to: ' rosa@example.test ' });
  assert.deepEqual([log[0].method, log[0].url.replace(edge, ''), log[0].body], ['POST', '/admin/members/test-mail', JSON.stringify({ to: 'rosa@example.test' })]);
  for (const to of ['', 'rosa', 'a@b', 'a b@c.d', 'a@b.c, d@e.f', undefined]) {
    await assert.rejects(() => call({ to }), (error) => error.code === 'request', String(to));
  }
  assert.equal(log.length, 1, 'nothing was sent for a bad address');
});

test('one person can be found and erased from the Helper: the address goes in the body, only a real address is sent', async () => {
  const log = [];
  const call = (options) => readInbox({ fetch: server(log), edgeUrl: edge, key: 'lp_ok', ...options });
  await call({ action: 'personExport', email: ' rosa@example.test ' });
  await call({ action: 'personErase', email: 'rosa@example.test' });
  await call({ action: 'personErase', email: 'rosa@example.test', members: true });
  await call({ action: 'personErase', email: 'rosa@example.test', members: 'yes' });
  assert.deepEqual(log.map((c) => [c.method, c.url, c.body]), [
    ['POST', `${edge}/admin/person/export`, JSON.stringify({ email: 'rosa@example.test' })],
    ['POST', `${edge}/admin/person/erase`, JSON.stringify({ email: 'rosa@example.test', members: false })],
    ['POST', `${edge}/admin/person/erase`, JSON.stringify({ email: 'rosa@example.test', members: true })],
    ['POST', `${edge}/admin/person/erase`, JSON.stringify({ email: 'rosa@example.test', members: false })],
  ]);
  for (const email of ['', 'rosa', 'a@b', 'a b@c.d', 'a@b.c, d@e.f', undefined]) {
    await assert.rejects(() => call({ action: 'personErase', email }), (error) => error.code === 'request', String(email));
  }
  assert.equal(log.length, 4, 'nothing was sent for a bad address');
  const billing = async (url, init) => (init.headers.authorization === 'Bearer lp_ok' ? new Response('{"error":"subscription_active"}', { status: 409 }) : new Response('{}', { status: 401 }));
  await assert.rejects(readInbox({ fetch: billing, edgeUrl: edge, key: 'lp_ok', action: 'personErase', email: 'rosa@example.test', members: true }), (error) => error.code === 'subscription' && /still bills/.test(error.message));
  await assert.rejects(readInbox({ fetch: billing, edgeUrl: edge, key: 'lp_ok', action: 'personExport', email: 'rosa@example.test' }), (error) => error.code === 'unreachable');
});

test('reading the inbox: every mistake is said in plain words', async () => {
  const bad = (options, code) => assert.rejects(readInbox({ fetch: server(), edgeUrl: edge, key: 'lp_ok', action: 'forms', ...options }), (e) => e.code === code);
  await bad({ edgeUrl: 'http://x.example' }, 'origin');
  await bad({ edgeUrl: 'nonsense' }, 'origin');
  await bad({ edgeUrl: 'https://me:pw@x.example' }, 'origin');
  await bad({ key: ' ' }, 'key');
  await bad({ key: 'lp_wrong' }, 'key');
  await bad({ action: 'nothing' }, 'request');
  await bad({ action: 'ticket', id: 'x/../y' }, 'request');
  await bad({ action: 'ticket', id: '' }, 'request');
  await assert.rejects(readInbox({ fetch: async () => { throw new Error('offline'); }, edgeUrl: edge, key: 'k', action: 'forms' }), { code: 'unreachable' });
  await assert.rejects(readInbox({ fetch: async () => new Response('{}', { status: 500 }), edgeUrl: edge, key: 'k', action: 'forms' }), { code: 'unreachable' });
});

test('route: the inbox answers in the person’s language, and the deploy passes the editor’s address on', async () => {
  const routes = createRoutes({ fetch: server(), files: nodeFiles, edgeSource: async () => 'x' });
  assert.deepEqual(await routes.edgeInbox({ edgeUrl: edge, adminKey: 'lp_ok', action: 'forms', lang: 'de' }), { csv: 'a,b\r\n' });
  assert.equal((await routes.edgeInbox({ edgeUrl: edge, adminKey: 'lp_bad', action: 'forms', lang: 'de' })).error, 'Dieser Admin-Schlüssel stimmt nicht.');
  const account = fakeAccount();
  const deployer = createRoutes({ fetch: account.fetch, files: nodeFiles, edgeSource: async () => 'x' });
  await deployer.edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://rosasbakery.com', adminOrigins: 'http://localhost:4000' }, () => {});
  assert.equal((await uploaded(account.state)).metadata.bindings.find((b) => b.name === 'ADMIN_ORIGINS').text, 'http://localhost:4000');
  const forgetting = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' }, existing: [{ type: 'd1', name: 'DB', id: 'db1' }, { type: 'plain_text', name: 'WEBHOOK_URL', text: 'https://h.example/x' }] });
  forgetting.state.applied.push(...MIGRATIONS.map((m) => m.name));
  await createRoutes({ fetch: forgetting.fetch, files: nodeFiles, edgeSource: async () => 'x' }).edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://a.example', forget: true, confirm: true }, () => {});
  assert.equal((await uploaded(forgetting.state)).metadata.bindings.some((b) => b.name === 'WEBHOOK_URL'), false);
});

test('deploy: a retention time sets the setting and a daily schedule', async () => {
  const { state, cloudflare } = fakeAccount();
  await deployEdge({ ...base, cloudflare, retentionDays: ' 90 ' });
  assert.deepEqual(state.schedules, [[{ cron: '17 3 * * *' }]]);
  assert.equal((await uploaded(state)).metadata.bindings.find((b) => b.name === 'RETENTION_DAYS').text, '90');
  const routes = createRoutes({ fetch: fakeAccount().fetch, files: nodeFiles, edgeSource: async () => 'x' });
  const sent = [];
  await routes.edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://a.example', retentionDays: '0' }, (m) => sent.push(m));
  assert.match(sent.at(-1).error, /1 und 3650|1 and 3650/);
});

const test_server = (overrides = {}) => async (url, init = {}) => {
  const path = url.replace(edge, '');
  if (overrides.down) throw new Error('offline');
  if (path === '/') return overrides.notOurs ? json({ hello: 1 }) : json({ ok: true, name: 'lightpost-edge', version: 4 });
  if (path === '/admin/check') {
    if (init.headers.authorization !== 'Bearer lp_ok') return new Response('{}', { status: 401 });
    if (overrides.broken) return new Response('{}', { status: 500 });
    return json({ ok: true, version: 4, database: true, migrations: MIGRATIONS.map((m) => m.name), sites: 2, editors: 0, webhook: false, newsletter: 'kit', keepDays: 90 });
  }
  return new Response('{}', { status: 404 });
};

test('self-test: the server answers, the key opens it, and what is set up is reported', async () => {
  const full = await selfTest({ fetch: test_server(), edgeUrl: edge, key: ' lp_ok ' });
  assert.deepEqual(full, { version: 4, key: true, settings: { ok: true, version: 4, database: true, migrations: MIGRATIONS.map((m) => m.name), sites: 2, editors: 0, webhook: false, newsletter: 'kit', keepDays: 90, pending: [] } });
  assert.deepEqual(await selfTest({ fetch: test_server(), edgeUrl: edge, key: '' }), { version: 4, key: null, settings: null });
  assert.deepEqual(await selfTest({ fetch: test_server({ broken: true }), edgeUrl: edge, key: 'lp_ok' }), { version: 4, key: false, settings: null });
  const bad = (options, code) => assert.rejects(selfTest({ fetch: test_server(), edgeUrl: edge, key: 'lp_ok', ...options }), (e) => e.code === code);
  await bad({ edgeUrl: 'http://x.example' }, 'origin');
  await bad({ key: 'lp_wrong' }, 'key');
  await bad({ fetch: test_server({ down: true }) }, 'unreachable');
  await bad({ fetch: test_server({ notOurs: true }) }, 'unreachable');
  await bad({ fetch: async () => new Response('x', { status: 404 }) }, 'unreachable');
  const cut = await selfTest({ fetch: async (url) => { if (url.endsWith('/')) return json({ name: 'lightpost-edge', version: 1 }); throw new Error('offline'); }, edgeUrl: edge, key: 'k' });
  assert.equal(cut.key, false, 'a server that answers but then drops the key check is reported as not opened');
});

test('route: the check and the custom address reach the right places', async () => {
  const routes = createRoutes({ fetch: test_server(), files: nodeFiles, edgeSource: async () => 'x' });
  assert.equal((await routes.edgeTest({ edgeUrl: edge, adminKey: 'lp_ok' })).settings.sites, 2);
  assert.equal((await routes.edgeTest({ edgeUrl: edge, adminKey: 'lp_bad', lang: 'de' })).error, 'Dieser Admin-Schlüssel stimmt nicht.');
  const account = fakeAccount({ zones: { 'rosasbakery.com': { id: 'z1', status: 'active' } } });
  const deployer = createRoutes({ fetch: account.fetch, files: nodeFiles, edgeSource: async () => 'x' });
  const sent = [];
  await deployer.edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://rosasbakery.com', domain: 'edge.rosasbakery.com' }, (m) => sent.push(m));
  assert.equal(sent.at(-1).result.url, 'https://edge.rosasbakery.com');
});

test('members settings: a mail service and the payment secrets are checked, sent as settings and secrets, and left alone when empty', async () => {
  assert.equal(cleanMembers(null), null);
  assert.deepEqual(MAIL_PROVIDERS, ['resend', 'postmark', 'brevo', 'webhook']);
  assert.deepEqual(cleanMembers({}), { mail: null, secrets: {}, links: {} });
  const bad = (input) => assert.throws(() => cleanMembers(input), { code: 'members' });
  bad({ mailProvider: 'pigeon' });
  bad({ mailProvider: 'resend', mailKey: 'k' });
  bad({ mailProvider: 'resend', mailFrom: 'a@b.example' });
  bad({ mailProvider: 'webhook', mailTarget: 'http://x.example' });
  bad({ stripeWebhookSecret: 'has spaces in it' });
  bad({ gumroadSecret: 'short-but-ok-8' });
  bad({ manageStripe: 'http://billing.example' });
  const { state, cloudflare } = fakeAccount();
  await deployEdge({
    ...base, cloudflare, members: {
      mailProvider: 'resend', mailFrom: 'hello@rosasbakery.com', mailKey: 're_123', stripeWebhookSecret: 'whsec_abcdef', stripeKey: 'sk_live_xxxxxxxx', gumroadSecret: 'g'.repeat(20), hookSecret: 'hook-secret-1',
      manageStripe: 'https://billing.stripe.com/p/login/x', manageGumroad: 'https://app.gumroad.com/library',
    },
  });
  const named = Object.fromEntries((await uploaded(state)).metadata.bindings.map((b) => [b.name, b]));
  assert.equal(named.MAIL_PROVIDER.text, 'resend');
  assert.equal(named.MAIL_FROM.text, 'hello@rosasbakery.com');
  assert.equal(named.MAIL_KEY.type, 'secret_text');
  for (const secret of ['STRIPE_WEBHOOK_SECRET', 'STRIPE_KEY', 'GUMROAD_SECRET', 'HOOK_SECRET']) assert.equal(named[secret].type, 'secret_text', secret);
  assert.equal(named.MANAGE_URL_STRIPE.text, 'https://billing.stripe.com/p/login/x');
  assert.equal(named.MANAGE_URL_GUMROAD.type, 'plain_text');
  // A mail webhook needs no key; with nothing given nothing is added.
  const hook = fakeAccount();
  await deployEdge({ ...base, cloudflare: hook.cloudflare, members: { mailProvider: 'webhook', mailTarget: 'https://hooks.example/mail' } });
  const hooked = Object.fromEntries((await uploaded(hook.state)).metadata.bindings.map((b) => [b.name, b]));
  assert.equal(hooked.MAIL_TARGET.text, 'https://hooks.example/mail');
  assert.equal(hooked.MAIL_KEY, undefined);
  const plain = fakeAccount();
  await deployEdge({ ...base, cloudflare: plain.cloudflare, members: {} });
  assert.equal((await uploaded(plain.state)).metadata.bindings.some((b) => /MAIL|STRIPE|GUMROAD|HOOK|MANAGE/.test(b.name)), false);
});

test('the Helper page asks for the members settings and sends them with the deploy', () => {
  const html = helperPage({ secret: 'S', nonce: 'N', links: { template: 'x', github: 'y', cloudflare: 'z' } });
  for (const id of ['membersMail', 'membersFrom', 'membersKey', 'membersStripe', 'membersGumroad', 'membersHook', 'membersManageStripe']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('Resend') && html.includes('mailProvider: value(\'membersMail\')'));
});

test('deploy: a database update that stopped half way is run again without complaint, but a real error stops it', async () => {
  const partial = fakeAccount({ failSql: [/^CREATE TABLE rate /, 'table rate already exists: SQLITE_ERROR'] });
  assert.equal((await deployEdge({ ...base, cloudflare: partial.cloudflare })).updated, false);
  assert.deepEqual(partial.state.applied.slice(0, 1), ['0001_init']);
  const column = fakeAccount({ failSql: [/^ALTER TABLE members ADD COLUMN feed_hash/, 'duplicate column name: feed_hash: SQLITE_ERROR'] });
  await deployEdge({ ...base, cloudflare: column.cloudflare });
  assert.ok(column.state.applied.includes('0022_member_feed'));
  const broken = fakeAccount({ failSql: [/^CREATE TABLE rate /, 'near "CREATE": syntax error'] });
  await assert.rejects(deployEdge({ ...base, cloudflare: broken.cloudflare }), { name: 'CloudflareError' });
  assert.deepEqual(broken.state.applied, [], 'nothing is marked done after a real error');
});

test('self-test: a database that lacks updates the Worker needs is reported by name', async () => {
  const server = (migrations) => async (url, init = {}) => {
    const path = url.replace(edge, '');
    if (path === '/') return json({ ok: true, name: 'lightpost-edge', version: 4 });
    return json({ ok: true, database: true, migrations, sites: 1, editors: 0, webhook: false, newsletter: '', keepDays: 0 });
  };
  const all = MIGRATIONS.map((m) => m.name);
  assert.deepEqual((await selfTest({ fetch: server(all), edgeUrl: edge, key: 'k' })).settings.pending, []);
  assert.deepEqual((await selfTest({ fetch: server(all.slice(0, 2)), edgeUrl: edge, key: 'k' })).settings.pending, all.slice(2));
  assert.deepEqual((await selfTest({ fetch: server(undefined), edgeUrl: edge, key: 'k' })).settings.pending, all, 'an older Worker that does not say is treated as missing them all');
});

const secretNames = (metadata) => metadata.bindings.filter((b) => b.type === 'secret_text').map((b) => b.name);
const plain = (name, text) => ({ type: 'plain_text', name, text });

test('update: the settings the form leaves empty are kept, and so are the secrets, the salt and the schedule', async () => {
  const existing = [
    { type: 'd1', name: 'DB', id: 'db1' }, plain('SITE_ORIGINS', 'https://old.example'), plain('WEBHOOK_URL', 'https://hooks.example/in'), plain('RETENTION_DAYS', '60'),
    plain('NEWSLETTER_PROVIDER', 'kit'), plain('NEWSLETTER_TARGET', '7'), { type: 'secret_text', name: 'NEWSLETTER_KEY' }, { type: 'secret_text', name: 'SALT' },
  ];
  const { state, cloudflare } = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' }, existing });
  state.applied.push(...MIGRATIONS.map((m) => m.name));
  const result = await deployEdge({ cloudflare, source: 'new code', bytes: counter(), confirm: true });
  assert.equal(result.updated, true);
  assert.equal(result.adminKey, null);
  const { metadata } = await uploaded(state);
  const named = Object.fromEntries(metadata.bindings.map((b) => [b.name, b]));
  assert.equal(named.SITE_ORIGINS.text, 'https://old.example', 'the website addresses come from what is there');
  assert.equal(named.WEBHOOK_URL.text, 'https://hooks.example/in');
  assert.equal(named.RETENTION_DAYS.text, '60');
  assert.equal(named.NEWSLETTER_PROVIDER.text, 'kit');
  assert.equal(named.NEWSLETTER_TARGET.text, '7');
  assert.deepEqual(metadata.keep_bindings, ['secret_text'], 'the secrets stay where they are');
  assert.deepEqual(secretNames(metadata), [], 'no secret is re-sent on a plain update');
  assert.deepEqual(state.schedules, [[{ cron: '17 3 * * *' }]]);

  // What the form does say wins over what is there.
  await deployEdge({ cloudflare, source: 'x', siteOrigins: 'https://new.example', webhookUrl: 'https://hooks.example/new', retentionDays: '30', bytes: counter(), confirm: true });
  const changed = Object.fromEntries((await uploaded(state)).metadata.bindings.map((b) => [b.name, b]));
  assert.equal(changed.SITE_ORIGINS.text, 'https://new.example');
  assert.equal(changed.WEBHOOK_URL.text, 'https://hooks.example/new');
  assert.equal(changed.RETENTION_DAYS.text, '30');
});

test('update: asking to forget clears what the form leaves empty', async () => {
  const existing = [{ type: 'd1', name: 'DB', id: 'db1' }, plain('SITE_ORIGINS', 'https://old.example'), plain('WEBHOOK_URL', 'https://hooks.example/in'), plain('RETENTION_DAYS', '60')];
  const { state, cloudflare } = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' }, existing });
  state.applied.push(...MIGRATIONS.map((m) => m.name));
  await deployEdge({ cloudflare, source: 'x', siteOrigins: 'https://new.example', forget: true, bytes: counter(), confirm: true });
  assert.deepEqual((await uploaded(state)).metadata.bindings.map((b) => b.name), ['DB', 'SITE_ORIGINS']);
  assert.deepEqual(state.schedules, [[{ cron: '17 3 * * *' }]]);
  // Forgetting everything leaves nothing to take the website address from.
  await assert.rejects(deployEdge({ cloudflare, source: 'x', forget: true, bytes: counter(), confirm: true }), { code: 'origin' });
});

test('a new admin key replaces only the key: the salt and the other secrets stay', async () => {
  const { state, cloudflare } = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' }, existing: [{ type: 'd1', name: 'DB', id: 'db1' }, plain('SITE_ORIGINS', 'https://a.example'), { type: 'secret_text', name: 'SALT' }, { type: 'secret_text', name: 'NEWSLETTER_KEY' }] });
  state.applied.push(...MIGRATIONS.map((m) => m.name));
  const rotated = await deployEdge({ cloudflare, source: 'x', rotateKey: true, bytes: counter(), confirm: true });
  assert.match(rotated.adminKey, /^lp_/);
  const { metadata } = await uploaded(state);
  assert.deepEqual(secretNames(metadata), ['ADMIN_KEY_HASH'], 'the salt is not replaced');
  assert.deepEqual(metadata.keep_bindings, ['secret_text']);
  // A first deploy makes both.
  const fresh = fakeAccount();
  await deployEdge({ ...base, cloudflare: fresh.cloudflare });
  assert.deepEqual(secretNames((await uploaded(fresh.state)).metadata).sort(), ['ADMIN_KEY_HASH', 'SALT']);
  // With no Worker yet, nothing to take the website address from either.
  await assert.rejects(deployEdge({ cloudflare: fakeAccount().cloudflare, source: 'x', bytes: counter() }), { code: 'origin' });
});

test('Cloudflare client: a Worker’s current settings, or none', async () => {
  const answer = (result) => createCloudflare({ token: 'T', fetch: async (url) => { assert.match(url, /\/workers\/scripts\/my-edge\/settings$/); return json({ success: true, result }); } });
  assert.deepEqual(await answer({ bindings: [{ type: 'plain_text', name: 'A', text: 'b' }] }).workerBindings('acc', 'my-edge'), [{ type: 'plain_text', name: 'A', text: 'b' }]);
  assert.equal(await answer({}).workerBindings('acc', 'my-edge'), undefined, 'the caller decides what a missing list means');
});

const D1 = { type: 'd1', name: 'DB', id: 'db1' };
const running = (existing, options = {}) => {
  const account = fakeAccount({ workers: ['lightpost-edge'], database: { name: 'lightpost-edge-db', uuid: 'db1' }, existing, ...options });
  account.state.applied.push(...MIGRATIONS.map((m) => m.name));
  return account;
};
const writes = (state) => state.calls.filter((c) => !c.startsWith('GET ')).length;

test('update: first it says what it will keep, change, add and clear, and changes nothing until told to go on', async () => {
  const { state, cloudflare } = running([D1, plain('SITE_ORIGINS', 'https://old.example'), plain('WEBHOOK_URL', 'https://hooks.example/in'), plain('RETENTION_DAYS', '60'), plain('NEWSLETTER_PROVIDER', 'kit'), { type: 'secret_text', name: 'NEWSLETTER_KEY' }]);
  const plan = await deployEdge({ cloudflare, source: 'x', siteOrigins: 'https://old.example', retentionDays: '90', adminOrigins: 'http://localhost:4000', rotateKey: true, bytes: counter() });
  assert.deepEqual(plan, {
    needsConfirm: true, name: 'lightpost-edge', updated: true,
    plan: { kept: ['Sign-up service', 'Webhook', 'Website addresses'], changed: ['How long things are kept'], added: ['Editor addresses'], cleared: [], newKey: true },
  });
  assert.equal(JSON.stringify(plan).includes('hooks.example'), false, 'values may be private, so only names are shown');
  assert.equal(writes(state), 0, 'nothing was written');
  assert.equal(state.upload, null);
  assert.deepEqual(state.queries, []);

  const forgetting = await deployEdge({ cloudflare, source: 'x', siteOrigins: 'https://new.example', forget: true, bytes: counter() });
  assert.deepEqual(forgetting.plan, { kept: [], changed: ['Website addresses'], added: [], cleared: ['How long things are kept', 'Sign-up service', 'Webhook'], newKey: false });
  assert.equal(writes(state), 0);
  // A first deploy has nothing to compare with, so it just goes ahead.
  assert.equal((await deployEdge({ ...base, cloudflare: fakeAccount().cloudflare })).needsConfirm, undefined);
});

test('update: if the current settings cannot be read as expected, it stops before changing anything, never deploying with empty settings', async () => {
  const stops = async (existing, options = {}) => {
    const account = running(existing, options);
    await assert.rejects(deployEdge({ cloudflare: account.cloudflare, source: 'x', siteOrigins: 'https://a.example', confirm: true, readLimit: 50, bytes: counter() }), (e) => e instanceof EdgeError && e.code === 'settings' && /could not be read, so nothing was changed/.test(e.message));
    assert.equal(writes(account.state), 0, 'nothing was written');
    assert.equal(account.state.upload, null);
    assert.deepEqual(account.state.queries, [], 'not even the database was touched');
    assert.deepEqual(account.state.schedules, []);
  };
  await stops(null);                                              // no list at all
  await stops({ bindings: [D1] });                                // a list in the wrong place
  await stops('oops');                                            // not a list
  await stops([D1, null]);                                        // a broken entry
  await stops([D1, { type: 'plain_text', name: 'X' }]);           // a plain setting with no value
  await stops([D1, { type: 'plain_text', text: 'x' }]);           // no name
  await stops([D1, { name: 'X', text: 'x' }]);                    // no type
  await stops([plain('SITE_ORIGINS', 'https://a.example')]);      // a Worker with no database: not one of ours
  await stops([], {});                                            // an empty list
  await stops([D1], { failSettings: 500 });                               // the read itself fails
  await stops([D1], { failSettings: 403 });                               // the token may not read it
  // Never answering is cut off after the time limit.
  const slow = running([D1]);
  const real = slow.cloudflare;
  const hung = { ...real, workerBindings: () => new Promise(() => {}) };
  await assert.rejects(deployEdge({ cloudflare: hung, source: 'x', siteOrigins: 'https://a.example', confirm: true, readLimit: 20, bytes: counter() }), { code: 'settings' });
  assert.equal(writes(slow.state), 0);
  // Forgetting does not skip the read: what would be cleared must be known and shown.
  const forgot = running(null);
  await assert.rejects(deployEdge({ cloudflare: forgot.cloudflare, source: 'x', siteOrigins: 'https://a.example', forget: true, confirm: true, bytes: counter() }), { code: 'settings' });
});

test('route: an update asks first, and only the answer yes changes anything; a stopped read is said in the person’s language', async () => {
  const account = running([D1, plain('SITE_ORIGINS', 'https://a.example'), plain('WEBHOOK_URL', 'https://h.example/x')]);
  const routes = createRoutes({ fetch: account.fetch, files: nodeFiles, edgeSource: async () => 'x' });
  const sent = [];
  await routes.edgeDeploy({ cloudflareToken: 'T', webhookUrl: 'https://h.example/y' }, (m) => sent.push(m));
  assert.equal(sent.at(-1).result.needsConfirm, true);
  assert.deepEqual(sent.at(-1).result.plan.changed, ['Webhook']);
  assert.equal(account.state.upload, null);
  await routes.edgeDeploy({ cloudflareToken: 'T', webhookUrl: 'https://h.example/y', confirm: true }, (m) => sent.push(m));
  assert.equal(sent.at(-1).result.updated, true);
  assert.equal((await uploaded(account.state)).metadata.bindings.find((b) => b.name === 'WEBHOOK_URL').text, 'https://h.example/y');
  const broken = running(null);
  const failed = [];
  await createRoutes({ fetch: broken.fetch, files: nodeFiles, edgeSource: async () => 'x' }).edgeDeploy({ cloudflareToken: 'T', lang: 'de', confirm: true }, (m) => failed.push(m));
  assert.match(failed.at(-1).error, /nichts geändert/);
});

const dnsFor = (records, { fail = false } = {}) => async (url) => {
  if (fail) throw new Error('offline');
  const name = new URL(url).searchParams.get('name');
  if (records === 500) return new Response('{}', { status: 500 });
  return json({ Answer: (records[name] ?? []).map((data) => ({ type: 16, data })) });
};

test('mail records: SPF, DMARC and (for Resend) DKIM are looked up, and trouble is named', async () => {
  const good = { 'rosas.com': ['"v=spf1 include:amazonses.com ~all"'], '_dmarc.rosas.com': ['"v=DMARC1; p=none"'], 'resend._domainkey.rosas.com': ['"p=MIGf" "MA0GCS"'] };
  assert.deepEqual(await mailDns({ fetch: dnsFor(good), domain: 'rosas.com', provider: 'resend' }), { domain: 'rosas.com', spf: 'ok', dmarc: 'ok', dkim: 'ok' });
  assert.deepEqual(await mailDns({ fetch: dnsFor(good), domain: 'rosas.com', provider: 'postmark' }), { domain: 'rosas.com', spf: 'ok', dmarc: 'ok', dkim: 'unknown' });
  assert.deepEqual(await mailDns({ fetch: dnsFor({ 'a.com': ['"v=spf1 a"', '"v=spf1 mx"', '"google-site-verification=x"'] }), domain: 'a.com', provider: 'resend' }), { domain: 'a.com', spf: 'many', dmarc: 'missing', dkim: 'missing' });
  // Brevo signs with two records, and both must be there.
  const brevo = { 'brevo1._domainkey.rosas.com': ['"p=AAA"'], 'brevo2._domainkey.rosas.com': ['"p=BBB"'] };
  assert.equal((await mailDns({ fetch: dnsFor(brevo), domain: 'rosas.com', provider: 'brevo' })).dkim, 'ok');
  assert.equal((await mailDns({ fetch: dnsFor({ 'brevo1._domainkey.rosas.com': brevo['brevo1._domainkey.rosas.com'] }), domain: 'rosas.com', provider: 'brevo' })).dkim, 'missing');
  assert.deepEqual(await mailDns({ fetch: dnsFor({}), domain: 'b.com' }), { domain: 'b.com', spf: 'missing', dmarc: 'missing', dkim: 'unknown' });
  assert.equal(await mailDns({ fetch: dnsFor({}, { fail: true }), domain: 'c.com' }), null);
  assert.equal(await mailDns({ fetch: dnsFor(500), domain: 'c.com' }), null);
  const noAnswers = async () => json({ Status: 3 });
  assert.equal((await mailDns({ fetch: noAnswers, domain: 'd.com' })).spf, 'missing');
});

test('self-test: with a sending domain it also reports the mail records, and without it nothing extra', async () => {
  const withDomain = async (url, init) => {
    const response = await test_server()(url, init);
    if (!url.endsWith('/admin/check') || !response.ok) return response;
    return json({ ...(await response.json()), mail: 'resend', mailDomain: 'rosas.com' });
  };
  const dns = dnsFor({ 'rosas.com': ['v=spf1 -all'] });
  const found = await selfTest({ fetch: withDomain, edgeUrl: edge, key: 'lp_ok', dns });
  assert.deepEqual(found.mailDns, { domain: 'rosas.com', spf: 'ok', dmarc: 'missing', dkim: 'missing' });
  assert.equal('mailDns' in await selfTest({ fetch: withDomain, edgeUrl: edge, key: 'lp_ok' }), false);
  assert.equal('mailDns' in await selfTest({ fetch: test_server(), edgeUrl: edge, key: 'lp_ok', dns }), false);
});

test('Cloudflare’s answers are put in plain words, with what Cloudflare said kept as detail', async () => {
  const failing = (status, message) => createCloudflare({ token: 'T', fetch: async () => json({ success: false, errors: [{ message }] }, status) });
  const cases = [
    [429, 'rate limited', 'busy', 'Cloudflare is asking for a short break. Wait a minute and try again.'],
    [503, 'unavailable', 'down', 'Cloudflare is having trouble right now. Try again in a few minutes.'],
    [400, 'You have reached the maximum number of databases', 'limit', 'Your Cloudflare account has reached a limit. Remove something you no longer use there, or ask Cloudflare for more room, and try again.'],
    [403, 'Account limit exceeded', 'permission', 'The token is not allowed to do that. It needs “Zone: Edit”, “DNS: Edit” and “Registrar Domains: Edit”.'],
    [404, 'not found', 'missing', 'Cloudflare could not find what the Helper asked for. Check the name and try again.'],
    [400, 'something odd', '', 'Cloudflare could not do that.'],
  ];
  for (const [status, said, code, message] of cases) await assert.rejects(failing(status, said).accounts(), { code, message, detail: said, status });
  // A call that takes too long, or cannot be made, says so plainly.
  const slow = (name) => createCloudflare({ token: 'T', fetch: async () => { throw Object.assign(new Error('x'), { name }); } });
  await assert.rejects(slow('TimeoutError').accounts(), { code: 'timeout', message: 'Cloudflare took too long to answer. Try again in a moment.' });
  await assert.rejects(slow('AbortError').accounts(), { code: 'timeout' });
  await assert.rejects(slow('TypeError').accounts(), { code: 'offline' });
  let signal;
  await createCloudflare({ token: 'T', fetch: async (url, init) => { signal = init.signal; return json({ success: true, result: [] }); } }).accounts();
  assert.ok(signal instanceof AbortSignal, 'every call has a time limit');
  // Still understood where the code looks for a missing workers.dev name.
  assert.equal(await createCloudflare({ token: 'T', fetch: async () => json({ success: false, errors: [{ message: 'none' }] }, 404) }).workersSubdomain('acc'), null);
});

test('what the person reads: the plain message in their language, then Cloudflare’s own words in brackets', async () => {
  const say = (text) => ({ 'Cloudflare is asking for a short break. Wait a minute and try again.': 'Cloudflare bittet um eine kurze Pause. Warte eine Minute und versuche es erneut.' }[text] ?? text);
  const error = Object.assign(new Error('Cloudflare is asking for a short break. Wait a minute and try again.'), { detail: 'rate limited' });
  assert.equal(describe(error, say), 'Cloudflare bittet um eine kurze Pause. Warte eine Minute und versuche es erneut. (rate limited)');
  assert.equal(describe(new Error('Type your admin key.'), say), 'Type your admin key.');
  const same = Object.assign(new Error('boom'), { detail: 'boom' });
  assert.equal(describe(same, say), 'boom', 'no repeat');
  // Through a route: the error the person sees.
  const account = fakeAccount({ fail: 429 });
  const sent = [];
  await createRoutes({ fetch: account.fetch, files: nodeFiles, edgeSource: async () => 'x' }).edgeDeploy({ cloudflareToken: 'T', siteOrigins: 'https://a.example', lang: 'de' }, (m) => sent.push(m));
  assert.match(sent.at(-1).error, /^Cloudflare bittet um eine kurze Pause\. .* \(nope\)$/);
});

test('the Helper page’s own script is valid JavaScript, in every language and both ways of serving it', () => {
  for (const lang of ['en', 'ja', 'de']) {
    for (const app of [false, true]) {
      const html = helperPage({ secret: 'S', nonce: 'N', lang, app, links: { template: 'x', github: 'y', cloudflare: 'z' } });
      const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      assert.ok(scripts.length >= 1);
      for (const script of scripts) assert.doesNotThrow(() => new Function(script), `${lang} ${app}`);
    }
  }
});
