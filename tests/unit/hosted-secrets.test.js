import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deriveCryptKey } from '../../scripts/crypt-key.mjs';
import { FILES, ensureFile, fail, main, plan, putSecret } from '../../scripts/hosted-secrets.mjs';

const scratch = () => join(mkdtempSync(join(tmpdir(), 'lp-secrets-')), 'keys');

test('a dry run writes nothing and prints only names and sizes', () => {
  const dir = scratch();
  const out = [];
  let ran = 0;
  main(['--dry-run'], { LIGHTPOST_SECRETS_DIR: dir, CLOUDFLARE_ACCOUNT_ID: 'acct' }, (l) => out.push(l), { run: () => { ran++; } });
  assert.equal(existsSync(dir), false);
  assert.equal(ran, 0);
  const text = out.join('\n');
  assert.match(text, /would create .*lightpost-platform-key \(46 bytes\)/);
  assert.match(text, /would set Worker secret CRYPT_KEY \(160 bytes\)/);
  assert.match(text, /would set Worker secret PLATFORM_KEY_HASH \(64 bytes\)/);
});

test('it makes the key files (0600), sends each secret on stdin, and prints no value', () => {
  const dir = scratch();
  const out = [];
  const calls = [];
  main([], { LIGHTPOST_SECRETS_DIR: dir, CLOUDFLARE_ACCOUNT_ID: 'acct' }, (l) => out.push(l), { run: (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: 0 }; } });
  const key = readFileSync(join(dir, FILES.platformKey), 'utf8').trim();
  const password = readFileSync(join(dir, FILES.cryptPassword), 'utf8').trim();
  const cryptKey = readFileSync(join(dir, FILES.cryptKey), 'utf8').trim();
  for (const name of Object.values(FILES)) assert.equal(statSync(join(dir, name)).mode & 0o777, 0o600);
  assert.equal(cryptKey, deriveCryptKey(password));
  assert.deepEqual(calls.map((c) => c.args[2]), ['PLATFORM_KEY_HASH', 'CRYPT_KEY']);
  assert.equal(calls[0].opts.input, createHash('sha256').update(key).digest('hex'));
  assert.equal(calls[1].opts.input, cryptKey);
  assert.equal(calls[0].cmd, 'wrangler');
  assert.ok(calls[0].args.includes('--env='));
  assert.equal(calls[0].opts.env.CLOUDFLARE_ACCOUNT_ID, 'acct');
  const printed = out.join('\n');
  for (const secret of [key, password, cryptKey, calls[0].opts.input]) assert.ok(!printed.includes(secret));
  assert.ok(!calls.some((c) => c.args.some((a) => a === key || a === cryptKey)));
});

test('existing key files are reused and never replaced', () => {
  const dir = scratch();
  main([], { LIGHTPOST_SECRETS_DIR: dir, CLOUDFLARE_ACCOUNT_ID: 'a' }, () => {}, { run: () => ({ status: 0 }) });
  const before = Object.values(FILES).map((n) => readFileSync(join(dir, n), 'utf8'));
  const out = [];
  main([], { LIGHTPOST_SECRETS_DIR: dir, CLOUDFLARE_ACCOUNT_ID: 'a' }, (l) => out.push(l), { run: () => ({ status: 0 }) });
  assert.deepEqual(Object.values(FILES).map((n) => readFileSync(join(dir, n), 'utf8')), before);
  assert.match(out.join('\n'), /reusing/);
  assert.equal(ensureFile(dir, FILES.platformKey, () => 'other').made, false);
});

test('a missing crypt key is derived from the password that already exists', () => {
  const dir = scratch();
  ensureFile(dir, FILES.cryptPassword, () => 'my-password');
  assert.equal(plan(dir).values[1].value, deriveCryptKey('my-password'));
  assert.equal(readFileSync(join(dir, FILES.cryptKey), 'utf8').trim(), deriveCryptKey('my-password'));
});

test('a failing wrangler stops with a message that has no value in it', () => {
  assert.throws(() => putSecret('CRYPT_KEY', 'v', { account: 'a', config: 'c', run: () => ({ status: 1, stderr: 'not logged in' }) }), /CRYPT_KEY failed \(exit 1\)\. not logged in/);
  assert.throws(() => putSecret('X', 'v', { account: 'a', config: 'c', run: () => ({ status: 2 }) }), /exit 2/);
  assert.throws(() => main([], { LIGHTPOST_SECRETS_DIR: scratch(), CLOUDFLARE_ACCOUNT_ID: 'a' }, () => {}, { run: () => ({ status: 1 }) }), /failed/);
});

test('the account is required, and from the flag or the environment', () => {
  assert.throws(() => main(['--dry-run'], { LIGHTPOST_SECRETS_DIR: scratch() }, () => {}), /CLOUDFLARE_ACCOUNT_ID/);
  main(['--dry-run', '--account=abc'], { LIGHTPOST_SECRETS_DIR: scratch() }, () => {});
  const previous = process.exitCode;
  fail(new Error('x'));
  assert.equal(process.exitCode, 1);
  process.exitCode = previous;
});
