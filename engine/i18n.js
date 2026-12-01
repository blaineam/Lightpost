// Translation by source text. The English sentence is the key; sentences with
// changing parts use {0}, {1}. Anything not translated shows in English.

export const LANGUAGES = [
  ['en', 'English'], ['zh-Hans', '简体中文'], ['ja', '日本語'], ['de', 'Deutsch'], ['fr', 'Français'],
  ['es', 'Español'], ['ko', '한국어'], ['pt-BR', 'Português (Brasil)'], ['it', 'Italiano'],
];

/** The supported language closest to a browser or site language tag, or 'en'. */
export function matchLanguage(tag) {
  const value = String(tag ?? '').toLowerCase();
  if (/^zh(-hans|-cn|-sg)?$/.test(value)) return 'zh-Hans';
  const base = value.split('-')[0];
  if (base === 'pt') return 'pt-BR';
  return LANGUAGES.find(([code]) => code === base)?.[0] ?? 'en';
}

const fill = (text, values) => text.replace(/\{(\d+)\}/g, (match, i) => values[Number(i)] ?? match);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createTranslator(dictionary = {}) {
  const exact = new Map();
  const patterns = [];
  for (const [source, translation] of Object.entries(dictionary)) {
    if (typeof translation !== 'string' || !translation) continue;
    exact.set(source, translation);
    if (!/\{\d+\}/.test(source)) continue;
    const parts = source.split(/\{(\d+)\}/);
    const literal = parts.filter((_, i) => i % 2 === 0).join('');
    // A pattern needs enough fixed words that it cannot swallow other text.
    if (literal.replace(/[^\p{L}]/gu, '').length < 4) continue;
    const order = parts.filter((_, i) => i % 2 === 1).map(Number);
    const body = parts.map((part, i) => (i % 2 ? '([\\s\\S]*?)' : escapeRegExp(part))).join('');
    patterns.push({ re: new RegExp(`^${body}$`), order, translation, weight: literal.length });
  }
  // The most specific pattern wins.
  patterns.sort((a, b) => b.weight - a.weight);

  const translate = (text, depth = 0) => {
    const hit = exact.get(text);
    if (hit) return hit;
    for (const { re, order, translation } of patterns) {
      const found = re.exec(text);
      if (!found) continue;
      const values = [];
      // Filled-in parts may themselves be interface words.
      order.forEach((index, i) => {
        values[index] = depth < 2 ? translate(found[i + 1], depth + 1) : found[i + 1];
      });
      return fill(translation, values);
    }
    return text;
  };

  /** @param {string} text English @param {...any} values for {0}, {1} */
  return (text, ...values) => {
    const source = String(text);
    if (values.length) return fill(exact.get(source) ?? source, values);
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(source);
    return core ? `${lead}${translate(core)}${tail}` : source;
  };
}
