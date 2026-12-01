// Languages a site can be published in. Written left to right only: right to
// left languages need their own layout work and are not offered yet.

export const SITE_LANGUAGES = [
  ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'],
  ['pt', 'Português'], ['pt-BR', 'Português (Brasil)'], ['nl', 'Nederlands'], ['sv', 'Svenska'], ['da', 'Dansk'],
  ['nb', 'Norsk'], ['fi', 'Suomi'], ['pl', 'Polski'], ['cs', 'Čeština'], ['hu', 'Magyar'],
  ['ro', 'Română'], ['el', 'Ελληνικά'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['uk', 'Українська'],
  ['ja', '日本語'], ['ko', '한국어'], ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文'], ['vi', 'Tiếng Việt'],
  ['th', 'ไทย'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'],
];

const NAMES = new Map(SITE_LANGUAGES);

export const isSiteLanguage = (code) => NAMES.has(code);

/** A language's own name, or the code when it is not one we know. */
export const languageName = (code) => NAMES.get(code) ?? code;


/** The tag a browser's built-in translator knows a language by. */
export const machineCode = (code) => ({ 'pt-BR': 'pt', 'zh-Hans': 'zh', nb: 'no' })[code] ?? code;
