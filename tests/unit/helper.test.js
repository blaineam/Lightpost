import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

import { CloudflareError, createCloudflare, tokenUrl } from '../../scripts/cloudflare.mjs';
import { createHelper, openBrowser } from '../../scripts/helper.mjs';
import { helperPage } from '../../scripts/helper-page.mjs';
import { SetupError, searchDomains, setUp, wantedRecords } from '../../scripts/helper-setup.mjs';
import { fakeGitHub } from '../helpers.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status });

test('the Cloudflare token link asks for zone, DNS and registrar edit', () => {
  const url = new URL(tokenUrl());
  assert.deepEqual(JSON.parse(url.searchParams.get('permissionGroupKeys')), [{ key: 'zone', type: 'edit' }, { key: 'dns', type: 'edit' }, { key: 'registrar_domains', type: 'edit' }]);
});

test('Cloudflare client: every call, and plain-words errors', async () => {
  const seen = [];
  const cf = createCloudflare({
    token: 'T',
    fetch: async (url, init) => {
      seen.push([init.method, url.replace('https://api.cloudflare.com/client/v4', ''), init.headers.authorization, init.body]);
      if (url.includes('/zones?name=none')) return json({ success: true, result: [] });
      return json({ success: true, result: url.includes('/accounts') ? [{ id: 'a1' }] : url.includes('dns_records') && init.method === 'GET' ? [{ id: 'r1' }] : [{ id: 'z1' }] });
    },
  });
  assert.equal(await cf.zone('none.com'), null);
  assert.equal((await cf.zone('a.com')).id, 'z1');
  assert.equal((await cf.accounts())[0].id, 'a1');
  assert.equal((await cf.records('z1'))[0].id, 'r1');
  await cf.addRecord('z1', { type: 'A', name: 'a.com', content: '1.1.1.1' });
  await cf.removeRecord('z1', 'r1');
  await cf.createZone('a.com', 'a1');
  assert.equal(seen.every((s) => s[2] === 'Bearer T'), true);
  assert.deepEqual(JSON.parse(seen.find((s) => s[0] === 'POST' && s[1].includes('dns_records'))[3]), { type: 'A', name: 'a.com', content: '1.1.1.1', ttl: 1, proxied: false });
  assert.deepEqual(JSON.parse(seen.at(-1)[3]), { account: { id: 'a1' }, name: 'a.com', type: 'full' });

  const failing = (status, body) => createCloudflare({ token: 'T', fetch: async () => (body === undefined ? new Response('<html>', { status }) : json(body, status)) });
  await assert.rejects(failing(401, { errors: [{ message: 'x' }] }).accounts(), { code: 'auth' });
  await assert.rejects(failing(400, { errors: [{ message: 'Invalid API Token' }] }).accounts(), { code: 'auth' });
  await assert.rejects(failing(403, { errors: [] }).accounts(), { code: 'permission' });
  await assert.rejects(failing(500, { errors: [{ message: 'boom' }] }).accounts(), /Cloudflare said: boom/);
  await assert.rejects(failing(502).accounts(), /Cloudflare said: 502/);
  await assert.rejects(failing(200, { success: false, errors: [{ message: 'nope' }] }).accounts(), /nope/);
  await assert.rejects(createCloudflare({ token: 'T', fetch: async () => {
    throw new TypeError('down');
  } }).accounts(), (error) => error instanceof CloudflareError && error.code === 'offline');
});

/** A scripted Cloudflare and GitHub, enough to follow the whole setup. */
function world({ zone = { id: 'z1', status: 'active' }, accounts = [{ id: 'a1' }], records = [], hosting = [{}], build = true } = {}) {
  const log = [];
  const hostings = [...hosting];
  const cloudflare = {
    zone: async () => zone,
    accounts: async () => accounts,
    createZone: async (name) => {
      log.push(['createZone', name]);
      return { id: 'z2', status: 'pending', name_servers: ['a.ns.cloudflare.com', 'b.ns.cloudflare.com'] };
    },
    records: async () => records,
    addRecord: async (_zone, record) => log.push(['add', record.type, record.name, record.content]),
    removeRecord: async (_zone, id) => log.push(['remove', id]),
  };
  const github = {
    connect: async () => log.push(['connect']),
    enableHosting: async () => log.push(['enable']),
    setDomain: async (d) => log.push(['domain', d]),
    buildNow: async () => {
      if (!build) throw new Error('no');
      log.push(['build']);
    },
    hosting: async () => (hostings.length > 1 ? hostings.shift() : hostings[0]),
    enforceHttps: async () => log.push(['https']),
  };
  return { cloudflare, github, log };
}
const run = (w, extra = {}) => setUp({ ...w, repo: 'rosa/site', domain: 'rosasbakery.com', wait: async () => {}, tries: 3, ...extra });

test('setup: records are the GitHub Pages ones, with full names', () => {
  const apex = wantedRecords('a.com', 'Rosa');
  assert.equal(apex.length, 9);
  assert.deepEqual(apex.at(-1), { type: 'CNAME', name: 'www.a.com', content: 'rosa.github.io' });
  assert.deepEqual(wantedRecords('shop.a.com', 'Rosa'), [{ type: 'CNAME', name: 'shop.a.com', content: 'rosa.github.io' }]);
});

test('setup: a domain not yet at Cloudflare is added and the name servers are given', async () => {
  const w = world({ zone: null });
  const result = await run(w);
  assert.deepEqual([result.status, result.nameservers.length, result.editUrl], ['waiting-nameservers', 2, 'https://rosasbakery.com/edit/']);
  assert.deepEqual(w.log, [['connect'], ['createZone', 'rosasbakery.com']]);
  const none = world({ zone: { id: 'z', status: 'pending' } });
  assert.deepEqual((await run(none)).nameservers, []);
  await assert.rejects(run(world({ zone: null, accounts: [] })), { code: 'account' });
});

test('setup: validation comes first', async () => {
  const w = world();
  await assert.rejects(run(w, { domain: 'nope' }), (e) => e instanceof SetupError && e.code === 'domain');
  await assert.rejects(run(w, { repo: 'rosa' }), { code: 'repo' });
  await assert.rejects(run(w, { repo: '' }), { code: 'repo' });
  assert.deepEqual(w.log, []);
});

test('setup: a clean domain goes live once the certificate is ready', async () => {
  const messages = [];
  const w = world({ hosting: [{ certificate: '' }, { certificate: 'approved' }] });
  const result = await run(w, { report: (m) => messages.push(m) });
  assert.equal(result.status, 'live');
  assert.equal(w.log.filter((l) => l[0] === 'add').length, 9);
  assert.deepEqual(w.log.filter((l) => ['enable', 'domain', 'build', 'https'].includes(l[0])).map((l) => l[0]), ['enable', 'domain', 'build', 'https']);
  assert.ok(messages.length >= 4);
  const quiet = await setUp({ ...world({ hosting: [{ httpsEnforced: true }] }), repo: 'rosa/site', domain: 'a.com', wait: async () => {} });
  assert.equal(quiet.status, 'live');
});

test('setup: older clashing records stop it unless the owner agrees; matching ones are kept', async () => {
  const records = [
    { id: 'old', type: 'A', name: 'rosasbakery.com', content: '9.9.9.9' },
    { id: 'keep', type: 'A', name: 'rosasbakery.com', content: '185.199.108.153' },
    { id: 'mail', type: 'MX', name: 'rosasbakery.com', content: 'mx.example.com' },
    { id: 'other', type: 'A', name: 'blog.rosasbakery.com', content: '8.8.8.8' },
  ];
  await assert.rejects(run(world({ records })), (e) => e.code === 'conflict' && /9\.9\.9\.9/.test(e.message));
  const w = world({ records, build: false, hosting: [{}] });
  const result = await run(w, { replace: true });
  assert.equal(result.status, 'waiting-certificate');
  assert.deepEqual(w.log.filter((l) => l[0] === 'remove'), [['remove', 'old']]);
  assert.equal(w.log.filter((l) => l[0] === 'add').length, 8);
  assert.ok(!w.log.some((l) => l[0] === 'build'));
  const sub = world({ zone: { id: 'z', status: 'active' } });
  assert.equal((await setUp({ ...sub, repo: 'rosa/site', domain: 'shop.rosasbakery.com', wait: async () => {}, tries: 1 })).status, 'waiting-certificate');
  assert.deepEqual(sub.log.find((l) => l[0] === 'add'), ['add', 'CNAME', 'shop.rosasbakery.com', 'rosa.github.io']);
});

test('setup: the default waiting uses real timers only when asked', async () => {
  const w = world({ hosting: [{ httpsEnforced: true }] });
  const started = Date.now();
  const result = await setUp({ ...w, repo: 'rosa/site', domain: 'a.com', tries: 1, wait: undefined });
  assert.equal(result.status, 'live');
  assert.ok(Date.now() - started >= 4000);
});

test('setup without Cloudflare: shows the records and provider, waits, then finishes', async () => {
  const w = world({ hosting: [{ certificate: 'approved' }] });
  const guides = [];
  const messages = [];
  const states = [{ state: 'missing' }, { state: 'missing' }, { state: 'proxied' }, { state: 'ready' }];
  const result = await setUp({
    github: w.github, repo: 'rosa/site', domain: 'rosasbakery.com', wait: async () => {}, tries: 3,
    detect: async () => ({ id: 'godaddy', name: 'GoDaddy', url: 'https://dcc.godaddy.com/', where: 'x' }),
    check: async () => states.shift(),
    guide: (g) => guides.push(g), report: (m) => messages.push(m),
  });
  assert.equal(result.status, 'live');
  assert.equal(guides.length, 1);
  assert.deepEqual([guides[0].provider.name, guides[0].records.length, guides[0].steps.length], ['GoDaddy', 9, 4]);
  assert.equal(messages.filter((m) => /cannot be seen/.test(m)).length, 1, 'the same problem is not repeated');
  assert.ok(messages.some((m) => /proxy/.test(m)));
  assert.deepEqual(w.log.map((l) => l[0]), ['connect', 'enable', 'domain', 'build', 'https']);
  const never = world();
  const late = await setUp({ github: never.github, repo: 'rosa/site', domain: 'a.com', wait: async () => {}, dnsTries: 2, detect: async () => ({}), check: async () => ({ state: 'weird' }), report: (m) => messages.push(m) });
  assert.equal(late.status, 'waiting-dns');
  assert.ok(messages.includes('Your records cannot be seen yet. They can take a few minutes, sometimes an hour, to spread.'));
  assert.ok(!never.log.some((l) => l[0] === 'build'));
});

test('the page shows the links and the per-run secret', () => {
  const html = helperPage({ secret: 'S3CRET', nonce: 'N', links: { template: 'https://x/<>', github: 'https://g', cloudflare: 'https://c' } });
  assert.match(html, /nonce="N"/);
  assert.match(html, /"S3CRET"/);
  assert.ok(!html.includes('https://x/<>'));
});

async function started(options) {
  const helper = createHelper(options);
  const base = await helper.listen();
  return { helper, base, post: (body, headers = {}) => fetch(`${base}api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }) };
}
const secretOf = async (base) => /"x-helper": "([0-9a-f]+)"|'x-helper': "([0-9a-f]+)"/.exec(await (await fetch(base)).text()).slice(1).find(Boolean);

test('Helper server: only this computer, only with its secret', async () => {
  const { helper, base, post } = await started();
  try {
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /script-src 'nonce-/);
    assert.match(await page.text(), /Lightpost Helper/);
    // Another name for this machine (a DNS rebinding attempt) is refused.
    const { request } = await import('node:http');
    const status = await new Promise((resolve) => {
      request({ host: '127.0.0.1', port: new URL(base).port, path: '/', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end();
    });
    assert.equal(status, 403);
    assert.equal((await post('{}')).status, 403);
    assert.equal((await post('{}', { 'x-helper': 'wrong' })).status, 403);
    const secret = await secretOf(base);
    assert.equal((await post('{nope', { 'x-helper': secret })).status, 400);
    assert.equal((await post(JSON.stringify({ pad: 'x'.repeat(30_000) }), { 'x-helper': secret })).status, 400);
    assert.equal((await fetch(`${base}elsewhere`)).status, 404);
    const bad = await (await post(JSON.stringify({ repo: 'rosa/site', domain: 'nope', githubToken: 't', cloudflareToken: 't' }), { 'x-helper': secret })).text();
    assert.match(bad, /Type a domain/);
    const guided = (await (await post(JSON.stringify({ repo: 'https://github.com/rosa/site', githubToken: 'x', domain: 'rosasbakery.com' }), { 'x-helper': secret })).text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(guided.some((l) => l.error), 'a refused token stops it with a message');
    const noRepo = await (await post(JSON.stringify({ domain: 'a.com' }), { 'x-helper': secret })).text();
    assert.match(noRepo, /your-name\/my-website/);
  } finally {
    await helper.close();
  }
});

test('Helper server: a whole setup, streamed', async () => {
  const github = fakeGitHub({ site: {}, repo: 'rosa/site' });
  github.pages = { html_url: 'https://rosa.github.io/site/', build_type: 'workflow', cname: null, https_enforced: false, https_certificate: { state: 'approved' } };
  const seen = [];
  const fetchBoth = async (url, init) => {
    const u = new URL(url);
    if (u.origin === 'https://api.github.com') return github.fetch(url, init);
    if (u.origin === 'https://cloudflare-dns.com') {
      const answers = { NS: ['ns17.domaincontrol.com.'], A: ['185.199.108.153'], CNAME: ['rosa.github.io.'] };
      return json({ Answer: answers[u.searchParams.get('type')].map((data) => ({ data })) });
    }
    seen.push(`${init.method} ${u.pathname}`);
    if (u.pathname === '/client/v4/zones') return json({ success: true, result: [{ id: 'z1', status: 'active' }] });
    return json({ success: true, result: [] });
  };
  const { helper, base, post } = await started({ fetch: fetchBoth, wait: async () => {} });
  try {
    const secret = await secretOf(base);
    const text = await (await post(JSON.stringify({ repo: 'https://github.com/rosa/site', githubToken: 'github_pat_X', cloudflareToken: 'cf', domain: 'rosasbakery.com' }), { 'x-helper': secret })).text();
    const lines = text.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.at(-1).result.status, 'live');
    assert.equal(github.pages.cname, 'rosasbakery.com');
    assert.equal(github.pages.https_enforced, true);
    assert.equal(seen.filter((s) => s.startsWith('POST')).length, 9);
    github.pages.cname = null;
    github.pages.https_enforced = false;
    const guided = (await (await post(JSON.stringify({ repo: 'rosa/site', githubToken: 'github_pat_X', domain: 'rosasbakery.com' }), { 'x-helper': secret })).text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(guided.find((l) => l.guide).guide.provider.name, 'GoDaddy');
    assert.equal(guided.at(-1).result.status, 'live');
  } finally {
    await helper.close();
  }
});

test('opening the browser picks the right command and never throws', () => {
  const calls = [];
  const run = (command, args) => {
    calls.push([command, args.at(-1)]);
    return { on: (_event, handler) => {
      handler(new Error('no such program'));
      return { unref() {} };
    } };
  };
  openBrowser('http://x/', 'darwin', run);
  openBrowser('http://x/', 'win32', run);
  openBrowser('http://x/', 'linux', run);
  assert.deepEqual(calls.map((c) => c[0]), ['open', 'cmd', 'xdg-open']);
  openBrowser('http://x/', 'linux', () => {
    throw new Error('no such command');
  });
});

test('the Helper runs as a program and stops when asked', async () => {
  const child = spawn(process.execPath, ['scripts/helper.mjs', '--no-open'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((resolve) => {
    child.stdout.on('data', (chunk) => {
      const m = /open at (http:\/\/127\.0\.0\.1:\d+\/)/.exec(String(chunk));
      if (m) resolve(m[1]);
    });
  });
  assert.equal((await fetch(url)).status, 200);
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  child.kill('SIGINT');
  assert.equal(await exited, 0);
  const again = spawn(process.execPath, ['scripts/helper-app.mjs', '--no-open'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => again.stdout.once('data', resolve));
  const done = new Promise((resolve) => again.on('exit', (code) => resolve(code)));
  again.kill('SIGTERM');
  assert.equal(await done, 0);
});

const CONTACT = { firstName: 'Rosa', lastName: 'Diaz', email: 'rosa@example.com', phone: '+1.5555550123', street: '1 Main St', city: 'Austin', postalCode: '78701', country: 'us' };

test('Cloudflare Registrar: price check and purchase, in the owner’s name', async () => {
  const sent = [];
  const states = [{ state: 'in_progress' }, { state: 'succeeded' }];
  const cf = createCloudflare({
    token: 'T',
    fetch: async (url, init) => {
      sent.push([init.method, url.replace('https://api.cloudflare.com/client/v4', ''), init.body && JSON.parse(init.body)]);
      if (url.endsWith('/domain-check')) {
        return json({ success: true, result: { domains: [
          { name: 'rosasbakery.com', registrable: true, pricing: { registration_cost: '10.44', renewal_cost: '10.44', currency: 'USD' } },
          { name: 'rosasbakery.net', registrable: false },
          { name: 'rosasbakery.io', registrable: true, tier: 'premium', pricing: { registration_cost: '999', currency: 'USD' } },
        ] } });
      }
      return json({ success: true, result: init.method === 'POST' ? states[0] : states[1] });
    },
  });
  assert.deepEqual(await cf.check('a1', ['rosasbakery.com', 'rosasbakery.net', 'rosasbakery.io', 'rosasbakery.org']), [
    { domain: 'rosasbakery.com', available: true, cents: 1044, currency: 'usd' },
    { domain: 'rosasbakery.net', available: false }, { domain: 'rosasbakery.io', available: false }, { domain: 'rosasbakery.org', available: false },
  ]);
  const done = await cf.register('a1', 'rosasbakery.com', { ...CONTACT, firstName: 'Rosa', organization: 'Rosa’s', state: 'TX', country: 'US' }, async () => {});
  assert.deepEqual(done, { pending: false });
  const body = sent.find((s) => s[1].endsWith('/registrations'))[2];
  assert.equal(body.auto_renew, true);
  assert.deepEqual([body.contacts.registrant.postal_info.name, body.contacts.registrant.postal_info.address.country_code], ['Rosa Diaz', 'US']);

  const outcomes = (state) => createCloudflare({ token: 'T', fetch: async () => json({ success: true, result: state }) });
  await assert.rejects(outcomes({ state: 'failed', error: { message: 'Registry said no' } }).register('a1', 'x.com', CONTACT, async () => {}), /Registry said no/);
  await assert.rejects(outcomes({ state: 'failed' }).register('a1', 'x.com', CONTACT, async () => {}), /could not register/);
  await assert.rejects(outcomes({ state: 'action_required' }).register('a1', 'x.com', CONTACT, async () => {}), { code: 'action' });
  const slow = createCloudflare({ token: 'T', fetch: async () => json({ success: true, result: { state: 'in_progress' } }) });
  assert.deepEqual(await slow.register('a1', 'x.com', CONTACT, async () => {}), { pending: true });
  assert.ok((await pauseCheck()) >= 1900, 'waits between status checks');
});

async function pauseCheck() {
  const cf = createCloudflare({ token: 'T', fetch: async (_url, init) => json({ success: true, result: { state: init.method === 'POST' ? 'in_progress' : 'succeeded' } }) });
  const started = Date.now();
  await cf.register('a1', 'x.com', CONTACT);
  return Date.now() - started;
}

test('buying: search, contact details, and the purchase is guarded', async () => {
  const quote = (cents, available = true) => async (_id, names) => names.map((domain) => ({ domain, available, cents, currency: 'usd' }));
  const withQuote = (extra) => {
    const w = world({ hosting: [{ certificate: 'approved' }] });
    Object.assign(w.cloudflare, { check: quote(1044), register: async (_id, domain, contact) => w.log.push(['register', domain, contact.country]), ...extra });
    return w;
  };
  const buy = { contact: CONTACT, expectCents: 1044 };

  const w = withQuote();
  assert.equal((await run(w, { buy })).status, 'live');
  assert.deepEqual(w.log.slice(0, 3).map((l) => l[0]), ['connect', 'register', 'enable']);
  assert.deepEqual(w.log[1], ['register', 'rosasbakery.com', 'US']);

  let lookups = 0;
  const late = withQuote({ zone: async () => (++lookups > 2 ? { id: 'z1', status: 'active' } : null) });
  assert.equal((await run(late, { buy })).status, 'live');
  assert.equal(lookups > 2, true);

  await assert.rejects(run(withQuote({ check: quote(1044, false) }), { buy }), { code: 'taken' });
  await assert.rejects(run(withQuote({ check: quote(2000) }), { buy }), (e) => e.code === 'price' && /\$20\.00/.test(e.message));
  await assert.rejects(run(withQuote({ accounts: async () => [] }), { buy }), { code: 'account' });
  const none = withQuote();
  await assert.rejects(run(none, { buy, cloudflare: null }), { code: 'buy' });
  await assert.rejects(run(none, { buy: { contact: { ...CONTACT, firstName: '' }, expectCents: 1044 } }), (e) => e.code === 'contact' && /first name/.test(e.message));
  await assert.rejects(run(none, { buy: { contact: { ...CONTACT, country: 'USA' }, expectCents: 1044 } }), /two-letter/);
  await assert.rejects(run(none, { buy: { contact: { ...CONTACT, email: 'nope' }, expectCents: 1044 } }), /working email/);
  await assert.rejects(run(none, { buy: { contact: undefined, expectCents: 1044 } }), { code: 'contact' });
  assert.ok(!none.log.some((l) => ['connect', 'register'].includes(l[0])), 'nothing is bought before the details are right');

  const searched = [];
  const cloudflare = { accounts: async () => [{ id: 'a1' }], check: async (_id, names) => (searched.push(names), names.map((domain) => ({ domain, available: true }))) };
  await searchDomains(cloudflare, 'Rosas Bakery.com');
  await searchDomains(cloudflare, 'rosasbakery');
  assert.deepEqual(searched[0], ['rosasbakery.com', 'rosasbakery.net', 'rosasbakery.org', 'rosasbakery.co', 'rosasbakery.io']);
  assert.equal(searched[1][0], 'rosasbakery.com');
  await assert.rejects(searchDomains(cloudflare, '!!!'), { code: 'search' });
  await assert.rejects(searchDomains({ accounts: async () => [] }, 'rosas'), { code: 'account' });
});

test('Helper server: searching for a domain', async () => {
  const fetchCf = async (url) => {
    if (url.endsWith('/accounts')) return json({ success: true, result: [{ id: 'a1' }] });
    return json({ success: true, result: { domains: [{ name: 'rosasbakery.com', registrable: true, pricing: { registration_cost: '10.44', currency: 'USD' } }] } });
  };
  const { helper, base } = await started({ fetch: fetchCf });
  try {
    const secret = await secretOf(base);
    const search = (body, headers = { 'x-helper': secret }) => fetch(`${base}api/search`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
    assert.equal((await search('{}', {})).status, 403);
    assert.equal((await search('{nope')).status, 400);
    const found = await (await search(JSON.stringify({ cloudflareToken: 'T', name: 'rosasbakery' }))).json();
    assert.deepEqual(found.results[0], { domain: 'rosasbakery.com', available: true, cents: 1044, currency: 'usd' });
    assert.match((await (await search(JSON.stringify({ name: '!!!' }))).json()).error, /Type the name/);
    const bought = await (await fetch(`${base}api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': secret }, body: JSON.stringify({ repo: 'rosa/site', githubToken: 'x', domain: 'rosasbakery.com', buy: { expectCents: 1044, contact: CONTACT } }) })).text();
    assert.match(bought, /needs your Cloudflare token/);
  } finally {
    await helper.close();
  }
});

test('the Helper speaks the language of the browser, and English when it does not know one', async () => {
  const { readFile } = await import('node:fs/promises');
  const { CLIENT_TEXT } = await import('../../scripts/helper-page.mjs');
  const { HELPER_LOCALES } = await import('../../scripts/locales-helper.mjs');
  const { languageOf } = await import('../../scripts/helper.mjs');
  assert.deepEqual(['de-DE,de;q=0.9,en;q=0.8', 'pt', 'zh-CN', 'sv', '', undefined].map(languageOf), ['de', 'pt-BR', 'zh-Hans', 'en', 'en', 'en']);

  // Every word the page's script looks up is listed, so it is translated and sent along.
  const page = await readFile(new URL('../../scripts/helper-page.mjs', import.meta.url), 'utf8');
  const used = [...page.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
  assert.ok(used.length > 15);
  for (const word of used) assert.ok(CLIENT_TEXT.includes(word), `${word} is in CLIENT_TEXT`);
  for (const code of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans']) {
    for (const word of CLIENT_TEXT) assert.ok(HELPER_LOCALES[code][word], `${code}: ${word}`);
  }

  const { helper, base } = await started();
  try {
    const german = await (await fetch(base, { headers: { 'accept-language': 'de-DE,de;q=0.9' } })).text();
    assert.match(german, /<html lang="de">/);
    assert.match(german, /Ich brauche eine neue Domain/);
    assert.match(german, /Kopiert/);
    assert.ok(!german.includes('I need a new domain'));
    assert.match(await (await fetch(base, { headers: { 'accept-language': 'sv' } })).text(), /I need a new domain/);

    const secret = await secretOf(base);
    const setup = async (body) => (await (await fetch(`${base}api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': secret }, body: JSON.stringify(body) })).text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.match((await setup({ repo: 'rosa/site', domain: 'nope', githubToken: 't', lang: 'de' }))[0].error, /Gib eine Domain/);
    assert.match((await setup({ repo: 'rosa/site', domain: 'nope', githubToken: 't' }))[0].error, /Type a domain/);
    const found = await (await fetch(`${base}api/search`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': secret }, body: JSON.stringify({ name: '!!!', lang: 'fr' }) })).json();
    assert.match(found.error, /Saisissez le nom/);
  } finally {
    await helper.close();
  }
});

test('what the Helper reports along the way is translated, including its DNS guide', async () => {
  const github = fakeGitHub({ site: {}, repo: 'rosa/site' });
  github.pages = { html_url: 'https://rosa.github.io/site/', build_type: 'workflow', cname: null, https_enforced: false, https_certificate: { state: 'approved' } };
  const fetchBoth = async (url, init) => {
    const u = new URL(url);
    if (u.origin === 'https://api.github.com') return github.fetch(url, init);
    const answers = { NS: ['ns17.domaincontrol.com.'], A: ['185.199.108.153'], CNAME: ['rosa.github.io.'] };
    return json({ Answer: answers[u.searchParams.get('type')].map((data) => ({ data })) });
  };
  const { helper, base } = await started({ fetch: fetchBoth, wait: async () => {} });
  try {
    const secret = await secretOf(base);
    const text = await (await fetch(`${base}api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': secret }, body: JSON.stringify({ repo: 'rosa/site', githubToken: 'x', domain: 'rosasbakery.com', lang: 'es' }) })).text();
    const lines = text.trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(lines.some((l) => l.report === 'Comprobando tu repositorio de GitHub…'));
    const guide = lines.find((l) => l.guide).guide;
    assert.equal(guide.provider.name, 'GoDaddy');
    assert.notEqual(guide.steps[0], 'Open your domain’s DNS settings');
    assert.ok(guide.steps.every((s) => typeof s === 'string' && s));
  } finally {
    await helper.close();
  }
});

test('asking for a registrant detail names one missing thing in the visitor’s words', async () => {
  const { createTranslator } = await import('../../engine/i18n.js');
  const { HELPER_LOCALES } = await import('../../scripts/locales-helper.mjs');
  const say = createTranslator(HELPER_LOCALES.ja);
  const error = await setUp({ cloudflare: { accounts: async () => [] }, github: { connect: async () => {} }, repo: 'a/b', domain: 'a.com', buy: { contact: {}, expectCents: 1 } }).catch((e) => e);
  assert.equal(error.code, 'contact');
  assert.equal(say(error.message), 'ドメインの登録には名が必要です。');
});

async function folderWith(site, extra = {}) {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'lightpost-folder-'));
  await mkdir(join(dir, 'content/media'), { recursive: true });
  await writeFile(join(dir, 'content/site.json'), JSON.stringify(site));
  for (const [name, text] of Object.entries(extra)) await writeFile(join(dir, 'content', name), text);
  return dir;
}

test('a folder is read, checked and published as one commit', async () => {
  const { rm } = await import('node:fs/promises');
  const { homedir } = await import('node:os');
  const { normalizeSite } = await import('../../engine/model.js');
  const { folderPath, problemsIn, publishFolder, readFolder } = await import('../../scripts/helper-folder.mjs');
  assert.equal(folderPath('~/site'), `${homedir()}/site`);
  assert.equal(folderPath(' /a/b '), '/a/b');
  await assert.rejects(readFolder(''), { code: 'folder' });
  await assert.rejects(readFolder('/definitely/not/here'), { code: 'folder' });
  const secret = await folderWith({ pages: [], note: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' });
  await assert.rejects(readFolder(secret), { code: 'secret' });

  const good = await folderWith({ meta: { name: 'Rosa’s Bakery', description: 'Bread.' } });
  const { site, read } = await readFolder(good);
  assert.equal(site.meta.name, 'Rosa’s Bakery');
  assert.equal(await read('nothing.webp'), null);
  assert.ok(Array.isArray(problemsIn(site)));

  const fake = fakeGitHub({ site: normalizeSite({}), repo: 'rosa/site' });
  const { createGitHub } = await import('../../studio/js/github.js');
  const github = createGitHub({ token: 'x', repo: 'rosa/site', fetch: fake.fetch });
  const messages = [];
  await assert.rejects(publishFolder({ github, folder: good }), { code: 'confirm' });
  const result = await publishFolder({ github, folder: good, confirm: true, report: (m) => messages.push(m) });
  assert.equal(result.unchanged, false);
  assert.ok(messages.includes('Checking your GitHub repository…'));
  const again = await publishFolder({ github, folder: good, confirm: true });
  assert.ok(again.commit);

  const broken = await folderWith({ header: { ctaLabel: 'Go', ctaHref: 'page:gone' } });
  await assert.rejects(publishFolder({ github, folder: broken, confirm: true }), /Fix this first/);
  await Promise.all([good, secret, broken].map((d) => rm(d, { recursive: true, force: true })));
});

test('Helper server: the editor and a folder preview are websites of their own', async () => {
  const { rm } = await import('node:fs/promises');
  const { helper, base } = await started();
  const folder = await folderWith({ meta: { name: 'Rosa’s Bakery', description: 'Bread.' } });
  try {
    const secret = await secretOf(base);
    const page = await (await fetch(base)).text();
    const editor = /href="(http:\/\/127\.0\.0\.1:\d+\/studio\/)"/.exec(page)?.[1];
    assert.ok(editor, 'the page links to the editor');
    assert.notEqual(new URL(editor).port, new URL(base).port, 'its own address');
    assert.equal((await fetch(editor)).status, 200);
    assert.match(await (await fetch(editor)).text(), /<title>/);
    assert.equal((await fetch(`${new URL(editor).origin}/`, { redirect: 'manual' })).status, 302);
    const config = await (await fetch(`${editor}config.json`)).json();
    assert.ok(config.version && !config.shared);
    const { request } = await import('node:http');
    const refused = await new Promise((resolve) => request({ host: '127.0.0.1', port: new URL(editor).port, path: '/studio/', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end());
    assert.equal(refused, 403);

    const post = (path, body, headers = { 'x-helper': secret }) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    assert.equal((await post('api/folder/build', {}, {})).status, 403);
    assert.equal((await post('api/folder/publish', {}, {})).status, 403);
    assert.equal((await fetch(`${base}api/folder/build`, { method: 'POST', headers: { 'x-helper': secret }, body: '{nope' })).status, 400);
    assert.equal((await fetch(`${base}api/folder/publish`, { method: 'POST', headers: { 'x-helper': secret }, body: '{nope' })).status, 400);

    assert.match((await (await post('api/folder/build', { folder: '/nope', lang: 'de' })).json()).error, /content\/site\.json/);
    const built = await (await post('api/folder/build', { folder })).json();
    assert.ok(Array.isArray(built.issues));
    assert.notEqual(new URL(built.url).port, new URL(base).port);
    assert.match(await (await fetch(built.url)).text(), /Rosa’s Bakery/);
    const again = await (await post('api/folder/build', { folder })).json();
    assert.equal(again.url, built.url, 'the same preview address is reused');
    const refusedPreview = await new Promise((resolve) => request({ host: '127.0.0.1', port: new URL(built.url).port, path: '/', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end());
    assert.equal(refusedPreview, 403);

    const lines = async (body) => (await (await post('api/folder/publish', body)).text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.match((await lines({ folder, repo: 'rosa/site', githubToken: 'x', lang: 'de' }))[0].error, /Setze den Haken/);
    assert.ok((await lines({ folder, repo: 'rosa/site', githubToken: 'x', confirm: true })).some((l) => l.error), 'a refused token stops it with a message');
  } finally {
    await helper.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('Helper server: publishing a folder through the page, and living without the editor', async () => {
  const { rm } = await import('node:fs/promises');
  const { createServer } = await import('node:net');
  const { normalizeSite } = await import('../../engine/model.js');
  const fake = fakeGitHub({ site: normalizeSite({}), repo: 'rosa/site' });
  const folder = await folderWith({ meta: { name: 'Rosa’s Bakery', description: 'Bread.' } });
  // Someone else is using the editor's usual port, and the editor files cannot be copied.
  const taken = createServer();
  await new Promise((resolve) => taken.listen(47831, '127.0.0.1', resolve).on('error', resolve));
  const { helper, base } = await started({ fetch: fake.fetch, copyEditor: async () => { throw new Error('no files'); } });
  try {
    const secret = await secretOf(base);
    assert.ok(!/studio\//.test(await (await fetch(base)).text()), 'no editor link without an editor');
    const text = await (await fetch(`${base}api/folder/publish`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': secret }, body: JSON.stringify({ folder, repo: 'rosa/site', githubToken: 'x', confirm: true }) })).text();
    assert.equal(JSON.parse(text.trim().split('\n').at(-1)).result.unchanged, false);
    // With the usual port busy, a working editor takes another one.
    const second = await started();
    try {
      assert.ok(/href="http:\/\/127\.0\.0\.1:\d+\/studio\/"/.test(await (await fetch(second.base)).text()));
    } finally {
      await second.helper.close();
    }
  } finally {
    await helper.close();
    taken.close();
    await rm(folder, { recursive: true, force: true });
  }
});
