// What visitors can search: the words of every public page, collected when the
// site is built. Nothing leaves the visitor's device.

import { postPages, postTags, productPages } from './model.js';
import { publicBody } from './paywall.js';
import { plainMarkdown } from './seo.js';
import { SECTIONS } from './schema.js';
import { plainText } from './safe.js';

const TEXT = new Set(['text', 'textarea', 'markdown']);

/** All the readable words in one section. */
function wordsOf(fields, data) {
  const out = [];
  for (const field of fields) {
    const value = data[field.key];
    if (field.type === 'list') for (const item of value) out.push(...wordsOf(field.fields, item));
    else if (TEXT.has(field.type) && typeof value === 'string' && value.trim()) out.push(field.type === 'text' ? plainText(value) : plainMarkdown(value));
  }
  return out;
}

/**
 * @returns {{p: string, h: string, u: string, x: string}[]} page title, section
 *   title, address from the site's root, and the words to match, as written
 */
export function searchIndex(site) {
  const out = [];
  for (const page of site.pages) {
    // Hidden, private and locked pages stay out of anyone's search.
    if (page.unlisted || page.private || page.protected || page.access) continue;
    for (const section of page.sections) {
      if (section.hidden || section.type === 'html') continue;
      const words = wordsOf(SECTIONS[section.type].fields, section).filter(Boolean);
      if (!words.length) continue;
      const heading = plainText(section.heading || section.name || '');
      out.push({
        p: page.title,
        h: heading || words[0].slice(0, 60),
        u: `${page.slug ? `${page.slug}/` : ''}${section.anchor ? `#${section.anchor}` : ''}`,
        x: words.join(' ').replace(/\s+/g, ' ').slice(0, 900),
      });
    }
  }
  // A product with a page of its own can be found by name.
  for (const { slug, item, page } of productPages(site)) {
    if (page.unlisted || page.private) continue;
    out.push({ p: page.title, h: plainText(item.name), u: `product/${slug}/`, x: [item.category, item.description, plainMarkdown(item.details)].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 900) });
  }
  // So can a post, by title, tags and words.
  for (const { slug, item, page } of postPages(site)) {
    if (page.unlisted || page.private) continue;
    out.push({ p: page.title, h: plainText(item.title), u: `post/${slug}/`, x: [postTags(item).join(' '), item.summary, plainMarkdown(publicBody(item.body))].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 900) });
  }
  return out;
}
