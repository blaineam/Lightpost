// The editor's current language. dom.js passes every piece of interface text
// through `tr`; the owner's own words are wrapped in `raw` so they are never
// translated.

import { createTranslator, matchLanguage } from '../../engine/i18n.js';

let translator = createTranslator({});
let current = 'en';

export const tr = (text, ...values) => translator(text, ...values);
export const uiLanguage = () => current;

/** The owner's own text: shown exactly as written. */
export const raw = (value) => globalThis.document.createTextNode(String(value ?? ''));

/**
 * @param {string} tag a language tag
 * @param {(code: string) => Promise<object|null>} load dictionary loader
 */
export async function setLanguage(tag, load) {
  const code = matchLanguage(tag);
  const dictionary = code === 'en' ? {} : await load(code);
  current = dictionary ? code : 'en';
  translator = createTranslator(dictionary ?? {});
  return current;
}
