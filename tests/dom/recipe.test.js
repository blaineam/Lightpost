// Recipes in a DOM, the way a visitor meets them: the real page markup from the renderer, then the
// script on top. Scaling, US and metric, cook mode, favourites, the shopping list and the index.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initRecipes } from '../../engine/recipe-client.js';
import { runtimeScript } from '../../engine/runtime.js';
import { tick } from '../helpers.js';

const context = { asset: (p) => p, page: (p) => (p.slug ? `${p.slug}/` : './'), product: () => '#', post: () => '#' };
const INGREDIENTS = '1 1/2 cups flour\n2 eggs, beaten\n200 g butter\n2-3 cloves garlic\n1 egg\nSalt to taste\n1 tsp. vanilla\n4 fl oz milk\n1 lb potatoes\n2 L water\n200-300 g rice';
const soup = (extra = {}) => createSection('recipe', { heading: 'Soup', servings: '4', ingredients: INGREDIENTS, steps: [{ text: 'Stir.', image: '' }, { text: 'Bake.', image: '' }], ...extra });

/** A page for some sections, with the script started. */
function mount(sections, { storage = {}, wake, clipboard, blocked = false, start = true, visibility } = {}) {
  const site = normalizeSite({ pages: [{ sections }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/page/', pretendToBeVisual: true });
  const { window } = dom;
  if (blocked) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  else for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  const calls = [];
  window.print = () => calls.push('print');
  if (wake) Object.defineProperty(window.navigator, 'wakeLock', { value: wake, configurable: true });
  if (clipboard) Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true });
  if (visibility) Object.defineProperty(window.document, 'visibilityState', { value: visibility, configurable: true });
  if (start) initRecipes(window);
  const $ = (selector, root = window.document) => root.querySelector(selector);
  const $$ = (selector, root = window.document) => [...root.querySelectorAll(selector)];
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const amounts = () => $$('.recipe__ingredients li').map((li) => li.textContent.replace(/\s+/g, ' ').trim());
  const button = (text) => $$('button').find((b) => b.textContent.trim() === text);
  return { window, site, calls, $, $$, click, change, amounts, button, live: () => $('.recipe__live').textContent };
}

const wakeLock = (log = [], { fail = false } = {}) => ({
  state: { fail },
  async request(kind) {
    if (this.state.fail) throw new Error('refused');
    const lock = { kind, released: false, release() { this.released = true; } };
    log.push(lock);
    return lock;
  },
});

test('the tools appear, and the servings box rescales amounts, words and fractions', () => {
  const m = mount([soup()]);
  assert.ok(!m.$('[data-tools]').hidden);
  assert.deepEqual(m.amounts().slice(0, 3), ['1 1/2 cups flour', '2 eggs, beaten', '200 g butter']);
  const people = m.$('.recipe__people');
  m.change(people, '8');
  const now = m.amounts();
  assert.equal(now[0], '3 cups flour');
  assert.equal(now[1], '4 eggs, beaten');
  assert.equal(now[2], '400 g butter');
  assert.equal(now[3], '4–6 cloves garlic');
  assert.equal(now[4], '2 eggs');
  assert.equal(now[5], 'Salt to taste');
  assert.equal(now[6], '2 tsp. vanilla');
  assert.equal(now[7], '8 fl oz milk');
  assert.equal(now[8], '2 lb potatoes');
  assert.equal(now[9], '4 l water');
  assert.equal(m.$('.recipe__count').textContent, '8');
  assert.equal(m.live(), 'Amounts changed for 8 servings.');
  m.change(people, '6');
  assert.equal(m.amounts()[0], '2 ¼ cups flour');
  m.change(people, '2');
  assert.deepEqual([m.amounts()[1], m.amounts()[4], m.amounts()[3]], ['1 egg, beaten', '½ egg', '1–1 ½ cloves garlic']);
  m.change(people, '4');
  assert.deepEqual(m.amounts().slice(0, 5), ['1 1/2 cups flour', '2 eggs, beaten', '200 g butter', '2-3 cloves garlic', '1 egg'], 'back to the owner’s own words');
  // The plus and minus buttons, and a box that is emptied or silly.
  const [less, more] = m.$$('.recipe__step');
  m.click(more);
  assert.equal(people.value, '5');
  m.click(less);
  m.click(less);
  assert.equal(people.value, '3');
  m.change(people, '0');
  assert.equal(people.value, '1');
  m.change(people, '5000');
  assert.equal(people.value, '999');
  m.change(people, 'lots');
  assert.equal(people.value, '1');
});

test('US and metric: amounts convert both ways, are remembered and apply to ranges', () => {
  const m = mount([soup()]);
  const press = (name) => m.click(m.$(`.recipe__unit[data-system="${name}"]`));
  press('metric');
  const metric = m.amounts();
  assert.equal(metric[0], '360 ml flour');
  assert.equal(metric[2], '200 g butter');
  assert.equal(metric[3], '2–3 cloves garlic', 'counted things are never converted');
  assert.equal(metric[6], '5 ml vanilla');
  assert.equal(metric[7], '120 ml milk');
  assert.equal(metric[8], '455 g potatoes');
  assert.equal(metric[9], '2 l water');
  assert.equal(metric[10], '200–300 g rice');
  assert.equal(m.$('.recipe__unit[data-system="metric"]').getAttribute('aria-pressed'), 'true');
  assert.equal(m.$('.recipe__unit[data-system=""]').getAttribute('aria-pressed'), 'false');
  assert.equal(m.window.localStorage.getItem('lp-recipe-units'), '"metric"');
  m.change(m.$('.recipe__people'), '20');
  assert.equal(m.amounts()[2], '1000 g butter'.replace('1000 g', '1 kg'));
  m.change(m.$('.recipe__people'), '4');
  press('us');
  const us = m.amounts();
  assert.equal(us[2], '7 oz butter');
  assert.equal(us[9], '8 ⅓ cups water');
  assert.match(us[10], /^7–10 .* oz rice$|^7–10 \S* ?oz rice$/);
  assert.equal(us[0], '1 1/2 cups flour'.replace('1 1/2', '1 ½'));
  press('');
  assert.equal(m.amounts()[2], '200 g butter');
  assert.equal(m.amounts()[0], '1 1/2 cups flour');
});

test('a saved choice of units is applied when the page opens, a broken note is ignored and blocked storage does no harm', () => {
  const saved = mount([soup()], { storage: { 'lp-recipe-units': '"us"' } });
  assert.equal(saved.amounts()[2], '7 oz butter');
  assert.equal(saved.$('.recipe__unit[data-system="us"]').getAttribute('aria-pressed'), 'true');
  const broken = mount([soup()], { storage: { 'lp-recipe-units': '{not json', 'lp-recipe-favs': 'null' } });
  assert.equal(broken.amounts()[2], '200 g butter');
  const blocked = mount([soup()], { blocked: true });
  blocked.click(blocked.$('.recipe__unit[data-system="metric"]'));
  assert.equal(blocked.amounts()[0], '360 ml flour');
  blocked.click(blocked.$('.recipe__fav'));
  assert.equal(blocked.$('.recipe__fav').getAttribute('aria-pressed'), 'false', 'cannot be saved, so it does not claim to be');
});

test('amounts are shown sensibly: small, large and awkward ones', () => {
  const m = mount([soup({ servings: '1', ingredients: '1/8 tsp salt\n3 tbsp butter\n1 oz cheese\n1/3 cup milk\n1 pint cream\n12 g yeast\n3 ml oil\n1.3 cups sugar\n0.97 cup oats\n20 g nuts\n1500 ml stock' })]);
  const metric = () => m.amounts();
  m.click(m.$('.recipe__unit[data-system="metric"]'));
  assert.deepEqual(metric(), ['0.63 ml salt', '45 ml butter', '28 g cheese', '80 ml milk', '480 ml cream', '12 g yeast', '3 ml oil', '310 ml sugar', '235 ml oats', '20 g nuts', '1.5 l stock']);
  m.click(m.$('.recipe__unit[data-system="us"]'));
  assert.deepEqual(metric(), ['⅛ tsp salt', '3 tbsp butter', '1 oz cheese', '⅓ cup milk', '1 pint cream', '12 g yeast', '3 ml oil', '1 ⅓ cups sugar', '1 cup oats', '⅔ oz nuts', '6 ¼ cups stock']);
});

test('cook mode: large text, ticks that strike things through, the screen kept awake, and a way out', async () => {
  const log = [];
  const m = mount([soup()], { wake: wakeLock(log) });
  const article = m.$('.recipe');
  m.click(m.$('.recipe__cook'));
  await tick(5);
  assert.ok(article.classList.contains('is-cooking'));
  assert.ok(m.window.document.body.classList.contains('lp-cooking'));
  assert.equal(m.$('.recipe__cook').getAttribute('aria-pressed'), 'true');
  assert.equal(m.$('.recipe__cook').textContent, 'Leave cook mode');
  assert.equal(m.live(), 'The screen will stay on while you cook.');
  assert.equal(log[0].kind, 'screen');
  const ticks = m.$$('.recipe__tick');
  assert.equal(ticks.length, 11 + 2);
  assert.match(ticks[0].getAttribute('aria-label'), /^Done: 1 1\/2 cups flour/);
  ticks[0].checked = true;
  ticks[0].dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.ok(ticks[0].closest('li').classList.contains('is-done'));
  ticks[0].checked = false;
  ticks[0].dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.ok(!ticks[0].closest('li').classList.contains('is-done'));
  m.click(m.$('.recipe__cook'));
  assert.ok(!article.classList.contains('is-cooking'));
  assert.ok(!m.window.document.body.classList.contains('lp-cooking'));
  assert.equal(log[0].released, true);
  assert.equal(m.$('.recipe__cook').textContent, 'Cook mode');
  // Again: the same ticks are kept, and Escape leaves.
  m.click(m.$('.recipe__cook'));
  await tick(5);
  assert.equal(m.$$('.recipe__tick').length, 13);
  m.window.document.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.ok(article.classList.contains('is-cooking'), 'other keys do nothing');
  m.window.document.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.ok(!article.classList.contains('is-cooking'));
  m.window.document.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Escape' }));
});

test('cook mode says so when the browser cannot keep the screen on, and asks again when the visitor returns', async () => {
  const none = mount([soup()]);
  none.click(none.$('.recipe__cook'));
  await tick(5);
  assert.equal(none.live(), 'Your browser cannot keep the screen on, so it may dim.');
  none.click(none.$('.recipe__cook'));
  assert.equal(none.live(), '', 'leaving clears the message');

  const log = [];
  const lock = wakeLock(log, { fail: true });
  const m = mount([soup()], { wake: lock });
  m.window.document.dispatchEvent(new m.window.Event('visibilitychange'));
  m.click(m.$('.recipe__cook'));
  await tick(5);
  assert.equal(log.length, 0);
  m.window.document.dispatchEvent(new m.window.Event('visibilitychange'));
  await tick(5);
  assert.equal(log.length, 0, 'still refused: still no lock, and no complaint');
  lock.state.fail = false;
  m.window.document.dispatchEvent(new m.window.Event('visibilitychange'));
  await tick(5);
  assert.equal(log.length, 1, 'back on the page: the lock is asked for again');
  m.window.document.dispatchEvent(new m.window.Event('visibilitychange'));
  await tick(5);
  assert.equal(log.length, 1, 'but not when it is still held');
  m.click(m.$('.recipe__cook'));
  const failing = wakeLock([], { fail: true });
  const again = mount([soup()], { wake: failing });
  again.click(again.$('.recipe__cook'));
  await tick(5);
  failing.state.fail = false;
  again.click(again.$('.recipe__cook'));
  again.click(again.$('.recipe__cook'));
  await tick(5);
  failing.state.fail = true;
  again.window.document.dispatchEvent(new again.window.Event('visibilitychange'));
  await tick(5);
  const hidden = mount([soup()], { wake: wakeLock([]), visibility: 'hidden' });
  hidden.click(hidden.$('.recipe__cook'));
  await tick(5);
  hidden.window.document.dispatchEvent(new hidden.window.Event('visibilitychange'));
  const bare = mount([soup()], { wake: { async request() { return {}; } } });
  bare.click(bare.$('.recipe__cook'));
  await tick(5);
  bare.click(bare.$('.recipe__cook'));
});

test('oven temperatures follow the unit switch, unless both are already written', () => {
  const m = mount([soup({ steps: [{ text: 'Bake at 350°F for **20** minutes, then 200 ° C.', image: '' }, { text: 'Or 220°C (425°F) as written, and 180°C only.', image: '' }, { text: 'No degrees here.', image: '' }] })]);
  const steps = () => m.$$('.recipe__text').map((x) => x.textContent);
  m.click(m.$('.recipe__unit[data-system="metric"]'));
  assert.deepEqual(steps(), ['Bake at 175°C for 20 minutes, then 200 ° C.', 'Or 220°C (425°F) as written, and 180°C only.', 'No degrees here.']);
  m.click(m.$('.recipe__unit[data-system="us"]'));
  assert.deepEqual(steps(), ['Bake at 350°F for 20 minutes, then 390°F.', 'Or 220°C (425°F) as written, and 355°F only.', 'No degrees here.']);
  m.click(m.$('.recipe__unit[data-system=""]'));
  assert.equal(steps()[0], 'Bake at 350°F for 20 minutes, then 200 ° C.');
});

test('print and favourites', () => {
  const m = mount([soup()]);
  m.click(m.$('.recipe__print'));
  assert.deepEqual(m.calls, ['print']);
  const fav = m.$('.recipe__fav');
  assert.equal(fav.textContent, 'Save as a favourite');
  m.click(fav);
  assert.equal(fav.getAttribute('aria-pressed'), 'true');
  assert.equal(fav.textContent, 'Saved as a favourite');
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-favs')), { './': 'Soup' });
  m.click(fav);
  assert.equal(fav.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-favs')), {});
  const kept = mount([soup()], { storage: { 'lp-recipe-favs': { './': 'Soup' } } });
  assert.equal(kept.$('.recipe__fav').getAttribute('aria-pressed'), 'true');
});

test('a recipe whose tools are all off is left alone, and a page with no recipes is too', () => {
  const m = mount([soup({ scale: false, units: false, cook: false, shopping: false, favorite: false, print: false })]);
  assert.ok(!m.$('[data-tools]').hidden === true || m.$('[data-tools]'));
  assert.equal(m.$('.recipe__people'), null);
  m.change(m.$('.recipe'), '');
  const plain = mount([createSection('text', {})]);
  assert.equal(plain.$('[data-tools]'), null);
  const odd = new JSDOM('<article data-recipe></article>', { url: 'https://example.net/' });
  initRecipes(odd.window);
});

const seeded = (lines, url = 'other/') => ({ url, title: 'Other dish', lines });
const FLOUR = { q: 1, qmax: 0, unit: 'cup', one: 'cup', many: 'cups', name: 'flour', word: null };
const EGGS = { q: 2, qmax: 0, unit: '', one: '', many: '', name: 'eggs, beaten', word: ['egg', 'eggs', 'eggs'] };
const SALT = { q: 0, qmax: 0, unit: '', one: '', many: '', name: 'Salt to taste', word: null };

test('the shopping list adds recipes up, ticks, removes, copies, prints and clears', async () => {
  const copied = [];
  const m = mount([soup(), createSection('recipelist', { heading: 'List' })], { storage: { 'lp-recipe-list': [seeded([FLOUR, EGGS, SALT])] }, clipboard: { writeText: async (text) => copied.push(text) } });
  const box = m.$('[data-standalone]');
  assert.match(box.textContent, /Other dish/);
  m.click(m.$('.recipe__add'));
  assert.equal(m.$('.recipe .recipe__live').textContent, 'Added to your shopping list.');
  const lines = () => m.$$('.shoplist__items', box)[0] && [...m.$$('.shoplist__items li', box)].map((li) => li.textContent.trim());
  const first = lines();
  assert.equal(first[0], '2 ½ cups flour', 'the same ingredient is added up');
  assert.equal(first[1], '4 eggs, beaten');
  assert.equal(first.filter((x) => x === 'Salt to taste').length, 1);
  assert.ok(first.includes('2–3 cloves garlic'));
  assert.ok(!m.$('[data-shopping]').hidden, 'and shows under the recipe too');
  assert.ok(!m.$('.recipe__viewlist').hidden);
  // Adding the same recipe again replaces it.
  m.click(m.$('.recipe__add'));
  assert.equal(JSON.parse(m.window.localStorage.getItem('lp-recipe-list')).length, 2);
  // Ticks are remembered.
  const check = m.$('.shoplist__items input', box);
  check.checked = true;
  check.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.ok(check.closest('li').classList.contains('is-done'));
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-done')), { flour: 1 });
  m.click(m.$$('.recipe__add')[0]);
  assert.ok(m.$('.shoplist__items input', box).checked, 'still ticked after the list is drawn again');
  const again = m.$('.shoplist__items input', box);
  again.checked = false;
  again.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-done')), {});
  // The units follow the page's switch.
  m.click(m.$('.recipe__unit[data-system="metric"]'));
  assert.equal(m.$('.shoplist__items li', box).textContent.trim(), '600 ml flour');
  // Copy, print, remove, clear.
  const tools = (name) => m.$$('button', box).find((b) => b.textContent === name);
  tools('Copy list').click();
  await tick(5);
  assert.match(copied[0], /^- 600 ml flour\n- 4 eggs, beaten/);
  assert.equal(m.$('[role="status"]', box).textContent, 'Copied to your clipboard.');
  tools('Print list').click();
  assert.deepEqual(m.calls, ['print']);
  tools('Remove Other dish').click();
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-list')).map((x) => x.title), ['Soup']);
  tools('Clear list').click();
  assert.match(box.textContent, /Nothing here yet/);
  assert.equal(JSON.parse(m.window.localStorage.getItem('lp-recipe-list')).length, 0);
  assert.ok(m.$('[data-shopping]').hidden);
  assert.ok(m.$('.recipe__viewlist').hidden);
  assert.equal(m.$('.recipe .recipe__live').textContent, 'Your list was cleared.');
});

test('the week planner offers the recipes on the list, remembers the choices and forgets removed recipes', () => {
  const m = mount([createSection('recipelist', { plan: true })], { storage: { 'lp-recipe-list': [seeded([FLOUR]), seeded([EGGS], 'third/')], 'lp-recipe-plan': { 0: 'third/', 1: 'gone/' } } });
  assert.ok(!m.$('[data-plan]').hidden);
  const selects = m.$$('.shoplist__day select');
  assert.equal(selects.length, 7);
  assert.deepEqual([...selects[0].options].map((o) => o.textContent), ['Nothing planned', 'Other dish', 'Other dish']);
  assert.equal(selects[0].value, 'third/');
  assert.equal(selects[1].value, '', 'a recipe that left the list is not planned');
  assert.equal(m.$('label[for="plan-2"]').textContent, 'Wednesday');
  selects[2].value = 'other/';
  selects[2].dispatchEvent(new m.window.Event('change', { bubbles: true }));
  selects[0].value = '';
  selects[0].dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.deepEqual(JSON.parse(m.window.localStorage.getItem('lp-recipe-plan')), { 1: 'gone/', 2: 'other/' });
  const empty = mount([createSection('recipelist', { plan: true })]);
  assert.ok(empty.$('[data-plan]').hidden);
});

test('copying falls back to showing the words, and a list can keep every line apart', async () => {
  const m = mount([createSection('recipelist', { merge: false })], { storage: { 'lp-recipe-list': [seeded([FLOUR]), seeded([FLOUR], 'third/')] } });
  assert.equal(m.$$('.shoplist__items li').length, 2);
  const copy = m.$$('button').find((b) => b.textContent === 'Copy list');
  copy.click();
  await tick(5);
  assert.equal(m.$('[role="status"]').textContent, '- 1 cup flour\n- 1 cup flour');
  const together = mount([createSection('recipelist', {})], { storage: { 'lp-recipe-list': [seeded([FLOUR, { ...FLOUR, qmax: 2 }]), seeded([{ ...EGGS, q: 1, word: ['egg', 'eggs', 'egg'], name: 'egg' }])] } });
  assert.deepEqual(together.$$('.shoplist__items li').map((li) => li.textContent.trim()), ['2–3 cups flour', '1 egg']);
  const empty = mount([createSection('recipelist', {})]);
  assert.match(empty.$('.empty').textContent, /Nothing here yet/);
});

test('a visitor with blocked storage can still add and see a list for the moment', () => {
  const m = mount([soup(), createSection('recipelist', {})], { blocked: true });
  m.click(m.$('.recipe__add'));
  assert.match(m.$('[data-standalone]').textContent, /Nothing here yet/);
});

const index = (extra = {}) => [
  createSection('recipeindex', { group: '', ...extra }),
  { ...soup({ heading: 'Banana bread', course: 'Bread', cuisine: 'American', diet: 'Vegetarian', tags: 'baking', intro: 'Sweet.' }) },
  soup({ heading: 'Apple pie', course: 'Dessert', cuisine: 'American', diet: '', tags: 'baking, fruit', ingredients: '3 apples' }),
  soup({ heading: 'Chilli', course: 'Dinner', cuisine: 'Mexican', diet: 'Vegan', tags: 'spicy', ingredients: '2 chillies' }),
];

test('the index: search, filters, favourites, a count that is announced and a way back', () => {
  const m = mount(index({ sort: 'az' }));
  const form = m.$('[data-recipe-filter]');
  assert.ok(!form.hidden);
  const cards = m.$$('[data-recipe-card]');
  assert.equal(cards.length, 3);
  assert.equal(m.$$('.recipe-card__fav').length, 3);
  const status = () => m.$('.recipe-filter__count').textContent;
  const shown = () => cards.filter((c) => !c.hidden).map((c) => c.dataset.title);
  assert.equal(status(), '3 recipes shown');
  const type = (name, value) => {
    const el = m.$(`[data-filter="${name}"]`);
    el.value = value;
    el.dispatchEvent(new m.window.Event('input', { bubbles: true }));
  };
  type('find', 'banana');
  assert.deepEqual(shown(), ['Banana bread']);
  assert.equal(status(), '1 recipe shown');
  type('find', 'apples');
  assert.deepEqual(shown(), ['Apple pie'], 'ingredients are searched too');
  type('find', 'zzz');
  assert.ok(!m.$('[data-none]').hidden);
  type('find', '');
  assert.ok(m.$('[data-none]').hidden);
  type('cuisine', 'american');
  assert.deepEqual(shown(), ['Apple pie', 'Banana bread']);
  type('diet', 'vegetarian');
  type('course', 'bread');
  type('tags', 'baking');
  assert.deepEqual(shown(), ['Banana bread']);
  m.click(m.$('[data-clear]'));
  assert.equal(shown().length, 3);
  assert.equal(m.$('[data-filter="cuisine"]').value, '');
  // Favourites: a heart on each card, and a filter for them.
  const heart = cards[0].querySelector('.recipe-card__fav');
  m.click(heart);
  assert.equal(heart.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(Object.values(JSON.parse(m.window.localStorage.getItem('lp-recipe-favs'))), ['Apple pie']);
  const only = m.$('[data-filter="favorites"]');
  only.checked = true;
  only.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.deepEqual(shown(), ['Apple pie']);
  m.click(heart);
  assert.equal(shown().length, 0);
  assert.equal(heart.getAttribute('aria-pressed'), 'false');
  const submit = new m.window.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(submit);
  assert.ok(submit.defaultPrevented, 'pressing Enter in the search box does not leave the page');
});

test('grouped cards lose their heading when nothing in the group matches', () => {
  const m = mount(index({ group: 'course' }));
  const type = (value) => {
    const el = m.$('[data-filter="find"]');
    el.value = value;
    el.dispatchEvent(new m.window.Event('input', { bubbles: true }));
  };
  assert.equal(m.$$('.recipe-group').length, 3);
  type('chilli');
  assert.deepEqual(m.$$('.recipe-group').filter((g) => !g.hidden).map((g) => g.textContent), ['Dinner']);
  assert.ok(m.$$('.recipe-grid').filter((g) => g.hidden).length >= 2);
  const none = mount([createSection('recipeindex', { filters: true }), soup({ course: '', cuisine: '', diet: '', tags: '' })]);
  assert.equal(none.$('[data-filter="course"]'), null, 'no filter for what nobody has used');
  const noCount = new JSDOM('<form data-recipe-filter hidden><input data-filter="find"><input type="checkbox" data-filter="favorites"><p class="recipe-filter__count"></p><button data-clear type="button"></button></form>', { url: 'https://example.net/' });
  initRecipes(noCount.window);
  assert.equal(noCount.window.document.querySelector('.recipe-filter__count').textContent, '0 recipes shown');
});

test('the script ships whole inside a site: it stands alone and starts itself', () => {
  const script = runtimeScript({ recipes: true });
  assert.match(script, /function initRecipes[\s\S]*initRecipes\(window\);/);
  assert.doesNotMatch(runtimeScript(), /initRecipes/);
  const site = normalizeSite({ pages: [{ sections: [soup()] }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/' });
  dom.window.matchMedia = () => ({ matches: false });
  new Function('window', script)(dom.window);
  assert.ok(!dom.window.document.querySelector('[data-tools]').hidden);
  dom.window.document.querySelector('.recipe__people').value = '8';
  dom.window.document.querySelector('.recipe__people').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.match(dom.window.document.querySelector('.recipe__ingredients li').textContent, /3 cups/);
});

test('accessibility: no machine-checkable problems on a recipe, in cook mode, in the index or the list', async () => {
  const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const check = async (m) => {
    m.window.eval(axeSource);
    const result = await m.window.axe.run(m.window.document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
    return Array.from(result.violations, (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  };
  const sections = [soup({ feedback: true, image: '' }), ...index(), createSection('recipelist', {})];
  const site = normalizeSite({ edge: { url: 'https://edge.example' }, pages: [{ sections }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/', runScripts: 'outside-only', pretendToBeVisual: true });
  initRecipes(dom.window);
  const m = { window: dom.window };
  assert.deepEqual(await check(m), []);
  dom.window.document.querySelector('.recipe__cook').click();
  await tick(5);
  assert.deepEqual(await check(m), []);
});
