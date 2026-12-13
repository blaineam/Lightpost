// Makes the platform key and the hash the Worker stores. Run it on your own computer, keep the key
// (the backup job and your platform calls use it) and give the Worker only the hash (PLATFORM_KEY_HASH).
//
//   node scripts/platform-key.mjs

import { createHash, randomBytes } from 'node:crypto';
import { isMain } from './build.mjs';

export function makePlatformKey(bytes = randomBytes(32)) {
  const key = `pk_${Buffer.from(bytes).toString('base64url')}`;
  return { key, hash: createHash('sha256').update(key).digest('hex') };
}

export function main(log = console.log) {
  const { key, hash } = makePlatformKey();
  log(`LIGHTPOST_PLATFORM_KEY=${key}`);
  log(`PLATFORM_KEY_HASH=${hash}`);
  log('Keep the key private. Give the Worker only the hash: wrangler secret put PLATFORM_KEY_HASH');
}

if (isMain(import.meta.url)) main();
