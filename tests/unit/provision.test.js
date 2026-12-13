import assert from 'node:assert/strict';
import { test } from 'node:test';

import hosted from '../../edge/hosted.js';
import { MAX_FILE_BYTES } from '../../edge/provision.js';
import { serveSite } from '../../edge/serve.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const NOW = Date.UTC(2026, 11, 11, 12);
const PLATFORM = `pk_${'p'.repeat(43)}`;
const S3 = { S3_ENDPOINT: 'https://s3.example-e2.com', S3_BUCKET: 'lp', S3_REGION: 'us-east-1', S3_KEY_ID: 'AKID', S3_SECRET: 'secret' };

async function world({ crypt = false } = {}) {
  const files = new Map();
  let fail = false;
  const fakeFetch = async (url, init) => {
    const key = decodeURIComponent(new URL(url).pathname.replace(/^\/lp\//, ''));
    if (init.method === 'DELETE') { files.delete(key); return new Response(null, { status: 204 }); }
    if (init.method === 'PUT') { if (fail) return new Response('', { status: 500 }); files.set(key, init.body); return new Response('', { status: 200 }); }
    return files.has(key) ? new Response(files.get(key)) : new Response('', { status: 404 });
  };
  const CONTROL = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  const env = { CONTROL, ...S3, PLATFORM_HOST: 'edge.lightpost.example', PLATFORM_KEY_HASH: await sha256(PLATFORM), ...(crypt && { CRYPT_KEY: 'ab'.repeat(80) }) };
  const real = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  const call = (path, { method = 'POST', key = PLATFORM, body, bytes } = {}) => hosted.fetch(new Request(`https://edge.lightpost.example${path}`, { method, headers: { ...(key && { authorization: `Bearer ${key}` }), 'content-type': 'application/json' }, body: bytes ?? (body && JSON.stringify(body)) }), env, {});
  return { env, files, call, CONTROL, restore: () => { globalThis.fetch = real; }, fail: (v) => { fail = v; } };
}

const create = (w, id, extra = {}) => w.call('/platform/sites', { body: { site_id: id, name: id, origins: [{ origin: `https://${id}.example`, kind: 'site' }, { origin: `https://app.${id}.example`, kind: 'admin' }], ...extra } });

test('the platform creates a site: its key is shown once and only its hash is kept', async () => {
  const w = await world();
  try {
    const res = await create(w, 'alpha');
    assert.equal(res.status, 201);
    const { admin_key: key } = await res.json();
    assert.match(key, /^lp_[A-Za-z0-9_-]{43}$/);
    const row = await w.CONTROL.prepare('SELECT * FROM sites WHERE site_id = ?').bind('alpha').first();
    assert.equal(row.status, 'active');
    assert.equal(row.admin_key_hash, await sha256(key));
    assert.doesNotMatch(JSON.stringify(row), new RegExp(key));
    assert.equal(row.salt.length > 20, true);
    assert.equal((await w.CONTROL.prepare('SELECT count(*) AS n FROM site_origins WHERE site_id = ?').bind('alpha').first()).n, 2);
    // Another site never shares a name or an origin, and a failed create leaves nothing behind.
    assert.equal((await create(w, 'alpha')).status, 409);
    const clash = await w.call('/platform/sites', { body: { site_id: 'beta', origins: [{ origin: 'https://alpha.example', kind: 'site' }] } });
    assert.equal(clash.status, 409);
    assert.equal(await w.CONTROL.prepare('SELECT 1 AS x FROM sites WHERE site_id = ?').bind('beta').first(), null);
    for (const body of [{}, { site_id: 'Bad Id', origins: [] }, { site_id: 'okay', origins: [] }, { site_id: 'okay', origins: [{ origin: 'http://x.example', kind: 'site' }] }, { site_id: 'okay', origins: [{ origin: 'https://x.example', kind: 'root' }] }, { site_id: 'okay', origins: [null] }]) {
      assert.equal((await w.call('/platform/sites', { body })).status, 400);
    }
    assert.equal((await w.call('/platform/sites', { bytes: 'not json' })).status, 400);
    assert.equal((await w.call('/platform/sites', { bytes: '[1]' })).status, 400);
    // The platform key is required.
    assert.equal((await w.call('/platform/sites', { key: `pk_${'q'.repeat(43)}`, body: {} })).status, 401);
    assert.equal((await w.call('/platform/sites', { key: null, body: {} })).status, 401);
    assert.equal((await w.call('/platform/sites', { method: 'GET' })).status, 200);
  } finally { w.restore(); }
});

test('status, hosts and key rotation', async () => {
  const w = await world();
  try {
    const { admin_key: first } = await (await create(w, 'alpha')).json();
    assert.equal((await w.call('/platform/sites/alpha/hosts', { body: { host: 'Alpha.Example' } })).status, 201);
    assert.equal((await w.call('/platform/sites/alpha/hosts', { body: { host: 'alpha.example' } })).status, 409);
    assert.equal((await w.call('/platform/sites/alpha/hosts', { body: {} })).status, 409);
    await create(w, 'beta');
    assert.equal((await w.call('/platform/sites/beta/hosts', { body: { host: 'alpha.example' } })).status, 409);
    assert.equal((await w.call('/platform/sites/alpha/status', { body: { status: 'deleted' } })).status, 400);
    assert.equal((await w.call('/platform/sites/alpha/status', { body: { status: 'suspended' } })).status, 200);
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind('alpha').first()).status, 'suspended');
    assert.equal((await w.call('/platform/sites/nobody/status', { body: { status: 'active' } })).status, 404);
    assert.equal((await w.call('/platform/sites/Bad%20Id/status', { body: { status: 'active' } })).status, 404);
    const rotated = await (await w.call('/platform/sites/alpha/key')).json();
    assert.notEqual(rotated.admin_key, first);
    assert.equal((await w.CONTROL.prepare('SELECT admin_key_hash FROM sites WHERE site_id = ?').bind('alpha').first()).admin_key_hash, await sha256(rotated.admin_key));
    // Other platform paths are not provisioning routes.
    assert.equal((await w.call('/platform/sites/alpha/other')).status, 404);
    assert.equal((await w.call('/platform/sites/alpha/status', { method: 'GET' })).status, 404);
  } finally { w.restore(); }
});

async function publisher(options) {
  const w = await world(options);
  const { admin_key: alpha } = await (await create(w, 'alpha')).json();
  const { admin_key: beta } = await (await create(w, 'beta')).json();
  await w.call('/platform/sites/alpha/hosts', { body: { host: 'alpha.example' } });
  await w.call('/platform/sites/beta/hosts', { body: { host: 'beta.example' } });
  const put = (site, rev, path, key, body = 'x') => w.call(`/publish/${site}/${rev}/${path}`, { method: 'PUT', key, bytes: body });
  const live = (site, rev, key, host) => w.call(`/publish/${site}/${rev}/live`, { key, body: { host } });
  return { ...w, alpha, beta, put, live };
}

for (const crypt of [false, true]) {
  test(`a customer uploads a copy, makes it live and visitors see it${crypt ? ' (encrypted bucket)' : ''}`, async () => {
    const w = await publisher({ crypt });
    try {
      assert.equal((await w.put('alpha', 'r1', 'index.html', w.alpha, '<h1>hello</h1>')).status, 201);
      assert.equal((await w.put('alpha', 'r1', 'css/site.css', w.alpha, 'body{}')).status, 201);
      assert.equal((await w.put('alpha', 'r1', 'my%20page.html', w.alpha, 'page')).status, 201);
      if (crypt) assert.equal([...w.files.keys()].some((k) => k.includes('index')), false); // names are encrypted too
      else assert.deepEqual([...w.files.keys()].sort(), ['pub/alpha/r1/css/site.css', 'pub/alpha/r1/index.html', 'pub/alpha/r1/my page.html']);
      assert.equal((await w.live('alpha', 'r1', w.alpha, 'alpha.example')).status, 200);
      const seen = await serveSite(new Request('https://alpha.example/'), w.env);
      assert.equal(await seen.text(), '<h1>hello</h1>');
      assert.equal(await (await serveSite(new Request('https://alpha.example/css/site.css'), w.env)).text(), 'body{}');
    } finally { w.restore(); }
  });
}

test('a site\'s key opens that site only', async () => {
  const w = await publisher();
  try {
    // Beta's key cannot write into alpha, nor can anyone without a key, or with an unknown site.
    assert.equal((await w.put('alpha', 'r1', 'index.html', w.beta)).status, 401);
    assert.equal((await w.put('alpha', 'r1', 'index.html', null)).status, 401);
    assert.equal((await w.put('alpha', 'r1', 'index.html', 'lp_wrong-key-wrong-key-wrong')).status, 401);
    assert.equal((await w.put('nobody', 'r1', 'index.html', w.alpha)).status, 401);
    assert.equal((await w.put('Bad%20Id', 'r1', 'index.html', w.alpha)).status, 401);
    assert.equal(w.files.size, 0);
    // Beta cannot make alpha's host show beta's copy, or take it over.
    await w.put('beta', 'r1', 'index.html', w.beta, 'beta page');
    assert.equal((await w.live('beta', 'r1', w.beta, 'alpha.example')).status, 404);
    assert.equal((await w.CONTROL.prepare('SELECT rev FROM domains WHERE host = ?').bind('alpha.example').first()).rev, '');
    // A suspended site cannot publish.
    await w.call('/platform/sites/alpha/status', { body: { status: 'suspended' } });
    assert.equal((await w.put('alpha', 'r1', 'index.html', w.alpha)).status, 403);
    // A rotated key replaces the old one.
    const fresh = (await (await w.call('/platform/sites/beta/key')).json()).admin_key;
    assert.equal((await w.put('beta', 'r2', 'index.html', w.beta)).status, 401);
    assert.equal((await w.put('beta', 'r2', 'index.html', fresh)).status, 201);
  } finally { w.restore(); }
});

test('uploads are checked: paths, file types, size, revision names, storage trouble', async () => {
  const w = await publisher();
  try {
    for (const path of ['a//b.html', 'a%5Cb.html', 'a%00.html', 'run.exe', 'noextension', 'script.php', '%E0%A4%A', `${'a/'.repeat(101)}b.html`, '.html']) {
      assert.equal((await w.put('alpha', 'r1', path, w.alpha)).status, 400, path);
    }
    assert.equal((await w.put('alpha', 'Bad_Rev', 'index.html', w.alpha)).status, 400);
    assert.equal((await w.call('/publish/alpha/r1/index.html', { method: 'DELETE', key: w.alpha })).status, 405);
    assert.equal((await w.call('/publish/alpha/r1/index.html', { method: 'POST', key: w.alpha })).status, 405);
    const big = await w.call('/publish/alpha/r1/big.png', { method: 'PUT', key: w.alpha, bytes: new Uint8Array(MAX_FILE_BYTES + 1) });
    assert.equal(big.status, 413);
    const claimed = new Request('https://edge.lightpost.example/publish/alpha/r1/big.png', { method: 'PUT', headers: { authorization: `Bearer ${w.alpha}`, 'content-length': String(MAX_FILE_BYTES + 1) }, body: 'x' });
    assert.equal((await hosted.fetch(claimed, w.env, {})).status, 413);
    w.fail(true);
    assert.equal((await w.put('alpha', 'r1', 'index.html', w.alpha)).status, 502);
    w.fail(false);
    // Going live needs a home page in that copy, and one of the site's own hosts.
    assert.equal((await w.live('alpha', 'r1', w.alpha, 'alpha.example')).status, 409);
    await w.put('alpha', 'r1', 'index.html', w.alpha, 'home');
    assert.equal((await w.live('alpha', 'r1', w.alpha, 'nope.example')).status, 404);
    assert.equal((await w.live('alpha', 'r1', w.alpha, undefined)).status, 404);
    // Unknown routes on the platform host are 404, not another handler.
    assert.equal((await w.call('/publish/alpha', { method: 'PUT', key: w.alpha })).status, 404);
  } finally { w.restore(); }
});

// ---- fair-use limits ----
const setSettings = (w, id, settings) => w.CONTROL.prepare('UPDATE sites SET settings = ? WHERE site_id = ?').bind(JSON.stringify(settings), id).run();

test('storage is limited per site: replacing a file is not counted twice, and one site never uses another\'s room', async () => {
  const w = await publisher();
  try {
    await setSettings(w, 'alpha', { storage_limit_bytes: 100 });
    assert.equal((await w.put('alpha', 'r1', 'a.html', w.alpha, 'x'.repeat(60))).status, 201);
    const over = await w.put('alpha', 'r1', 'b.html', w.alpha, 'x'.repeat(60));
    assert.equal(over.status, 413);
    assert.deepEqual(await over.json(), { error: 'storage_quota', used: 60, limit: 100 });
    // The same file again replaces its old bytes, so it still fits; a smaller one frees room.
    assert.equal((await w.put('alpha', 'r1', 'a.html', w.alpha, 'x'.repeat(90))).status, 201);
    assert.equal((await w.put('alpha', 'r1', 'a.html', w.alpha, 'x'.repeat(10))).status, 201);
    assert.equal((await w.put('alpha', 'r1', 'b.html', w.alpha, 'x'.repeat(60))).status, 201);
    // Beta has its own room and its own default.
    assert.equal((await w.put('beta', 'r1', 'a.html', w.beta, 'x'.repeat(500))).status, 201);
    assert.equal((await w.CONTROL.prepare("SELECT SUM(bytes) AS n FROM site_files WHERE site_id = 'alpha'").first()).n, 70);
    // A platform-wide limit applies where a site has none; junk settings fall back to the default.
    w.env.STORAGE_LIMIT_BYTES = '1000';
    assert.equal((await w.put('beta', 'r1', 'big.html', w.beta, 'x'.repeat(600))).status, 413);
    await w.CONTROL.prepare("UPDATE sites SET settings = 'not json' WHERE site_id = 'beta'").run();
    w.env.STORAGE_LIMIT_BYTES = '1000000';
    assert.equal((await w.put('beta', 'r1', 'small.html', w.beta, 'x'.repeat(10))).status, 201);
    w.env.STORAGE_LIMIT_BYTES = 'many';
    assert.equal((await w.put('beta', 'r1', 'small2.html', w.beta, 'x'.repeat(10))).status, 201);
  } finally { w.restore(); }
});

test('a site holds at most so many files, and publishing is paced per site', async () => {
  const w = await publisher();
  try {
    await w.CONTROL.prepare("INSERT INTO site_files (site_id, rev, path, bytes, updated) WITH RECURSIVE c(value) AS (SELECT 1 UNION ALL SELECT value + 1 FROM c WHERE value < 10000) SELECT 'alpha', 'r0', 'f' || value, 1, 1 FROM c").run();
    const full = await w.put('alpha', 'r1', 'one-too-many.html', w.alpha);
    assert.equal(full.status, 413);
    assert.deepEqual(await full.json(), { error: 'too_many_files', limit: 10000 });
    w.env.PUBLISH_RATE_PER_MINUTE = '3';
    for (let i = 0; i < 3; i += 1) assert.equal((await w.put('beta', 'r1', `p${i}.html`, w.beta)).status, 201);
    assert.equal((await w.put('beta', 'r1', 'p9.html', w.beta)).status, 429);
    // The pace is per site: beta being slowed does not slow alpha (which answers on its own limit instead).
    assert.equal((await w.put('alpha', 'r1', 'next.html', w.alpha)).status, 413);
  } finally { w.restore(); }
});

test('going live tidies old copies: live ones and the newest few stay, the rest are removed from storage', async () => {
  const w = await publisher();
  try {
    const revsInBucket = () => [...w.files.keys()].filter((k) => k.startsWith('pub/alpha/')).map((k) => k.split('/')[2]).sort();
    for (let n = 1; n <= 6; n += 1) assert.equal((await w.put('alpha', `r${n}`, 'index.html', w.alpha, `rev ${n}`)).status, 201);
    assert.equal(revsInBucket().length, 6);
    // r1 goes live: it is kept, and so are the newest three (r4, r5, r6); r2 and r3 are removed.
    assert.equal((await w.live('alpha', 'r1', w.alpha, 'alpha.example')).status, 200);
    assert.deepEqual(revsInBucket(), ['r1', 'r4', 'r5', 'r6']);
    assert.equal((await w.live('alpha', 'r6', w.alpha, 'alpha.example')).status, 200);
    assert.deepEqual(revsInBucket(), ['r4', 'r5', 'r6']);
    assert.equal((await w.CONTROL.prepare("SELECT count(*) AS n FROM site_files WHERE site_id = 'alpha'").first()).n, 3);
    // Another site's copies were never touched, and the live site still serves.
    await w.put('beta', 'r1', 'index.html', w.beta, 'beta');
    assert.equal(await (await serveSite(new Request('https://alpha.example/'), w.env)).text(), 'rev 6');
    assert.ok(w.files.has('pub/beta/r1/index.html'));
    // A file that cannot be removed stays on the list and is retried next time.
    for (let n = 7; n <= 10; n += 1) await w.put('alpha', `r${n}`, 'index.html', w.alpha, `rev ${n}`);
    const working = globalThis.fetch;
    globalThis.fetch = async (url, init) => (init.method === 'DELETE' ? new Response('', { status: 500 }) : working(url, init));
    await w.live('alpha', 'r10', w.alpha, 'alpha.example');
    assert.ok((await w.CONTROL.prepare("SELECT count(*) AS n FROM site_files WHERE site_id = 'alpha'").first()).n > 3);
    globalThis.fetch = working;
    await w.live('alpha', 'r10', w.alpha, 'alpha.example');
    assert.equal((await w.CONTROL.prepare("SELECT count(*) AS n FROM site_files WHERE site_id = 'alpha'").first()).n, 3);
  } finally { w.restore(); }
});

test('what a site serves is counted by the month, and a site over its allowance pauses until the month turns', async () => {
  const w = await publisher({ crypt: true });
  try {
    await w.put('alpha', 'r1', 'index.html', w.alpha, 'x'.repeat(1000));
    await w.live('alpha', 'r1', w.alpha, 'alpha.example');
    await setSettings(w, 'alpha', { traffic_limit_bytes: 2500 });
    const get = (now) => serveSite(new Request('https://alpha.example/'), w.env, { now });
    const dec = Date.UTC(2026, 11, 11);
    for (let i = 0; i < 3; i += 1) assert.equal((await get(dec)).status, 200);
    assert.equal((await w.CONTROL.prepare("SELECT bytes FROM traffic WHERE site_id = 'alpha' AND month = '2026-12'").first()).bytes, 3000);
    const paused = await get(dec);
    assert.equal(paused.status, 503);
    assert.match(await paused.text(), /monthly limit/);
    assert.equal(paused.headers.get('retry-after'), '86400');
    // The next month starts fresh; HEAD requests are not counted; the platform default applies when a site sets none.
    assert.equal((await get(Date.UTC(2027, 0, 2))).status, 200);
    await serveSite(new Request('https://alpha.example/', { method: 'HEAD' }), w.env, { now: Date.UTC(2027, 0, 2) });
    assert.equal((await w.CONTROL.prepare("SELECT bytes FROM traffic WHERE month = '2027-01'").first()).bytes, 1000);
    await setSettings(w, 'alpha', {});
    w.env.TRAFFIC_LIMIT_BYTES = '1';
    assert.equal((await get(Date.UTC(2027, 0, 2))).status, 503);
    // Counting happens after the answer when the platform allows it.
    delete w.env.TRAFFIC_LIMIT_BYTES;
    const later = [];
    await serveSite(new Request('https://alpha.example/'), w.env, { now: Date.UTC(2027, 1, 2), waitUntil: (p) => later.push(p) });
    assert.equal(later.length, 1);
    await Promise.all(later);
    assert.equal((await w.CONTROL.prepare("SELECT bytes FROM traffic WHERE month = '2027-02'").first()).bytes, 1000);
  } finally { w.restore(); }
});
