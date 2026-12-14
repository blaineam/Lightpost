import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import hosted, { SiteDb, siteDatabase } from '../../edge/hosted.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { sha256 } from '../../edge/worker.js';
import { backupAll, fail, main, runProgram } from '../../scripts/hosted-backup.mjs';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const NOW = Date.UTC(2026, 11, 11, 12);
const KEY = `lp_${'a'.repeat(43)}`;
const PLATFORM = `pk_${'p'.repeat(43)}`;

/** A Durable Object namespace made of real SQLite, shaped like Cloudflare's. */
function namespace() {
  const objects = new Map();
  const make = (name) => {
    const sqlite = new DatabaseSync(':memory:');
    const sql = {
      exec(text, ...args) {
        const stmt = sqlite.prepare(text);
        const reading = /^\s*(select|with|pragma)\b/i.test(text) || /\sreturning\s/i.test(text);
        const rows = reading ? stmt.all(...args) : (stmt.run(...args), []);
        return { toArray: () => rows };
      },
    };
    const state = { storage: { sql, transactionSync: (fn) => { sqlite.exec('BEGIN'); try { const r = fn(); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } }, blockConcurrencyWhile: (fn) => fn() };
    const db = new SiteDb(state);
    return { name, db, exec: async (s, a) => db.exec(s, a), batch: async (l) => db.batch(l), dump: async () => db.dump() };
  };
  return { objects, idFromName: (n) => n, get: (id) => { if (!objects.has(id)) objects.set(id, make(id)); return objects.get(id); } };
}

async function world() {
  const CONTROL = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  const SITE_DB = namespace();
  for (const id of ['alpha', 'beta']) {
    await CONTROL.prepare('INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, id, 'active', `salt-${id}`, await sha256(KEY), '{}', NOW).run();
    await CONTROL.prepare('INSERT INTO site_origins (origin, site_id, kind) VALUES (?, ?, ?)').bind(`https://${id}.example`, id, 'site').run();
  }
  const env = { CONTROL, SITE_DB, PLATFORM_KEY_HASH: await sha256(PLATFORM) };
  const call = (path, { origin, headers = {}, body, method = 'GET' } = {}) => hosted.fetch(new Request(`https://edge.example${path}`, { method, headers: { ...(origin && { origin }), 'content-type': 'application/json', ...headers }, ...(body && { body: JSON.stringify(body) }) }), env, {});
  return { env, call, SITE_DB };
}

test('each site lives in its own Durable Object, migrated on first use', async () => {
  const w = await world();
  const post = (id, message) => w.call('/f/contact', { origin: `https://${id}.example`, method: 'POST', body: { fields: { Message: message } } });
  assert.equal((await post('alpha', 'for alpha')).status, 201);
  assert.equal((await post('beta', 'for beta')).status, 201);
  const forms = async (id) => JSON.stringify(await (await w.call('/admin/forms', { headers: { authorization: `Bearer ${KEY}`, 'x-lp-site': id } })).json());
  assert.match(await forms('alpha'), /for alpha/);
  assert.doesNotMatch(await forms('alpha'), /for beta/);
  assert.equal([...w.SITE_DB.objects.keys()].sort().join(), 'alpha,beta');
});

test('the adapter answers like D1: rows changed, new row id, and all-or-nothing batches', async () => {
  const w = await world();
  const db = siteDatabase(w.SITE_DB, 'alpha');
  const add = await db.prepare('INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)').bind('f', '{}', 1).run();
  assert.equal(add.meta.changes, 1);
  assert.ok(add.meta.last_row_id > 0);
  assert.equal((await db.prepare('SELECT form_id FROM forms WHERE id = ?').bind(add.meta.last_row_id).first()).form_id, 'f');
  assert.equal(await db.prepare('SELECT 1 FROM forms WHERE id = ?').bind(999).first(), null);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM forms').all()).results[0].n, 1);
  const upd = await db.prepare("UPDATE forms SET forwarded = 1 WHERE form_id = ?").bind('f').run();
  assert.equal(upd.meta.changes, 1);
  // A failing statement in a batch undoes the ones before it.
  await assert.rejects(db.batch([
    db.prepare('INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)').bind('g', '{}', 2),
    db.prepare('INSERT INTO nothing VALUES (1)'),
  ]));
  assert.equal((await db.prepare('SELECT count(*) AS n FROM forms').first()).n, 1);
  const ok = await db.batch([db.prepare('INSERT INTO forms (form_id, fields, at, forwarded) VALUES (?, ?, ?, 0)').bind('h', '{}', 3)]);
  assert.equal(ok[0].meta.changes, 1);
});

test('opening a database again does not run the steps twice', async () => {
  const w = await world();
  const object = w.SITE_DB.get('alpha');
  const before = (await object.dump())._migrations.length;
  object.db.migrate();
  assert.equal((await object.dump())._migrations.length, before);
});

test('the platform calls need the platform key and name a real site', async () => {
  const w = await world();
  const auth = { authorization: `Bearer ${PLATFORM}` };
  assert.equal((await w.call('/platform/sites')).status, 401);
  assert.equal((await w.call('/platform/sites', { headers: { authorization: `Bearer ${'x'.repeat(30)}` } })).status, 401);
  assert.equal((await w.call('/platform/sites', { headers: { authorization: `Bearer ${KEY}` } })).status, 401, 'a site key is not the platform key');
  const noKey = { ...w.env, PLATFORM_KEY_HASH: '' };
  assert.equal((await hosted.fetch(new Request('https://edge.example/platform/sites', { headers: auth }), noKey, {})).status, 401);
  assert.deepEqual(await (await w.call('/platform/sites', { headers: auth })).json(), { sites: ['alpha', 'beta'] });
  const dump = await (await w.call('/platform/export/alpha', { headers: auth })).json();
  assert.equal(dump.site, 'alpha');
  assert.ok(Array.isArray(dump.tables.forms));
  assert.equal((await w.call('/platform/export/nope-nope', { headers: auth })).status, 404);
  assert.equal((await w.call('/platform/export/Bad%20Id', { headers: auth })).status, 404);
  assert.equal((await w.call('/platform/other', { headers: auth })).status, 404);
});

test('the daily job reaches every site through the Durable Objects', async () => {
  const w = await world();
  let waited;
  await hosted.scheduled({}, w.env, { waitUntil: (p) => { waited = p; } });
  assert.deepEqual(await waited, ['alpha', 'beta']);
});

test('the backup writes each site to a folder and hands it to rclone untouched by us', async () => {
  const w = await world();
  const dir = await mkdtemp(join(tmpdir(), 'lp-backup-'));
  try {
    const fetch = (url, init) => hosted.fetch(new Request(url, init), w.env, {});
    const calls = [];
    const logs = [];
    const written = await backupAll({ platform: 'https://edge.example', key: PLATFORM, remote: 'e2crypt:lightpost', dir, fetch, now: NOW, run: async (c, a) => { calls.push([c, a]); return 0; }, log: (m) => logs.push(m) });
    assert.deepEqual(written, ['alpha', 'beta']);
    assert.deepEqual(calls, [['rclone', ['copy', dir, 'e2crypt:lightpost', '--immutable']]]);
    assert.ok(JSON.parse(await readFile(join(dir, 'alpha', '2026-12-11.json'), 'utf8')).tables.forms);
    assert.equal(logs.length, 2);
    // Failures say so and never delete anything.
    await assert.rejects(backupAll({ platform: 'https://edge.example', key: PLATFORM, remote: 'e2crypt:x', dir, fetch, now: NOW, run: async () => 3 }), /rclone did not finish/);
    await assert.rejects(backupAll({ platform: 'https://edge.example', key: 'wrong'.repeat(5), remote: 'e2crypt:x', dir, fetch, run: async () => 0 }), /401/);
    await assert.rejects(backupAll({ platform: '', key: '', remote: '', dir }), /Set LIGHTPOST_PLATFORM/);
    // A site id that could climb out of the backup folder is refused before anything is written.
    const evil = (url) => Promise.resolve(Response.json(String(url).endsWith('/platform/sites') ? { sites: ['../../escape'] } : {}));
    await assert.rejects(backupAll({ platform: 'https://edge.example', key: PLATFORM, remote: 'e2crypt:x', dir, fetch: evil, run: async () => 0 }), /not safe/);
    await assert.rejects(backupAll({ platform: 'https://x', key: 'k', remote: '/tmp/plain', dir }), /rclone remote/);
    // The command line reads its settings from the environment.
    const out = [];
    const original = console.log; console.log = (m) => out.push(m);
    try {
      await main({ LIGHTPOST_PLATFORM: 'https://edge.example', LIGHTPOST_PLATFORM_KEY: PLATFORM, LIGHTPOST_BACKUP_REMOTE: 'e2crypt:l', LIGHTPOST_BACKUP_DIR: dir }, { fetch, run: async () => 0 });
    } finally { console.log = original; }
    assert.match(out.join('\n'), /Backed up 2 site\(s\)/);
    await main({ LIGHTPOST_PLATFORM: 'https://edge.example', LIGHTPOST_PLATFORM_KEY: PLATFORM, LIGHTPOST_BACKUP_REMOTE: 'e2crypt:l' }, { fetch, run: async () => 0, dir, log: () => {} }).catch(() => {});
  } finally { await rm(dir, { recursive: true, force: true }); await rm(join(process.cwd(), 'hosted-backup'), { recursive: true, force: true }); }
});

test('runProgram reports a program that fails or is missing, and fail() sets the exit code', async () => {
  assert.equal(await runProgram(process.execPath, ['-e', '0']), 0);
  assert.equal(await runProgram(process.execPath, ['-e', 'process.exit(3)']), 3);
  assert.equal(await runProgram('/no/such/program', []), 1);
  const saved = process.exitCode; const err = console.error; console.error = () => {};
  try { fail(new Error('x')); assert.equal(process.exitCode, 1); } finally { process.exitCode = saved; console.error = err; }
});
