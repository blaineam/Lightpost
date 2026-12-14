// Backs up every hosted site, encrypted before it leaves this machine.
//
// It asks the platform for each site's rows (with the platform key), writes them to a local folder,
// then hands the folder to rclone, which sends it to the remote you chose. Make that remote an rclone
// `crypt` remote on top of IDrive e2 or Backblaze B2 (`rclone config`): file names and contents are
// then encrypted with a key only you hold, and the storage company sees nothing readable. Run it on
// your own computer or NAS, never on the Worker.
//
//   LIGHTPOST_PLATFORM=https://<the Hosted service's address> LIGHTPOST_PLATFORM_KEY=... \
//   LIGHTPOST_BACKUP_REMOTE=e2crypt:lightpost node scripts/hosted-backup.mjs

import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { isMain } from './build.mjs';

// The platform's site ids are lowercase letters, digits and dashes; anything else never becomes a path.
const SITE_ID = /^[a-z0-9][a-z0-9-]{2,39}$/;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Runs a program and says whether it finished well. */
export const runProgram = (command, args) => new Promise((resolve) => {
  const child = spawn(command, args, { stdio: 'inherit' });
  child.on('error', () => resolve(1));
  child.on('exit', (code) => resolve(code));
});

export async function backupAll({ platform, key, remote, dir, fetch = globalThis.fetch, now = Date.now(), run = runProgram, log = () => {} }) {
  if (!platform || !key || !remote) throw new Error('Set LIGHTPOST_PLATFORM, LIGHTPOST_PLATFORM_KEY and LIGHTPOST_BACKUP_REMOTE.');
  if (!/^[^:\s]+:/.test(remote)) throw new Error('The backup remote must be an rclone remote, like e2crypt:lightpost.');
  const get = async (path) => {
    const response = await fetch(new URL(path, platform), { headers: { authorization: `Bearer ${key}` } });
    if (!response.ok) throw new Error(`The platform answered ${response.status} for ${path}.`);
    return response.json();
  };
  const { sites } = await get('/platform/sites');
  const written = [];
  for (const id of sites) {
    if (typeof id !== 'string' || !SITE_ID.test(id)) throw new Error('The platform sent a site id that is not safe to use as a folder name.');
    const data = await get(`/platform/export/${id}`);
    await mkdir(join(dir, id), { recursive: true });
    await writeFile(join(dir, id, `${day(now)}.json`), JSON.stringify(data));
    written.push(id);
    log(`Exported ${id}.`);
  }
  // `copy`, never `sync`: an old backup is not deleted because a site is gone today.
  const code = await run('rclone', ['copy', dir, remote, '--immutable']);
  if (code !== 0) throw new Error('rclone did not finish. Nothing was removed from your backups.');
  return written;
}

export async function main(env = process.env, options = {}) {
  const written = await backupAll({ platform: env.LIGHTPOST_PLATFORM, key: env.LIGHTPOST_PLATFORM_KEY, remote: env.LIGHTPOST_BACKUP_REMOTE, dir: env.LIGHTPOST_BACKUP_DIR ?? join(process.cwd(), 'hosted-backup'), log: console.log, ...options });
  console.log(`Backed up ${written.length} site(s).`);
}

export function fail(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) main().catch(fail);
