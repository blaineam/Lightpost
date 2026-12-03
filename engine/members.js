// Members-only pages, sections and files.
//
// A page or section the owner marks as "members only" (or a level, group or product) is never
// published. What is written down, saved to GitHub and built into the website is a stand-in
// (`memberlock`); the real words stay on this device and on the owner's own Lightpost server
// (edge/worker.js), which hands them out only to a signed-in member who may open them.
//
// Each locked piece becomes an "item": its id, who may open it, and its finished markup. Photos
// and files inside it become items of their own, with the same rule, and the markup points at them
// with a placeholder (`lpk-<id>-end`) that the visitor's browser swaps for the file once it has
// been fetched with the member's session.

import { accessNames, normalizeSite, postDay, postPages, usedMediaIds } from './model.js';
import { lockedPart, publicBody, sealBody, splitPaywall } from './paywall.js';
import { renderMain, renderPostRest } from './render.js';
import { plainMarkdown, trimTo } from './seo.js';

export const LOCK_TYPE = 'memberlock';
const MEDIA = '@media';

/** The rule a page or section carries, or null for everyone. */
export function ruleOf(thing) {
  const mode = thing?.access;
  if (!mode) return null;
  return { mode, name: mode === 'members' ? '' : accessNames(thing.accessName) };
}

const isStub = (section) => section.type === LOCK_TYPE;
const ruleLabel = (rule) => (rule.mode === 'members' ? 'Members only' : `${rule.mode}: ${rule.name}`);
/** A rule that names nobody (a level with no name) would lock content away from everyone: it is reported, not applied. */
export const ruleProblem = (rule) => Boolean(rule && rule.mode !== 'members' && !rule.name);

export const lockId = (kind, id) => `${kind === 'page' ? 'p' : 's'}-${id}`;

const DAY = 86_400_000;

/**
 * Who may read all of one post, and when. Its own setting wins; then the News section's; then, only when a
 * day is given (the editor, never the build), the section's rule for older posts. Posts that say when they open
 * need at least a signed-in member.
 */
export function postRule(section, item, today = '') {
  if (item.access === 'free') return null;
  let rule = item.access ? { mode: item.access, name: item.access === 'members' ? '' : accessNames(item.accessName) } : ruleOf(section);
  const days = Math.floor(Number(section.archiveDays));
  const day = postDay(item.date);
  if (!rule && today && days > 0 && day && (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY > days) rule = { mode: 'members', name: '' };
  const release = postDay(item.release);
  const drip = Math.min(3650, Math.max(0, Math.floor(Number(item.drip)) || 0));
  if (!rule && (release || drip)) rule = { mode: 'members', name: '' };
  return rule && { ...rule, ...(release && { from: Date.parse(`${release}T00:00:00Z`) }), ...(drip && { drip }) };
}

/** The unique name a locked post is kept under. */
export const postId = (slug) => `o-${slug.slice(0, 70)}`;

/** Everything that is locked and still holds its real content. */
export function lockedPieces(site, { today = '' } = {}) {
  const out = [];
  for (const page of site.pages) {
    const pageRule = ruleOf(page);
    if (pageRule) {
      if (!(page.sections.length === 1 && isStub(page.sections[0]))) out.push({ kind: 'page', id: lockId('page', page.id), page, title: page.title, rule: pageRule, sections: page.sections });
      continue;
    }
    for (const section of page.sections) {
      // On a News section the setting is the default for its posts: the list and the teasers stay public.
      if (section.type === 'posts') continue;
      const rule = ruleOf(section);
      if (rule && !isStub(section)) out.push({ kind: 'section', id: lockId('section', section.id), page, title: section.heading || page.title, rule, sections: [section] });
    }
  }
  for (const entry of postPages(site, { drafts: true })) {
    const { item, section, page, slug } = entry;
    const rule = page.access ? null : postRule(section, item, today);
    const split = splitPaywall(item.body);
    if (rule && !split.sealed && (split.marked || item.body.trim())) out.push({ kind: 'post', id: postId(slug), page, section, item, slug, title: item.title, rule, sections: [] });
  }
  return out;
}

/** The first page or section that would be published readable although it is marked locked. */
export const exposedMember = (site) => lockedPieces(site)[0]?.title ?? null;

// A small stable hash for naming files: 48 bits as 12 hex digits.
function nameOf(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return ((b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')).slice(-12);
}

/** The part of a post that is for subscribers, with what a feed needs to list it. */
function renderPost(site, piece, base) {
  const { item } = piece;
  const { h, html } = renderPostRest(site, piece.page, lockedPart(item.body), { asset: (path) => path, page: (target) => `${base}${target.slug ? `${target.slug}/` : ''}`, product: (slug) => `${base}product/${slug}/`, post: (slug) => `${base}post/${slug}/` });
  const summary = item.summary.trim() || trimTo(plainMarkdown(publicBody(item.body)), 300);
  return {
    item: {
      id: piece.id, kind: 'post', title: piece.title.slice(0, 150), rule: piece.rule, html, source: JSON.stringify({ post: piece.slug }),
      meta: { url: `${base}post/${piece.slug}/`, date: postDay(item.date), summary: summary.slice(0, 600), author: item.author.trim().slice(0, 100) },
    },
    files: [], frames: [...h.frames].filter((x) => x.startsWith('https://')), forms: [...h.formHosts].filter((x) => x.startsWith('https://')),
  };
}

/**
 * Render one locked piece to its items. `base` is where the site lives (`/`, or `/repo/` on a project page).
 * @returns {{item: object, files: {id: string, path: string, type: string, title: string, rule: object}[], frames: string[], forms: string[]}}
 */
export function renderPiece(site, piece, base = '/') {
  if (piece.kind === 'post') return renderPost(site, piece, base);
  const files = new Map();
  const asset = (path) => {
    const id = `a${nameOf(`${path}|${piece.rule.mode}|${piece.rule.name}`)}`;
    const entry = Object.values(site.media).find((m) => m.files.some((f) => f.path === path));
    const file = entry?.files.find((f) => f.path === path);
    files.set(id, { id, path, type: file?.type || 'application/octet-stream', title: entry?.name || path.split('/').pop(), rule: piece.rule });
    return `lpk-${id}-end`;
  };
  const ctx = { asset, page: (target) => `${base}${target.slug ? `${target.slug}/` : ''}`, product: (slug) => `${base}product/${slug}/` };
  const { h, main: whole } = renderMain(site, { ...piece.page, sections: piece.sections }, ctx);
  // A section sits inside whatever page shows it, which has its own heading.
  const main = piece.kind === 'section' ? whole.replace(/^<h1 class="sr-only">[^<]*<\/h1>\n/, '') : whole;
  const item = {
    id: piece.id, kind: piece.kind, title: piece.title.slice(0, 150), rule: piece.rule, html: main,
    // What the editor needs to put the words back on another device.
    source: JSON.stringify(piece.kind === 'page' ? { sections: piece.sections } : { section: piece.sections[0], page: piece.page.id }),
  };
  return { item, files: [...files.values()], frames: [...h.frames].filter((x) => x.startsWith('https://')), forms: [...h.formHosts].filter((x) => x.startsWith('https://')) };
}

/**
 * The form of the site that may be written down: every locked page or section is replaced by a
 * stand-in, and what it held is returned as `vault`, to be kept on this device and on the owner's server.
 */
export function sealMembers(input, base = '/', today = '') {
  const site = normalizeSite(input);
  const out = structuredClone(site);
  const vault = {};
  const everything = usedMediaIds(out);
  for (const piece of lockedPieces(out, { today })) {
    if (ruleProblem(piece.rule)) continue;
    if (piece.kind === 'post') {
      // The words after the break are taken out; the break stays and says who the rest is for.
      vault[piece.id] = { kind: 'post', body: piece.item.body };
      piece.item.body = sealBody(piece.item.body, piece.rule);
      continue;
    }
    const { frames, forms } = renderPiece(out, piece, base);
    const stub = (section) => ({ ...section, type: LOCK_TYPE, label: ruleLabel(piece.rule), scope: piece.kind, frames: frames.join('\n'), forms: forms.join('\n') });
    const page = out.pages.find((p) => p.id === piece.page.id);
    vault[piece.id] = piece.kind === 'page' ? { kind: 'page', sections: structuredClone(piece.sections) } : { kind: 'section', section: structuredClone(piece.sections[0]) };
    if (piece.kind === 'page') {
      // The title and description of a locked page are not published either.
      page.seoTitle = '';
      page.description = '';
      page.sections = [stub({ id: `lock-${page.id}`, tone: 'plain', access: page.access, accessName: page.accessName })];
    } else {
      const at = page.sections.findIndex((s) => s.id === piece.sections[0].id);
      const original = page.sections[at];
      page.sections[at] = stub({ id: original.id, tone: original.tone, anchor: original.anchor, access: original.access, accessName: original.accessName });
    }
  }
  // A photo or file that only locked content uses is not listed in the published site either; its entry goes with the words.
  const open = usedMediaIds(out);
  const media = Object.fromEntries([...everything].filter((id) => !open.has(id)).map((id) => [id, structuredClone(out.media[id])]));
  for (const id of Object.keys(media)) delete out.media[id];
  if (Object.keys(media).length) vault[MEDIA] = media;
  return { site: out, vault };
}

/** Keep what was held before and add what has just been sealed (the list of photos and files is added to, not replaced). */
export const mergeVault = (before, fresh) => ({ ...before, ...fresh, ...(before[MEDIA] || fresh[MEDIA] ? { [MEDIA]: { ...before[MEDIA], ...fresh[MEDIA] } } : {}) });

/** The reverse: put the real words back where their stand-ins are, when this device or the server has them. */
export function openMembers(input, vault) {
  const site = normalizeSite(input);
  const media = normalizeSite({ media: vault[MEDIA] ?? {} }).media;
  for (const [id, entry] of Object.entries(media)) if (!site.media[id]) site.media[id] = entry;
  for (const page of site.pages) {
    const whole = vault[lockId('page', page.id)];
    if (whole && page.access && page.sections.length === 1 && isStub(page.sections[0])) {
      page.sections = normalizeSite({ pages: [{ sections: whole.sections }] }).pages[0].sections;
      continue;
    }
    page.sections = page.sections.map((s) => {
      const held = isStub(s) && vault[lockId('section', s.id)];
      return held && held.kind === 'section' ? normalizeSite({ pages: [{ sections: [held.section] }] }).pages[0].sections[0] : s;
    });
  }
  for (const entry of postPages(site, { drafts: true })) {
    const held = vault[postId(entry.slug)];
    if (held?.kind === 'post' && splitPaywall(entry.item.body).sealed) entry.item.body = String(held.body);
  }
  return site;
}

/** Stand-ins that are still waiting for their words, for the editor to say so. */
export function missingMembers(site, vault) {
  const out = [];
  for (const page of site.pages) {
    if (page.access && page.sections.length === 1 && isStub(page.sections[0])) {
      if (!vault[lockId('page', page.id)]) out.push(page.title);
      continue;
    }
    for (const s of page.sections) if (isStub(s) && !vault[lockId('section', s.id)]) out.push(page.title);
  }
  for (const entry of postPages(site, { drafts: true })) if (splitPaywall(entry.item.body).sealed && !vault[postId(entry.slug)]) out.push(entry.item.title);
  return out;
}

/** Everything the owner's server needs to hold: the levels, and every locked piece with its files. */
export function memberContent(input, base = '/', today = '') {
  const site = normalizeSite(input);
  const items = [];
  const files = new Map();
  for (const piece of lockedPieces(site, { today })) {
    if (ruleProblem(piece.rule)) continue;
    const made = renderPiece(site, piece, base);
    items.push(made.item);
    for (const file of made.files) files.set(file.id, file);
  }
  return { items, files: [...files.values()], tiers: site.members.tiers };
}

/** What this device keeps for the pieces that are still in the site, and nothing for ones that are gone. */
export function pruneVault(site, vault) {
  const alive = new Set([
    ...site.pages.flatMap((page) => [...(page.access ? [lockId('page', page.id)] : []), ...page.sections.filter(isStub).map((s) => lockId('section', s.id))]),
    ...postPages(site, { drafts: true }).filter((e) => splitPaywall(e.item.body).sealed).map((e) => postId(e.slug)),
  ]);
  return Object.fromEntries(Object.entries(vault).filter(([id]) => id === MEDIA || alive.has(id)));
}
