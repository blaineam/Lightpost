// Translated copies of a site. The owner's words stay as written; each added
// language holds only the texts that differ, keyed by where they live:
//   "<section id>.heading", "<section id>.items.0.title",
//   "page.<page id>.title", "site.footer.text"
// Anything without a translation falls back to the original.

import { postPages, productPages, usedMediaIds } from './model.js';
import { SECTIONS, STYLE_FIELDS } from './schema.js';

const TEXT = new Set(['text', 'textarea', 'markdown']);
// Contact details, prices, codes and answers a section reads by their English
// word are not translated.
const NEVER = new Set(['email', 'phone', 'price', 'url', 'code', 'mapPosition', 'anchor', 'values', 'servings', 'prepTime', 'cookTime', 'totalTime']);
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** The texts a section holds, in the order a person reads them. */
function sectionTexts(section, add) {
  const def = SECTIONS[section.type];
  if (!def) return;
  const walk = (fields, data, path) => {
    for (const f of fields) {
      if (NEVER.has(f.key)) continue;
      if (TEXT.has(f.type)) add(`${section.id}.${path}${f.key}`, f.label, data?.[f.key]);
      else if (f.type === 'list' && Array.isArray(data?.[f.key])) {
        data[f.key].forEach((item, i) => walk(f.fields ?? [], item, `${path}${f.key}.${i}.`));
      }
    }
  };
  walk([...STYLE_FIELDS, ...def.fields], section, '');
}

/**
 * Every text in the site that can be translated.
 * @returns {{key: string, group: string, label: string, value: string, multiline: boolean}[]}
 */
export function translatableStrings(site) {
  const out = [];
  const add = (group) => (key, label, value, multiline = false) => {
    if (typeof value === 'string' && value.trim()) out.push({ key, group, label, value, multiline: multiline || value.includes('\n') || value.length > 90 });
  };
  const top = add('Whole site');
  top('site.header.ctaLabel', 'Header button', site.header.ctaLabel);
  site.menu.items.forEach((x, i) => {
    top(`site.menu.items.${i}.label`, 'Menu entry', x.label);
    top(`site.menu.items.${i}.featureTitle`, 'Menu featured heading', x.featureTitle);
    top(`site.menu.items.${i}.featureText`, 'Menu featured words', x.featureText, true);
    top(`site.menu.items.${i}.featureLabel`, 'Menu featured button', x.featureLabel);
    x.groups.forEach((g, n) => {
      top(`site.menu.items.${i}.groups.${n}.title`, 'Menu column heading', g.title);
      g.links.forEach((l, k) => {
        top(`site.menu.items.${i}.groups.${n}.links.${k}.label`, 'Menu link', l.label);
        top(`site.menu.items.${i}.groups.${n}.links.${k}.description`, 'Menu link description', l.description);
      });
    });
  });
  top('site.banner.text', 'Welcome banner', site.banner.text);
  top('site.actionBar.text', 'Bottom bar text', site.actionBar.text);
  top('site.actionBar.label', 'Bottom bar button', site.actionBar.label);
  top('site.footer.text', 'Footer line', site.footer.text);
  site.footer.links.forEach((link, i) => top(`site.footer.links.${i}.label`, 'Footer link', link.label));
  for (const page of site.pages) {
    if (page.protected) continue;
    const here = add(page.title || 'Page');
    here(`page.${page.id}.title`, 'Page title', page.title);
    here(`page.${page.id}.seoTitle`, 'Search result title', page.seoTitle);
    here(`page.${page.id}.description`, 'Search result description', page.description, true);
    for (const section of page.sections) {
      const def = SECTIONS[section.type];
      const put = add(page.title || 'Page');
      sectionTexts(section, (key, label, value) => put(key, `${def.label}: ${label}`, value));
    }
  }
  // What a picture shows, for people who cannot see it. Pictures only a locked page uses stay with it.
  const pictures = add('Pictures');
  const used = usedMediaIds(site);
  for (const [id, m] of Object.entries(site.media ?? {})) {
    if (!used.has(id) || m.decorative || !m.alt?.trim()) continue;
    pictures(`media.${id}.alt`, 'Picture description', m.alt);
    out.at(-1).where = m.name || id;
  }
  return out;
}

const safeSteps = (steps) => steps.every((s) => s && !UNSAFE.has(s));

/** Set a text that already exists at the end of a path. Nothing is ever created. */
function setText(root, steps, value) {
  if (!safeSteps(steps)) return;
  let at = root;
  for (const step of steps.slice(0, -1)) {
    if (at === null || typeof at !== 'object' || !Object.hasOwn(at, step)) return;
    at = at[step];
  }
  const last = steps.at(-1);
  if (at !== null && typeof at === 'object' && Object.hasOwn(at, last) && typeof at[last] === 'string') at[last] = value;
}

/** The site as visitors of one language see it. Missing translations stay in the original words. */
export function localizeSite(site, code) {
  const copy = structuredClone(site);
  copy.meta.language = code;
  // Each product keeps the address its original name gave it.
  for (const { slug, section, index } of productPages(site)) copy.pages.flatMap((p) => p.sections).find((x) => x.id === section.id).items[index].slug = slug;
  // Each post too, whether or not it is published yet.
  for (const { slug, section, index } of postPages(site, { drafts: true })) copy.pages.flatMap((p) => p.sections).find((x) => x.id === section.id).items[index].slug = slug;
  const sections = new Map(copy.pages.flatMap((page) => page.sections.map((s) => [s.id, s])));
  const pages = new Map(copy.pages.map((p) => [p.id, p]));
  // Only texts that can be translated are replaced, whatever a file says.
  const allowed = new Set(translatableStrings(site).map((x) => x.key));
  for (const [key, value] of Object.entries(site.translations?.[code] ?? {})) {
    if (typeof value !== 'string' || !value.trim() || !allowed.has(key)) continue;
    const steps = key.split('.');
    if (steps[0] === 'site') setText(copy, steps.slice(1), value);
    else if (steps[0] === 'media') {
      if (copy.media[steps[1]]) setText(copy.media[steps[1]], steps.slice(2), value);
    }
    else if (steps[0] === 'page') {
      if (pages.has(steps[1])) setText(pages.get(steps[1]), steps.slice(2), value);
    } else if (sections.has(steps[0])) setText(sections.get(steps[0]), steps.slice(1), value);
  }
  return copy;
}

/** How much of the site one language covers. */
export function translationStatus(site, code) {
  const strings = translatableStrings(site);
  const done = strings.filter((x) => (site.translations?.[code]?.[x.key] ?? '').trim()).length;
  return { done, total: strings.length };
}

const LINE = /^(\s*(?:[-*+]|\d+[.)]|#{1,6}|>)\s+)?([\s\S]*)$/;

/**
 * A text split into lines for a machine translator, keeping list and heading
 * marks out of its way. Returns null for text with links in it: their
 * addresses would not survive, so those are left to a person.
 */
export function draftLines(text) {
  if (/\]\(|<[a-z/]/i.test(text)) return null;
  return String(text).split('\n').map((line) => {
    const [, prefix = '', rest] = LINE.exec(line);
    // Emphasis marks would be translated as if they were words.
    return { prefix, text: rest.replace(/\*+/g, '').trim() };
  });
}

/** Put a translated draft back together, with the marks each line began with. */
export const joinDraft = (lines, translated) => lines.map((line, i) => (line.text ? `${line.prefix}${translated[i]}` : line.prefix.trimEnd())).join('\n');

/**
 * Add machine drafts to a site's translations, marked as drafts.
 * @param {object} site normalised site
 * @param {string} code language
 * @param {Record<string, string>} drafted key to translated text
 */
export function addDrafts(site, code, drafted) {
  const known = new Set(translatableStrings(site).map((x) => x.key));
  const ours = (site.translations[code] ??= {});
  const marked = new Set(site.drafts?.[code] ?? []);
  let added = 0;
  for (const [key, value] of Object.entries(drafted)) {
    if (!known.has(key) || typeof value !== 'string' || !value.trim() || (ours[key] ?? '').trim()) continue;
    ours[key] = value;
    marked.add(key);
    added += 1;
  }
  site.drafts = { ...site.drafts, [code]: [...marked] };
  return added;
}
