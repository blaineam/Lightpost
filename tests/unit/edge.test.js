import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import worker, { LIMITS, ROUTES, SQL, MAX, PROVIDERS, DAILY, cleanup, daily, handle, sha256 } from '../../edge/worker.js';
import { fakeD1, sqliteD1 } from '../edge-fakes.js';

const SITE = 'https://rosa.example';
const KEY = `lp_${'k'.repeat(43)}`;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* an older Node: only the fake runs */ }

/** The database kinds to run every scenario against. */
const databases = [['fake D1', () => fakeD1()], ...(DatabaseSync ? [['real SQLite', () => sqliteD1(DatabaseSync, MIGRATIONS)]] : [])];

async function makeEnv(db, extra = {}) {
  return { DB: db, SALT: 'salt', ADMIN_KEY_HASH: await sha256(KEY), SITE_ORIGINS: `${SITE}/, https://www.rosa.example`, ADMIN_ORIGINS: 'http://localhost:4000', ...extra };
}

/** A fake network that records every request and answers with the status given. */
function fakeNet(status = 200) {
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    if (status === 'throw') throw new Error('offline');
    return new Response('{}', { status });
  };
  return { sent, fetch };
}

function client(env, { net = fakeNet(), time = { now: NOW }, ctx } = {}) {
  const call = (method, path, { body, headers = {}, origin = SITE, key, raw, ip = '203.0.113.7', agent = 'Mozilla/5.0' } = {}) => handle(
    new Request(`https://edge.example${path}`, {
      method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'cf-connecting-ip': ip, 'user-agent': agent, 'content-type': 'application/json', ...headers },
      ...(body !== undefined || raw !== undefined ? { body: raw ?? JSON.stringify(body) } : {}),
    }), env, ctx, { now: time.now, fetch: net.fetch });
  return { call, net, time };
}

const admin = (c, method, path, body) => c.call(method, path, { key: KEY, origin: null, body });

for (const [label, makeDb] of databases) {
  const setup = async (extra, options) => { const env = await makeEnv(makeDb(), extra); return { env, ...client(env, options) }; };

  test(`${label}: health, routing, CORS and configuration`, async () => {
    const { call, env } = await setup();
    const health = await call('GET', '/', { origin: null });
    assert.deepEqual(await health.json(), { ok: true, name: 'lightpost-edge', version: 1 });
    assert.equal(health.headers.get('access-control-allow-origin'), null);
    assert.equal((await call('GET', '/nothing')).status, 404);
    assert.equal((await call('GET', '/f/x')).status, 404);

    const preflight = await call('OPTIONS', '/f/contact');
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), SITE);
    assert.equal((await call('OPTIONS', '/f/contact', { origin: 'https://evil.example' })).status, 403);
    // The editor's own address is allowed for admin calls only.
    assert.equal((await call('OPTIONS', '/live', { origin: 'http://localhost:4000' })).status, 204);
    assert.equal((await call('OPTIONS', '/n', { origin: 'http://localhost:4000' })).status, 403);

    const body = { fields: { Message: 'hi' } };
    assert.equal((await call('POST', '/f/contact', { body, origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('POST', '/f/contact', { body, origin: null })).status, 403);
    assert.equal((await call('GET', '/live', { origin: 'https://evil.example', key: KEY })).status, 403);

    const response = await handle(new Request('https://edge.example/', { headers: { origin: SITE } }), { ...env, DB: undefined });
    assert.equal(response.status, 200);
    const broken = await handle(new Request('https://edge.example/n', { method: 'POST', headers: { origin: SITE } }), { ...env, DB: undefined });
    assert.deepEqual(await broken.json(), { error: 'not_configured' });
    const noSalt = await handle(new Request('https://edge.example/n', { method: 'POST', headers: { origin: SITE } }), { ...env, SALT: '' });
    assert.equal(noSalt.status, 500);
    // The module is also a Worker.
    const viaWorker = await worker.fetch(new Request('https://edge.example/'), env, {});
    assert.equal(viaWorker.status, 200);
    assert.equal(viaWorker.headers.get('cache-control'), 'no-store');
  });

  test(`${label}: a database failure answers "server" and says nothing about the visitor`, async () => {
    const { call, env } = await setup();
    env.DB = { prepare: () => { throw new Error('secret@person.example'); }, batch: async () => { throw new Error('x'); } };
    const response = await call('POST', '/f/contact', { body: { fields: { Message: 'hi' } } });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'server' });
  });

  test(`${label}: forms are stored, checked, limited and passed on`, async () => {
    const net = fakeNet();
    const { call } = await setup({ WEBHOOK_URL: 'https://hooks.example/in' }, { net });
    const ok = await call('POST', '/f/contact', { body: { fields: { Name: 'Rosa', Message: 'Hello', Count: 3, Agree: true, Empty: null } } });
    assert.equal(ok.status, 201);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal(ok.headers.get('access-control-allow-origin'), SITE);
    assert.deepEqual(net.sent[0].body, { type: 'form', formId: 'contact', fields: { Name: 'Rosa', Message: 'Hello', Count: '3', Agree: 'true', Empty: '' }, at: NOW });

    const listed = await (await admin({ call }, 'GET', '/admin/forms')).json();
    assert.equal(listed.items.length, 1);
    assert.deepEqual(listed.items[0], { id: 1, formId: 'contact', fields: { Name: 'Rosa', Message: 'Hello', Count: '3', Agree: 'true', Empty: '' }, at: NOW, forwarded: true });

    // From a plain HTML form.
    const plain = await call('POST', '/f/other', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, raw: 'Message=Hi+there&_hp=' });
    assert.equal(plain.status, 201);
    const filtered = await (await admin({ call }, 'GET', '/admin/forms?formId=other&limit=5')).json();
    assert.deepEqual(filtered.items.map((i) => i.fields), [{ Message: 'Hi there' }]);

    // A bot fills the honeypot: it is told yes and nothing is kept.
    const bot = await call('POST', '/f/contact', { body: { fields: { Message: 'buy' }, _hp: 'x' } });
    assert.equal(bot.status, 200);
    assert.equal((await (await admin({ call }, 'GET', '/admin/forms')).json()).items.length, 2);

    for (const body of [{}, { fields: {} }, { fields: { 'bad name!': 'x' } }, { fields: { A: { nested: 1 } } }, { fields: { A: ' ', B: '' } }, { fields: { A: 'x'.repeat(5001) } },
      { fields: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`f${i}`, 'x'])) }]) {
      assert.equal((await call('POST', '/f/contact', { body })).status, 400, JSON.stringify(body).slice(0, 40));
    }
    assert.equal((await call('POST', '/f/contact', { raw: 'not json' })).status, 400);
    assert.equal((await call('POST', '/f/contact', { raw: '[1]' })).status, 400);
    assert.equal((await call('POST', '/f/contact', { raw: 'null' })).status, 400);
    assert.equal((await call('POST', '/f/contact', { raw: JSON.stringify({ fields: { A: 'x'.repeat(MAX.form) } }) })).status, 413);
    assert.equal((await call('POST', '/f/contact', { body: { fields: { A: 'x' } }, headers: { 'content-length': String(MAX.form + 1) } })).status, 413);

    assert.equal((await admin({ call }, 'DELETE', '/admin/forms/1')).status, 200);
    assert.equal((await admin({ call }, 'DELETE', '/admin/forms/1')).status, 404);
  });

  test(`${label}: a form is limited per visitor, per hour`, async () => {
    const { call, time } = await setup();
    const post = (ip) => call('POST', '/f/contact', { body: { fields: { Message: 'hi' } }, ip });
    for (let i = 0; i < LIMITS.form; i++) assert.equal((await post('198.51.100.1')).status, 201);
    const blocked = await post('198.51.100.1');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '3600');
    assert.deepEqual(await blocked.json(), { error: 'rate_limited' });
    assert.equal((await post('198.51.100.2')).status, 201);
    time.now += 3_600_000;
    assert.equal((await post('198.51.100.1')).status, 201);
  });

  test(`${label}: a webhook that fails or is not secure never fails the visitor, and work can finish later`, async () => {
    for (const [extra, net] of [[{ WEBHOOK_URL: 'https://hooks.example/in' }, fakeNet('throw')], [{ WEBHOOK_URL: 'http://hooks.example/in' }, fakeNet()], [{}, fakeNet()]]) {
      const waiting = [];
      const { call } = await setup(extra, { net, ctx: { waitUntil: (p) => waiting.push(p) } });
      assert.equal((await call('POST', '/f/contact', { body: { fields: { Message: 'hi' } } })).status, 201);
      await Promise.all(waiting);
      const [item] = (await (await admin({ call }, 'GET', '/admin/forms')).json()).items;
      assert.equal(item.forwarded, false);
    }
  });

  test(`${label}: a sign-up records consent, answers the same for repeats, and goes to the provider`, async () => {
    const net = fakeNet();
    const { call, env } = await setup({ NEWSLETTER_PROVIDER: 'buttondown', NEWSLETTER_KEY: 'bd-key' }, { net });
    const signUp = (body) => call('POST', '/n', { body });
    const first = await signUp({ email: ' Rosa@Example.com ', name: 'Rosa', consent: true, consentText: 'Send me news', source: '/blog/' });
    assert.deepEqual(await first.json(), { ok: true });
    assert.equal(first.status, 201);
    assert.deepEqual(net.sent[0], { url: 'https://api.buttondown.com/v1/subscribers', headers: { 'content-type': 'application/json', authorization: 'Token bd-key' }, body: { email_address: 'rosa@example.com' } });
    assert.equal((await signUp({ email: 'rosa@example.com', consent: true })).status, 201);
    assert.equal(net.sent.length, 1);

    const subscribers = (await (await admin({ call }, 'GET', '/admin/subscribers')).json()).items;
    assert.deepEqual(subscribers, [{ email: 'rosa@example.com', name: 'Rosa', consent: 'Send me news', at: NOW, source: '/blog/', status: 'sent' }]);

    assert.deepEqual(await (await signUp({ email: 'rosa@example.com' })).json(), { error: 'consent_required' });
    assert.deepEqual(await (await signUp({ email: 'rosa@example.com', consent: 'yes' })).json(), { error: 'consent_required' });
    for (const body of [{ consent: true }, { email: 'nope', consent: true }, { email: 'a@b.co', name: 5, consent: true }, { email: `${'a'.repeat(250)}@b.co`, consent: true }]) {
      assert.equal((await signUp(body)).status, 400);
    }
    assert.equal((await signUp({ email: 'bot@example.com', consent: true, _hp: 'x' })).status, 200);

    // A sign-up that failed is tried again by the next one; the owner sees the state.
    const failing = fakeNet(500);
    const second = client(env, { net: failing });
    await second.call('POST', '/n', { body: { email: 'new@example.com', consent: true } });
    const statusOf = async (address) => (await (await admin(second, 'GET', '/admin/subscribers')).json()).items.find((s) => s.email === address).status;
    assert.equal(await statusOf('new@example.com'), 'failed');
    await second.call('POST', '/n', { body: { email: 'new@example.com', consent: true } });
    assert.equal(failing.sent.length, 2);

    assert.equal((await admin({ call }, 'DELETE', '/admin/subscribers/Rosa%40example.com')).status, 200);
    assert.equal((await admin({ call }, 'DELETE', '/admin/subscribers/rosa%40example.com')).status, 404);
  });

  test(`${label}: every newsletter provider gets the request its service expects`, async () => {
    const run = async (extra, body = {}) => {
      const net = fakeNet();
      const { call } = await setup(extra, { net });
      await call('POST', '/n', { body: { email: 'rosa@example.com', consent: true, ...body } });
      const status = (await (await admin({ call }, 'GET', '/admin/subscribers')).json()).items[0]?.status;
      return { sent: net.sent.map(({ url, headers, body: b }) => ({ url, headers, body: b })), status };
    };
    const json = { 'content-type': 'application/json' };

    const mailchimp = await run({ NEWSLETTER_PROVIDER: 'mailchimp', NEWSLETTER_TARGET: 'abc123', NEWSLETTER_KEY: 'secret-us21' }, { name: 'Rosa' });
    assert.deepEqual(mailchimp.sent, [{ url: 'https://us21.api.mailchimp.com/3.0/lists/abc123/members', headers: { ...json, authorization: `Basic ${btoa('lightpost:secret-us21')}` }, body: { email_address: 'rosa@example.com', status: 'subscribed', merge_fields: { FNAME: 'Rosa' } } }]);
    assert.equal((await run({ NEWSLETTER_PROVIDER: 'mailchimp', NEWSLETTER_TARGET: 'abc123', NEWSLETTER_KEY: 'secret-US 21' })).sent[0].url.startsWith('https://invalid.'), true);

    const kit = await run({ NEWSLETTER_PROVIDER: 'kit', NEWSLETTER_TARGET: '77', NEWSLETTER_KEY: 'kit-key' }, { name: 'Rosa' });
    assert.deepEqual(kit.sent.map((s) => s.url), ['https://api.kit.com/v4/subscribers', 'https://api.kit.com/v4/forms/77/subscribers']);
    assert.deepEqual(kit.sent[0], { url: 'https://api.kit.com/v4/subscribers', headers: { ...json, 'x-kit-api-key': 'kit-key' }, body: { email_address: 'rosa@example.com', first_name: 'Rosa' } });
    assert.equal((await run({ NEWSLETTER_PROVIDER: 'kit', NEWSLETTER_KEY: 'kit-key' })).sent.length, 1);

    const lite = await run({ NEWSLETTER_PROVIDER: 'mailerlite', NEWSLETTER_TARGET: 'g1', NEWSLETTER_KEY: 'ml' }, { name: 'Rosa' });
    assert.deepEqual(lite.sent, [{ url: 'https://connect.mailerlite.com/api/subscribers', headers: { ...json, authorization: 'Bearer ml' }, body: { email: 'rosa@example.com', fields: { name: 'Rosa' }, groups: ['g1'] } }]);
    assert.deepEqual((await run({ NEWSLETTER_PROVIDER: 'mailerlite', NEWSLETTER_KEY: 'ml' })).sent[0].body, { email: 'rosa@example.com' });

    for (const provider of ['webhook', 'shoutfetti']) {
      const hook = await run({ NEWSLETTER_PROVIDER: provider, NEWSLETTER_TARGET: 'https://hooks.example/signup', NEWSLETTER_KEY: 'tok' }, { name: 'Rosa', source: '/' });
      assert.deepEqual(hook.sent, [{ url: 'https://hooks.example/signup', headers: { ...json, authorization: 'Bearer tok' }, body: { email: 'rosa@example.com', name: 'Rosa', consent: 'Agreed on the sign-up form', source: '/', at: NOW } }]);
      assert.equal(hook.status, 'sent');
      assert.deepEqual((await run({ NEWSLETTER_PROVIDER: provider, NEWSLETTER_TARGET: 'https://hooks.example/signup' })).sent[0].headers, json);
      assert.equal((await run({ NEWSLETTER_PROVIDER: provider, NEWSLETTER_TARGET: 'http://hooks.example/signup' })).status, 'failed');
    }
    assert.equal((await run({ NEWSLETTER_PROVIDER: 'kit' })).status, 'failed');
    assert.equal((await run({ NEWSLETTER_PROVIDER: 'nothing' })).status, 'stored');
    assert.equal((await run({})).status, 'stored');
    assert.deepEqual(Object.keys(PROVIDERS).sort(), ['buttondown', 'kit', 'mailchimp', 'mailerlite', 'shoutfetti', 'webhook']);
    assert.equal((await (async () => { const net = fakeNet('throw'); const { call } = await setup({ NEWSLETTER_PROVIDER: 'buttondown', NEWSLETTER_KEY: 'k' }, { net }); await call('POST', '/n', { body: { email: 'a@b.co', consent: true } }); return (await (await admin({ call }, 'GET', '/admin/subscribers')).json()).items[0].status; })()), 'failed');
  });

  test(`${label}: sign-ups are limited per visitor`, async () => {
    const { call } = await setup();
    for (let i = 0; i < LIMITS.newsletter; i++) assert.equal((await call('POST', '/n', { body: { email: `a${i}@b.co`, consent: true } })).status, 201);
    assert.equal((await call('POST', '/n', { body: { email: 'z@b.co', consent: true } })).status, 429);
  });

  test(`${label}: visits are counted without storing who came, and /live reads them`, async () => {
    const { call, time } = await setup();
    const ping = (body, options) => call('POST', '/v', { body, ...options });
    assert.equal((await ping({ path: '/pricing/?utm=x#top', referrer: 'https://search.example/q?x=1' }, { raw: undefined })).status, 204);
    assert.equal((await ping({ path: '/pricing/' }, { headers: { 'content-type': 'text/plain' } })).status, 204);
    assert.equal((await ping({ path: '/', referrer: `${SITE}/other` }, { ip: '198.51.100.9', headers: { 'cf-ipcountry': 'de' } })).status, 204);
    assert.equal((await ping({ path: '/' }, { ip: '198.51.100.10', headers: { 'cf-ipcountry': 'zzz' } })).status, 204);
    // Search engines and previews are not visitors.
    assert.equal((await ping({ path: '/' }, { agent: 'Googlebot/2.1' })).status, 204);

    for (const body of [{}, { path: 'nope' }, { path: 5 }, { path: '/', referrer: 'not a url' }]) assert.equal((await ping(body)).status, 400);

    const seen = await (await admin({ call }, 'GET', '/live')).json();
    assert.equal(seen.live, 3);
    assert.deepEqual(seen.today, { views: 4, visitors: 3 });
    assert.deepEqual(seen.topPages, [{ path: '/', views: 2, visitors: 2 }, { path: '/pricing/', views: 2, visitors: 1 }]);
    assert.deepEqual(seen.topReferrers, [{ referrer: '', views: 3, visitors: 3 }, { referrer: 'search.example', views: 1, visitors: 1 }].sort((a, b) => b.views - a.views));
    assert.deepEqual(seen.topCountries.map((c) => [c.country, c.views, c.visitors]), [['XX', 3, 2], ['DE', 1, 1]]);
    assert.equal(seen.now, NOW);

    // Five minutes later nobody is "live"; the next day the same address is a new visitor.
    time.now += 6 * 60_000;
    assert.equal((await (await admin({ call }, 'GET', '/live')).json()).live, 0);
    time.now += 24 * 3_600_000;
    await ping({ path: '/' });
    const later = await (await admin({ call }, 'GET', '/live')).json();
    assert.deepEqual(later.today, { views: 1, visitors: 1 });

    const stats = await (await admin({ call }, 'GET', '/admin/stats?days=3')).json();
    assert.deepEqual(stats.days.map((d) => [d.day, d.views, d.visitors]), [['2026-12-01', 0, 0], ['2026-12-02', 4, 3], ['2026-12-03', 1, 1]]);
    assert.equal(stats.topPages[0].path, '/');
    assert.equal(stats.topPages[0].views, 3);
    assert.equal((await (await admin({ call }, 'GET', '/admin/stats?days=500')).json()).days.length, 90);
    assert.equal((await (await admin({ call }, 'GET', '/admin/stats?days=zero')).json()).days.length, 30);
  });

  test(`${label}: nothing about a visit identifies the person`, async () => {
    const { call, env } = await setup();
    await call('POST', '/v', { body: { path: '/a' }, ip: '203.0.113.77' });
    await call('POST', '/f/contact', { body: { fields: { Message: 'hi' } }, ip: '203.0.113.77' });
    const dump = JSON.stringify(env.DB.tables ?? await Promise.all(['recent', 'seen', 'daily', 'rate'].map((name) => env.DB.prepare(`select * from ${name}`).all())));
    assert.equal(dump.includes('203.0.113.77'), false);
    assert.equal(dump.includes('Mozilla'), false);
  });

  test(`${label}: visits are limited per visitor`, async () => {
    const { call } = await setup();
    const ping = () => call('POST', '/v', { body: { path: '/' } });
    for (let i = 0; i < LIMITS.visit; i++) await ping();
    assert.equal((await ping()).status, 429);
  });

  test(`${label}: tickets: made, read and answered by secret link; managed by the owner`, async () => {
    const net = fakeNet();
    const { call } = await setup({ WEBHOOK_URL: 'https://hooks.example/in' }, { net });
    const made = await call('POST', '/t', { body: { email: 'Visitor@Example.com', name: 'Vic', subject: 'Order late', message: 'Where is it?' } });
    assert.equal(made.status, 201);
    const { token } = await made.json();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(net.sent[0].body, { type: 'ticket', id: 1, email: 'visitor@example.com', name: 'Vic', subject: 'Order late', message: 'Where is it?', at: NOW });

    const read = await (await call('GET', `/t/${token}`)).json();
    assert.deepEqual(read, { subject: 'Order late', status: 'open', at: NOW, messages: [{ from: 'visitor', body: 'Where is it?', at: NOW }] });
    assert.equal(JSON.stringify(read).includes('visitor@example.com'), false);
    assert.equal((await call('GET', `/t/${'A'.repeat(43)}`)).status, 404);
    assert.equal((await call('GET', '/t/short')).status, 404);

    let queue = await (await admin({ call }, 'GET', '/admin/tickets?status=open')).json();
    assert.deepEqual(queue.items.map((t) => [t.id, t.email, t.status, t.messages, t.awaitingReply]), [[1, 'visitor@example.com', 'open', 1, true]]);

    assert.equal((await admin({ call }, 'POST', '/admin/tickets/1/reply', { message: 'On its way' })).status, 201);
    queue = await (await admin({ call }, 'GET', '/admin/tickets')).json();
    assert.equal(queue.items[0].awaitingReply, false);
    assert.equal((await admin({ call }, 'POST', '/admin/tickets/1/reply', {})).status, 400);
    assert.equal((await admin({ call }, 'POST', '/admin/tickets/9/reply', { message: 'x' })).status, 404);

    assert.equal((await admin({ call }, 'POST', '/admin/tickets/1/close')).status, 200);
    assert.deepEqual((await (await admin({ call }, 'GET', '/admin/tickets?status=open')).json()).items, []);
    assert.equal((await (await admin({ call }, 'GET', '/admin/tickets?status=closed')).json()).items.length, 1);
    assert.equal((await (await call('GET', `/t/${token}`)).json()).status, 'closed');

    // The visitor answering reopens it.
    assert.equal((await call('POST', `/t/${token}/reply`, { body: { message: 'Thanks, one more thing' } })).status, 201);
    assert.equal(net.sent[1].body.type, 'ticket-reply');
    const detail = await (await admin({ call }, 'GET', '/admin/tickets/1')).json();
    assert.equal(detail.status, 'open');
    assert.deepEqual(detail.messages.map((m) => [m.from, m.body]), [['visitor', 'Where is it?'], ['owner', 'On its way'], ['visitor', 'Thanks, one more thing']]);
    assert.equal((await admin({ call }, 'POST', '/admin/tickets/1/close')).status, 200);
    assert.equal((await admin({ call }, 'POST', '/admin/tickets/1/reopen')).status, 200);
    assert.equal((await admin({ call }, 'GET', '/admin/tickets/1').then((r) => r.json())).status, 'open');
    assert.equal((await admin({ call }, 'GET', '/admin/tickets/2')).status, 404);
    assert.equal((await admin({ call }, 'POST', '/admin/tickets/2/close')).status, 404);

    assert.equal((await call('POST', `/t/${token}/reply`, { body: { message: '' } })).status, 400);
    assert.equal((await call('POST', `/t/${'B'.repeat(43)}/reply`, { body: { message: 'hi' } })).status, 404);
    for (const body of [{ subject: 'S', message: 'M' }, { email: 'a@b.co', message: 'M' }, { email: 'a@b.co', subject: 'S' }, { email: 'a@b.co', subject: 'S'.repeat(151), message: 'M' }]) {
      assert.equal((await call('POST', '/t', { body })).status, 400);
    }
    assert.equal((await call('POST', '/t', { body: { email: 'a@b.co', subject: 'S', message: 'M', _hp: 'x' } })).status, 200);
    assert.equal((await call('POST', '/t', { raw: 'x'.repeat(MAX.ticket + 1) })).status, 413);
    // The owner can leave the notification out and tickets still work.
    const quiet = await setup();
    assert.equal((await quiet.call('POST', '/t', { body: { email: 'a@b.co', subject: 'S', message: 'M' } })).status, 201);
  });

  test(`${label}: tickets are limited per visitor`, async () => {
    const { call } = await setup();
    const make = () => call('POST', '/t', { body: { email: 'a@b.co', subject: 'S', message: 'M' } });
    for (let i = 0; i < LIMITS.ticket; i++) assert.equal((await make()).status, 201);
    assert.equal((await make()).status, 429);
  });

  test(`${label}: the daily tidy-up deletes only old forms and old closed requests, and only when asked`, async () => {
    const day = 24 * 60 * 60 * 1000;
    // The scheduled job reads the real clock, so the records are dated from today, not from NOW.
    const today = Date.now();
    const time = { now: today - 100 * day };
    const first = await setup({ RETENTION_DAYS: '30' }, { time });
    const { call } = first;
    await call('POST', '/f/contact', { body: { fields: { Message: 'old' } } });
    const make = async (subject) => (await (await call('POST', '/t', { body: { email: 'a@b.co', subject, message: 'M' } })).json()).token;
    await make('old closed');
    await make('old open');
    await admin({ call }, 'POST', '/admin/tickets/1/close');
    await call('POST', '/n', { body: { email: 'old@example.com', consent: true, consentText: 'x' } });
    time.now = today - 10 * day;
    await call('POST', '/f/contact', { body: { fields: { Message: 'recent' } } });
    await make('recent closed');
    await admin({ call }, 'POST', '/admin/tickets/3/close');

    assert.equal(await cleanup({ ...first.env, RETENTION_DAYS: '' }, today), false);
    assert.equal(await cleanup({ ...first.env, RETENTION_DAYS: '0' }, today), false);
    assert.equal(await cleanup({ ...first.env, RETENTION_DAYS: 'x' }, today), false);
    assert.equal(await cleanup({ RETENTION_DAYS: '30' }, today), false);
    assert.equal((await (await admin({ call }, 'GET', '/admin/forms')).json()).items.length, 2);

    const waiting = [];
    await worker.scheduled({}, first.env, { waitUntil: (p) => waiting.push(p) });
    await Promise.all(waiting);
    assert.equal(await cleanup(first.env, today), true);
    assert.deepEqual((await (await admin({ call }, 'GET', '/admin/forms')).json()).items.map((f) => f.fields.Message), ['recent']);
    const tickets = (await (await admin({ call }, 'GET', '/admin/tickets?status=all')).json()).items;
    assert.deepEqual(tickets.map((t) => t.subject).sort(), ['old open', 'recent closed']);
    assert.equal((await admin({ call }, 'GET', '/admin/tickets/1')).status, 404);
    assert.equal((await (await admin({ call }, 'GET', '/admin/subscribers')).json()).items.length, 1, 'sign-ups are never deleted this way');
  });

  test(`${label}: the check tells the owner what is set up, without any secret, and only with the key`, async () => {
    const { call, env } = await setup({ WEBHOOK_URL: 'https://hooks.example/in', NEWSLETTER_PROVIDER: 'kit', NEWSLETTER_KEY: 'secret-key', RETENTION_DAYS: '45' });
    assert.equal((await call('GET', '/admin/check', { origin: null })).status, 401);
    const found = await (await admin({ call }, 'GET', '/admin/check')).json();
    assert.deepEqual(found, { ok: true, version: 1, database: true, migrations: MIGRATIONS.map((m) => m.name), sites: 2, editors: 1, webhook: true, newsletter: 'kit', keepDays: 45, mail: '', mailDomain: '', stripe: false, gumroad: false, cron: null });
    assert.equal(JSON.stringify(found).includes('secret-key'), false);
    const bare = await setup({ ADMIN_ORIGINS: '' });
    assert.deepEqual(await (await admin(bare, 'GET', '/admin/check')).json(), { ok: true, version: 1, database: true, migrations: MIGRATIONS.map((m) => m.name), sites: 2, editors: 0, webhook: false, newsletter: '', keepDays: 0, mail: '', mailDomain: '', stripe: false, gumroad: false, cron: null });
    // A database that never recorded its updates (no table for them) still answers, with none listed.
    const old = { ...env, DB: { ...env.DB, prepare: (sql) => { if (sql === SQL.CHECK_MIGRATIONS) throw new Error('no such table: _migrations'); return env.DB.prepare(sql); } } };
    const answer = await (await handle(new Request('https://edge.example/admin/check', { headers: { authorization: `Bearer ${KEY}` } }), old, {})).json();
    assert.deepEqual(answer.migrations, []);
    assert.equal(answer.database, true);
  });

  test(`${label}: every route keeps to the rules: allowed sites only, the key for the owner's calls, a size limit on what visitors send`, async () => {
    const { env } = await setup();
    const fill = (source) => source
      .replace(/\(\?<(\w+)>(?:[^()]|\([^()]*\))*\)/g, (match, name) => (match.includes('\\d') ? '1' : { id: 'abc1', token: 'T'.repeat(43), item: 'i1', n: '1', entry: '1', email: 'a%40b.co', kind: 'rsvp', provider: 'stripe', secret: 'S'.repeat(20) }[name] ?? 'x1'))
      .replace(/^\^|\$$/g, '').replaceAll('\\/', '/');
    const ask = (route, { origin, key, body } = {}) => handle(new Request(`https://edge.example${fill(route.path.source)}`, {
      method: route.method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
      ...(route.method === 'POST' || route.method === 'PUT' ? { body: body ?? '{}' } : {}),
    }), env, {});
    const checked = { admin: 0, visitor: 0, bodies: 0 };
    for (const route of ROUTES.filter((r) => !r.open && !r.hook)) {
      const where = `${route.method} ${route.path.source}`;
      if (route.admin) {
        assert.equal((await ask(route, { origin: null })).status, 401, `${where} without the key`);
        assert.equal((await ask(route, { origin: null, key: 'lp_wrong-key-wrong-key-wrong' })).status, 401, `${where} with a wrong key`);
        assert.equal((await ask(route, { origin: 'https://evil.example', key: KEY })).status, 403, `${where} from another website`);
        checked.admin += 1;
      } else {
        assert.equal((await ask(route, { origin: 'https://evil.example' })).status, 403, `${where} from another website`);
        assert.equal((await ask(route, { origin: null })).status, 403, `${where} with no origin`);
        checked.visitor += 1;
        if (route.method === 'POST') {
          const huge = await ask(route, { origin: SITE, body: JSON.stringify({ x: 'A'.repeat(300_000) }) });
          // Either too large, or the visitor must be signed in first: never accepted and never an error.
          assert.ok([413, 401].includes(huge.status), `${where} answered ${huge.status} to a huge body`);
          checked.bodies += 1;
        }
      }
    }
    assert.ok(checked.admin > 25 && checked.visitor > 20 && checked.bodies > 10, JSON.stringify(checked));
  });

  test(`${label}: a long upload is cut off as soon as it is too long, without reading the rest`, async () => {
    const { call } = await setup();
    let pulled = 0;
    const chunk = new TextEncoder().encode('{"fields":{"A":"' + 'x'.repeat(4000));
    const body = new ReadableStream({ pull(controller) { pulled += 1; if (pulled > 200) controller.close(); else controller.enqueue(chunk); } });
    const response = await handle(new Request('https://edge.example/f/contact', { method: 'POST', body, duplex: 'half', headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' } }), (await setup()).env, {});
    assert.equal(response.status, 413);
    assert.ok(pulled < 20, `read ${pulled} chunks`);
    // Many small pieces that add up to a fitting body still work, and so do multi-byte characters.
    const pieces = ['{"fields":{"Mes', 'sage":"h', 'é', '€', 'llo"}}'].map((x) => new TextEncoder().encode(x));
    let n = 0;
    const small = new ReadableStream({ pull(controller) { if (n < pieces.length) controller.enqueue(pieces[n++]); else controller.close(); } });
    const ok = await handle(new Request('https://edge.example/f/contact', { method: 'POST', body: small, duplex: 'half', headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.10' } }), (await setup()).env, {});
    assert.equal(ok.status, 201);
    const members = await setup({ MAIL_PROVIDER: 'resend', MAIL_KEY: 'mail-secret', STRIPE_WEBHOOK_SECRET: 'whsec-secret', GUMROAD_SECRET: 'gum-secret' });
    const seen = await (await admin(members, 'GET', '/admin/check')).json();
    assert.deepEqual([seen.mail, seen.stripe, seen.gumroad, seen.mailDomain], ['resend', true, true, '']);
    for (const [from, domain] of [['Rosa <hi@Rosas.com>', 'rosas.com'], ['hi@mail.rosas.co.uk', 'mail.rosas.co.uk'], ['nonsense', '']]) {
      assert.equal((await (await admin(await setup({ MAIL_FROM: from }), 'GET', '/admin/check')).json()).mailDomain, domain, from);
    }
    assert.equal(/mail-secret|whsec-secret|gum-secret/.test(JSON.stringify(seen)), false, 'only whether, never the secret');
    void call;
  });

  test(`${label}: only the owner's key opens the admin endpoints`, async () => {
    const { call } = await setup();
    for (const path of ['/live', '/admin/stats', '/admin/forms', '/admin/export/forms', '/admin/subscribers', '/admin/tickets', '/admin/tickets/1']) {
      assert.equal((await call('GET', path, { origin: null })).status, 401, path);
      assert.equal((await call('GET', path, { origin: null, key: 'lp_wrong-key-wrong-key-wrong' })).status, 401);
      assert.equal((await call('GET', path, { origin: null, headers: { authorization: 'Basic abc' } })).status, 401);
    }
    assert.equal((await call('GET', '/live', { origin: 'http://localhost:4000', key: KEY })).headers.get('access-control-allow-origin'), 'http://localhost:4000');
    const noHash = await handle(new Request('https://edge.example/live', { headers: { authorization: `Bearer ${KEY}` } }), { DB: fakeD1(), SALT: 's' });
    assert.equal(noHash.status, 401);
  });

  test(`${label}: admin can export forms and subscribers as spreadsheets, with formulas made harmless`, async () => {
    const { call } = await setup();
    await call('POST', '/f/contact', { body: { fields: { Name: '=HYPERLINK("x")', Note: 'a, "b"' } } });
    await call('POST', '/f/contact', { body: { fields: { Name: 'Rosa', Extra: 'y' } } });
    await call('POST', '/n', { body: { email: 'rosa@example.com', name: 'Rosa', consent: true, consentText: 'News' } });
    const forms = await admin({ call }, 'GET', '/admin/export/forms?formId=contact');
    assert.equal(forms.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(forms.headers.get('content-disposition'), /forms\.csv/);
    const lines = (await forms.text()).split('\r\n');
    assert.equal(lines[0], 'id,form,received,Name,Extra,Note');
    assert.ok(lines[2].endsWith(`,"'=HYPERLINK(""x"")",,"a, ""b"""`));
    assert.match(lines[1], /,Rosa,y,$/);
    const subs = (await (await admin({ call }, 'GET', '/admin/export/subscribers')).text()).split('\r\n');
    assert.equal(subs[0], 'email,name,agreed to,agreed on,page,status');
    assert.match(subs[1], /^rosa@example\.com,Rosa,News,/);
    assert.equal((await call('GET', '/admin/export/forms', { origin: null })).status, 401);
  });
}

test('the worker file is one module with no imports', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../edge/worker.js', import.meta.url), 'utf8');
  assert.equal(/^\s*import\s/m.test(source), false);
  assert.equal(/console\./.test(source), false);
});

test('migrations are named, in order, one statement each', () => {
  const names = MIGRATIONS.map((m) => m.name);
  assert.deepEqual(names, [...names].sort());
  assert.equal(new Set(names).size, names.length);
  assert.ok(['0001_init', '0002_booking_events', '0020_members', '0021_play'].every((name) => names.includes(name)));
  for (const migration of MIGRATIONS) for (const sql of migration.statements) assert.equal(sql.includes(';'), false);
});

// The booking, order and member tables exist only in the real database, so these run there.
test('what the server holds about one address can be read and erased, across every feature', { skip: !DatabaseSync }, async () => {
  const env = await makeEnv(sqliteD1(DatabaseSync, MIGRATIONS));
  const { call } = client(env);
  const put = (sql, ...args) => env.DB.prepare(sql).bind(...args).run();
  const who = 'rosa_b@example.com';
  await call('POST', '/f/contact', { body: { fields: { Name: 'Rosa', Reply: 'Write to Rosa_B@Example.com please' } } });
  await call('POST', '/f/contact', { body: { fields: { Name: 'Someone else', Reply: 'rosaXb@example.com' } } });
  await call('POST', '/n', { body: { email: who, name: 'Rosa', consent: true, consentText: 'News' } });
  await call('POST', '/n', { body: { email: 'other@example.com', consent: true, consentText: 'News' } });
  await call('POST', '/t', { body: { email: who, name: 'Rosa', subject: 'Late', message: 'Where is it?' } });
  await call('POST', '/t', { body: { email: 'other@example.com', subject: 'Other', message: 'Hi' } });
  await admin({ call }, 'POST', '/admin/tickets/1/reply', { message: 'Soon' });
  await put("INSERT INTO bookings (cfg, day, time, resource, name, email, phone, note, token_hash, status, at) VALUES ('b1', '2027-01-04', '10:00', '', 'Rosa', ?, '555', 'n', 'h1', 'booked', 1)", who);
  await put("INSERT INTO rsvps (cfg, email, name, attending, guests, party, note, at, updated) VALUES ('r1', ?, 'Rosa', 'yes', 1, '[]', '', 1, 1)", who);
  await put("INSERT INTO orders (cfg, type, quantity, name, email, code, token_hash, status, checked_in, at) VALUES ('t1', 'general', 2, 'Rosa', ?, 'CODE1', 'h2', 'paid', 0, 1)", who);
  await put("INSERT INTO claims (cfg, item, quantity, kind, name, email, note, token_hash, at) VALUES ('g1', 'mug', 1, 'claim', 'Rosa', ?, '', 'h3', 1)", who);
  await put("INSERT INTO members (email, name, status, joined) VALUES (?, 'Rosa', 'active', 1)", who);
  await put("INSERT INTO member_comments (thread, member_id, body, at, status) VALUES ('/blog/a/', 1, 'Lovely post', 1, 'visible')");
  await put("INSERT INTO bookings (cfg, day, time, resource, name, email, phone, note, token_hash, status, at) VALUES ('b1', '2027-01-04', '11:00', '', 'Other', 'other@example.com', '', '', 'h9', 'booked', 1)");

  const ask = (action, body) => admin({ call }, 'POST', `/admin/person/${action}`, body);
  assert.equal((await call('POST', '/admin/person/export', { origin: null, body: { email: who } })).status, 401);
  // The address travels in the body: the old ways with it in the web address no longer exist.
  assert.equal((await admin({ call }, 'GET', `/admin/person?email=${who}`)).status, 404);
  assert.equal((await admin({ call }, 'DELETE', `/admin/person?email=${who}`)).status, 404);
  assert.equal((await ask('export', {})).status, 400);
  assert.equal((await ask('export', { email: 'nonsense' })).status, 400);
  const found = await (await ask('export', { email: who.toUpperCase() })).json();
  assert.equal(found.email, who);
  assert.deepEqual(found.forms.map((f) => f.fields.Name), ['Rosa'], 'the text of a message is searched, and an underscore is not a wildcard');
  assert.equal(found.subscribers[0].consent, 'News');
  assert.deepEqual(found.tickets[0].messages.map((m) => [m.from, m.body]), [['visitor', 'Where is it?'], ['owner', 'Soon']]);
  assert.equal(found.bookings.length, 1);
  assert.deepEqual([found.rsvps.length, found.orders.length, found.claims.length, found.members.length], [1, 1, 1, 1]);
  assert.equal(JSON.stringify(found).includes('h1'), false, 'no secrets in what is shown');
  assert.equal(found.members[0].pw_hash, undefined);
  assert.deepEqual(found.comments, [{ thread: '/blog/a/', body: 'Lovely post', at: 1, status: 'visible' }]);

  assert.equal((await call('POST', '/admin/person/erase', { origin: null, body: { email: who } })).status, 401);
  assert.equal((await ask('erase', { email: 'nonsense' })).status, 400);
  const erased = await (await ask('erase', { email: who })).json();
  assert.deepEqual(erased, { ok: true, deleted: { members: 0, comments: 0, forms: 1, subscribers: 1, messages: 2, tickets: 1, bookings: 1, rsvps: 1, orders: 1, claims: 1 }, membersKept: 1 });
  const after = await (await ask('export', { email: who })).json();
  assert.deepEqual([after.forms, after.subscribers, after.tickets, after.bookings, after.rsvps, after.orders, after.claims].map((x) => x.length), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(after.members.length, 1, 'a member account stays unless it is asked for');
  // Everyone else is untouched.
  const other = await (await ask('export', { email: 'other@example.com' })).json();
  assert.deepEqual([other.subscribers.length, other.tickets.length, other.bookings.length], [1, 1, 1]);
  assert.equal((await (await admin({ call }, 'GET', '/admin/forms')).json()).items.length, 1);

  // Asked for, the member account goes too, with its access and purchases.
  await put("INSERT INTO member_access (member_id, kind, name, until, source, ref) VALUES (1, 'tier', 'gold', 0, 'manual', '')");
  const withMember = await (await ask('erase', { email: who, members: true })).json();
  assert.equal(withMember.deleted.members, 1);
  assert.equal(withMember.deleted.comments, 1);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM member_comments').bind().first()).n, 0);
  assert.equal(withMember.membersKept, 0);
  assert.equal((await (await ask('export', { email: who })).json()).members.length, 0);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM member_access').bind().first()).n, 0);
});

test('erasing a member refuses, and erases nothing, while a subscription still bills', { skip: !DatabaseSync }, async () => {
  const env = await makeEnv(sqliteD1(DatabaseSync, MIGRATIONS));
  const { call } = client(env);
  const put = (sql, ...args) => env.DB.prepare(sql).bind(...args).run();
  await put("INSERT INTO members (email, name, status, joined) VALUES ('sub@example.com', 'Sue', 'active', 1)");
  await call('POST', '/n', { body: { email: 'sub@example.com', consent: true, consentText: 'News' } });
  await put("INSERT INTO member_subs (member_id, provider, ext, status, cancel_at_end, at) VALUES (1, 'paypal', 'I-1', 'active', 0, 1)");
  const refused = await admin({ call }, 'POST', '/admin/person/erase', { email: 'sub@example.com', members: true });
  assert.equal(refused.status, 409);
  assert.deepEqual(await refused.json(), { error: 'subscription_active' });
  const still = await (await admin({ call }, 'POST', '/admin/person/export', { email: 'sub@example.com' })).json();
  assert.equal(still.subscribers.length, 1, 'nothing else was erased');
  assert.equal(still.members.length, 1);
  // Without asking for the account, the rest can still go.
  assert.equal((await admin({ call }, 'POST', '/admin/person/erase', { email: 'sub@example.com' })).status, 200);
});


test('the daily round also tidies the members’ activity and quiz and survey answers when asked, and expired sign-ins always', { skip: !DatabaseSync }, async () => {
  const day = 24 * 60 * 60 * 1000;
  const env = await makeEnv(sqliteD1(DatabaseSync, MIGRATIONS), { RETENTION_DAYS: '30' });
  const put = (sql, ...args) => env.DB.prepare(sql).bind(...args).run();
  const count = async (table) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).bind().first()).n;
  const old = NOW - 100 * day;
  const recent = NOW - 10 * day;
  await put("INSERT INTO members (email, name, status, joined) VALUES ('m@example.com', 'M', 'active', 1)");
  for (const at of [old, recent]) await put("INSERT INTO member_log (at, member_id, what, target) VALUES (?, 1, 'open', 'page')", at);
  for (const [kind, voter, at] of [['quiz', 'v1', old], ['survey', 'v2', old], ['poll', 'v3', old], ['quiz', 'v4', recent]]) {
    await put("INSERT INTO play_entries (play_id, kind, voter, answers, score, max, result, at) VALUES ('p1', ?, ?, '[]', 0, 0, '', ?)", kind, voter, at);
  }
  await put("INSERT INTO member_sessions (hash, member_id, created, expires) VALUES ('gone', 1, 1, ?)", NOW - 1);
  await put("INSERT INTO member_sessions (hash, member_id, created, expires) VALUES ('live', 1, 1, ?)", NOW + day);
  await put("INSERT INTO member_logins (member_id, link_hash, code_hash, kind, expires) VALUES (1, 'l', 'c', 'email', ?)", NOW - 1);

  assert.equal(await cleanup(env, NOW), true);
  assert.equal(await count('member_log'), 1, 'only the old activity goes');
  assert.deepEqual((await env.DB.prepare('SELECT kind FROM play_entries ORDER BY id').bind().all()).results.map((r) => r.kind), ['poll', 'quiz'], 'old quiz and survey answers go; a poll’s votes stay, they are what stops a second vote');
  assert.equal(await count('member_sessions'), 1);
  assert.equal(await count('member_logins'), 0);
  assert.equal(await count('members'), 1, 'accounts are never removed this way');

  // With no retention chosen, only what has run out goes.
  const plain = await makeEnv(sqliteD1(DatabaseSync, MIGRATIONS));
  await plain.DB.prepare("INSERT INTO members (email, name, status, joined) VALUES ('m@example.com', 'M', 'active', 1)").bind().run();
  await plain.DB.prepare("INSERT INTO member_log (at, member_id, what, target) VALUES (1, 1, 'open', 'page')").bind().run();
  await plain.DB.prepare("INSERT INTO member_sessions (hash, member_id, created, expires) VALUES ('gone', 1, 1, 5)").bind().run();
  assert.equal(await cleanup(plain, NOW), false);
  assert.equal((await plain.DB.prepare('SELECT COUNT(*) AS n FROM member_log').bind().first()).n, 1);
  assert.equal((await plain.DB.prepare('SELECT COUNT(*) AS n FROM member_sessions').bind().first()).n, 0);
});

// The daily schedule runs several jobs. One that fails must not stop the others, and the note about it must never carry an address.
test('the daily round: every job runs on its own, and how each went is noted without any text from an error', { skip: !DatabaseSync }, async () => {
  const env = await makeEnv(sqliteD1(DatabaseSync, MIGRATIONS));
  const ran = [];
  const jobs = {
    first: async () => { ran.push('first'); return 3; },
    broken: async () => { throw Object.assign(new Error('could not reach rosa@example.test'), { name: 'Network Error!' }); },
    last: async () => { ran.push('last'); return true; },
  };
  const round = await daily(env, NOW, undefined, jobs);
  assert.deepEqual(ran, ['first', 'last']);
  assert.deepEqual(round, { at: NOW, jobs: { first: { ok: true, count: 3 }, broken: { ok: false, error: 'NetworkError' }, last: { ok: true } } });
  const check = await (await admin(client(env), 'GET', '/admin/check')).json();
  assert.deepEqual(check.cron, round);
  assert.equal(JSON.stringify(check).includes('rosa@'), false);
  // The real jobs are the ones the schedule runs, and a database that cannot keep the note still lets the round finish.
  assert.deepEqual(Object.keys(DAILY), ['cleanup', 'remind', 'expiring']);
  const broke = { ...env, DB: { ...env.DB, prepare: (sql) => { if (sql === SQL.MSET_PUT) throw new Error('read only'); return env.DB.prepare(sql); } } };
  assert.equal((await daily(broke, NOW, undefined, { one: async () => 1 })).jobs.one.count, 1);
  const waits = [];
  await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
  assert.equal((await waits[0]).jobs.cleanup.ok, true);
});

test('codes and tokens are chosen evenly from their letters, with no letter favoured', async () => {
  const { randomLetters } = await import('../../edge/worker.js');
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 letters: 256 is not a multiple of it, the case where a plain remainder is lopsided
  const counts = Object.fromEntries([...alphabet].map((c) => [c, 0]));
  const rounds = 40000;
  for (let i = 0; i < rounds; i += 1) for (const c of randomLetters(alphabet, 8)) counts[c] += 1;
  const expected = (rounds * 8) / alphabet.length;
  for (const [letter, n] of Object.entries(counts)) assert.ok(Math.abs(n - expected) < expected * 0.05, `${letter} came up ${n} times, about ${Math.round(expected)} expected`);
  assert.equal(randomLetters(alphabet, 12).length, 12);
  assert.match(randomLetters(alphabet, 8), /^[A-Z2-9]{8}$/);
  // A byte in the uneven tail is redrawn, not folded onto the first letters.
  const real = crypto.getRandomValues;
  let calls = 0;
  crypto.getRandomValues = (bytes) => { calls += 1; bytes.fill(calls === 1 ? 255 : 0); return bytes; };
  try { assert.equal(randomLetters(alphabet, 3), 'AAA'); } finally { crypto.getRandomValues = real; }
  assert.equal(calls, 2, 'the rejected bytes were drawn again');
});
