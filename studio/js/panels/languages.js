// More than one language: add a language, then write each text in it.

import { SITE_LANGUAGES, languageName } from '../../../engine/languages.js';
import { translatableStrings, translationStatus } from '../../../engine/translate.js';
import { button, field, h, select, textarea } from '../dom.js';
import { raw } from '../i18n.js';

/** The editor for one language's texts, in the order they appear on the site. */
function translator(app, code) {
  const strings = translatableStrings(app.site);
  const given = app.site.translations[code] ?? {};
  const groups = [...new Set(strings.map((x) => x.group))];
  return h(
    'div',
    { class: 'translator' },
    h('h4', {}, languageName(code)),
    h('p', { class: 'help' }, 'Write each text in this language. Leave one empty to show your own words. Words in *stars* are highlighted, so keep the stars.'),
    ...groups.map((group) => h(
      'div',
      { class: 'translator__group' },
      h('h5', {}, raw(group)),
      ...strings.filter((x) => x.group === group).map((x) => h(
        'div',
        { class: 'translator__row' },
        h('p', { class: 'translator__label' }, x.label),
        h('p', { class: 'translator__original', lang: app.site.meta.language }, raw(x.value)),
        field('Your translation', textarea(given[x.key] ?? '', (value) => app.update((d) => {
          d.translations[code][x.key] = value;
        }, { key: `translation.${code}.${x.key}` }), { rows: x.multiline ? 4 : 2, lang: code })),
      )),
    )),
    button('Done', () => {
      app.translating = '';
      app.refresh();
    }, { class: 'primary' }),
  );
}

export function languageControls(app) {
  const { languages, meta } = app.site;
  const left = SITE_LANGUAGES.filter(([code]) => code !== meta.language && !languages.includes(code));
  if (app.translating && languages.includes(app.translating)) return translator(app, app.translating);
  return h(
    'div',
    { class: 'language-controls' },
    h('p', { class: 'help' }, 'Show your website in more than one language. Visitors pick theirs from a menu at the top, and search engines are told which page is which. Each language gets its own address, such as /es/.'),
    h('p', { class: 'help' }, 'Your site’s own language is set under About your site. Password pages are not translated.'),
    languages.length
      ? h('ul', { class: 'language-list' }, languages.map((code) => {
        const { done, total } = translationStatus(app.site, code);
        return h(
          'li',
          {},
          h('strong', {}, languageName(code)),
          h('span', { class: 'help' }, ' ', 'Translated:', ' ', `${done} / ${total}`),
          button('Translate', () => {
            app.translating = code;
            app.refresh();
          }),
          button('Remove', async () => {
            if (!(await app.confirm(`Remove ${languageName(code)} and the translations you wrote for it?`, 'Remove'))) return;
            app.update((d) => {
              d.languages = d.languages.filter((x) => x !== code);
              delete d.translations[code];
            }, { rerender: true });
          }, { class: 'quiet danger' }),
        );
      }))
      : null,
    left.length
      ? field('Add a language', select([['', 'Choose a language'], ...left], '', (code) => {
        if (!code) return;
        app.update((d) => {
          d.languages.push(code);
          d.translations[code] = {};
          app.translating = code;
        }, { rerender: true });
      }))
      : null,
  );
}
