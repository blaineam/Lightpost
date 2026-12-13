import assert from 'node:assert/strict';
import { test } from 'node:test';

import hosted from '../../edge/hosted.js';
import { signV4, s3Request } from '../../edge/s3.js';
import { candidates, claimHost, contentType, goLive, serveSite } from '../../edge/serve.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const NOW = Date.UTC(2026, 12 - 1, 11, 12);
const S3 = { S3_ENDPOINT: 'https://s3.example-e2.com', S3_BUCKET: 'lp', S3_REGION: 'us-east-1', S3_KEY_ID: 'AKID', S3_SECRET: 'secret' };

test('the signer matches the AWS Signature Version 4 test vector', async () => {
  const authorization = await signV4({
    method: 'GET', url: 'https://example.amazonaws.com/', headers: { host: 'example.amazonaws.com', 'x-amz-date': '20150830T123600Z' },
    accessKey: 'AKIDEXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'us-east-1', service: 'service', amzDate: '20150830T123600Z',
  });
  assert.equal(authorization, 'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
  // Query strings are sorted and encoded, and are part of what is signed.
  const a = await signV4({ method: 'GET', url: 'https://h.example/p?b=2&a=1&a=0', headers: { host: 'h.example', 'x-amz-date': '20150830T123600Z' }, accessKey: 'k', secretKey: 's', region: 'r', amzDate: '20150830T123600Z' });
  const b = await signV4({ method: 'GET', url: 'https://h.example/p?a=0&a=1&b=2', headers: { host: 'h.example', 'x-amz-date': '20150830T123600Z' }, accessKey: 'k', secretKey: 's', region: 'r', amzDate: '20150830T123600Z' });
  assert.equal(a, b);
  const c = await signV4({ method: 'GET', url: 'https://h.example/p?a=1&b=2&c=3', headers: { host: 'h.example', 'x-amz-date': '20150830T123600Z' }, accessKey: 'k', secretKey: 's', region: 'r', amzDate: '20150830T123600Z' });
  assert.notEqual(a, c);
  const d = await signV4({ method: 'GET', url: 'https://h.example/p?a=1&a=1', headers: { host: 'h.example', 'x-amz-date': '20150830T123600Z' }, accessKey: 'k', secretKey: 's', region: 'r', amzDate: '20150830T123600Z' });
  assert.match(d, /Signature=[0-9a-f]{64}/);
});

/** A bucket in memory that checks every request is signed and path-style. */
function bucket(seen = []) {
  const files = new Map();
  const fetch = async (url, init) => {
    const u = new URL(url);
    seen.push({ method: init.method, path: u.pathname, headers: init.headers });
    assert.match(init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    const key = decodeURIComponent(u.pathname.replace(/^\/lp\//, ''));
    if (u.pathname.startsWith('/forbidden/')) return new Response('', { status: 403 });
    if (init.method === 'PUT') { files.set(key, init.body); return new Response('', { status: 200 }); }
    if (u.pathname.includes('/boom/')) return new Response('', { status: 500 });
    return files.has(key) ? new Response(files.get(key), { status: 200 }) : new Response('', { status: 404 });
  };
  return { files, fetch, seen };
}

test('files are written and read through signed, path-style requests', async () => {
  const b = bucket();
  const config = { endpoint: `${S3.S3_ENDPOINT}/`, bucket: 'lp', region: 'us-east-1', accessKey: 'AKID', secretKey: 'secret' };
  assert.equal((await s3Request(config, 'PUT', 'pub/a/r1/hello world.txt', { body: 'hi', fetch: b.fetch, now: NOW })).status, 200);
  assert.equal(await (await s3Request(config, 'GET', 'pub/a/r1/hello world.txt', { fetch: b.fetch, now: NOW })).text(), 'hi');
  assert.equal(b.seen[1].headers['x-amz-date'], '20261211T120000Z');
  for (const bad of ['pub/../x', 'pub//x', './x']) await assert.rejects(s3Request(config, 'GET', bad, { fetch: b.fetch }), /bad_key/);
});

async function world() {
  const CONTROL = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  for (const [id, status] of [['alpha', 'active'], ['beta', 'active'], ['gone', 'suspended']]) {
    await CONTROL.prepare('INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, id, status, 's', 'h', '{}', NOW).run();
  }
  const b = bucket();
  const env = { CONTROL, ...S3, PLATFORM_HOST: 'edge.lightpost.example' };
  const get = (host, path = '/', method = 'GET') => serveSite(new Request(`https://${host}${path}`, { method }), env, { now: NOW, fetch: b.fetch });
  return { CONTROL, env, b, get };
}

test('a host shows its own site\'s live copy and nothing else', async () => {
  const w = await world();
  assert.equal(await claimHost(w.CONTROL, 'alpha', 'alpha.example', NOW), true);
  assert.equal(await claimHost(w.CONTROL, 'beta', 'beta.example', NOW), true);
  w.b.files.set('pub/alpha/r1/index.html', '<h1>alpha</h1>');
  w.b.files.set('pub/alpha/r1/about/index.html', '<h1>about alpha</h1>');
  w.b.files.set('pub/alpha/r1/app.js', 'x');
  w.b.files.set('pub/alpha/r1/404.html', 'lost');
  w.b.files.set('pub/beta/r1/index.html', '<h1>beta</h1>');
  w.b.files.set('pub/beta/r1/secret.html', 'beta only');
  // Nothing is live until the site says so.
  assert.equal((await w.get('alpha.example')).status, 404);
  assert.equal(await goLive(w.CONTROL, 'alpha', 'alpha.example', 'r1', NOW), true);
  assert.equal(await goLive(w.CONTROL, 'beta', 'beta.example', 'r1', NOW), true);
  const home = await w.get('alpha.example');
  assert.equal(await home.text(), '<h1>alpha</h1>');
  assert.equal(home.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('set-cookie'), null);
  assert.equal(await (await w.get('alpha.example', '/about')).text(), '<h1>about alpha</h1>');
  assert.equal(await (await w.get('ALPHA.example', '/about/')).text(), '<h1>about alpha</h1>');
  assert.equal((await w.get('alpha.example', '/app.js')).headers.get('cache-control'), 'public, max-age=86400');
  assert.equal(await (await w.get('alpha.example', '/app.js', 'HEAD')).text(), '');
  const missing = await w.get('alpha.example', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), 'lost');
  // Alpha's host never shows beta's files, however the path is asked for.
  assert.equal((await w.get('alpha.example', '/secret.html')).status, 404);
  assert.equal((await w.get('alpha.example', '/%2e%2e/beta/r1/secret.html')).status, 404); // the URL parser resolves it first, and it is still alpha's folder
  assert.equal((await w.get('alpha.example', '/..%2fbeta/x')).status, 400);
  assert.equal((await w.get('alpha.example', '/a%00b')).status, 400);
  assert.equal((await w.get('alpha.example', '/%E0%A4%A')).status, 400);
  assert.equal((await w.get('alpha.example', '/', 'POST')).status, 405);
  assert.equal((await w.get('unknown.example')).status, 404);
  // A site without a 404 page still answers 404.
  assert.equal((await w.get('beta.example', '/zzz')).status, 404);
});

test('one site cannot claim or move another site\'s host', async () => {
  const w = await world();
  await claimHost(w.CONTROL, 'alpha', 'alpha.example', NOW);
  assert.equal(await claimHost(w.CONTROL, 'beta', 'alpha.example', NOW), false);
  assert.equal(await goLive(w.CONTROL, 'beta', 'alpha.example', 'r2', NOW), false);
  assert.equal(await goLive(w.CONTROL, 'alpha', 'alpha.example', '../x', NOW), false);
  assert.equal(await goLive(w.CONTROL, 'alpha', 'alpha.example', 'r1', NOW), true);
  assert.equal((await w.CONTROL.prepare('SELECT rev FROM domains WHERE host = ?').bind('alpha.example').first()).rev, 'r1');
  assert.equal(await claimHost(w.CONTROL, 'Bad Id', 'x.example', NOW), false);
  assert.equal(await claimHost(w.CONTROL, 'alpha', 'not a host', NOW), false);
});

test('a suspended site is offline, and storage trouble never shows a visitor anything else', async () => {
  const w = await world();
  await claimHost(w.CONTROL, 'gone', 'gone.example', NOW);
  await goLive(w.CONTROL, 'gone', 'gone.example', 'r1', NOW);
  w.b.files.set('pub/gone/r1/index.html', 'still here');
  const off = await w.get('gone.example');
  assert.equal(off.status, 503);
  assert.doesNotMatch(await off.text(), /still here/);
  await claimHost(w.CONTROL, 'alpha', 'alpha.example', NOW);
  await goLive(w.CONTROL, 'alpha', 'alpha.example', 'r1', NOW);
  assert.equal((await serveSite(new Request('https://alpha.example/'), w.env, { now: NOW, fetch: async () => new Response('', { status: 500 }) })).status, 502);
  assert.equal((await serveSite(new Request('https://alpha.example/'), w.env, { now: NOW, fetch: async () => new Response('', { status: 403 }) })).status, 404);
});

test('the platform host answers the API and every other host is a website', async () => {
  const w = await world();
  await claimHost(w.CONTROL, 'alpha', 'alpha.example', NOW);
  await goLive(w.CONTROL, 'alpha', 'alpha.example', 'r1', NOW);
  w.b.files.set('pub/alpha/r1/index.html', 'site');
  const realFetch = globalThis.fetch;
  globalThis.fetch = w.b.fetch;
  try {
    assert.equal(await (await hosted.fetch(new Request('https://alpha.example/'), w.env, {})).text(), 'site');
    assert.equal((await hosted.fetch(new Request('https://edge.lightpost.example/platform/sites'), w.env, {})).status, 401);
  } finally { globalThis.fetch = realFetch; }
});

test('paths and types', () => {
  assert.deepEqual(candidates('/'), ['index.html']);
  assert.deepEqual(candidates('/a/b'), ['a/b', 'a/b/index.html', 'a/b.html']);
  assert.deepEqual(candidates('/a//b/'), ['a/b/index.html']);
  assert.deepEqual(candidates('/a/b.css'), ['a/b.css']);
  assert.equal(contentType('x.WEBP'), 'image/webp');
  assert.equal(contentType('x.unknown'), 'application/octet-stream');
  assert.equal(contentType('noext'), 'application/octet-stream');
});

test('a visitor still gets the file when the traffic count cannot be saved', async () => {
  const w = await world();
  await claimHost(w.CONTROL, 'alpha', 'alpha.example', NOW);
  await goLive(w.CONTROL, 'alpha', 'alpha.example', 'r1', NOW);
  const counting = [];
  const control = { prepare: (sql) => (sql.includes('INTO traffic') ? { bind: () => ({ run: () => { counting.push(sql); return Promise.reject(new Error('database is busy')); } }) } : w.CONTROL.prepare(sql)) };
  const env = { ...w.env, CONTROL: control };
  const fetch = async () => new Response('<h1>alpha</h1>', { status: 200, headers: { 'content-length': '14' } });
  const res = await serveSite(new Request('https://alpha.example/'), env, { now: NOW, fetch });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '<h1>alpha</h1>');
  assert.equal(counting.length, 1);
  // The same when the platform lets the count finish in the background.
  const background = [];
  const again = await serveSite(new Request('https://alpha.example/'), env, { now: NOW, fetch, waitUntil: (p) => background.push(p) });
  assert.equal(again.status, 200);
  assert.deepEqual(await Promise.all(background), [undefined]);
});

test('object keys with ! \' ( ) * are written the way S3 signs them', async () => {
  const b = bucket();
  const config = { endpoint: S3.S3_ENDPOINT, bucket: 'lp', region: 'us-east-1', accessKey: 'AKID', secretKey: 'secret' };
  await s3Request(config, 'PUT', "pub/a/r1/it's (new)! *.txt", { body: 'x', fetch: b.fetch, now: NOW });
  assert.equal(b.seen[0].path, '/lp/pub/a/r1/it%27s%20%28new%29%21%20%2A.txt');
});
