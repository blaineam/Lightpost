// Interactive pieces: sortable galleries with a slideshow, tabs and a
// year-by-year timeline. All of it stays readable without JavaScript.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initSite } from '../../engine/runtime.js';

const media = Object.fromEntries(['a', 'b', 'c'].map((id) => [id, { kind: 'image', name: id, alt: `Photo ${id}`, width: 40, height: 30, files: [{ path: `media/${id}.webp`, width: 40 }] }]));
const context = { asset: (p) => p, page: () => './', product: () => '#' };

function page(sections, { calm = false } = {}) {
  const site = normalizeSite({ media, pages: [{ sections }] });
  const dom = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/' });
  const { window } = dom;
  window.matchMedia = () => ({ matches: calm });
  let tick = null;
  window.setInterval = (fn) => {
    tick = fn;
    return 7;
  };
  window.clearInterval = () => {
    tick = null;
  };
  window.HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new window.Event('close'));
  };
  const all = (selector) => [...window.document.querySelectorAll(selector)];
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { site, window, all, click, one: (s) => all(s)[0], advance: () => tick?.(), running: () => Boolean(tick) };
}

const gallery = (extra = {}) => createSection('gallery', { sorting: true, slideshow: true, filters: true, items: [{ image: 'b', caption: 'Banana', category: 'Fruit' }, { image: 'c', caption: 'Cedar', category: 'Trees' }, { image: 'a', caption: 'Apple', category: 'Fruit' }], ...extra });

test('without the script, gallery controls stay hidden and tabs read in order', () => {
  const t = page([gallery(), createSection('tabs', { items: [{ title: 'One', text: 'First' }, { title: 'Two', text: 'Second', image: 'a' }] })]);
  assert.ok(t.one('[data-gallery-tools]').hidden);
  assert.deepEqual(t.all('.tab').map((x) => x.hidden), [false, false]);
  assert.equal(t.all('[role="tablist"]').length, 0);
});

test('visitors can sort the photos', () => {
  const t = page([gallery()]);
  initSite(t.window);
  const select = t.one('[data-sort]');
  const captions = () => t.all('.shot figcaption').map((x) => x.textContent);
  const sort = (value) => {
    select.value = value;
    select.dispatchEvent(new t.window.Event('change'));
  };
  assert.ok(!t.one('[data-gallery-tools]').hidden);
  sort('az');
  assert.deepEqual(captions(), ['Apple', 'Banana', 'Cedar']);
  sort('reverse');
  assert.deepEqual(captions(), ['Apple', 'Cedar', 'Banana']);
  t.window.Math.random = () => 0;
  sort('shuffle');
  assert.deepEqual([...captions()].sort(), ['Apple', 'Banana', 'Cedar']);
  sort('mine');
  assert.deepEqual(captions(), ['Banana', 'Cedar', 'Apple']);
});

test('a slideshow plays only when asked, skips filtered photos and stops by hand', () => {
  const t = page([gallery()]);
  initSite(t.window);
  // Pretend the visitor filtered out the trees.
  t.all('.shot')[1].hidden = true;
  t.click(t.one('[data-play]'));
  const caption = () => t.one('.lightbox__caption').textContent;
  assert.equal(t.one('.lightbox__count').textContent, '1 / 2');
  assert.ok(t.running());
  t.advance();
  assert.equal(caption(), 'Apple');
  const button = t.one('[data-act="play"]');
  assert.equal(button.textContent, 'Pause slideshow');
  t.click(button);
  assert.ok(!t.running());
  t.click(button);
  t.click(t.one('[data-act="next"]'));
  assert.ok(!t.running(), 'stepping by hand stops it');
  t.click(t.one('[data-act="prev"]'));
  t.click(button);
  t.click(t.one('[data-act="close"]'));
  assert.ok(!t.running(), 'closing stops it');
  // Opening a photo directly does not start a show.
  t.click(t.all('a[data-lightbox]')[2]);
  assert.equal(caption(), 'Apple');
  assert.ok(!t.running());
  t.click(t.one('[data-act="close"]'));
  t.all('.shot').forEach((x) => (x.hidden = true));
  t.click(t.one('[data-play]'));
  assert.ok(!t.one('.lightbox').open, 'nothing to show');
});

test('controls appear only when they have something to do', () => {
  assert.equal(page([gallery({ sorting: false, slideshow: false })]).all('[data-gallery-tools]').length, 0);
  assert.equal(page([gallery({ sorting: false, lightbox: false })]).all('[data-gallery-tools]').length, 0);
});

test('tabs work with taps and arrow keys', () => {
  const t = page([createSection('tabs', { items: [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }] }), createSection('tabs', { items: [{ title: 'Alone' }] })]);
  initSite(t.window);
  assert.equal(t.all('[role="tablist"]').length, 1, 'one panel needs no tabs');
  const tabs = t.all('[role="tab"]');
  const shown = () => t.all('.tabs-box.is-ready .tab').map((x) => !x.hidden);
  assert.deepEqual(shown(), [true, false, false]);
  t.click(tabs[1]);
  assert.deepEqual(shown(), [false, true, false]);
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  const key = (el, name) => {
    const event = new t.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.ok(key(tabs[1], 'ArrowRight'));
  assert.deepEqual(shown(), [false, false, true]);
  key(tabs[2], 'ArrowRight');
  assert.deepEqual(shown(), [true, false, false], 'wraps round');
  key(tabs[0], 'End');
  key(tabs[2], 'Home');
  key(tabs[0], 'ArrowLeft');
  assert.equal(t.window.document.activeElement, tabs[2]);
  assert.equal(key(tabs[2], 'a'), false);
  t.click(t.one('[role="tablist"]'));
  assert.deepEqual(shown(), [false, false, true]);
});

test('a history grouped by year opens the newest first', () => {
  const t = page([createSection('steps', { style: 'grouped', items: [{ label: '2026', title: 'New app' }, { label: '2025', title: 'Older' }, { label: '2026', title: 'Second' }, { label: '', title: 'Undated' }] })]);
  assert.deepEqual(t.all('.era summary span').map((x) => x.textContent), ['2026', '2025', '·']);
  assert.deepEqual(t.all('.era').map((x) => x.open), [true, false, false]);
  assert.deepEqual(t.all('.era summary small').map((x) => x.textContent), ['2', '1', '1']);
});
