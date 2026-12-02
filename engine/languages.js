// Languages a site can be published in. The last four are written from right to left.

export const SITE_LANGUAGES = [
  ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'],
  ['pt', 'Português'], ['pt-BR', 'Português (Brasil)'], ['nl', 'Nederlands'], ['sv', 'Svenska'], ['da', 'Dansk'],
  ['nb', 'Norsk'], ['fi', 'Suomi'], ['pl', 'Polski'], ['cs', 'Čeština'], ['hu', 'Magyar'],
  ['ro', 'Română'], ['el', 'Ελληνικά'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['uk', 'Українська'],
  ['ja', '日本語'], ['ko', '한국어'], ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文'], ['vi', 'Tiếng Việt'],
  ['th', 'ไทย'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'],
  ['ar', 'العربية'], ['he', 'עברית'], ['fa', 'فارسی'], ['ur', 'اردو'],
];

const NAMES = new Map(SITE_LANGUAGES);

export const isSiteLanguage = (code) => NAMES.has(code);

/** A language's own name, or the code when it is not one we know. */
export const languageName = (code) => NAMES.get(code) ?? code;


/** The tag a browser's built-in translator knows a language by. */
export const machineCode = (code) => ({ 'pt-BR': 'pt', 'zh-Hans': 'zh', nb: 'no' })[code] ?? code;

const RTL = new Set(['ar', 'he', 'fa', 'ur']);

/** Is this language written from right to left? */
export const isRtl = (code) => RTL.has(String(code ?? '').toLowerCase().split('-')[0]);

/** Languages whose own words for buttons, search and greetings are built in, though the editor is not translated into them. */
export const SITE_ONLY_WORDING = ['ar', 'he'];
