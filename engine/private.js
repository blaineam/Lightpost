// Password-protected pages. The editor seals a page before it is ever saved or
// published: its content exists on disk and on the web only as ciphertext.

import { unlocker } from './lock.js';
import { normalizeSite, usedMediaIds } from './model.js';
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

/** The ciphertext record for one page. */
export async function sealPage(site, page, password) {
  if (String(password).length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters. A short phrase of unrelated words works well.`);
  const salt = unlocker.createSalt();
  const key = await unlocker.passwordKey(password, salt);
  const plain = { ...page, private: false, protected: null };
  const { h, main } = renderMain(site, plain, context(page));
  const media = [...usedMediaIds({ ...site, meta: {}, brand: {}, pages: [plain] })];
  return {
    salt,
    data: await unlocker.sealText(JSON.stringify(page.sections), key, `sections:${page.id}`),
    html: await unlocker.sealText(main, key, `page:${page.id}`),
    media,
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
 * The form of the document that may be written down. Every private page the
 * editor holds open is sealed with its password; one that has no password
 * available stops the whole operation, so plain text can never slip out.
 * @param {Map<string, string>} passwords page id -> password
 */
export async function sealSite(site, passwords, cache = new Map()) {
  const out = structuredClone(site);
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
      hit = { fingerprint, record: await sealPage(out, page, password) };
      cache.set(page.id, hit);
    }
    page.protected = hit.record;
    page.sections = [];
  }
  return out;
}
