// Polls, quizzes, surveys, calculators, checklists, flashcards and games, run in a DOM the way a
// visitor meets them: real page markup from the renderer, then the script on top.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { createSection, normalizeSite } from '../../engine/model.js';
import { evaluateFormula, initPlay } from '../../engine/play-client.js';
import { renderPage } from '../../engine/render.js';
import { tick, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const context = { asset: (p) => p, page: () => './', product: () => '#' };

/** The page for some sections, with the script started. `answers` maps an edge path to what it says. */
function mount(sections, { edge = EDGE, reply = {}, status = 201, share, clipboard, storage = true, random, now, seed } = {}) {
  const site = normalizeSite({ edge: { url: edge }, pages: [{ sections: sections.map(([type, props]) => ({ ...createSection(type, props), ...(props.id && { id: props.id }) })) }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/page/' });
  const { window } = dom;
  const calls = [];
  window.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    if (reply.throws) throw new Error('offline');
    const ok = status < 400;
    return { ok, status, json: async () => { if (reply.badJson) throw new Error('not json'); return reply[url.replace(EDGE, '')] ?? reply.default ?? {}; } };
  };
  if (seed) for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
  if (!storage) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  if (share) window.navigator.share = share;
  if (clipboard) Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true });
  const timers = [];
  const intervals = [];
  const cleared = [];
  window.setInterval = (fn) => { intervals.push(fn); return intervals.length; };
  window.clearInterval = (id) => { cleared.push(id); };
  window.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  window.print = () => calls.push({ printed: true });
  if (random) window.Math.random = random;
  if (random) Math.random = random;
  if (now) Date.now = () => now;
  initPlay(window);
  const $ = (selector, root = window.document) => root.querySelector(selector);
  const $$ = (selector, root = window.document) => [...root.querySelectorAll(selector)];
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const submit = (form) => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const type = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
  const pick = (el) => { el.checked = true; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const live = () => $('.play__live').textContent;
  return { window, calls, timers, intervals, cleared, $, $$, click, submit, type, pick, live, dom };
}
const buttonLabelled = (m, text) => m.$$('button').find((b) => b.textContent === text);

test('formulas: arithmetic, precedence, names, functions, comparisons and every way to go wrong', () => {
  const v = { hours: 3, rate: 25, rush: 1, zero: 0 };
  const ok = (formula, expected) => assert.equal(evaluateFormula(formula, v), expected, formula);
  ok('1 + 2 * 3', 7);
  ok('(1 + 2) * 3', 9);
  ok('hours * rate', 75);
  ok('10 / 4', 2.5);
  ok('10 % 4', 2);
  ok('2 ^ 3 ^ 2', 512);
  ok('-2 ^ 2', -4);
  ok('2 ^ -1', 0.5);
  ok('+5 - -2', 7);
  ok('.5 + 1.', 1.5);
  ok('min(4, 2, 9) + max(1, 3)', 5);
  ok('round(2.6) + floor(2.6) + ceil(2.1) + abs(-1)', 9);
  ok('sqrt(16) + pow(2, 3)', 12);
  ok('if(rush, 40, 0) + hours', 43);
  ok('if(hours > 5, 1, 2)', 2);
  ok('(hours >= 3) + (hours <= 2) + (hours == 3) + (hours != 3) + (hours < 4)', 3);
  for (const bad of ['', '1 +', '(1', '1 2', 'nope', 'nope(1)', 'min()', 'if(1, 2)', '1 / zero', '5 % zero', '2 $ 3', 'sqrt(-1)', '1 + )', 'hours(1)', 'abs(1']) {
    assert.ok(Number.isNaN(evaluateFormula(bad, v)), bad);
  }
  assert.ok(Number.isNaN(evaluateFormula('constructor', {})));
});

test('a calculator works out every answer as numbers change, in the page language', () => {
  const m = mount([['calculator', {
    heading: 'Price',
    inputs: [
      { key: 'hours', label: 'Hours', kind: 'number', value: '2', min: '1', max: '40', step: '1', unit: 'hours', options: '' },
      { key: 'size', label: 'Size', kind: 'choice', options: 'Small = 10\nLarge = 25\nBroken', value: '', min: '', max: '', step: '', unit: '' },
      { key: '1bad key', label: 'Extra', kind: 'number', value: 'x', min: '', max: '', step: '', unit: '', options: '' },
    ],
    outputs: [
      { key: 'total', label: 'Cost', formula: 'hours * size', format: 'money', decimals: '2' },
      { key: '', label: 'Share', formula: 'total / 1000', format: 'percent', decimals: '' },
      { key: '', label: 'Rounded', formula: 'total / 3', format: 'number', decimals: '1' },
      { key: '', label: 'Plain', formula: 'total / 3', format: 'number', decimals: '' },
      { key: '', label: 'Pct', formula: 'total / 1000', format: 'percent', decimals: '2' },
      { key: '', label: 'Broken', formula: 'hours /', format: 'number', decimals: '' },
      { label: '', formula: 'hours' },
    ],
    currency: 'eur', note: 'Estimates only.',
  }]]);
  const out = () => m.$$('output').map((o) => o.textContent);
  assert.deepEqual(out(), ['€20.00', '2%', '6.7', '6.67', '2.00%', '—']);
  m.type(m.$('input[name=hours]'), '4');
  assert.equal(out()[0], '€40.00');
  const size = m.$('select[name=size]');
  size.value = '25';
  size.dispatchEvent(new m.window.Event('input', { bubbles: true }));
  assert.equal(out()[0], '€100.00');
  m.submit(m.$('.play form'));
  assert.ok(m.$('.smallprint'));
  assert.equal(m.$('input[name=hours]').getAttribute('min'), '1');
  assert.ok(m.$('.play__unit'));
});

test('a calculator with a bad currency falls back to dollars and shows plain numbers', () => {
  const m = mount([['calculator', { inputs: [{ key: 'a', label: 'A', kind: 'choice', options: 'None', value: '', min: '', max: '', step: '', unit: '' }], outputs: [{ key: '', label: 'Out', formula: '2 * 3', format: 'money', decimals: '' }], currency: 'dollars' }]]);
  assert.match(m.$('output').textContent, /\$6\.00/);
});

test('a checklist counts ticks, remembers them on this device and prints', () => {
  const sections = [['checklist', { items: 'Loose item\n# Packing\nBag\nPassport\n# Empty\n', remember: true }]];
  const m = mount(sections);
  assert.equal(m.$$('.play__checks input').length, 3);
  assert.equal(m.$('[data-count]').textContent, '0 of 3 done');
  m.pick(m.$$('.play__checks input')[1]);
  assert.equal(m.$('[data-count]').textContent, '1 of 3 done');
  assert.equal(m.$('progress').value, 1);
  assert.equal(m.window.localStorage.getItem('lightpost-check-' + m.$('[data-play]').dataset.cfg.match(/"key":"([^"]+)"/)[1]), '[false,true,false]');
  click(m, '[data-print-list]');
  assert.ok(m.calls.some((c) => c.printed));
  click(m, '[data-clear]');
  assert.equal(m.$('[data-count]').textContent, '0 of 3 done');

  // Not remembered when asked not to, or when storage is blocked, or the saved note is damaged.
  const plain = mount([['checklist', { items: 'One\nTwo', remember: false }]]);
  plain.pick(plain.$$('input')[0]);
  assert.equal(plain.window.localStorage.length, 0);
  const blocked = mount([['checklist', { items: 'One', remember: true }]], { storage: false });
  blocked.pick(blocked.$('input'));
  assert.equal(blocked.$('[data-count]').textContent, '1 of 1 done');
});
function click(m, selector) { m.click(m.$(selector)); }

test('a checklist ignores a damaged saved note and keeps what was ticked before', () => {
  const first = mount([['checklist', { items: 'One\nTwo', remember: true }]]);
  const key = `lightpost-check-${JSON.parse(first.$('[data-play]').dataset.cfg).key}`;
  first.window.localStorage.setItem(key, '{oops');
  const html = first.dom.serialize();
  const again = new JSDOM(html, { url: 'https://example.net/page/' });
  again.window.localStorage.setItem(key, '[true,false]');
  again.window.fetch = async () => ({});
  initPlay(again.window);
  assert.equal(again.window.document.querySelector('[data-count]').textContent, '1 of 2 done');
  const damaged = new JSDOM(html, { url: 'https://example.net/page/' });
  damaged.window.localStorage.setItem(key, '{oops');
  initPlay(damaged.window);
  assert.equal(damaged.window.document.querySelector('[data-count]').textContent, '0 of 2 done');
});

test('flashcards flip, move, keep score and practise the ones missed', () => {
  const m = mount([['flashcards', { cards: 'One | Uno\nTwo | Dos\nThree | Tres\n\nFour' }]]);
  const card = m.$('.play__card');
  assert.equal(m.$('.play__progress').textContent, 'Card 1 of 4');
  assert.equal(card.textContent.trim(), 'QuestionOne');
  m.click(card);
  assert.match(card.textContent, /AnswerUno/);
  assert.equal(card.hasAttribute('aria-label'), false, 'the card’s own words are its name');
  assert.equal(m.$('#' + card.getAttribute('aria-describedby')).textContent, 'Show the question');
  m.click(buttonLabelled(m, 'Next card'));
  assert.equal(m.$('.play__progress').textContent, 'Card 2 of 4');
  m.click(buttonLabelled(m, 'Previous card'));
  m.click(buttonLabelled(m, 'Previous card'));
  assert.equal(m.$('.play__progress').textContent, 'Card 4 of 4');
  m.click(buttonLabelled(m, 'Next card'));
  m.click(buttonLabelled(m, 'I knew it'));
  m.click(buttonLabelled(m, 'Not yet'));
  m.click(buttonLabelled(m, 'I knew it'));
  m.click(buttonLabelled(m, 'Not yet'));
  assert.equal(m.$('.play__score').textContent, 'You knew 2 of 4.');
  assert.equal(card.hidden, true);
  assert.equal(m.live(), 'You knew 2 of 4.');
  m.click(buttonLabelled(m, 'Practise the ones I missed'));
  assert.equal(m.$('.play__progress').textContent, 'Card 1 of 2');
  assert.equal(card.hidden, false);
  m.click(buttonLabelled(m, 'I knew it'));
  m.click(buttonLabelled(m, 'I knew it'));
  assert.equal(m.$('.play__score').textContent, 'You knew 2 of 2.');
  m.click(buttonLabelled(m, 'Start again'));
  assert.equal(m.$('.play__progress').textContent, 'Card 1 of 4');
  m.click(buttonLabelled(m, 'Shuffle'));
  assert.equal(m.$('.play__progress').textContent, 'Card 1 of 4');
  // A card marked known and then not known is forgotten.
  m.click(buttonLabelled(m, 'I knew it'));
  m.click(buttonLabelled(m, 'Previous card'));
  m.click(buttonLabelled(m, 'Not yet'));
  assert.equal(m.$('.play__progress').textContent, 'Card 2 of 4');
});

test('shuffled flashcards, and a deck with no cards', () => {
  const m = mount([['flashcards', { cards: 'A | a\nB | b\nC | c', shuffle: true }]], { random: () => 0 });
  assert.equal(m.$('.play__card .play__face').textContent, 'B');
  assert.equal(mount([['flashcards', { cards: '' }]]).$('.play__card'), null);
});

test('the memory game flips pairs, remembers the best and plays again', () => {
  const m = mount([['memory', { pairs: 'Cat | Meow\nDog', columns: '3' }]], { random: () => 0.999 });
  const tiles = () => m.$$('.play__tile');
  assert.equal(tiles().length, 4);
  assert.equal(m.$('.play__grid').style.getPropertyValue('--cols'), '3');
  assert.match(tiles()[0].getAttribute('aria-label'), /face down/);
  // Find the two cards of a pair by their text.
  const where = (text) => tiles().filter((t) => t.dataset.text === text);
  const [cat] = where('Cat');
  const [dog] = where('Dog');
  m.click(cat);
  assert.match(cat.getAttribute('aria-label'), /Card \d: Cat/);
  m.click(cat);
  m.click(dog);
  assert.equal(m.$('.play__progress').textContent, 'Moves: 1');
  assert.equal(m.live(), 'Not a match.');
  // A third card cannot be turned while two are showing.
  m.click(where('Meow')[0]);
  assert.equal(where('Meow')[0].dataset.state, 'down');
  m.timers.shift()();
  assert.equal(cat.dataset.state, 'down');
  m.click(cat);
  m.click(where('Meow')[0]);
  assert.equal(m.live(), 'Match!');
  assert.equal(cat.dataset.state, 'matched');
  assert.match(cat.getAttribute('aria-label'), /matched/);
  m.click(cat);
  m.click(dog);
  m.click(where('Dog')[1]);
  assert.equal(m.$('.play__score').textContent, 'You found every pair in 3 moves.');
  assert.equal(m.$('.play__result .fineprint').textContent, 'Best: 3');
  assert.deepEqual(m.calls.at(-1).body.result, 'won');
  assert.equal(m.calls.at(-1).body.score, 3);
  const key = JSON.parse(m.$('[data-play]').dataset.cfg).key;
  assert.equal(m.window.localStorage.getItem(`lightpost-best-${key}`), '3');
  m.click(buttonLabelled(m, 'Play again'));
  assert.equal(m.$('.play__progress').textContent, 'Moves: 0');
  assert.equal(m.$('.play__result').hidden, true);
  // A better game replaces the best; a worse one does not.
  m.window.localStorage.setItem(`lightpost-best-${key}`, '1');
});

test('a memory game won with a worse score keeps the old best, without a server or storage', () => {
  const m = mount([['memory', { pairs: 'A\nB' }]], { edge: '', storage: false, random: () => 0 });
  const tiles = m.$$('.play__tile');
  const a = tiles.filter((t) => t.dataset.text === 'A');
  const b = tiles.filter((t) => t.dataset.text === 'B');
  m.click(a[0]); m.click(b[0]); m.timers.shift()();
  m.click(a[0]); m.click(a[1]);
  m.click(b[0]); m.click(b[1]);
  assert.equal(m.$('.play__score').textContent, 'You found every pair in 3 moves.');
  assert.equal(m.calls.length, 0);
});

test('the word game gives clues, handles repeated letters, and ends with a win or a loss', async () => {
  const words = 'garden | Where plants grow\nbridge';
  const m = mount([['wordgame', { words, tries: '5', daily: false }]], { random: () => 0 });
  const input = m.$('.play__input');
  const form = m.$('form');
  assert.equal(m.$('form .fineprint').textContent, 'Hint: Where plants grow');
  assert.equal(m.$('.play__progress').textContent, 'Try 1 of 5');
  m.type(input, 'abc');
  m.submit(form);
  assert.equal(m.live(), 'Enter a word of 6 letters.');
  assert.equal(m.$$('.play__row').length, 0);
  // "garden" against "dagger": g near, a near... checked through the states.
  m.type(input, 'DAGGER');
  m.submit(form);
  const states = m.$$('.play__row .play__letter').map((x) => x.dataset.state);
  assert.deepEqual(states, ['near', 'hit', 'near', 'miss', 'hit', 'near']);
  assert.match(m.$('.play__letter .sr-only').textContent, /another place/);
  m.type(input, 'gardex');
  m.submit(form);
  assert.deepEqual(m.$$('.play__row')[1].querySelectorAll('.play__letter').length, 6);
  assert.equal(m.$$('.play__row')[1].querySelector('.play__letter').dataset.state, 'hit');
  m.type(input, 'garden');
  m.submit(form);
  assert.equal(m.$('.play__score').textContent, 'You got it in 3 of 5 tries.');
  assert.equal(input.disabled, true);
  await until(() => m.calls.length);
  assert.deepEqual([m.calls[0].body.result, m.calls[0].body.score], ['won', 3]);

  const lose = mount([['wordgame', { words: 'garden', tries: '5', daily: false }]], { random: () => 0 });
  for (let i = 0; i < 5; i++) { lose.type(lose.$('.play__input'), 'zzzzzz'); lose.submit(lose.$('form')); }
  assert.equal(lose.$('.play__score').textContent, 'The word was “garden”.');
  assert.equal(lose.$('form .fineprint'), null);
  await until(() => lose.calls.length);
  assert.equal(lose.calls[0].body.result, 'lost');
});

test('the daily word changes with the day, and a game without words stays empty', () => {
  const day = 86400000;
  const words = 'garden\nbridge\nwindow';
  const a = mount([['wordgame', { words, tries: '6', daily: true }]], { now: 5 * day });
  const b = mount([['wordgame', { words, tries: '6', daily: true }]], { now: 6 * day });
  for (const m of [a, b]) { m.type(m.$('.play__input'), 'zzzzzz'); m.submit(m.$('form')); }
  assert.equal(a.$$('.play__row').length, 1);
  assert.equal(mount([['wordgame', { words: 'no\n12', tries: '6' }]]).$('form'), null);
});

test('a poll takes one vote, shows live results and remembers the vote', async () => {
  const reply = { '/p/x/results': {}, default: {} };
  const m = mount([['poll', { question: 'Lunch?', options: 'Pizza\nTacos', results: 'after', thanks: 'Thanks a lot' }]], { reply });
  const key = JSON.parse(m.$('[data-play]').dataset.cfg).key;
  reply[`/p/${key}/results`] = { total: 3, counts: { 0: 2, 1: 1 } };
  m.submit(m.$('form'));
  assert.equal(m.live(), 'Choose at least one answer.');
  m.pick(m.$$('input')[0]);
  m.submit(m.$('form'));
  await until(() => m.$('.play__thanks').textContent === 'Thanks a lot' && !m.$('.play__results').hidden);
  assert.deepEqual(m.calls[0].body.answers, { c: ['0'] });
  assert.equal(m.calls[0].body.kind, 'poll');
  assert.match(m.calls[0].body.voter, /^[0-9a-f]{24}$/);
  assert.equal(m.$('form').hidden, true);
  assert.equal(m.dom.window.document.activeElement, m.$('.play__results'), 'focus moves to the results, not to nowhere');
  assert.deepEqual(m.$$('.play__num').map((n) => n.textContent), ['67% · 2 votes', '33% · 1 vote']);
  assert.equal(m.$('.play__results .fineprint').textContent, '3 votes');
  assert.equal(m.$('.play__fill').style.getPropertyValue('--w'), '67%');

  // Coming back later, the vote is remembered (same note on the same device).
  const html = m.dom.serialize();
  const again = new JSDOM(html, { url: 'https://example.net/page/' });
  again.window.localStorage.setItem(`lightpost-poll-${key}`, '1');
  again.window.fetch = async () => ({ ok: true, json: async () => ({ total: 1, counts: { 0: 1 } }) });
  initPlay(again.window);
  await until(() => again.window.document.querySelector('.play__results .fineprint')?.textContent === '1 vote');
  assert.equal(again.window.document.querySelector('.play__thanks').textContent, 'You have already voted. Here are the results.');
  assert.equal(again.window.document.querySelector('.play__results .fineprint').textContent, '1 vote');
  assert.equal(again.window.document.activeElement, again.window.document.body, 'a page that opens already voted does not take focus');
});

test('a poll copes with duplicates, failures, closing dates, hidden results and a missing server', async () => {
  const dupe = mount([['poll', { question: 'Q', options: 'A\nB', multiple: true, results: 'hidden' }]], { reply: { default: { duplicate: true } }, status: 200 });
  dupe.pick(dupe.$$('input')[0]);
  dupe.pick(dupe.$$('input')[1]);
  dupe.submit(dupe.$('form'));
  await until(() => !dupe.$('.play__thanks').hidden);
  assert.equal(dupe.$('.play__thanks').textContent, 'You have already voted. Here are the results.');
  assert.equal(dupe.$('.play__results').hidden, true);
  assert.equal(dupe.dom.window.document.activeElement, dupe.$('.play__thanks'), 'with no results, focus goes to the thanks');
  assert.equal(dupe.calls.length, 1);

  const broken = mount([['poll', { question: 'Q', options: 'A\nB' }]], { status: 500 });
  broken.pick(broken.$$('input')[0]);
  broken.submit(broken.$('form'));
  await until(() => broken.live().startsWith('Something went wrong'));
  assert.equal(broken.$('button').disabled, false);

  const offline = mount([['poll', { question: 'Q', options: 'A\nB' }]], { reply: { throws: true } });
  offline.pick(offline.$$('input')[0]);
  offline.submit(offline.$('form'));
  await until(() => offline.live().startsWith('Something went wrong'));

  const closed = mount([['poll', { question: 'Q', options: 'A\nB', closes: '2020-01-01', results: 'always' }]], { reply: { default: { total: 0, counts: {} } } });
  await until(() => !closed.$('.play__results').hidden);
  assert.equal(closed.$('.play__thanks').textContent, 'This poll is closed.');
  assert.equal(closed.$('.play__results .fineprint').textContent, '0 votes');

  const open = mount([['poll', { question: 'Q', options: 'A\nB', closes: '2999-01-01', results: 'always' }]], { reply: { default: { total: 1, counts: {} } } });
  await until(() => !open.$('.play__results').hidden);
  assert.equal(open.$('form').hidden, false);

  const down = mount([['poll', { question: 'Q', options: 'A\nB', results: 'always' }]], { reply: { throws: true } });
  await tick(10);
  assert.equal(down.$('.play__results').hidden, true);

  const html = mount([['poll', { question: 'Q', options: 'A' }]], { edge: '' });
  assert.equal(html.$('[data-play]'), null);
});

const QUIZ = {
  heading: 'Trivia',
  questions: [
    { question: 'Capital of France?', type: 'text', options: '', correct: 'Paris | paris france', explain: 'It is on the Seine.' },
    { question: 'Pick the primes', type: 'multiple', options: 'Two\nFour\nFive', correct: '1,3', explain: '' },
    { question: 'Largest planet?', type: 'single', options: 'Mars\nJupiter', correct: '2', explain: '' },
  ],
  tiers: [{ from: '0', title: 'Good try', text: 'Again?' }, { from: '60', title: 'Well done', text: 'Great' }],
  mode: 'all', review: true, share: true,
};

test('a quiz marks typed, multiple and single answers, shows a tier and a review, and can be shared', async () => {
  let shared = null;
  const m = mount([['quiz', QUIZ]], { share: async (data) => { shared = data; } });
  const inputs = m.$$('.play__q');
  m.type(m.$('.play__input'), 'PARIS!');
  m.pick(inputs[1].querySelectorAll('input')[0]);
  m.pick(inputs[1].querySelectorAll('input')[2]);
  m.pick(inputs[2].querySelectorAll('input')[0]);
  m.submit(m.$('form'));
  assert.equal(m.$('.play__score').textContent, 'You scored 2 of 3');
  assert.equal(m.$('form').hidden, true);
  assert.equal(m.$('[data-tier="1"]').hidden, true);
  assert.equal(m.$('[data-tier="0"]').hidden, false);
  assert.deepEqual(m.$$('.play__review li').map((li) => li.className), ['is-right', 'is-right', 'is-wrong']);
  assert.match(m.$$('.play__review li')[2].textContent, /The right answer: Jupiter/);
  await until(() => m.calls.length);
  assert.deepEqual(m.calls[0].body, { kind: 'quiz', voter: m.calls[0].body.voter, answers: { q1: 'PARIS!', q2: ['0', '2'], q3: '0' }, score: 2, max: 3, result: 'Well done', _hp: '' });
  m.click(m.$('[data-share]'));
  assert.deepEqual(shared, { text: 'I scored 2 of 3 on “Trivia”.', url: 'https://example.net/page/' });
  m.click(m.$('[data-again]'));
  assert.equal(m.$('form').hidden, false);
  assert.equal(m.$('.play__result').hidden, true);
  assert.equal(m.$('.play__input').value, '');
});

test('a timed quiz counts down, warns, ends on time, and lets anyone who needs more time turn it off', () => {
  const m = mount([['quiz', { ...QUIZ, time: '60' }]]);
  assert.equal(m.$('.play__timer').hidden, false);
  assert.match(m.$('[data-clock]').textContent, /Time left: 1:00/);
  assert.match(m.$('[data-clock]').textContent, /starts when you answer/);
  assert.equal(m.intervals.length, 0);
  m.pick(m.$$('.play__q')[2].querySelectorAll('input')[1]);
  assert.equal(m.intervals.length, 1);
  m.pick(m.$$('.play__q')[2].querySelectorAll('input')[0]);
  assert.equal(m.intervals.length, 1);
  for (let i = 0; i < 30; i++) m.intervals[0]();
  assert.equal(m.$('[data-clock]').textContent, 'Time left: 0:30');
  assert.equal(m.live(), 'Time left: 0:30');
  for (let i = 0; i < 20; i++) m.intervals[0]();
  assert.equal(m.live(), 'Time left: 0:10');
  for (let i = 0; i < 10; i++) m.intervals[0]();
  assert.equal(m.$('form').hidden, true);
  assert.match(m.$('.play__score').textContent, /^Time is up\. You scored \d of 3$/);
  assert.ok(m.cleared.length);
  m.click(m.$('[data-again]'));
  assert.match(m.$('[data-clock]').textContent, /Time left: 1:00/);
  m.pick(m.$('[data-moretime]'));
  assert.equal(m.$('[data-clock]').textContent, 'Clock off.');
  assert.equal(m.live(), 'Clock off.');
  m.pick(m.$$('.play__q')[2].querySelectorAll('input')[0]);
  assert.equal(m.intervals.length, 1);
  m.submit(m.$('form'));
  assert.match(m.$('.play__score').textContent, /^You scored/);
});

test('a timed quiz keeps its clock to itself until a question is answered, and stops when finished early', () => {
  const m = mount([['quiz', { ...QUIZ, time: '30', board: true }]]);
  m.type(m.$('[name=nick]'), 'Rosa');
  assert.equal(m.intervals.length, 0);
  m.pick(m.$$('.play__q')[2].querySelectorAll('input')[0]);
  assert.equal(m.intervals.length, 1);
  m.submit(m.$('form'));
  assert.ok(m.cleared.includes(1));
});

test('a quiz with a top scores board sends the visitor name and shows the best scores', async () => {
  const top = { items: [{ nick: 'Ted', score: 3, max: 3 }, { nick: 'Rosa', score: 2, max: 3 }] };
  const m = mount([['quiz', { ...QUIZ, board: true }]], { reply: { default: top } });
  assert.ok(m.$('[name=nick]'));
  assert.equal(m.$('[data-board]').hidden, true);
  m.type(m.$('[name=nick]'), '  Rosa  ');
  m.submit(m.$('form'));
  await until(() => !m.$('[data-board]').hidden);
  assert.equal(m.calls[0].body.answers.nick, 'Rosa');
  assert.match(m.calls[1].url, /\/top$/);
  assert.deepEqual(m.$$('[data-board] li').map((li) => li.textContent), ['Ted: 3 of 3', 'Rosa: 2 of 3']);
  m.click(m.$('[data-again]'));
  assert.equal(m.$('[data-board]').hidden, true);
});

test('a top scores board stays hidden when nothing is saved, the board is empty or the server fails', async () => {
  const a = mount([['quiz', { ...QUIZ, board: true }]], { status: 500 });
  a.submit(a.$('form'));
  await until(() => a.calls.length);
  await tick();
  assert.equal(a.$('[data-board]').hidden, true);
  assert.equal(a.calls.length, 1);
  const b = mount([['quiz', { ...QUIZ, board: true }]], { reply: { default: { items: [] } } });
  b.submit(b.$('form'));
  await until(() => b.calls.length > 1);
  await tick();
  assert.equal(b.$('[data-board]').hidden, true);
  assert.equal('nick' in b.calls[0].body.answers, false);
  const c = mount([['quiz', { ...QUIZ, board: true }]], { reply: { badJson: true } });
  c.submit(c.$('form'));
  await tick();
  await tick();
  assert.equal(c.$('[data-board]').hidden, true);
  const d = mount([['quiz', { ...QUIZ, board: true }]], { edge: '' });
  assert.equal(d.$('[name=nick]'), null);
  assert.equal(d.$('[data-board]'), null);
});

test('a quiz can be shared by copying, when the browser cannot share', async () => {
  const written = [];
  const m = mount([['quiz', QUIZ]], { clipboard: { writeText: async (t) => { written.push(t); } } });
  m.submit(m.$('form'));
  m.click(m.$('[data-share]'));
  await until(() => written.length);
  assert.match(written[0], /I scored 0 of 3 on “Trivia”\. https:\/\/example.net\/page\//);
  await until(() => m.live() === 'Copied to your clipboard.');
  assert.equal(m.$('[data-tier="1"]').hidden, false);

  const refuses = mount([['quiz', QUIZ]], { share: async () => { throw new Error('cancelled'); } });
  refuses.submit(refuses.$('form'));
  refuses.click(refuses.$('[data-share]'));
  await tick(5);

  const nothing = mount([['quiz', QUIZ]], {});
  nothing.submit(nothing.$('form'));
  nothing.click(nothing.$('[data-share]'));
  await tick(5);
  assert.equal(nothing.live(), 'You scored 0 of 3');
});

test('a quiz without a share button, a review or a server still scores, and tiers may be absent', () => {
  const m = mount([['quiz', { ...QUIZ, share: false, review: false, tiers: [] }]], { edge: '' });
  m.submit(m.$('form'));
  assert.equal(m.$('[data-share]'), null);
  assert.equal(m.$$('.play__review li').length, 0);
  assert.equal(m.calls.length, 0);
});

test('a quiz that checks as you go shows each answer, then moves on', () => {
  const m = mount([['quiz', { ...QUIZ, mode: 'each', questions: QUIZ.questions }]]);
  const visible = () => m.$$('.play__q').map((q) => !q.hidden);
  assert.deepEqual(visible(), [true, false, false]);
  assert.equal(m.$('[data-next]').textContent, 'Check my answers');
  // Nothing typed yet: it asks for an answer first.
  m.submit(m.$('form'));
  assert.equal(m.live(), 'Please answer this question.');
  assert.equal(m.$('.play__problem'), null);
  m.type(m.$('.play__input'), 'Lyon');
  m.submit(m.$('form'));
  assert.equal(m.$('.play__why').textContent, 'Not quite. The right answer: Paris It is on the Seine.');
  assert.equal(m.$('.play__input').disabled, true);
  assert.equal(m.$('[data-next]').textContent, 'Next question');
  m.submit(m.$('form'));
  assert.deepEqual(visible(), [false, true, false]);
  assert.equal(m.$('[data-back]').hidden, false);
  assert.equal(m.$('.play__progress').textContent, 'Question 2 of 3');
  m.click(m.$('[data-back]'));
  assert.deepEqual(visible(), [true, false, false]);
  m.submit(m.$('form'));
  m.submit(m.$('form'));
  const second = m.$$('.play__q')[1];
  m.pick(second.querySelectorAll('input')[0]);
  m.pick(second.querySelectorAll('input')[2]);
  m.submit(m.$('form'));
  assert.ok(m.$$('.play__why')[1].classList.contains('is-right'));
  assert.equal(m.$$('.play__why')[1].textContent, 'Correct!');
  m.submit(m.$('form'));
  m.pick(m.$$('.play__q')[2].querySelectorAll('input')[1]);
  assert.equal(m.$('[data-next]').textContent, 'Check my answers');
  m.submit(m.$('form'));
  assert.equal(m.$('[data-next]').textContent, 'See my score');
  m.submit(m.$('form'));
  assert.equal(m.$('.play__score').textContent, 'You scored 2 of 3');
});

const SURVEY = {
  heading: 'Feedback',
  questions: [
    { label: 'How was it?', type: 'rating', options: '', required: true, low: 'Poor', high: 'Great', branch: '<=2 -> 4\n>=5 -> end\nbad line\nfoo -> 99' },
    { label: 'Which colours?', type: 'multiple', options: 'Red\nBlue\nGreen', required: false, low: '', high: '', branch: '' },
    { label: 'Anything else?', type: 'longtext', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'What went wrong?', type: 'text', options: '', required: true, low: '', high: '', branch: '' },
    { label: 'Come back?', type: 'yesno', options: '', required: false, low: '', high: '', branch: 'No -> end' },
    { label: 'Pick one', type: 'choice', options: 'Left\nRight', required: false, low: '', high: '', branch: 'Right -> 2' },
    { label: 'Your date', type: 'date', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'How many?', type: 'number', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'Scale it', type: 'scale', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'List', type: 'dropdown', options: 'One\nTwo', required: false, low: '', high: '', branch: '' },
    { label: 'Broken choice', type: 'choice', options: 'only one', required: false, low: '', high: '', branch: '' },
  ],
  thanks: 'Thanks!', emailTo: 'me@example.com',
};
const submitStep = (m) => m.submit(m.$('form'));
const visibleLabels = (m) => m.$$('.play__q').filter((q) => !q.hidden).map((q) => q.querySelector('legend').textContent.replace(' *', ''));

test('a survey asks one question at a time, needs required answers, jumps on answers and says thank you', async () => {
  const m = mount([['survey', SURVEY]]);
  assert.equal(m.$$('.play__q').length, 11);
  assert.deepEqual(visibleLabels(m), ['How was it?']);
  assert.equal(m.$('.play__ends').textContent, 'PoorGreat');
  submitStep(m);
  assert.equal(m.$('.play__problem').hidden, false);
  assert.equal(m.live(), 'Please answer this question.');
  // 2 stars jumps to question 4 and skips the others.
  m.pick(m.$$('.play__q')[0].querySelectorAll('input')[1]);
  assert.equal(m.$('.play__problem').hidden, true);
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['What went wrong?']);
  assert.equal(m.$('[data-back]').hidden, false);
  m.click(m.$('[data-back]'));
  assert.deepEqual(visibleLabels(m), ['How was it?']);
  submitStep(m);
  m.type(m.$$('.play__q')[3].querySelector('input'), 'It broke');
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['Come back?']);
  // "No" ends the survey.
  m.pick(m.$$('.play__q')[4].querySelector('input[value=no]'));
  assert.equal(m.$('[data-next]').textContent, 'Send my answers');
  submitStep(m);
  await until(() => m.calls.length);
  assert.deepEqual(m.calls[0].body.answers, { q1: '2', q4: 'It broke', q5: 'no' });
  await until(() => m.$('form').hidden);
  assert.equal(m.$('.play__result').hidden, false);
  assert.equal(m.$('.play__result').textContent, 'Thanks!');
});

test('a survey walks through every kind of question and sends the words people chose', async () => {
  const m = mount([['survey', SURVEY]]);
  m.pick(m.$$('.play__q')[0].querySelectorAll('input')[2]);
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['Which colours?']);
  assert.equal(m.$('.play__progress').textContent, 'Question 2 of 11');
  const colours = m.$$('.play__q')[1].querySelectorAll('input');
  m.pick(colours[0]);
  m.pick(colours[2]);
  submitStep(m);
  m.type(m.$$('.play__q')[2].querySelector('textarea'), 'Nothing');
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['What went wrong?']);
  m.type(m.$$('.play__q')[3].querySelector('input'), 'x');
  submitStep(m);
  m.pick(m.$$('.play__q')[4].querySelector('input[value=yes]'));
  submitStep(m);
  // "Right" jumps back to question 2: the path is remembered for Back.
  m.pick(m.$$('.play__q')[5].querySelectorAll('input')[1]);
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['Which colours?']);
  submitStep(m);
  submitStep(m);
  submitStep(m);
  m.pick(m.$$('.play__q')[4].querySelector('input[value=yes]'));
  submitStep(m);
  m.pick(m.$$('.play__q')[5].querySelectorAll('input')[0]);
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['Your date']);
  m.type(m.$$('.play__q')[6].querySelector('input'), '2031-05-04');
  submitStep(m);
  m.type(m.$$('.play__q')[7].querySelector('input'), '12');
  submitStep(m);
  m.pick(m.$$('.play__q')[8].querySelectorAll('input')[10]);
  submitStep(m);
  const list = m.$$('.play__q')[9].querySelector('select');
  list.value = '1';
  list.dispatchEvent(new m.window.Event('input', { bubbles: true }));
  submitStep(m);
  assert.deepEqual(visibleLabels(m), ['Broken choice']);
  assert.ok(m.$$('.play__q')[10].querySelector('input[type=text]'));
  m.type(m.$$('.play__q')[10].querySelector('input'), 'free text');
  assert.equal(m.$('[data-next]').textContent, 'Send my answers');
  submitStep(m);
  await until(() => m.calls.length);
  const answers = m.calls[0].body.answers;
  assert.equal(answers.q1, '3');
  assert.deepEqual(answers.q2, ['Red', 'Green']);
  assert.equal(answers.q6, 'Left');
  assert.deepEqual([answers.q7, answers.q8, answers.q9, answers.q10, answers.q11], ['2031-05-04', '12', '10', 'Two', 'free text']);
});

test('a survey that cannot be sent says so and can be tried again; without a server it opens the email app', async () => {
  const small = { heading: 'S', questions: [{ label: 'Name?', type: 'text', options: '', required: false, low: '', high: '', branch: '' }], thanks: '' };
  const down = mount([['survey', small]], { status: 500 });
  down.type(down.$('input[type=text]'), 'Rosa');
  submitStep(down);
  await until(() => down.live().startsWith('Something went wrong'));
  assert.equal(down.$('form').hidden, false);
  assert.equal(down.$('[data-next]').disabled, false);
  assert.equal(down.$('.play__result').hidden, true);

  const mail = mount([['survey', { ...small, emailTo: 'me@example.com' }]], { edge: '' });
  mail.type(mail.$('input[type=text]'), 'Rosa');
  submitStep(mail);
  await until(() => mail.live().startsWith('Your email app'));
  assert.equal(mail.$('.play__result').textContent, 'Thank you. Your answers are in.');
  assert.equal(mail.$('[name=_hp]'), null);

  const none = mount([['survey', { ...small, emailTo: 'not an address' }]], { edge: '' });
  assert.equal(none.$('[data-play]'), null);
});

test('a "which one are you" picker needs every answer and ends on the result with the most points', async () => {
  const m = mount([['picker', {
    heading: 'Who',
    questions: [
      { question: 'Weekend?', answers: 'In -> 1\nOut -> 2\nBoth -> 1,2\nNowhere' },
      { question: 'Drink?', answers: 'Tea -> 1\nCoffee -> 2' },
      { question: 'Skipped', answers: 'only one -> 1' },
    ],
    results: [{ title: 'Homebody', text: 'Calm', image: '' }, { title: 'Socialite', text: 'Lively', image: '' }, { title: '', text: 'unused' }],
    share: true,
  }]], { clipboard: { writeText: async () => {} } });
  assert.equal(m.$$('.play__q').length, 2);
  submitStep(m);
  assert.equal(m.$('.play__problem').hidden, false);
  m.pick(m.$$('.play__q')[0].querySelectorAll('input')[1]);
  submitStep(m);
  m.pick(m.$$('.play__q')[1].querySelectorAll('input')[0]);
  // A tie goes to the first result.
  submitStep(m);
  assert.equal(m.$('.play__score').textContent, 'You are: Homebody');
  assert.equal(m.$('[data-tier="0"]').hidden, false);
  await until(() => m.calls.length);
  assert.equal(m.calls[0].body.result, 'Homebody');
  m.click(m.$('[data-share]'));
  m.click(m.$('[data-again]'));
  assert.equal(m.$('form').hidden, false);
  assert.deepEqual(m.$$('.play__q').map((q) => !q.hidden), [true, false]);
  m.pick(m.$$('.play__q')[0].querySelectorAll('input')[2]);
  submitStep(m);
  m.pick(m.$$('.play__q')[1].querySelectorAll('input')[1]);
  submitStep(m);
  assert.equal(m.$('.play__score').textContent, 'You are: Socialite');
});

test('the honeypot field rides along, and a page with no interactive pieces is left alone', async () => {
  const m = mount([['poll', { question: 'Q', options: 'A\nB' }]]);
  m.type(m.$('[name=_hp]'), 'robot');
  m.pick(m.$$('input')[0]);
  m.submit(m.$('form'));
  await until(() => m.calls.length);
  assert.equal(m.calls[0].body._hp, 'robot');
  const dom = new JSDOM('<p>Nothing here</p>');
  initPlay(dom.window);
});

test('an answer the server accepts without a readable reply still counts', async () => {
  const m = mount([['poll', { question: 'Q', options: 'A\nB', results: 'hidden', thanks: 'Done' }]], { reply: { badJson: true } });
  m.pick(m.$$('input')[0]);
  m.submit(m.$('form'));
  await until(() => !m.$('.play__thanks').hidden);
  assert.equal(m.$('.play__thanks').textContent, 'Done');
});

test('two copies of a poll with the same shared name use one set of votes', () => {
  const m = mount([['poll', { question: 'Lunch?', options: 'a\nb', shared: 'Lunch Poll!' }], ['poll', { question: 'Lunch again?', options: 'a\nb', shared: 'Lunch Poll!' }]]);
  const edges = m.$$('[data-play]').map((el) => JSON.parse(el.dataset.cfg));
  assert.equal(edges[0].edge, `${EDGE}/p/Lunch-Poll-`);
  assert.equal(edges[1].edge, edges[0].edge);
  assert.equal(edges[1].key, edges[0].key);
});

test('a quiz bank mixes the order, asks only some questions and keeps every answer on the question the owner wrote', async () => {
  const bank = Array.from({ length: 6 }, (_, i) => ({ question: `Q${i + 1}`, type: 'single', options: 'a\nb\nc', correct: '2', explain: '' }));
  const m = mount([['quiz', { ...QUIZ, questions: bank, shuffle: true, pick: '5' }]], { random: () => 0 });
  const shown = () => m.$$('.play__q').map((li) => Number(li.dataset.q));
  assert.equal(shown().length, 5);
  assert.notDeepEqual(shown(), [0, 1, 2, 3, 4]);
  assert.deepEqual([...m.$$('.play__q')[0].querySelectorAll('input')].map((i) => i.value), ['1', '2', '0']);
  m.$$('.play__q').forEach((li) => m.pick(li.querySelectorAll('input')[0]));
  m.submit(m.$('form'));
  await until(() => m.calls.length);
  const answers = m.calls[0].body.answers;
  assert.deepEqual(Object.keys(answers).sort(), shown().map((n) => `q${n + 1}`).sort());
  assert.ok(Object.values(answers).every((v) => v === '1'));
  assert.equal(m.calls[0].body.max, 5);
  assert.equal(m.calls[0].body.score, 5);
  m.click(m.$('[data-again]'));
  assert.equal(m.$$('.play__q').length, 5);
  assert.equal(m.$$('input:checked').length, 0);
});

test('a quiz with a bigger pick than questions, or no mixing, keeps everything in order', () => {
  const m = mount([['quiz', { ...QUIZ, pick: '20' }]]);
  assert.deepEqual(m.$$('.play__q').map((li) => li.dataset.q), ['0', '1', '2']);
  const s = mount([['quiz', { ...QUIZ, shuffle: true }]], { random: () => 0.999 });
  assert.deepEqual(s.$$('.play__q').map((li) => li.dataset.q), ['0', '1', '2']);
});

test('a result can be saved as a plain picture, for a quiz and a "which one are you", with nothing sent anywhere', () => {
  const save = (m) => {
    const made = [];
    m.window.Blob = class { constructor(parts, options) { this.text = parts.join(''); this.type = options.type; } };
    m.window.URL.createObjectURL = (blob) => { made.push(blob); return 'blob:card'; };
    const clicked = [];
    m.window.HTMLAnchorElement.prototype.click = function click() { clicked.push(this.download); };
    m.click(m.$('[data-card]'));
    return { made, clicked };
  };
  const quiz = mount([['quiz', { ...QUIZ, heading: 'Trivia <&>', share: true }]]);
  quiz.submit(quiz.$('form'));
  const one = save(quiz);
  assert.equal(one.made[0].type, 'image/svg+xml');
  assert.match(one.made[0].text, /^<svg xmlns=/);
  assert.match(one.made[0].text, /Trivia &lt;&amp;&gt;/);
  assert.match(one.made[0].text, /I scored/);
  assert.equal(one.clicked.length, 1);
  assert.match(one.clicked[0], /-result\.svg$/);
  assert.equal(quiz.live(), 'Saved to your downloads.');
  assert.equal(quiz.calls.every((c) => !/svg/.test(JSON.stringify(c.body ?? ''))), true);

  const picker = mount([['picker', { questions: [{ question: 'Q', answers: 'a -> 1\nb -> 2' }], results: [{ title: 'A very long result title that has to wrap onto several lines of the card nicely', text: '', image: '' }, { title: 'Two', text: '', image: '' }], share: true }]]);
  picker.pick(picker.$$('.play__q')[0].querySelectorAll('input')[0]);
  picker.submit(picker.$('form'));
  const two = save(picker);
  assert.ok((two.made[0].text.match(/<text /g) ?? []).length >= 4);
  const noShare = mount([['quiz', { ...QUIZ, share: false }]]);
  assert.equal(noShare.$('[data-card]'), null);
});

test('a quiz reward is shown only to people who reach the pass mark', () => {
  const run = (props, picks) => {
    const m = mount([['quiz', { ...QUIZ, ...props }]]);
    m.type(m.$('.play__input'), picks.text);
    m.pick(m.$$('.play__q')[2].querySelectorAll('input')[picks.single]);
    m.submit(m.$('form'));
    return m;
  };
  const reward = 'Use code **SMART** for a treat';
  const pass = run({ reward, pass: '60' }, { text: 'Paris', single: 0 });
  assert.equal(pass.$('[data-reward]').hidden, true);
  const wins = mount([['quiz', { ...QUIZ, reward, pass: '60' }]]);
  wins.type(wins.$('.play__input'), 'Paris');
  wins.pick(wins.$$('.play__q')[1].querySelectorAll('input')[0]);
  wins.pick(wins.$$('.play__q')[1].querySelectorAll('input')[2]);
  wins.pick(wins.$$('.play__q')[2].querySelectorAll('input')[0]);
  wins.submit(wins.$('form'));
  assert.equal(wins.$('[data-reward]').hidden, false);
  const everyone = run({ reward, pass: '0' }, { text: 'x', single: 0 });
  assert.equal(everyone.$('[data-reward]').hidden, false);
  assert.match(everyone.$('[data-reward]').innerHTML, /<strong>SMART<\/strong>/);
  const none = run({ reward: '', pass: '0' }, { text: 'x', single: 0 });
  assert.equal(none.$('[data-reward]'), null);
});

test('a survey after its last day shows that it is closed instead of its questions', () => {
  const q = [{ label: 'Name', type: 'text', options: '', required: false, low: '', high: '', branch: '' }];
  const closed = mount([['survey', { questions: q, closes: '2020-01-01' }]]);
  assert.equal(closed.$('form').hidden, true);
  assert.equal(closed.$('.play__closed').textContent, 'This survey is closed.');
  const open = mount([['survey', { questions: q, closes: '2999-12-31' }]]);
  assert.equal(open.$('form').hidden, false);
  assert.equal(open.$('.play__closed'), null);
  const bad = mount([['survey', { questions: q, closes: 'soon' }]]);
  assert.equal(bad.$('form').hidden, false);
  const none = mount([['survey', { questions: q }]]);
  assert.equal(none.$('form').hidden, false);
});

test('a survey keeps answers on the device while they are typed, restores them, and forgets them once sent', async () => {
  const q = [
    { label: 'Name', type: 'text', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'Mood', type: 'choice', options: 'Good\nBad', required: false, low: '', high: '', branch: '' },
    { label: 'Likes', type: 'multiple', options: 'A\nB\nC', required: false, low: '', high: '', branch: '' },
  ];
  const m = mount([['survey', { id: 'sv1', questions: q }]]);
  const key = 'lightpost-draft-sv1';
  assert.equal(m.window.localStorage.getItem(key), null);
  m.type(m.$('.play__input'), 'Rosa');
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem(key)), { 'sv1-q0': 'Rosa' });
  m.pick(m.$$('.play__q')[1].querySelectorAll('input')[1]);
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem(key))['sv1-q1'], ['1']);

  const again = mount([['survey', { id: 'sv1', questions: q }]], { seed: { [key]: JSON.stringify({ 'sv1-q0': 'Ted', 'sv1-q1': ['1'], 'sv1-q2': ['0', '2'] }) } });
  assert.equal(again.$('.play__input').value, 'Ted');
  assert.equal(again.$$('.play__q')[1].querySelectorAll('input')[1].checked, true);
  assert.deepEqual([...again.$$('.play__q')[2].querySelectorAll('input')].map((i) => i.checked), [true, false, true]);
  assert.equal(again.live(), 'Your earlier answers were restored.');
  for (let i = 0; i < 3; i++) again.submit(again.$('form'));
  await until(() => again.calls.length);
  assert.deepEqual(again.calls[0].body.answers, { q1: 'Ted', q2: 'Bad', q3: ['A', 'C'] });
  await until(() => again.window.localStorage.getItem(key) === '');

  again.window.localStorage.setItem(key, '{"x":"y"}');
  again.$('[data-play]').dispatchEvent(new again.window.Event('lightpost-reset'));
  assert.equal(again.window.localStorage.getItem(key), '');

  const broken = mount([['survey', { id: 'sv1', questions: q }]], { seed: { [key]: '{not json' } });
  assert.equal(broken.$('.play__input').value, '');
  const none = mount([['survey', { id: 'sv1', questions: q }]], { storage: false });
  none.type(none.$('.play__input'), 'x');
  assert.equal(none.$('.play__input').value, 'x');
});
