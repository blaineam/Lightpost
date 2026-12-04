// What visitors answered in a poll, quiz, survey or game: totals and bars for every question,
// each person's answers one at a time, and spreadsheets. Read from the owner's own Lightpost
// server (edge/worker.js) with the admin key, which is only kept when the owner asks.

import { answerWords, playKey, questionLabels, responsesCsv, summarize } from '../../../engine/play.js';
import { button, check, field, h, input } from '../dom.js';
import { raw, tr } from '../i18n.js';
import { edgeClient } from './inbox.js';

const KEY = 'lightpost-edge-key';
const remembered = (window) => {
  try {
    return window.localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};
const remember = (window, key) => {
  try {
    if (key) window.localStorage.setItem(KEY, key);
    else window.localStorage.removeItem(KEY);
  } catch { /* the key is simply not kept */ }
};

const percent = (share) => `${Math.round(share * 100)}%`;
const when = (at) => new Date(at).toLocaleString();

/** Saves a spreadsheet the browser way. */
function save(app, name, text) {
  const { window } = app.env;
  const link = h('a', { href: window.URL.createObjectURL(new window.Blob([text], { type: 'text/csv' })), download: name });
  window.document.body.append(link);
  link.click();
  link.remove();
}

/** A bar for each choice. The numbers are in the words, so the bar is only decoration. */
function bars(rows, total) {
  return h('ul', { class: 'results__bars' }, rows.map((row) => h(
    'li',
    {},
    h('span', { class: 'results__label' }, raw(row.right ? `${row.label} (${tr('the right answer')})` : row.label)),
    h('span', { class: 'results__track', 'aria-hidden': 'true' }, h('span', { class: 'results__fill', style: `width:${percent(row.share)}` })),
    h('span', { class: 'results__count' }, raw(`${row.count} · ${percent(total ? row.count / total : 0)}`)),
  )));
}

/** The results panel for one section (a poll, quiz, survey, picker or game). */
export function resultsPanel(app, section) {
  const holder = h('div', { class: 'results' });
  const { window } = app.env;
  let key = remembered(window);
  let keep = Boolean(key);
  const body = h('div', {});
  const problem = h('p', { class: 'problem', role: 'alert' });
  const play = playKey(section.shared || section.id);

  async function show() {
    problem.textContent = '';
    const base = app.site.edge.adminUrl || app.site.edge.url;
    if (!base) {
      problem.textContent = tr('Add your server address in the Grow tab first.');
      return;
    }
    const api = edgeClient({ fetch: app.env.fetch, base, key });
    try {
      const data = await api.get(`/admin/play/${play}?limit=1000`);
      remember(window, keep ? key : '');
      draw(api, data);
    } catch (error) {
      problem.textContent = tr(error.message === 'key' ? 'That key is not right.' : 'Could not reach your server. Check the address and the key.');
    }
  }

  function draw(api, data) {
    const items = data.items;
    if (!items.length) {
      body.replaceChildren(h('p', { class: 'help' }, 'Nothing yet. Answers appear here as visitors send them.'));
      return;
    }
    const found = summarize(section, items);
    let at = 0;
    const one = h('div', { class: 'results__one' });
    const paint = () => {
      const item = items[at];
      one.replaceChildren(
        h('h5', {}, tr('Response {0} of {1}', at + 1, items.length)),
        h('p', { class: 'help' }, raw(when(item.at))),
        h('dl', {}, questionLabels(section).flatMap((label, i) => [h('dt', {}, raw(label)), h('dd', {}, raw(answerWords(section, item.answers, i) || '—'))])),
        item.answers?.nick ? h('p', {}, raw(tr('Name on the board: {0}', item.answers.nick))) : null,
        item.max ? h('p', {}, raw(tr('Score: {0} of {1}', item.score, item.max))) : null,
        item.result ? h('p', {}, raw(tr('Result: {0}', item.result))) : null,
        h('div', { class: 'row' },
          button('Newer', () => { at = Math.max(0, at - 1); paint(); }, { disabled: at === 0 }),
          button('Older', () => { at = Math.min(items.length - 1, at + 1); paint(); }, { disabled: at === items.length - 1 }),
          item.answers?.nick ? button('Remove name from the board', async () => {
            await api.remove(`/admin/play/${play}/${item.id}/name`);
            show();
          }, { class: 'quiet' }) : null,
          button('Delete this response', async () => {
            await api.remove(`/admin/play/${play}/${item.id}`);
            show();
          }, { class: 'quiet danger' })),
      );
    };
    paint();
    let sure = false;
    const clear = button('Delete all results', async () => {
      if (!sure) {
        sure = true;
        clear.textContent = tr('Really delete every response? This cannot be undone.');
        return;
      }
      await api.remove(`/admin/play/${play}`);
      show();
    }, { class: 'quiet danger' });
    const reset = section.board ? button('Reset the top scores board', async () => {
      await api.remove(`/admin/play/${play}/board`);
      show();
    }, { class: 'quiet' }) : null;
    body.replaceChildren(
      h('p', {}, raw(tr('{0} responses', data.total))),
      data.total > items.length ? h('p', { class: 'help' }, raw(tr('The charts and the spreadsheet use the latest {0}.', items.length))) : null,
      found.averageScore === null ? null : h('p', {}, raw(tr('Average score: {0}', percent(found.averageScore)))),
      found.days.length > 1 ? h('section', { class: 'results__block' }, h('h5', {}, 'Answers by day'), bars(found.days, items.length)) : null,
      found.outcomes.length ? h('section', { class: 'results__block' }, h('h5', {}, 'Results people got'), bars(found.outcomes, items.length)) : null,
      ...found.blocks.map((block) => h(
        'section',
        { class: 'results__block' },
        h('h5', {}, raw(block.label)),
        h('p', { class: 'help' }, raw(tr('{0} answered', block.answered))),
        block.average === null ? null : h('p', {}, raw(tr('Average: {0}', (Math.round(block.average * 10) / 10).toString()))),
        block.kind === 'bars' ? bars(block.rows, block.answered) : h('ul', { class: 'results__words' }, block.words.map((w) => h('li', {}, raw(w)))),
      )),
      h('h4', {}, 'One response at a time'),
      one,
      h('div', { class: 'row' },
        button('Download spreadsheet', () => save(app, `${play}.csv`, responsesCsv(section, items))),
        button('Download every response (questions by number)', async () => save(app, `${play}-all.csv`, await api.get(`/admin/export/play?playId=${play}`)))),
      reset,
      clear,
    );
  }

  holder.append(
    h('p', { class: 'help' }, 'Answers are kept on your own Lightpost server and are never shown to anyone else.'),
    field('Admin key', input(key, (v) => { key = v.trim(); }, { type: 'password', autocomplete: 'off', placeholder: 'lp_…' }), 'The key the Helper showed you when it set up your server.'),
    check('Remember the key on this computer', keep, (on) => { keep = on; }),
    button('Show results', show),
    problem,
    body,
  );
  return holder;
}
