// The deploy files must keep up with the code: every setting the hosted Worker reads is named in the config,
// the control database files match the steps in the code, and the key and migration scripts do what they say.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { drift, main as migrations, sqlFor } from '../../scripts/hosted-migrations.mjs';
import { main as keyMain, makePlatformKey } from '../../scripts/platform-key.mjs';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { ENGINE_ROOT } from '../../scripts/build.mjs';

const read = (path) => readFile(join(ENGINE_ROOT, path), 'utf8');
// Settings that only the single-file edge Worker reads, or that the runtime itself provides.
const HOSTED_FILES = ['accounts', 'domains', 'hosted', 'licensing', 'moderation', 'notify', 'provision', 'report-guard', 'legal', 'quota', 'serve', 's3', 'crypt'];
const INTERNAL = new Set(['TENANT_DB']);

test('every setting the hosted Worker reads is named in the config', async () => {
  const config = await read('edge/wrangler.toml');
  const seen = new Set();
  for (const file of HOSTED_FILES) for (const [, name] of (await read(`edge/${file}.js`)).matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)) seen.add(name);
  assert.ok(seen.size > 25, 'the settings were found');
  const missing = [...seen].filter((name) => !INTERNAL.has(name) && !config.includes(name));
  assert.deepEqual(missing, [], 'add these to edge/wrangler.toml and docs/pro/DEPLOY.md');
});

test('the config binds the Durable Object and the control database, runs the daily job, and ships no live secret', async () => {
  const config = await read('edge/wrangler.toml');
  assert.match(config, /main = "hosted\.js"/);
  assert.match(config, /class_name = "SiteDb"/);
  assert.match(config, /new_sqlite_classes = \["SiteDb"\]/);
  assert.match(config, /binding = "CONTROL"/);
  assert.match(config, /migrations_dir = "d1"/);
  assert.match(config, /crons = \["\d+ \d+ \* \* \*"\]/);
  assert.match(config, /RP_ID = "wemiller\.com"/);
  assert.match(config, /ACCOUNT_ORIGINS = "https:\/\/wemiller\.com"/);
  assert.match(config, /\[env\.staging\.vars\][\s\S]*licensed-test\.wemiller\.com/);
  // Nothing deployable by accident: every id and host still says REPLACE_, secrets are only listed, no catch-all route is active.
  assert.match(config, /database_id = "REPLACE_/);
  assert.doesNotMatch(config, /^routes\s*=/m);
  assert.doesNotMatch(config, /^[A-Z_]*(KEY|SECRET|TOKEN)[A-Z_]* = /m);
  assert.doesNotMatch(config, /workers_dev = true/);
});

test('the control database files are exactly the steps in the code, in order', async () => {
  assert.deepEqual(await drift(), []);
  const root = await mkdtemp(join(tmpdir(), 'lp-d1-'));
  try {
    const logs = [];
    assert.equal(await migrations(['--check'], root, (m) => logs.push(m)), 1);
    assert.match(logs[0], /Out of date: 0100_sites\.sql/);
    assert.equal(await migrations([], root, (m) => logs.push(m)), 0);
    assert.ok(logs.at(-1).startsWith(`Wrote ${CONTROL_MIGRATIONS.length} files`));
    assert.deepEqual(await drift(root), []);
    assert.equal(await migrations(['--check'], root, (m) => logs.push(m)), 0);
    // A changed file and a leftover file are both caught.
    await writeFile(join(root, 'edge/d1/0100_sites.sql'), 'changed');
    await writeFile(join(root, 'edge/d1/0999_old.sql'), 'x');
    assert.deepEqual(await drift(root), ['0100_sites.sql', '0999_old.sql']);
  } finally { await rm(root, { recursive: true, force: true }); }
  assert.deepEqual(CONTROL_MIGRATIONS.map((m) => m.name), [...CONTROL_MIGRATIONS.map((m) => m.name)].sort());
  assert.match(sqlFor(CONTROL_MIGRATIONS[0]), /^-- 0100_sites: generated/);
});

test('the platform key script gives a key and the matching hash, and prints a reminder, not the hash alone', async () => {
  const { key, hash } = makePlatformKey(Buffer.alloc(32, 7));
  assert.match(key, /^pk_[\w-]{43}$/);
  const { createHash } = await import('node:crypto');
  assert.equal(hash, createHash('sha256').update(key).digest('hex'));
  assert.notEqual(makePlatformKey().key, makePlatformKey().key);
  const lines = [];
  keyMain((l) => lines.push(l));
  assert.match(lines[0], /^LIGHTPOST_PLATFORM_KEY=pk_/);
  assert.match(lines[1], /^PLATFORM_KEY_HASH=[0-9a-f]{64}$/);
  assert.match(lines[2], /Keep the key private/);
});
