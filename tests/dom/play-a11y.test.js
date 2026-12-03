// An automated accessibility pass (axe-core, WCAG 2.0/2.1 A and AA) over every interactive section,
// in the states a visitor reaches: the start, a step in, and the result. Colour contrast needs a
// real browser, so it is left to the browser suite.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { createSection, normalizeSite } from '../../engine/model.js';
import { initPlay } from '../../engine/play-client.js';
import { renderPage } from '../../engine/render.js';
import { until } from '../helpers.js';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const EDGE = 'https://edge.example';
const context = { asset: (p) => p, page: () => './', product: () => '#' };

function mount(type, props) {
  const site = normalizeSite({ edge: { url: EDGE }, pages: [{ sections: [createSection(type, props)] }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/', runScripts: 'outside-only' });
  const { window } = dom;
  window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ total: 3, counts: { 0: 2, 1: 1 }, items: [] }) });
  window.setInterval = () => 1;
  window.clearInterval = () => {};
  initPlay(window);
  window.eval(axeSource);
  return window;
}

async function audit(window, where) {
  const result = await window.axe.run(window.document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  assert.deepEqual(Array.from(result.violations, (v) => `${v.id}: ${Array.from(v.nodes, (n) => Array.from(n.target).join(" ")).join(", ")}`), [], where);
}

const click = (window, el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

const SECTIONS = {
  poll: { question: 'Lunch?', options: 'Pizza\nTacos', results: 'always' },
  quiz: {
    time: '60', board: true, shuffle: true,
    questions: [
      { question: 'Largest?', type: 'single', options: 'Mars\nJupiter', correct: '2', explain: 'Gas giant' },
      { question: 'Primes?', type: 'multiple', options: '2\n4\n5', correct: '1,3', explain: '' },
      { question: 'Capital?', type: 'text', options: '', correct: 'Paris', explain: '' },
    ],
    tiers: [{ from: '0', title: 'Good try', text: 'Again' }],
  },
  survey: {
    questions: [
      { label: 'Name', type: 'text', options: '', required: true, low: '', high: '', branch: '' },
      { label: 'Mood', type: 'rating', options: '', required: false, low: 'Low', high: 'High', branch: '' },
      { label: 'Pick', type: 'choice', options: 'A\nB', required: false, low: '', high: '', branch: '' },
      { label: 'Day', type: 'date', options: '', required: false, low: '', high: '', branch: '' },
    ],
  },
  picker: { questions: [{ question: 'Morning?', answers: 'Early -> 1\nLate -> 2' }], results: [{ title: 'Lark', text: 'Up early', image: '' }, { title: 'Owl', text: 'Up late', image: '' }] },
  calculator: { inputs: 'hours | Hours | 3', outputs: 'Total = hours * 25' },
  checklist: { items: 'One\nTwo' },
  flashcards: { cards: 'Front | Back\nA | B' },
  memory: { pairs: 'cat | dog\nsun | moon\nred | blue' },
  wordgame: { words: 'garden | Where plants grow' },
};

for (const [type, props] of Object.entries(SECTIONS)) {
  test(`${type}: no accessibility violations at the start`, async () => {
    await audit(mount(type, props), `${type} at the start`);
  });
}

test('a quiz, a survey, a picker and a poll have none after a visitor has finished', async () => {
  for (const type of ['quiz', 'survey', 'picker', 'poll']) {
    const window = mount(type, SECTIONS[type]);
    const form = window.document.querySelector('form');
    for (const field of form.querySelectorAll('input[type=radio], input[type=checkbox]')) {
      if (!form.querySelector(`[name="${field.name}"]:checked`)) { field.checked = true; field.dispatchEvent(new window.Event('input', { bubbles: true })); }
    }
    for (const field of form.querySelectorAll('input[type=text]:not([name=_hp]):not([name=nick])')) { field.value = 'Paris'; field.dispatchEvent(new window.Event('input', { bubbles: true })); }
    for (let i = 0; i < 6 && !form.hidden; i++) form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await until(() => form.hidden);
    await audit(window, `${type} after finishing`);
  }
});

test('flashcards, memory and the word game have none once played a little', async () => {
  const cards = mount('flashcards', SECTIONS.flashcards);
  const flip = [...cards.document.querySelectorAll('button')].find((b) => /flip|show/i.test(b.textContent));
  if (flip) click(cards, flip);
  await audit(cards, 'flashcards flipped');
  const memory = mount('memory', SECTIONS.memory);
  const faces = [...memory.document.querySelectorAll('.play__tile')];
  click(memory, faces[0]);
  click(memory, faces[1]);
  await audit(memory, 'memory with cards turned');
  const word = mount('wordgame', SECTIONS.wordgame);
  const guess = word.document.querySelector('input[type=text]:not([name=_hp])');
  guess.value = 'dagger';
  word.document.querySelector('form').dispatchEvent(new word.Event('submit', { bubbles: true, cancelable: true }));
  await audit(word, 'wordgame after a guess');
});
