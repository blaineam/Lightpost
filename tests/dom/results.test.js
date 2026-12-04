import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSection } from '../../engine/model.js';
import { resultsPanel } from '../../studio/js/panels/results.js';
import { playKey } from '../../engine/play.js';
import { setupDom, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const reply = (data, { status = 200, type = 'application/json' } = {}) => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => data, text: async () => data });

const quiz = createSection('quiz', { questions: [{ question: 'Largest?', type: 'single', options: 'Mars\nJupiter', correct: '2', explain: '' }, { question: 'Capital?', type: 'text', options: '', correct: 'Paris', explain: '' }], tiers: [] });
const ITEMS = [
  { id: 9, kind: 'quiz', answers: { q1: '1', q2: 'Paris' }, score: 2, max: 2, result: 'Top', at: 1700000000000 },
  { id: 8, kind: 'quiz', answers: { q1: '0' }, score: 0, max: 2, result: '', at: 1699990000000 },
];

function setup({ url = EDGE, items = ITEMS, total = items.length, stored, noStorage = false, section = quiz } = {}) {
  const dom = setupDom();
  const { window } = dom;
  if (noStorage) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  if (stored) window.localStorage.setItem('lightpost-edge-key', stored);
  const seen = [];
  const saved = [];
  const fetch = async (address, init) => {
    const path = address.replace(EDGE, '');
    seen.push({ method: init.method, path });
    if (init.headers.authorization !== 'Bearer lp_good') return reply({}, { status: 401 });
    if (path.startsWith('/admin/export/play')) return reply('id,q1\r\n', { type: 'text/csv' });
    if (init.method === 'DELETE') return reply({ ok: true });
    if (path.startsWith('/admin/play/')) return reply({ playId: 'x', total, items });
    return reply({}, { status: 500 });
  };
  window.URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:x'; };
  window.HTMLAnchorElement.prototype.click = function click() { saved.push(this.download); };
  const app = { site: { edge: { url } }, env: { window, fetch } };
  const panel = resultsPanel(app, section);
  window.document.body.append(panel);
  const press = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text).click();
  const key = (value) => { const box = panel.querySelector('input[type=password]'); box.value = value; box.dispatchEvent(new window.Event('input')); };
  return { window, panel, seen, saved, press, key, text: () => panel.textContent };
}

test('without a server address, with a wrong key, or when the server is down, the owner is told', async () => {
  const none = setup({ url: '' });
  none.press('Show results');
  assert.match(none.text(), /Add your server address in the Grow tab first/);

  const wrong = setup();
  wrong.key('lp_bad');
  wrong.press('Show results');
  await until(() => /That key is not right/.test(wrong.text()));

  const down = setup({ stored: 'lp_good', section: createSection('quiz', {}), items: null, total: 0 });
  down.press('Show results');
  await until(() => /Could not reach your server/.test(down.text()));
});

test('the owner reads totals and bars, goes through responses one at a time and downloads spreadsheets', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show results');
  await until(() => /2 responses/.test(t.text()));
  assert.match(t.text(), /Average score: 50%/);
  assert.match(t.text(), /Largest\?/);
  assert.match(t.text(), /Jupiter/);
  assert.match(t.text(), /Results people got/);
  assert.match(t.text(), /Response 1 of 2/);
  assert.match(t.text(), /Score: 2 of 2/);
  assert.match(t.text(), /Result: Top/);
  assert.equal(t.seen[0].path, `/admin/play/${playKey(quiz.id)}?limit=1000`);
  assert.equal(t.panel.querySelector('.results__fill').getAttribute('style'), 'width:50%');

  t.press('Older');
  assert.match(t.text(), /Response 2 of 2/);
  assert.match(t.text(), /Mars/);
  assert.equal([...t.panel.querySelectorAll('button')].find((b) => b.textContent === 'Older').disabled, true);
  t.press('Newer');
  assert.match(t.text(), /Response 1 of 2/);

  t.press('Download spreadsheet');
  assert.equal(t.saved.at(-1), `${playKey(quiz.id)}.csv`);
  t.press('Download every response (questions by number)');
  await until(() => t.saved.at(-1) === `${playKey(quiz.id)}-all.csv`);

  t.press('Delete this response');
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path.endsWith('/9')));
  t.press('Delete all results');
  assert.match(t.text(), /Really delete every response/);
  t.press('Really delete every response? This cannot be undone.');
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path === `/admin/play/${playKey(quiz.id)}`));
});

test('a quiz with a top scores board can have the board emptied without losing answers', async () => {
  const board = createSection('quiz', { board: true, questions: quiz.questions, tiers: [] });
  const t = setup({ section: board, stored: 'lp_good' });
  t.press('Show results');
  await until(() => /2 responses/.test(t.text()));
  t.press('Reset the top scores board');
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path === `/admin/play/${playKey(board.id)}/board`));
  const plain = setup({ stored: 'lp_good' });
  plain.press('Show results');
  await until(() => /2 responses/.test(plain.text()));
  assert.equal([...plain.panel.querySelectorAll('button')].some((b) => b.textContent === 'Reset the top scores board'), false);
});

test('a poll, a survey and an empty result say what they have', async () => {
  const poll = createSection('poll', { question: 'Lunch?', options: 'Pizza\nTacos' });
  const items = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, kind: 'poll', answers: { c: [String(i % 2)] }, score: null, max: null, result: '', at: 1700000000000 }));
  const p = setup({ section: poll, items, total: 1500, stored: 'lp_good' });
  p.press('Show results');
  await until(() => /1500 responses/.test(p.text()));
  assert.match(p.text(), /use the latest 3/);
  assert.match(p.text(), /Pizza/);
  assert.doesNotMatch(p.text(), /Average score/);
  assert.match(p.text(), /Remember the key/);

  const empty = setup({ items: [], stored: 'lp_good' });
  empty.press('Show results');
  await until(() => /Nothing yet/.test(empty.text()));

  const survey = createSection('survey', { questions: [{ label: 'Say', type: 'text', options: '', required: false, low: '', high: '', branch: '' }, { label: 'Rate', type: 'rating', options: '', required: false, low: '', high: '', branch: '' }] });
  const s = setup({ section: survey, items: [{ id: 1, kind: 'survey', answers: { q1: 'Lovely', q2: '4' }, score: null, max: null, result: '', at: 1 }], stored: 'lp_good' });
  s.press('Show results');
  await until(() => /Lovely/.test(s.text()));
  assert.match(s.text(), /Average: 4/);
  assert.doesNotMatch(s.text(), /Score:/);

  const blocked = setup({ noStorage: true, items: [] });
  blocked.key('lp_good');
  blocked.press('Show results');
  await until(() => /Nothing yet/.test(blocked.text()));
});

test('the key is kept only when asked, and forgotten when not', async () => {
  const t = setup({ stored: 'lp_good', items: [] });
  assert.equal(t.panel.querySelector('input[type=checkbox]').checked, true);
  t.press('Show results');
  await until(() => /Nothing yet/.test(t.text()));
  assert.equal(t.window.localStorage.getItem('lightpost-edge-key'), 'lp_good');
  const box = t.panel.querySelector('input[type=checkbox]');
  box.checked = false;
  box.dispatchEvent(new t.window.Event('change'));
  t.press('Show results');
  await until(() => t.window.localStorage.getItem('lightpost-edge-key') === null);
});

test('a name on the top scores board can be taken off without deleting the response', async () => {
  const items = [{ id: 7, kind: 'quiz', answers: { q1: '1', nick: 'Rude name' }, score: 1, max: 2, result: '', at: 1700000000000 }];
  const t = setup({ items, stored: 'lp_good' });
  t.press('Show results');
  await until(() => /1 responses/.test(t.text()));
  assert.match(t.text(), /Name on the board: Rude name/);
  t.press('Remove name from the board');
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path === `/admin/play/${playKey(quiz.id)}/7/name`));
});
