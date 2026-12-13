// Makes the secrets only you should hold and puts them on the hosted Worker, without ever printing one.
//
//   node scripts/hosted-secrets.mjs --dry-run     # shows names and sizes only; writes and sends nothing
//   node scripts/hosted-secrets.mjs               # makes any missing key files (mode 0600), then `wrangler secret put` each
//
// Files go in ~/.licensing-live/ (override with LIGHTPOST_SECRETS_DIR):
//   lightpost-platform-key      the platform key (pk_...). Your backup job and platform calls use it. The Worker gets only its hash.
//   lightpost-crypt-password    the rclone crypt password. Use it for the rclone crypt remote that the backups write to
//                               (rclone wants it obscured: `rclone obscure "$(cat the-file)"`).
//   lightpost-crypt-key         the 160-character key derived from that password (CRYPT_KEY).
// A file that already exists is reused, never replaced: a new crypt password would make every stored file unreadable.
// Secrets sent: PLATFORM_KEY_HASH, CRYPT_KEY. The account is CLOUDFLARE_ACCOUNT_ID (or --account=...).

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './build.mjs';
import { deriveCryptKey } from './crypt-key.mjs';
import { makePlatformKey } from './platform-key.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const FILES = { platformKey: 'lightpost-platform-key', cryptPassword: 'lightpost-crypt-password', cryptKey: 'lightpost-crypt-key' };

/** Reads a key file, or makes it with `make()` (mode 0600, never overwriting). Returns { value, made }. */
export function ensureFile(dir, name, make, { dryRun = false, fs = { existsSync, readFileSync, writeFileSync, chmodSync, mkdirSync } } = {}) {
  const path = join(dir, name);
  if (fs.existsSync(path)) return { value: fs.readFileSync(path, 'utf8').trim(), made: false };
  const value = make();
  if (!dryRun) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path, `${value}\n`, { mode: 0o600, flag: 'wx' });
    fs.chmodSync(path, 0o600);
  }
  return { value, made: true };
}

/** What to do: the files, the values to send, and a printable plan (names and byte lengths only). */
export function plan(dir, options = {}) {
  const platform = ensureFile(dir, FILES.platformKey, () => makePlatformKey().key, options);
  const password = ensureFile(dir, FILES.cryptPassword, () => randomBytes(32).toString('base64url'), options);
  const cryptKey = ensureFile(dir, FILES.cryptKey, () => deriveCryptKey(password.value), options);
  const hash = hashOf(platform.value);
  const secrets = [{ name: 'PLATFORM_KEY_HASH', value: hash }, { name: 'CRYPT_KEY', value: cryptKey.value }];
  const files = [[FILES.platformKey, platform], [FILES.cryptPassword, password], [FILES.cryptKey, cryptKey]]
    .map(([name, f]) => ({ name, bytes: Buffer.byteLength(f.value), action: f.made ? 'create' : 'reuse' }));
  return { files, secrets: secrets.map((s) => ({ name: s.name, bytes: Buffer.byteLength(s.value) })), values: secrets };
}

const hashOf = (key) => createHash('sha256').update(key).digest('hex');

/** `wrangler secret put NAME`, the value on stdin, so it is never in a command line or the output. */
export function putSecret(name, value, { account, config, run = spawnSync }) {
  const result = run('wrangler', ['secret', 'put', name, '-c', config, '--env='], { input: value, encoding: 'utf8', env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account } });
  if (result.status !== 0) throw new Error(`wrangler secret put ${name} failed (exit ${result.status}). ${String(result.stderr ?? '').slice(0, 300)}`);
}

export function main(argv = process.argv.slice(2), env = process.env, log = console.log, deps = {}) {
  const dryRun = argv.includes('--dry-run');
  const dir = env.LIGHTPOST_SECRETS_DIR || join(homedir(), '.licensing-live');
  const account = argv.find((a) => a.startsWith('--account='))?.slice(10) || env.CLOUDFLARE_ACCOUNT_ID;
  const config = resolve(here, '..', 'edge', 'wrangler.toml');
  if (!account) throw new Error('Set CLOUDFLARE_ACCOUNT_ID (or --account=...).');
  const { files, secrets, values } = plan(dir, { dryRun, fs: deps.fs });
  log(dryRun ? 'Dry run: nothing is written or sent.' : 'Key files:');
  for (const f of files) log(`  ${f.action === 'create' ? (dryRun ? 'would create' : 'created') : 'reusing'} ${join(dir, f.name)} (${f.bytes} bytes)`);
  for (const s of secrets) log(`  ${dryRun ? 'would set' : 'setting'} Worker secret ${s.name} (${s.bytes} bytes)`);
  if (dryRun) return;
  for (const s of values) putSecret(s.name, s.value, { account, config, run: deps.run });
  log('Done. Values were not printed.');
}

export function fail(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) try { main(); } catch (error) { fail(error); }
