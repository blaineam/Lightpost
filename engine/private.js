// Password-protected pages. The editor seals a page before it is ever saved or
// published: its content exists on disk and on the web only as ciphertext.

import { unlocker } from './lock.js';
import { cleanMedia, normalizeSite, usedMediaIds } from './model.js';
import { renderMain } from './render.js';

export const MIN_PASSWORD = 10;

const context = (page) => {
  const prefix = page.slug ? '../' : '';
  return {
    asset: (path) => prefix + path,
    page: (target) => (target.slug ? `${prefix}${target.slug}/` : prefix || './'),
    product: (slug) => `${prefix}product/${slug}/`,
  };
};

const hex = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');

/** Media ids used by these pages, plus (optionally) by the rest of the site. */
const idsOn = (site, pages) => usedMediaIds({ ...site, meta: {}, brand: {}, header: {}, footer: {}, actionBar: {}, banner: {}, pages });

/**
 * Media only this page shows. Anything the public parts of the site also use,
 * such as a logo, is public already and stays as it is. Locked downloads have
 * their own encryption.
 */
export function privateMedia(site, page) {
  if (!site.media) return [];
  const here = idsOn(site, [{ ...page, private: false, protected: null }]);
  const open = usedMediaIds({ ...site, pages: site.pages.filter((p) => p.id !== page.id && !p.private) });
  return [...here].filter((id) => !open.has(id) && site.media[id].kind !== 'locked');
}

/**
 * The ciphertext record for one page.
 * @param {{read?: (path: string) => Promise<Uint8Array|null>, write?: (path: string, bytes: Uint8Array) => Promise<void>}} [io]
 *   needed when the page has photos or files of its own, which are encrypted too
 */
export async function sealPage(site, page, password, io = {}) {
  if (String(password).length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters. A short phrase of unrelated words works well.`);
  const salt = unlocker.createSalt();
  const key = await unlocker.passwordKey(password, salt);
  const plain = { ...page, private: false, protected: null };
  const secret = privateMedia(site, page);
  const files = [];
  for (const id of secret) {
    for (const file of site.media[id].files) {
      const bytes = await io.read?.(file.path);
      // Without the file it cannot be encrypted, and it must not go out readable.
      if (!bytes) throw new Error(`A photo or file on “${page.title}” is missing on this device, so the page cannot be locked safely. Add it again.`);
      const n = files.length;
      const sealed = await unlocker.sealBytes(bytes, key, `asset:${page.id}:${n}`);
      const path = `media/locked-${await hex(sealed)}.lock`;
      await io.write(path, sealed);
      files.push({ n, from: file.path, file: path, type: file.type || 'application/octet-stream' });
    }
  }
  // The page's markup points at placeholders until the visitor's browser has
  // decrypted each file.
  const placeholder = new Map(files.map((f) => [f.from, `plk-asset-${f.n}-end`]));
  const ordinary = context(page);
  const { h, main } = renderMain(site, plain, { ...ordinary, asset: (path) => placeholder.get(path) ?? ordinary.asset(path) });
  const assets = files.map((f) => ({ n: f.n, token: placeholder.get(f.from), url: ordinary.asset(f.file), type: f.type }));
  const vault = { media: Object.fromEntries(secret.map((id) => [id, site.media[id]])), files };
  return {
    salt,
    data: await unlocker.sealText(JSON.stringify(page.sections), key, `sections:${page.id}`),
    html: await unlocker.sealText(JSON.stringify({ main, assets }), key, `page:${page.id}`),
    // Names, descriptions and where each file belongs are secret too.
    vault: await unlocker.sealText(JSON.stringify(vault), key, `vault:${page.id}`),
    assets: files.map((f) => f.file),
    media: [...idsOn(site, [plain])].filter((id) => !secret.includes(id)),
    frames: [...h.frames].filter((x) => x.startsWith('https://')),
    forms: [...h.formHosts],
  };
}

/** The sections of a sealed page, given its password. */
export async function openPage(page, password) {
  const key = await unlocker.passwordKey(password, page.protected.salt);
  const sections = JSON.parse(await unlocker.openText(page.protected.data, key, `sections:${page.id}`));
  return normalizeSite({ pages: [{ sections }] }).pages[0].sections;
}

/**
 * Give a locked page its photos and files back for editing: decrypts each one
 * to its original name and returns their library entries.
 */
export async function openMedia(page, password, { read, write }) {
  if (!page.protected.vault) return {};
  const key = await unlocker.passwordKey(password, page.protected.salt);
  const vault = JSON.parse(await unlocker.openText(page.protected.vault, key, `vault:${page.id}`));
  for (const f of vault.files) {
    const sealed = await read(f.file);
    if (!sealed) throw new Error(`A locked file on “${page.title}” is missing on this device.`);
    await write(f.from, await unlocker.openBytes(sealed, key, `asset:${page.id}:${f.n}`));
  }
  return cleanMedia(vault.media);
}

/**
 * The form of the document that may be written down. Every private page the
 * editor holds open is sealed with its password; one that has no password
 * available stops the whole operation, so plain text can never slip out.
 * @param {Map<string, string>} passwords page id -> password
 */
export async function sealSite(site, passwords, cache = new Map(), io = {}) {
  const out = structuredClone(site);
  const secrets = new Set();
  for (const page of out.pages) {
    if (!page.private) continue;
    // These would be saved readably, so a private page does without them.
    page.seoTitle = '';
    page.description = '';
    if (page.protected) {
      if (page.sections.length) throw new Error(`“${page.title}” is locked but has new, unencrypted sections. Unlock it to edit, then save again.`);
      continue;
    }
    const password = passwords.get(page.id);
    if (!password) throw new Error(`“${page.title}” is private but has no password yet. Set one before saving.`);
    // Sealing is deliberately slow, so reuse the result while nothing changed.
    const fingerprint = JSON.stringify([password, page.sections, page.slug, out.pages.map((p) => [p.id, p.slug]), out.media, out.commerce]);
    let hit = cache.get(page.id);
    if (hit?.fingerprint !== fingerprint) {
      const secret = privateMedia(out, page);
      hit = { fingerprint, secret, record: await sealPage(out, page, password, io) };
      cache.set(page.id, hit);
    }
    for (const id of hit.secret) secrets.add(id);
    page.protected = hit.record;
    page.sections = [];
  }
  // Drop the readable entries, so the originals are neither listed nor published.
  if (secrets.size) {
    const open = usedMediaIds(out);
    for (const id of secrets) if (!open.has(id)) delete out.media[id];
  }
  return out;
}
