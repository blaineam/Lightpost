// What changed between two versions of a site, in plain words. Pure: it reads
// two documents and returns a list, so the editor's publish preview, the
// revision timeline, the Helper and CI can all share it.
//
// Each change is { kind, area, text, args, pageId?, sectionId? }. `text` is an
// English sentence with {0}, {1} holes; `describe` fills them in (and
// translates the words that come from Lightpost, never the owner's own).

import { createTranslator } from './i18n.js';
import { uniqueSlug, usedMediaIds } from './model.js';
import { SECTIONS, STYLE_FIELDS } from './schema.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const BASE_LABELS = { type: 'Section type', tone: 'Colour', anchor: 'Link name', hidden: 'Shown or hidden' };

/** Site-wide settings, grouped by what the owner would call them. */
const GROUPS = [
  ['menu', 'menu', 'The menu changed.', ['menu']],
  ['header', 'design', 'The header changed.', ['header']],
  ['footer', 'design', 'The footer changed.', ['footer']],
  ['banner', 'design', 'The banner or action bar changed.', ['banner', 'actionBar']],
  ['brand', 'design', 'The logo, colours or fonts changed.', ['brand']],
  ['design', 'design', 'The design changed.', ['design', 'cheer']],
  ['meta', 'settings', 'The site’s name, description or address changed.', ['meta']],
  ['social', 'settings', 'The social links changed.', ['social']],
  ['languages', 'settings', 'The languages or translations changed.', ['languages', 'translations', 'languageAuto']],
  ['settings', 'settings', 'Publishing, analytics or shop settings changed.', ['publish', 'analytics', 'commerce']],
  ['custom', 'settings', 'The custom code changed.', ['custom']],
];

const pagesOf = (site) => (Array.isArray(site?.pages) ? site.pages : []);

/** Where the sections of a site are: id -> { section, page }. */
function sectionIndex(site) {
  const found = new Map();
  for (const page of pagesOf(site)) for (const section of page.sections ?? []) found.set(section.id, { section, page });
  return found;
}

/** A section's kind and, when it has one, its heading: “Welcome banner · Hello”. */
function nameOf(section) {
  const heading = [section.heading, section.title, section.headline, section.name].find((v) => typeof v === 'string' && v.trim());
  return { word: SECTIONS[section.type]?.label ?? 'Section', more: heading ? ` “${heading.trim().slice(0, 40)}”` : '' };
}

function labelsFor(type) {
  const labels = new Map(Object.entries(BASE_LABELS));
  for (const field of [...STYLE_FIELDS, ...(SECTIONS[type]?.fields ?? [])]) labels.set(field.key, field.label);
  return labels;
}

function changedFields(a, b) {
  const labels = labelsFor(b.type);
  const out = [];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === 'id' || same(a[key], b[key])) continue;
    const label = labels.get(key) ?? 'Settings';
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/** The order of ids that both lists share. */
const sharedOrder = (ids, other) => ids.filter((id) => other.includes(id));

/**
 * @param {object} before the older site (for instance what is online)
 * @param {object} after the newer site (for instance the draft)
 * @returns {{changes: object[], counts: object, empty: boolean}}
 */
export function diffSites(before, after) {
  const changes = [];
  const counts = { pagesAdded: 0, pagesRemoved: 0, sectionsAdded: 0, sectionsRemoved: 0, sectionsChanged: 0, picturesAdded: 0, picturesRemoved: 0, picturesChanged: 0, settings: 0 };
  const add = (change) => changes.push({ args: [], ...change });

  const oldPages = new Map(pagesOf(before).map((p) => [p.id, p]));
  const newPages = new Map(pagesOf(after).map((p) => [p.id, p]));
  const oldSections = sectionIndex(before);
  const newSections = sectionIndex(after);

  for (const [id, page] of newPages) {
    if (oldPages.has(id)) continue;
    counts.pagesAdded++;
    add({ kind: 'added', area: 'page', text: 'Added the page “{0}” with {1} section(s).', args: [page.title, String((page.sections ?? []).length)], pageId: id });
  }
  for (const [id, page] of oldPages) {
    if (newPages.has(id)) continue;
    counts.pagesRemoved++;
    add({ kind: 'removed', area: 'page', text: 'Removed the page “{0}” and its {1} section(s).', args: [page.title, String((page.sections ?? []).length)] });
  }

  for (const [id, page] of newPages) {
    const old = oldPages.get(id);
    if (!old) continue;
    if (old.title !== page.title) add({ kind: 'changed', area: 'page', text: 'Renamed the page “{0}” to “{1}”.', args: [old.title, page.title], pageId: id });
    if (old.slug !== page.slug) add({ kind: 'changed', area: 'page', text: 'The address of the page “{0}” changed.', args: [page.title], pageId: id });
    const { sections: a, title: ta, slug: sa, ...otherOld } = old;
    const { sections: b, title: tb, slug: sb, ...otherNew } = page;
    if (!same(otherOld, otherNew)) add({ kind: 'changed', area: 'page', text: 'The settings of the page “{0}” changed.', args: [page.title], pageId: id });
    const oldIds = (old.sections ?? []).map((s) => s.id);
    const newIds = (page.sections ?? []).map((s) => s.id);
    if (!same(sharedOrder(oldIds, newIds), sharedOrder(newIds, oldIds))) add({ kind: 'moved', area: 'section', text: 'Reordered the sections on “{0}”.', args: [page.title], pageId: id });
  }
  if (!same(sharedOrder([...oldPages.keys()], [...newPages.keys()]), sharedOrder([...newPages.keys()], [...oldPages.keys()]))) {
    add({ kind: 'moved', area: 'page', text: 'The order of the pages changed.' });
  }

  for (const [id, { section, page }] of newSections) {
    const old = oldSections.get(id);
    if (!old) {
      // The sections of a brand new page are counted with the page.
      if (oldPages.has(page.id)) {
        counts.sectionsAdded++;
        add({ kind: 'added', area: 'section', text: 'Added the {0} section to “{1}”.', args: [nameOf(section), page.title], pageId: page.id, sectionId: id });
      }
      continue;
    }
    if (old.page.id !== page.id) add({ kind: 'moved', area: 'section', text: 'Moved the {0} section from “{1}” to “{2}”.', args: [nameOf(section), old.page.title, page.title], pageId: page.id, sectionId: id });
    const fields = changedFields(old.section, section);
    if (fields.length) {
      counts.sectionsChanged++;
      add({ kind: 'changed', area: 'section', text: 'Changed the {0} section on “{1}”: {2}.', args: [nameOf(section), page.title, { words: fields }], pageId: page.id, sectionId: id });
    }
  }
  for (const [id, { section, page }] of oldSections) {
    if (newSections.has(id) || !newPages.has(page.id)) continue;
    counts.sectionsRemoved++;
    add({ kind: 'removed', area: 'section', text: 'Removed the {0} section from “{1}”.', args: [nameOf(section), page.title] });
  }

  const oldMedia = before?.media ?? {};
  const newMedia = after?.media ?? {};
  const keys = (m) => Object.keys(m);
  counts.picturesAdded = keys(newMedia).filter((k) => !(k in oldMedia)).length;
  counts.picturesRemoved = keys(oldMedia).filter((k) => !(k in newMedia)).length;
  counts.picturesChanged = keys(newMedia).filter((k) => k in oldMedia && !same(oldMedia[k], newMedia[k])).length;
  if (counts.picturesAdded) add({ kind: 'added', area: 'picture', text: 'Added {0} picture(s) or file(s).', args: [String(counts.picturesAdded)] });
  if (counts.picturesRemoved) add({ kind: 'removed', area: 'picture', text: 'Removed {0} picture(s) or file(s).', args: [String(counts.picturesRemoved)] });
  if (counts.picturesChanged) add({ kind: 'changed', area: 'picture', text: 'Changed the details of {0} picture(s) or file(s).', args: [String(counts.picturesChanged)] });

  for (const [, area, text, parts] of GROUPS) {
    if (parts.some((key) => !same(before?.[key], after?.[key]))) {
      counts.settings++;
      add({ kind: 'changed', area, text });
    }
  }

  return { changes, counts, empty: changes.length === 0 };
}

const plain = createTranslator({});

const fill = (tr, arg) => {
  if (typeof arg === 'string') return arg;
  if (arg.words) return arg.words.map((w) => tr(w)).join(', ');
  return tr(arg.word) + arg.more;
};

/** One change as a sentence, in the language `tr` speaks. */
export function describe(change, tr = plain) {
  return tr(change.text, ...change.args.map((arg) => fill(tr, arg)));
}

/** A one-line summary: “1 page added · 2 sections edited”. */
export function summarize(result, tr = plain) {
  const { counts } = result;
  const parts = [
    [counts.pagesAdded, '{0} page(s) added'],
    [counts.pagesRemoved, '{0} page(s) removed'],
    [counts.sectionsAdded, '{0} section(s) added'],
    [counts.sectionsRemoved, '{0} section(s) removed'],
    [counts.sectionsChanged, '{0} section(s) edited'],
    [counts.picturesAdded + counts.picturesRemoved + counts.picturesChanged, '{0} picture(s) changed'],
    [counts.settings, '{0} setting(s) changed'],
  ].filter(([n]) => n).map(([n, text]) => tr(text, String(n)));
  if (!parts.length) return result.changes.length ? tr('Moved things around') : tr('No changes');
  return parts.join(' · ');
}

/** A read-only outline of a site: its pages and the sections on each. */
export function outline(site) {
  return pagesOf(site).map((page) => ({
    id: page.id,
    title: page.title,
    sections: (page.sections ?? []).map((section) => ({ id: section.id, hidden: section.hidden === true, ...nameOf(section) })),
  }));
}

/**
 * Bring one page back from another version of the site. A page that is still
 * here is replaced where it stands; one that was removed is added at the end,
 * with an address nobody else uses. The page's pictures come along if the
 * current site no longer lists them. Nothing else changes.
 * @returns {{site: object, replaced: boolean, pictures: string[]}|null} null when that version has no such page.
 */
export function restorePage(site, from, pageId) {
  const page = from?.pages?.find((p) => p.id === pageId);
  if (!page) return null;
  const copy = structuredClone(page);
  const media = { ...site.media };
  const mini = { ...from, pages: [copy], media: from.media ?? {}, header: {}, footer: {}, actionBar: {}, banner: {}, menu: {}, meta: {}, brand: {}, links: [] };
  const pictures = [...usedMediaIds(mini)];
  for (const id of pictures) if (!media[id]) media[id] = structuredClone(from.media[id]);
  const at = site.pages.findIndex((p) => p.id === pageId);
  const pages = [...site.pages];
  if (at >= 0) pages[at] = copy;
  else {
    copy.slug = uniqueSlug(copy.title, pages.map((p) => p.slug));
    pages.push(copy);
  }
  return { site: { ...site, pages, media }, replaced: at >= 0, pictures };
}
