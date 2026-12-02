// Working from a folder on this computer: build it to look at, and publish it to
// the owner's own GitHub repository. Nothing here is kept by the Helper.

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { checkSite } from '../engine/health.js';
import { mediaPaths, normalizeSite, usedMediaIds } from '../engine/model.js';
import { findSecrets } from '../engine/secrets.js';
import { SetupError } from './helper-setup.mjs';

/** The folder as an absolute path (a leading ~ means the home folder). */
export const folderPath = (input) => resolve(String(input ?? '').trim().replace(/^~(?=$|[\\/])/, homedir()));

/** The site in a folder that holds content/site.json, cleaned, with a way to read its pictures. */
export async function readFolder(input) {
  if (!String(input ?? '').trim()) throw new SetupError('Type the folder your website is in.', 'folder');
  const dir = folderPath(input);
  let raw;
  try {
    raw = JSON.parse(await readFile(join(dir, 'content/site.json'), 'utf8'));
  } catch {
    throw new SetupError('That folder has no content/site.json. Choose the folder that contains your content folder.', 'folder');
  }
  const secrets = findSecrets(raw);
  if (secrets.length) throw new SetupError('Your content looks like it holds a secret key. Remove it and revoke that key. Nothing was published.', 'secret');
  const site = normalizeSite(raw);
  const read = async (path) => {
    try {
      return new Uint8Array(await readFile(join(dir, 'content', path)));
    } catch {
      return null;
    }
  };
  return { dir, site, read };
}

/** Everything wrong with the folder's site, as plain messages. */
export const problemsIn = (site) => checkSite(site).filter((x) => x.level !== 'tip').map((x) => ({ level: x.level, message: x.message }));

/** Save the folder's site and pictures to the repository as one commit. GitHub then builds it. */
export async function publishFolder({ github, folder, confirm = false, report = () => {} }) {
  if (confirm !== true) throw new SetupError('Tick the box to confirm this folder should replace what is online.', 'confirm');
  const { site, read } = await readFolder(folder);
  const errors = problemsIn(site).filter((x) => x.level === 'error');
  if (errors.length) throw new SetupError(`Fix this first: ${errors[0].message}`, 'check');
  report('Checking your GitHub repository…');
  await github.connect();
  const result = await github.publish({
    site,
    paths: mediaPaths(site, usedMediaIds(site)),
    read,
    message: 'Update website from the Helper',
    onProgress: report,
  });
  return { unchanged: result.unchanged, commit: result.commit };
}
