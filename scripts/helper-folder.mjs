// Working from a folder on this computer: build it to look at, and publish it to
// the owner's own GitHub repository. Nothing here is kept by the Helper.
//
// Nothing in this file touches the disk itself. It is given `files`, a small reader
// for the folder, so the same code runs in the app (where Rust reads the disk) and
// in tests (where a map stands in for it):
//   files.path(input)        the folder as an absolute path (a leading ~ is the home folder)
//   files.text(dir, path)    a file's text, or throws when it is not there
//   files.bytes(dir, path)   a file's bytes, or throws when it is not there

import { checkSite } from '../engine/health.js';
import { mediaPaths, normalizeSite, usedMediaIds } from '../engine/model.js';
import { findSecrets } from '../engine/secrets.js';
import { SetupError } from './helper-setup.mjs';

/** The site in a folder that holds content/site.json, cleaned, with a way to read its pictures. */
export async function readFolder(input, files) {
  if (!String(input ?? '').trim()) throw new SetupError('Type the folder your website is in.', 'folder');
  const dir = await files.path(input);
  let raw;
  try {
    raw = JSON.parse(await files.text(dir, 'content/site.json'));
  } catch {
    throw new SetupError('That folder has no content/site.json. Choose the folder that contains your content folder.', 'folder');
  }
  const secrets = findSecrets(raw);
  if (secrets.length) throw new SetupError('Your content looks like it holds a secret key. Remove it and revoke that key. Nothing was published.', 'secret');
  const site = normalizeSite(raw);
  const read = async (path) => {
    try {
      return new Uint8Array(await files.bytes(dir, `content/${path}`));
    } catch {
      return null;
    }
  };
  return { dir, raw, site, read };
}

/** Everything wrong with the folder's site, as plain messages. */
export const problemsIn = (site) => checkSite(site).filter((x) => x.level !== 'tip').map((x) => ({ level: x.level, message: x.message }));

/** Save the folder's site and pictures to the repository as one commit. GitHub then builds it. */
export async function publishFolder({ github, folder, files, confirm = false, report = () => {} }) {
  if (confirm !== true) throw new SetupError('Tick the box to confirm this folder should replace what is online.', 'confirm');
  const { site, read } = await readFolder(folder, files);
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
