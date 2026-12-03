// A backup of a whole site as one ZIP: the website and its pictures laid out
// exactly like the repository's content/ folder (so it is also a valid copy of
// the site), plus the saved drafts and the list of published versions.
//
// Reading is strict and happens in full before anything is replaced: a file
// with the wrong format, a damaged document or a secret key in it is refused.

import { findSecrets } from './secrets.js';
import { MEDIA_PATH, normalizeSite } from './model.js';

export const BACKUP_FORMAT = 'lightpost-backup';
export const BACKUP_VERSION = 1;
const MANIFEST = 'lightpost-backup.json';
const SITE_FILES = ['content/site.json', 'site.json'];
const DRAFT_FILE = /^drafts\/([\w-]{1,60})\.json$/;

const decoder = new TextDecoder();
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * @param {object} input
 * @param {object} input.site the document, already sealed for publishing
 * @param {Map<string, Uint8Array>} input.media picture files by path
 * @param {object[]} [input.drafts] {id, name, updated, site}
 * @param {object[]} [input.revisions] {sha, date, message}
 * @returns {Map<string, string|Uint8Array>} the files to zip
 */
export function backupFiles({ site, media, drafts = [], revisions = [], now = new Date() }) {
  const files = new Map([['content/site.json', json(site)]]);
  for (const [path, bytes] of media) files.set(`content/${path}`, bytes);
  for (const draft of drafts) files.set(`drafts/${draft.id}.json`, json(draft));
  files.set(MANIFEST, json({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created: now.toISOString(),
    name: site.meta?.name ?? '',
    pages: site.pages?.length ?? 0,
    drafts: drafts.length,
    revisions,
  }));
  return files;
}

function parse(bytes, failure) {
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch (error) {
    throw new Error(failure(error.message));
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Check a backup completely and return what it holds. Throws a plain-words
 * error, and has changed nothing, if anything is wrong.
 * @param {Map<string, Uint8Array>} files the unpacked ZIP
 */
export function readBackup(files) {
  const documentName = SITE_FILES.find((name) => files.has(name));
  if (!documentName) throw new Error('That ZIP is not a Lightpost backup (it has no site.json).');
  const texts = [files.get(documentName)];

  let manifest = null;
  if (files.has(MANIFEST)) {
    manifest = parse(files.get(MANIFEST), (why) => `The backup’s information file could not be read: ${why}`);
    if (!isObject(manifest) || manifest.format !== BACKUP_FORMAT) throw new Error('That file is not a Lightpost backup: its format is not one we know.');
    if (!Number.isInteger(manifest.version) || manifest.version < 1 || manifest.version > BACKUP_VERSION) {
      throw new Error('That backup was made by a different version of Lightpost. Update the editor and try again.');
    }
    texts.push(files.get(MANIFEST));
  }

  const document = parse(files.get(documentName), (why) => `The backup could not be read: ${why}`);
  if (!isObject(document)) throw new Error('The backup could not be read: the website document is not in a form we know.');

  const drafts = [];
  for (const [name, bytes] of files) {
    const match = DRAFT_FILE.exec(name);
    if (!match) continue;
    const draft = parse(bytes, (why) => `The draft “${match[1]}” could not be read: ${why}`);
    if (!isObject(draft) || !isObject(draft.site)) throw new Error(`The draft “${match[1]}” in the backup is not in a form we know.`);
    texts.push(bytes);
    drafts.push({
      id: match[1],
      name: typeof draft.name === 'string' && draft.name.trim() ? draft.name.trim().slice(0, 120) : 'Untitled draft',
      updated: Number.isFinite(draft.updated) ? draft.updated : 0,
      site: draft.site,
    });
  }

  // Everything in a site is public once published, so never accept a key.
  const found = new Set(texts.flatMap((bytes) => findSecrets(decoder.decode(bytes))));
  if (found.size) throw new Error(`That backup contains something that looks like a secret (${[...found].join(', ')}), so it was not opened.`);

  const media = new Map();
  for (const [name, bytes] of files) {
    const path = name.replace(/^content\//, '');
    if (MEDIA_PATH.test(path)) media.set(path, bytes);
  }

  const revisions = (Array.isArray(manifest?.revisions) ? manifest.revisions : [])
    .filter((r) => isObject(r) && typeof r.sha === 'string' && typeof r.date === 'string')
    .slice(0, 100)
    .map((r) => ({ sha: r.sha.slice(0, 64), date: r.date.slice(0, 40), message: String(r.message ?? '').slice(0, 200) }));

  return {
    site: normalizeSite(document),
    media,
    // Drafts keep the form they were saved in; it is made safe when opened.
    drafts,
    revisions,
    created: typeof manifest?.created === 'string' ? manifest.created : '',
    complete: manifest !== null,
    ignored: [...files.keys()].filter((n) => !SITE_FILES.includes(n) && n !== MANIFEST && !DRAFT_FILE.test(n) && !MEDIA_PATH.test(n.replace(/^content\//, ''))).length,
  };
}
