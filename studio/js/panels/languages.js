// More than one language: add a language, then write each text in it.

import { translationsFromCsv, translationsToCsv } from '../../../engine/csv.js';
import { SITE_LANGUAGES, isRtl, languageName, machineCode } from '../../../engine/languages.js';
import { slugify } from '../../../engine/safe.js';
import { addDrafts, draftLines, joinDraft, translatableStrings, translationStatus } from '../../../engine/translate.js';
import { button, field, h, select, textarea } from '../dom.js';
import { raw, tr } from '../i18n.js';

/** Spreadsheet buttons: a sheet for a translator, and their finished sheet back. */
function sheetButtons(app, code) {
  return h(
    'div',
    { class: 'row' },
    button('Download spreadsheet', () => app.download(`${slugify(app.site.meta.name, 'website')}-${code}.csv`, translationsToCsv(translatableStrings(app.site), app.site.translations[code]), 'text/csv')),
    button('Import spreadsheet', async () => {
      const [file] = await app.env.pickFiles({ accept: '.csv,text/csv', multiple: false });
      if (!file) return;
      try {
        const rows = translationsFromCsv(await file.text());
        const known = new Set(translatableStrings(app.site).map((x) => x.key));
        const fits = rows.filter(([key]) => known.has(key));
        app.update((d) => {
          for (const [key, value] of fits) d.translations[code][key] = value;
        }, { rerender: true });
        app.toast(fits.length ? `Imported ${fits.length} translations.` : 'No translations were found in that file.', { tone: fits.length ? '' : 'bad', ...(fits.length && { action: 'Undo', onAction: () => app.undo() }) });
        if (fits.length < rows.length) app.toast(`${rows.length - fits.length} rows did not match this site and were skipped.`, { tone: 'bad' });
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    }),
  );
}

/** Fill the empty texts with the browser's own translator, marked as drafts. */
function draftButton(app, code, status) {
  return button('Draft the empty ones', async () => {
    const done = app.site.translations[code] ?? {};
    const todo = translatableStrings(app.site).filter((x) => !(done[x.key] ?? '').trim()).map((x) => [x, draftLines(x.value)]);
    const work = todo.filter(([, lines]) => lines);
    const lines = work.flatMap(([, split]) => split.map((x) => x.text).filter(Boolean));
    if (!lines.length) {
      app.toast('Nothing left to draft.');
      return;
    }
    try {
      const out = await app.env.machineTranslate({
        from: machineCode(app.site.meta.language),
        to: machineCode(code),
        texts: lines,
        progress: (n) => {
          status.textContent = tr('Drafting {0} of {1}…', n, lines.length);
        },
      });
      let at = 0;
      const drafted = Object.fromEntries(work.map(([x, split]) => [x.key, joinDraft(split, split.map((l) => (l.text ? out[at++] : '')))]));
      status.textContent = '';
      app.update((d) => {
        addDrafts(d, code, drafted);
      }, { rerender: true });
      app.toast(tr('Drafted {0} texts. They are marked “Draft”: read them over before you publish.', work.length), { action: 'Undo', onAction: () => app.undo() });
      if (todo.length > work.length) app.toast(tr('{0} texts were left for you because they contain links.', todo.length - work.length));
    } catch (error) {
      status.textContent = '';
      app.toast(error.message === 'unsupported' ? 'This browser cannot draft translations on this device. Chrome on a computer can. You can use a spreadsheet or an AI assistant instead.' : error.message, { tone: 'bad' });
    }
  });
}

/** The editor for one language's texts, in the order they appear on the site. */
function translator(app, code) {
  const strings = translatableStrings(app.site);
  const given = app.site.translations[code] ?? {};
  const groups = [...new Set(strings.map((x) => x.group))];
  const drafts = app.site.drafts?.[code] ?? [];
  const status = h('p', { class: 'help', role: 'status' });
  return h(
    'div',
    { class: 'translator' },
    h('h4', {}, languageName(code)),
    h('p', { class: 'help' }, 'Write each text in this language. Leave one empty to show your own words. Words in *stars* are highlighted, so keep the stars.'),
    h('p', { class: 'help' }, 'Easier with a translator? Download a spreadsheet, send it to them, and import it when it comes back.'),
    sheetButtons(app, code),
    h('p', { class: 'help' }, 'Drafts use your browser’s own translator, on this device. Nothing is sent anywhere, and the first time a language may need a download.'),
    h('div', { class: 'row' }, draftButton(app, code, status), drafts.length ? button('Mark all as reviewed', () => app.update((d) => {
      d.drafts[code] = [];
    }, { rerender: true })) : null),
    status,
    ...groups.map((group) => h(
      'div',
      { class: 'translator__group' },
      h('h5', {}, group === 'Whole site' || group === 'Pictures' ? group : raw(group)),
      ...strings.filter((x) => x.group === group).map((x) => {
        const badge = drafts.includes(x.key) ? h('span', { class: 'translator__draft' }, 'Draft') : null;
        return h(
          'div',
          { class: 'translator__row' },
          h('p', { class: 'translator__label' }, x.label, x.where ? [' · ', raw(x.where)] : null, badge ? ' ' : null, badge),
          h('p', { class: 'translator__original', lang: app.site.meta.language, dir: isRtl(app.site.meta.language) ? 'rtl' : 'ltr' }, raw(x.value)),
          field('Your translation', textarea(given[x.key] ?? '', (value) => {
            badge?.remove();
            app.update((d) => {
              d.translations[code][x.key] = value;
              d.drafts[code] = (d.drafts[code] ?? []).filter((key) => key !== x.key);
            }, { key: `translation.${code}.${x.key}` });
          }, { rows: x.multiline ? 4 : 2, lang: code, dir: isRtl(code) ? 'rtl' : 'ltr' })),
        );
      }),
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
              delete d.drafts[code];
            }, { rerender: true });
          }, { class: 'quiet danger' }),
        );
      }))
      : null,
    languages.length
      ? field('When a visitor’s device uses another language', select([['ask', 'Offer it with a small notice'], ['switch', 'Switch them automatically'], ['off', 'Do nothing']], app.site.languageAuto, (value) => app.update((d) => {
        d.languageAuto = value;
      })), 'A visitor’s own choice from the menu always wins, and is remembered on their device only. The notice is kind to search engines; switching takes first-time visitors straight to their language.')
      : null,
    left.length
      ? field('Add a language', select([['', 'Choose a language'], ...left], '', (code) => {
        if (!code) return;
        app.update((d) => {
          d.languages.push(code);
          d.translations[code] = {};
          d.drafts[code] = [];
          app.translating = code;
        }, { rerender: true });
      }))
      : null,
  );
}
