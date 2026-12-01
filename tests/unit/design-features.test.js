// The finer design choices: type, a see-through header, a layered opening,
// showcase cards, a history in columns, a capped gallery and a closing section.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { backgroundCss, BACKGROUNDS } from '../../engine/backdrops.js';
import { buildCss, designFontFiles } from '../../engine/css.js';
import { checkSite } from '../../engine/health.js';
import { createPage, createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initSite } from '../../engine/runtime.js';
import { contrast, mix } from '../../engine/color.js';
import { EYEBROWS, HEADLINE_SIZES, SCRIM_ALPHA, resolveDesign } from '../../engine/theme.js';

const picture = (name) => ({ kind: 'image', name, alt: name, width: 40, height: 40, files: [{ path: `media/${name}.webp`, width: 40 }] });
const media = Object.fromEntries(['a', 'b', 'c'].map((id) => [id, picture(id)]));
const context = { asset: (p) => p, page: () => './', product: () => '#', cssHref: 'x.css' };
const make = (sections, extra = {}, page = {}) => {
  const site = normalizeSite({ media, pages: [{ ...createPage('Home', sections), ...page }], ...extra });
  return { site, html: renderPage(site, site.pages[0], context) };
};
const doc = (html) => new JSDOM(html).window.document;

test('headline size, small lines, heading colour and flat backgrounds go over any style', () => {
  const design = { theme: 'midnight', type: 'calm', eyebrow: 'caps', titles: 'accent', light: 'none', fonts: 'native' };
  const { site, html } = make([createSection('text', { heading: 'a' })], { design });
  const body = doc(html).body.className;
  for (const name of ['type-calm', 'eyebrow-caps', 'titles-accent', 'backdrop-none']) assert.ok(body.includes(name), name);
  const css = buildCss(site);
  assert.ok(css.includes('body.type-calm .section .hero__title') && css.includes('--font-heading:ui-serif'));
  assert.ok(css.includes('.card h3,.era h3'), 'small titles use the body face');
  assert.equal(designFontFiles(site).length, 0, 'nothing to download');
  const plain = normalizeSite({ design: { theme: 'midnight', type: 'huge', eyebrow: 'x', titles: 'x', light: 'x' } });
  assert.equal(resolveDesign(plain).type, '');
  assert.equal(resolveDesign(plain).backdrop, 'glow');
  assert.deepEqual([plain.design.type, plain.design.eyebrow, plain.design.titles, plain.design.light], ['', '', '', '']);
  assert.ok(Object.keys(EYEBROWS).length >= 5 && Object.keys(HEADLINE_SIZES).length === 3);
});

const opening = (extra = {}) => createSection('hero', { layout: 'cover', image: 'a', low: true, greeting: 'Hello', heading: 'Big', text: 'Read [more](https://one.example.net/)', jumps: [{ label: 'Work', href: '#work' }, { label: '', href: '#x' }], facts: [{ value: '25+', label: 'Apps' }, { value: '', label: '' }], ...extra });

test('an opening can layer a handwritten hello, links, quick links and numbers', () => {
  const { site, html } = make([opening()]);
  const d = doc(html);
  assert.equal(d.querySelector('.hero__hello').textContent, 'Hello');
  assert.equal(d.querySelector('.hero__text a').getAttribute('href'), 'https://one.example.net/');
  assert.equal(d.querySelectorAll('.hero__jumps li').length, 1);
  assert.equal(d.querySelectorAll('.hero__facts li').length, 1);
  assert.ok(d.querySelector('.hero--low .wrap--wide'));
  assert.ok(designFontFiles(site).some((f) => f.file.includes('caveat')), 'the handwriting face comes along');
  assert.ok(buildCss(site).includes('.hero__hello{font-family'));
  const quiet = make([createSection('hero', { text: 'Plain words', heading: 'x' })]);
  assert.equal(doc(quiet.html).querySelector('p.hero__text').textContent, 'Plain words');
  assert.ok(!designFontFiles(quiet.site).some((f) => f.file.includes('caveat')));
});

test('the see-through header needs a full photo behind it, and turns solid on scroll', () => {
  const header = { style: 'clear' };
  const { html } = make([opening()], { header });
  assert.ok(doc(html).querySelector('.site-header--clear.is-over'));
  for (const first of [createSection('text', { heading: 'a' }), createSection('hero', { layout: 'split', image: 'a' }), createSection('hero', { layout: 'cover' })]) {
    const other = doc(make([first], { header }).html).querySelector('.site-header');
    assert.ok(other.classList.contains('site-header--bar') && !other.classList.contains('is-over'));
  }
  const { window } = new JSDOM(html, { url: 'https://example.net/' });
  window.matchMedia = () => ({ matches: false });
  let y = 0;
  Object.defineProperty(window, 'scrollY', { get: () => y });
  initSite(window);
  const bar = window.document.querySelector('.site-header');
  const scroll = (to) => {
    y = to;
    window.dispatchEvent(new window.Event('scroll'));
  };
  assert.ok(!bar.classList.contains('is-stuck'));
  scroll(400);
  assert.ok(bar.classList.contains('is-stuck'));
  scroll(0);
  assert.ok(!bar.classList.contains('is-stuck'));
});

test('showcase cards glow with their picture, and new tile styles are whole links', () => {
  const items = [{ image: 'a', title: 'One', href: 'https://one.example.net/', linkLabel: 'Open', tags: 'x, y' }, { icon: 'globe', title: 'Two' }];
  const d = doc(make([createSection('cards', { style: 'showcase', eyebrow: 'Above', heading: 'Work', items })]).html);
  assert.equal(d.querySelectorAll('.card__tint').length, 1);
  assert.equal(d.querySelector('.card__tint').getAttribute('aria-hidden'), 'true');
  assert.ok(d.querySelector('.card__link .card__arrow'));
  assert.equal(d.querySelector('.section__head .eyebrow').textContent, 'Above');
  for (const style of ['quicklinks', 'facts']) {
    const tiles = doc(make([createSection('cards', { style, items })]).html);
    assert.equal(tiles.querySelectorAll('.card__row').length, 2, style);
    assert.equal(tiles.querySelector('a.card__row').getAttribute('href'), 'https://one.example.net/');
  }
});

const history = (extra = {}) => createSection('steps', { style: 'archive', first: '6', items: [...'abcdefgh'].map((n, i) => ({ label: i < 7 ? '2026' : '', title: n, text: 'when', story: i === 0 ? 'The **long** [story](https://one.example.net/)' : '', image: i < 2 ? 'a' : '' })), ...extra });

test('a history in columns shows the newest, keeps the rest behind a button and opens stories', () => {
  const d = doc(make([history()]).html);
  assert.equal(d.querySelectorAll('.archive>.archive__year .archive__grid>li').length, 6);
  assert.equal(d.querySelectorAll('.archive__rest .archive__grid>li').length, 2);
  assert.deepEqual([...d.querySelectorAll('.archive__label')].map((x) => x.textContent), ['2026', '2026', '·']);
  assert.equal(d.querySelector('.archive__rest summary').textContent, 'Show earlier');
  assert.equal(d.querySelector('details.tile .tile__story strong').textContent, 'long');
  assert.equal(d.querySelectorAll('.tile--plain').length, 7);
  const all = doc(make([history({ first: '' })]).html);
  assert.equal(all.querySelector('.archive__rest'), null);
});

const gallery = (extra = {}) => createSection('gallery', { first: '8', filters: true, sorting: true, items: [...Array(10)].map((_, i) => ({ image: 'abc'[i % 3], caption: `c${i}`, category: i % 2 ? 'One' : 'Two' })), ...extra });

function visit(html, { clipboard } = {}) {
  const { window } = new JSDOM(html, { url: 'https://example.net/' });
  window.matchMedia = () => ({ matches: false });
  if (clipboard) Object.defineProperty(window.navigator, 'clipboard', { value: clipboard });
  initSite(window);
  const all = (s) => [...window.document.querySelectorAll(s)];
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { window, all, click };
}

test('a long gallery shows its first photos until asked, filtered or sorted', () => {
  const { html } = make([gallery({ captions: false, buttons: [{ label: 'Elsewhere', href: 'https://one.example.net/' }] })]);
  assert.ok(!html.includes('<figcaption>c0'));
  assert.equal(doc(html).querySelectorAll('.shot--extra').length, 2);
  assert.ok(doc(html).querySelector('[data-show-all]').hidden, 'without the script, everything shows');
  for (const act of [
    (t) => t.click(t.all('[data-show-all]')[0]),
    (t) => t.click(t.all('[data-filter]')[1]),
    (t) => t.all('[data-sort]')[0].dispatchEvent(new t.window.Event('change', { bubbles: true })),
  ]) {
    const t = visit(html);
    assert.ok(t.all('.shots.is-capped').length);
    act(t);
    assert.equal(t.all('.shots.is-capped').length, 0);
    assert.ok(t.all('[data-show-all]')[0].hidden);
  }
  assert.equal(doc(make([gallery({ first: '' })]).html).querySelector('[data-show-all]'), null);
  assert.ok(!make([gallery({ captions: false, first: '', filters: false, sorting: false })]).html.includes('gallery-under'));
});

test('the closing section can show social links and something to copy', async () => {
  const { html } = make([createSection('cta', { heading: 'Bye', social: true, copyLabel: 'Code', copyText: '<b>10</b>' })], { social: [{ url: 'https://github.com/x' }] });
  const d = doc(html);
  assert.ok(d.querySelector('.cta .social'));
  assert.equal(d.querySelector('.copybox code').textContent, '<b>10</b>');
  assert.ok(d.querySelector('[data-copy]').hidden);
  assert.ok(visit(html).all('[data-copy]')[0].hidden, 'no clipboard, no button');
  const copied = [];
  let works = true;
  const t = visit(html, { clipboard: { writeText: (text) => (works ? (copied.push(text), Promise.resolve()) : Promise.reject(new Error('no'))) } });
  let restore;
  t.window.setTimeout = (fn) => {
    restore = fn;
  };
  const button = t.all('[data-copy]')[0];
  t.click(button);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(copied, ['<b>10</b>']);
  assert.equal(button.textContent, 'Copied');
  restore();
  assert.equal(button.textContent, 'Copy');
  works = false;
  t.click(button);
  await new Promise((r) => setImmediate(r));
  assert.equal(button.textContent, 'Copy');
  assert.ok(!make([createSection('cta', { heading: 'x' })]).html.includes('copybox'));
});

test('a page’s own floating button replaces the site’s bar', () => {
  const extra = { actionBar: { label: 'Site bar', href: 'https://two.example.net/' } };
  const own = make([createSection('text', { heading: 'a' })], extra, { menu: { floatLabel: 'Get it', floatHref: 'https://one.example.net/' } });
  const d = doc(own.html);
  assert.equal(d.querySelector('.actionbar--corner a').textContent, 'Get it');
  assert.ok(!own.html.includes('Site bar'));
  assert.ok(make([createSection('text', { heading: 'a' })], extra).html.includes('Site bar'));
  own.site.pages[0].menu.floatHref = 'page:gone';
  assert.ok(checkSite(own.site).some((x) => /menu: points to a page that was deleted/.test(x.message)));
});

test('white words stay readable over even a pure white photo, header included', () => {
  // The see-through header lies on the shaded photo of the opening below it.
  const shaded = mix('#ffffff', '#000000', SCRIM_ALPHA);
  assert.ok(contrast('#ffffff', shaded) >= 4.5, shaded);
  const css = buildCss(make([opening()], { header: { style: 'clear' } }).site);
  assert.match(css, /\.site-header--clear\.is-over:not\(\.is-stuck\),\.section\.has-bg/);
});

test('the dusk background brings its hills only when used', () => {
  assert.ok(Object.hasOwn(BACKGROUNDS, 'dusk'));
  assert.ok(backgroundCss([{ bgDesign: 'dusk' }]).includes('.bgfx--dusk::after'));
  assert.ok(!backgroundCss([{ bgDesign: 'rise' }]).includes('.bgfx--dusk'));
});
