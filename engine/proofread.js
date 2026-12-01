// A few slips the browser's spelling checker does not underline. Spelling
// itself is checked by the browser, in the site's own language.

import { plainMarkdown } from './seo.js';

const KEYS = new Set(['heading', 'text', 'intro', 'body', 'title', 'description', 'quote', 'question', 'answer', 'caption', 'details', 'summary', 'bullets', 'name', 'label', 'headline', 'note', 'eyebrow']);
// Scripts written without spaces between words need different rules.
const UNSPACED = /[぀-ヿ㐀-鿿가-힯฀-๿]/;

export function proofText(value) {
  const text = plainMarkdown(value);
  const found = [];
  if (!text || UNSPACED.test(text)) return found;
  const twice = /(?<![\p{L}\p{N}])(\p{L}{2,})\s+\1(?![\p{L}\p{N}])/iu.exec(text);
  // "had had" and "that that" can be right.
  if (twice && !/^(had|that)$/i.test(twice[1])) found.push({ kind: 'repeat', excerpt: twice[0] });
  const spaced = /\p{L}{2,} +[,;](?=\s|$)/u.exec(text);
  if (spaced) found.push({ kind: 'space-before', excerpt: spaced[0] });
  const joined = /\p{Ll}{3,}[,;](?=\p{L}{3,})/u.exec(text);
  if (joined) found.push({ kind: 'space-after', excerpt: text.slice(joined.index, joined.index + joined[0].length + 6) });
  const shout = /[!?]{3,}/.exec(text);
  if (shout) found.push({ kind: 'punctuation', excerpt: text.slice(Math.max(0, shout.index - 12), shout.index + shout[0].length) });
  return found;
}

export const PROOF_ADVICE = {
  repeat: 'A word appears twice in a row',
  'space-before': 'There is a space before punctuation',
  'space-after': 'A space is missing after punctuation',
  punctuation: 'Several exclamation or question marks in a row',
};

/** Every slip on the site, with where to find it. */
export function proofSite(site) {
  const out = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.hidden) continue;
      const walk = (value, key) => {
        if (typeof value === 'string') {
          if (KEYS.has(key)) for (const slip of value.split('\n').flatMap(proofText)) out.push({ ...slip, pageId: page.id, sectionId: section.id });
        } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
        else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
      };
      walk(section);
    }
  }
  return out;
}
