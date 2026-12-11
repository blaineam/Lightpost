// Turns your rclone crypt password into the 160-character key the hosted Worker uses (CRYPT_KEY).
// Run it on your own computer. The password stays here; the Worker never sees it.
//
//   LIGHTPOST_CRYPT_PASSWORD='the password you gave rclone' node scripts/crypt-key.mjs
//   (add LIGHTPOST_CRYPT_SALT='...' if your rclone remote also has a password2)

import { scryptSync } from 'node:crypto';
import { isMain } from './build.mjs';

// rclone's built-in salt, used when a crypt remote has no second password.
const DEFAULT_SALT = Buffer.from('A80DF43A8FBD0308A7CAB83E581F86B1', 'hex');

export function deriveCryptKey(password, salt = '') {
  if (!password) throw new Error('Set LIGHTPOST_CRYPT_PASSWORD to the (plain) password of your rclone crypt remote.');
  return scryptSync(password, salt ? Buffer.from(salt) : DEFAULT_SALT, 80, { N: 16384, r: 8, p: 1 }).toString('hex');
}

export function main(env = process.env, log = console.log) {
  log(deriveCryptKey(env.LIGHTPOST_CRYPT_PASSWORD, env.LIGHTPOST_CRYPT_SALT));
}

export function fail(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) try { main(); } catch (error) { fail(error); }
