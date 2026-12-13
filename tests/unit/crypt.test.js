import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { decryptFile, decryptPath, encryptFile, encryptPath, eme, open, parseKeys, seal } from '../../edge/crypt.js';
import { readFile, serveSite, writeFile, claimHost, goLive } from '../../edge/serve.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
// Made with the real rclone (v1.76.0): a crypt remote with default salt and standard file names.
const fixture = JSON.parse(readFileSync(new URL('../fixtures-rclone-crypt.json', import.meta.url), 'utf8'));
const keys = parseKeys(fixture.key);
const bytes = (b64) => new Uint8Array(Buffer.from(b64, 'base64'));

test('we read what rclone wrote: names and contents, one block or several', () => {
  assert.equal(fixture.stored.length, 5);
  for (const { stored, cipher } of fixture.stored) {
    const path = decryptPath(keys, stored);
    const expected = fixture.files.find((f) => f.path === path);
    assert.ok(expected, `unknown file ${stored}`);
    assert.deepEqual(decryptFile(keys, bytes(cipher)), bytes(expected.plain), path);
  }
});

test('we name files exactly as rclone does', () => {
  for (const { stored } of fixture.stored) assert.equal(encryptPath(keys, decryptPath(keys, stored)), stored);
  for (const f of fixture.files) assert.ok(fixture.stored.some((s) => s.stored === encryptPath(keys, f.path)), f.path);
});

test('files we write round-trip and detect any change (rclone reads them too: checked by hand against rclone 1.76)', () => {
  for (const size of [0, 1, 65535, 65536, 65537, 140000]) {
    const plain = Uint8Array.from({ length: size }, (_, i) => (i * 13) & 255);
    const cipher = encryptFile(keys, plain);
    assert.equal(cipher.length, 32 + size + Math.ceil(size / 65536) * 16);
    assert.deepEqual(decryptFile(keys, cipher), plain);
  }
  const cipher = encryptFile(keys, new TextEncoder().encode('hello'), new Uint8Array(24).fill(255));
  assert.equal(new TextDecoder().decode(decryptFile(keys, cipher)), 'hello');
  const flipped = cipher.slice(); flipped[flipped.length - 1] ^= 1;
  assert.equal(decryptFile(keys, flipped), null);
  const other = parseKeys('0'.repeat(160));
  assert.equal(decryptFile(other, cipher), null);
  assert.equal(decryptFile(keys, cipher.slice(0, 20)), null);
  const notCrypt = cipher.slice(); notCrypt[0] = 0;
  assert.equal(decryptFile(keys, notCrypt), null);
  assert.notDeepEqual(encryptFile(keys, new Uint8Array(4)), encryptFile(keys, new Uint8Array(4)), 'a fresh nonce each time');
});

test('secretbox rejects short or changed boxes; keys and names reject nonsense', () => {
  const nonce = new Uint8Array(24);
  assert.equal(open(keys.data, nonce, new Uint8Array(5)), null);
  assert.deepEqual(open(keys.data, nonce, seal(keys.data, nonce, new Uint8Array([1, 2, 3]))), new Uint8Array([1, 2, 3]));
  assert.throws(() => parseKeys('abc'), /bad_key/);
  assert.equal(decryptPath(keys, 'not*base32'), null);
  assert.equal(decryptPath(keys, ''), null);
  assert.equal(decryptPath(keys, 'abcdefg'), null);
  // A well-formed name with broken padding is refused.
  const raw = eme(keys.name, keys.tweak, new Uint8Array(16).fill(3).map((b, i) => (i === 15 ? 9 : b)), false);
  const text = [...raw].map((b) => b.toString(2).padStart(8, '0')).join('').match(/.{1,5}/g).map((g) => '0123456789abcdefghijklmnopqrstuv'[parseInt(g.padEnd(5, '0'), 2)]).join('');
  assert.equal(decryptPath(keys, text), null);
  assert.equal(encryptPath(keys, 'a//b').split('/')[1], '');
});

test('the serving Worker reads and writes an encrypted bucket, and the storage holds no readable name or byte', async () => {
  const objects = new Map();
  const fetch = async (url, init) => {
    const key = decodeURIComponent(new URL(url).pathname.replace(/^\/lp\//, ''));
    if (init.method === 'PUT') { objects.set(key, new Uint8Array(init.body)); return new Response('', { status: 200 }); }
    return objects.has(key) ? new Response(objects.get(key)) : new Response('', { status: 404 });
  };
  const env = { S3_ENDPOINT: 'https://s3.example', S3_BUCKET: 'lp', S3_REGION: 'us-east-1', S3_KEY_ID: 'k', S3_SECRET: 's', CRYPT_KEY: fixture.key };
  assert.equal((await writeFile(env, 'pub/alpha/r1/index.html', new TextEncoder().encode('<h1>secret page</h1>'), { fetch })).status, 200);
  const [storedName, storedBytes] = [...objects][0];
  assert.doesNotMatch(storedName, /alpha|index|html/);
  assert.doesNotMatch(Buffer.from(storedBytes).toString('latin1'), /secret page/);
  assert.equal(await (await readFile(env, 'pub/alpha/r1/index.html', { fetch })).text(), '<h1>secret page</h1>');
  assert.equal((await readFile(env, 'pub/alpha/r1/other.html', { fetch })).status, 404);
  // A changed object is a 502 for the visitor, never the garbled bytes.
  objects.set(storedName, storedBytes.map((b, i) => (i === 40 ? b ^ 1 : b)));
  assert.equal((await readFile(env, 'pub/alpha/r1/index.html', { fetch })).status, 502);
  // Through the website path, with the plain (unencrypted) setup too.
  const control = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  await control.prepare('INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('alpha', 'a', 'active', 's', 'h', '{}', 1).run();
  await claimHost(control, 'alpha', 'alpha.example', 1); await goLive(control, 'alpha', 'alpha.example', 'r1', 1);
  objects.clear();
  await writeFile(env, 'pub/alpha/r1/index.html', new TextEncoder().encode('<h1>live</h1>'), { fetch });
  const page = await serveSite(new Request('https://alpha.example/'), { ...env, CONTROL: control }, { fetch });
  assert.equal(await page.text(), '<h1>live</h1>');
  const plainEnv = { ...env, CRYPT_KEY: undefined };
  assert.equal((await writeFile(plainEnv, 'pub/alpha/r1/a.txt', new Uint8Array([104, 105]), { fetch })).status, 200);
  assert.equal(await (await readFile(plainEnv, 'pub/alpha/r1/a.txt', { fetch })).text(), 'hi');
});

test('the key script derives the same key rclone does', async () => {
  const { deriveCryptKey, main, fail } = await import('../../scripts/crypt-key.mjs');
  assert.equal(deriveCryptKey('fixture-password'), fixture.key);
  assert.match(deriveCryptKey('fixture-password', 'salty'), /^[0-9a-f]{160}$/);
  assert.notEqual(deriveCryptKey('fixture-password', 'salty'), fixture.key);
  assert.throws(() => deriveCryptKey(''), /LIGHTPOST_CRYPT_PASSWORD/);
  const lines = [];
  main({ LIGHTPOST_CRYPT_PASSWORD: 'fixture-password' }, (l) => lines.push(l));
  assert.deepEqual(lines, [fixture.key]);
  const err = console.error; const code = process.exitCode; console.error = () => {};
  try { fail(new Error('x')); assert.equal(process.exitCode, 1); } finally { console.error = err; process.exitCode = code; }
});
