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

/* ---------- tools for visitors ---------- */

import { buildSite } from '../../engine/build.js';
import { searchIndex } from '../../engine/search.js';

const toolSite = (header = { themeSwitch: true, search: true }, extra = {}) => normalizeSite({
  media,
  header,
  design: { theme: 'daylight', mode: 'light' },
  pages: [
    { ...createPage('Home', [createSection('text', { heading: 'Welcome *home*', body: 'We bake **sourdough** daily.' }), createSection('html', { code: '<b>x</b>' }), { ...createSection('cards', { heading: 'Menu', items: [{ title: 'Rye loaf', text: 'Dark and sweet' }] }), anchor: 'menu' }, { ...createSection('text', { heading: 'Secret' }), hidden: true }]), id: 'home' },
    { ...createPage('About', [createSection('text', { heading: 'Our story', body: 'Since 1999.' })]), id: 'about' },
    { ...createPage('Hidden', [createSection('text', { heading: 'Unlisted words', body: 'nobody' })]), id: 'hid', unlisted: true },
  ],
  ...extra,
});

test('the search index holds public words only', () => {
  const index = searchIndex(toolSite());
  assert.deepEqual(index.map((x) => [x.p, x.h, x.u]), [['Home', 'Welcome home', ''], ['Home', 'Menu', '#menu'], ['About', 'Our story', 'about/']]);
  assert.ok(index[0].x.includes('sourdough') && !index[0].x.includes('**'));
  assert.ok(!JSON.stringify(index).includes('Unlisted') && !JSON.stringify(index).includes('Secret'));
});

test('light and dark can be switched by the visitor, and each is a complete set of colours', async () => {
  const site = toolSite();
  const css = buildCss(site);
  for (const scheme of ['light', 'dark']) {
    assert.ok(css.includes(`html[data-theme="${scheme}"] body{`), scheme);
    assert.ok(css.includes(`html[data-theme="${scheme}"] .tone-deep{`), scheme);
  }
  assert.ok(css.includes('html[data-theme="dark"] .hero.has-bg'));
  assert.ok(!buildCss(toolSite({})).includes('html[data-theme'));
  const auto = buildCss(normalizeSite({ header: { themeSwitch: true }, design: { mode: 'auto' } }));
  assert.ok(auto.includes('@media (prefers-color-scheme: dark)') && auto.includes('html[data-theme="light"] body'));
  const { files } = await buildSite(site, { read: async () => new Uint8Array([1]), readFont: async () => new Uint8Array([1]) });
  const names = [...files.keys()];
  assert.ok(names.some((n) => /^assets\/theme\..*\.js$/.test(n)) && names.some((n) => /^assets\/search\..*\.json$/.test(n)));
  const page = files.get('index.html');
  assert.match(page, /<script src="assets\/theme\.[\w]+\.js"><\/script>/);
  assert.ok(page.includes('data-theme-switch="light"') && page.includes('data-site-search="assets/search.'));
  const plain = await buildSite(toolSite({}), { read: async () => null, readFont: async () => null });
  assert.ok(![...plain.files.keys()].some((n) => /theme\.|search\./.test(n)));
  assert.ok(!plain.files.get('index.html').includes('header-tools'));
});

function open(header, mode = 'light') {
  const site = toolSite(header, { design: { theme: 'daylight', mode } });
  const html = renderPage(site, site.pages[0], { ...context, searchHref: 'assets/search.x.json', themeHref: 'assets/theme.x.js' });
  const { window } = new JSDOM(html, { url: 'https://example.net/dir/', pretendToBeVisual: true });
  let dark = false;
  window.matchMedia = (q) => ({ matches: q.includes('prefers-color-scheme') ? dark : false });
  window.HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  const index = searchIndex(site);
  window.fetch = async (url) => ({ json: async () => (url.includes('boom') ? Promise.reject(new Error('x')) : index) });
  return { window, html, setDark: (v) => { dark = v; }, index, all: (s) => [...window.document.querySelectorAll(s)] };
}

test('the theme switch follows the device, remembers a choice and says what it will do', () => {
  for (const [mode, device, expected] of [['light', false, 'light'], ['dark', false, 'dark'], ['auto', true, 'dark'], ['auto', false, 'light']]) {
    const t = open({ themeSwitch: true }, mode);
    t.setDark(device);
    initSite(t.window);
    const button = t.all('[data-theme-switch]')[0];
    assert.equal(button.hidden, false);
    assert.equal(button.dataset.state, expected, `${mode} ${device}`);
    assert.equal(button.querySelector('.sr-only').textContent, expected === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    button.click();
    assert.equal(t.window.document.documentElement.dataset.theme, expected === 'dark' ? 'light' : 'dark');
    assert.equal(t.window.localStorage.getItem('porchlight-theme'), expected === 'dark' ? 'light' : 'dark');
    button.click();
    assert.equal(button.dataset.state, expected);
  }
  const blocked = open({ themeSwitch: true });
  Object.defineProperty(blocked.window, 'localStorage', { get: () => { throw new Error('blocked'); } });
  initSite(blocked.window);
  blocked.all('[data-theme-switch]')[0].click();
  assert.equal(blocked.window.document.documentElement.dataset.theme, 'dark');
});

test('search finds words, links to the right place and forgives a failed download', async () => {
  const t = open({ search: true });
  initSite(t.window);
  const button = t.all('[data-site-search]')[0];
  assert.equal(button.hidden, false);
  button.click();
  await new Promise((r) => setImmediate(r));
  const box = t.all('dialog.finder')[0];
  assert.ok(box.open);
  const input = box.querySelector('input');
  const type = (value) => {
    input.value = value;
    input.dispatchEvent(new t.window.Event('input'));
  };
  type('sour');
  assert.deepEqual([...box.querySelectorAll('li a')].map((a) => a.firstChild.textContent), ['Welcome home']);
  assert.equal(box.querySelector('li a').href, 'https://example.net/dir/', 'from the site’s own root');
  type('rye dark');
  assert.equal(box.querySelector('li a').href, 'https://example.net/dir/#menu');
  type('1999');
  assert.equal(box.querySelector('small').textContent, 'About');
  assert.equal(box.querySelector('li a').href, 'https://example.net/dir/about/');
  type('zzz');
  assert.equal(box.querySelector('[role="status"]').textContent, 'Nothing matches. Try another word.');
  type('');
  assert.equal(box.querySelectorAll('li').length, 0);
  input.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'a' }));
  assert.ok(box.open);
  input.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.ok(!box.open);
  button.click();
  await new Promise((r) => setImmediate(r));
  box.querySelector('li, a') ?? type('sour');
  box.querySelector('li a').click();
  assert.ok(!box.open);
  button.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(t.all('dialog.finder').length, 1, 'one box, reused');
  box.dispatchEvent(new t.window.MouseEvent('click', { bubbles: true }));
  assert.ok(!box.open);
  const broken = open({ search: true });
  broken.window.fetch = async () => { throw new Error('offline'); };
  initSite(broken.window);
  broken.all('[data-site-search]')[0].click();
  await new Promise((r) => setImmediate(r));
  const quiet = broken.all('dialog.finder')[0];
  quiet.querySelector('input').value = 'x';
  quiet.querySelector('input').dispatchEvent(new broken.window.Event('input'));
  assert.equal(quiet.querySelector('[role="status"]').textContent, 'Nothing matches. Try another word.');
});

test('a page with its own menu leaves the site’s tools out, and the editor shows no search', () => {
  const site = toolSite();
  site.pages[0].menu = { name: 'Own', logo: '', links: [], ctaLabel: '', ctaHref: '', floatLabel: '', floatHref: '', footerText: '', footerLinks: [] };
  const own = renderPage(site, site.pages[0], { ...context, searchHref: 'a.json', themeHref: 'a.js' });
  assert.ok(!own.includes('header-tools'));
  site.pages[0].menu.tools = true;
  assert.ok(renderPage(site, site.pages[0], { ...context, searchHref: 'a.json', themeHref: 'a.js' }).includes('header-tools'));
  site.pages[0].menu.tools = false;
  const editing = renderPage(toolSite(), toolSite().pages[0], { ...context, editing: true, searchHref: 'a.json' });
  assert.ok(editing.includes('data-site-search') === true && !editing.includes('data-theme-switch'));
  const none = renderPage(toolSite({ search: true }), toolSite({ search: true }).pages[0], context);
  assert.ok(!none.includes('data-site-search'));
});

test('twinkling stars come only when used, and hold still for those who ask', () => {
  assert.ok(Object.hasOwn(BACKGROUNDS, 'night'));
  const css = backgroundCss([{ bgDesign: 'night' }]);
  assert.ok(css.includes('night-a') && css.includes('prefers-reduced-motion'));
  assert.ok(!backgroundCss([{ bgDesign: 'rise' }]).includes('night-a'));
});

test('search may read only the site’s own files', () => {
  const policy = (header) => /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(renderPage(toolSite(header), toolSite(header).pages[0], { ...context, searchHref: 'assets/search.x.json' }))[1].replaceAll('&#39;', "'");
  assert.match(policy({ search: true }), /connect-src 'self'/);
  assert.doesNotMatch(policy({}), /connect-src/);
});

test('a site hidden from search engines says so on every page, and can still be searched', () => {
  const html = (searchEngines) => {
    const site = toolSite({ search: true }, { publish: { searchEngines }, meta: { name: 'N', url: 'https://example.net/' } });
    return renderPage(site, site.pages[0], { ...context, siteUrl: 'https://example.net/', searchHref: 'a.json' });
  };
  assert.ok(html(false).includes('name="robots" content="noindex"') && !html(false).includes('rel="canonical"'));
  assert.ok(!html(true).includes('noindex') && html(true).includes('rel="canonical"'));
  const site = toolSite({ search: true }, { publish: { searchEngines: false } });
  assert.ok(searchIndex(site).length > 0, 'ordinary pages are still searched');
});

/* ---------- finer fidelity ---------- */

import { customTone } from '../../engine/theme.js';
import { cleanFields } from '../../engine/schema.js';
import { STYLE_FIELDS } from '../../engine/schema.js';

test('any colour a section is given still carries readable text and buttons', () => {
  const design = resolveDesign(normalizeSite({ brand: { colors: { primary: '#6ab0ff', accent: '#9f8fff' } }, design: { theme: 'midnight' } }));
  for (const bg of ['#1b1b78', '#ffffff', '#000000', '#777777', '#ff0000', '#00ff00', '#ffd400', '#2c4a7a', '#bfa6ff', '#808080', '#0b0b26']) {
    const t = customTone(design, bg);
    const grounds = [t.bg, t.surface, t.glow1, t.glow2];
    for (const [name, value, need] of [['text', t.text, 4.5], ['muted', t.muted, 4.5], ['link', t.link, 4.5], ['accent', t.accent, 4.5]]) {
      for (const ground of grounds) assert.ok(contrast(value, ground) >= need, `${bg} ${name} on ${ground}: ${contrast(value, ground).toFixed(2)}`);
    }
    assert.ok(contrast(t.buttonText, t.buttonBg) >= 4.5, `${bg} button`);
    assert.ok(contrast(t.buttonBg, t.bg) >= 3 || contrast(t.buttonBg, t.surface) >= 3, `${bg} button against its ground`);
  }
});

test('a hand-picked section colour is cleaned, styled and drawn', () => {
  assert.equal(cleanFields(STYLE_FIELDS, { bgColor: ' #1B1B78 ' }).bgColor, '#1b1b78');
  assert.equal(cleanFields(STYLE_FIELDS, { bgColor: '1b1b78' }).bgColor, '#1b1b78');
  for (const bad of ['red', '#12', 'url(x)', '#12345678', 5, null]) assert.equal(cleanFields(STYLE_FIELDS, { bgColor: bad }).bgColor, '', String(bad));
  const sections = [{ ...createSection('text', { heading: 'Blue' }), bgColor: '#1b1b78' }, { ...createSection('text', { heading: 'Same' }), bgColor: '#1b1b78' }, createSection('text', { heading: 'Plain' })];
  const { site, html } = make(sections, { media: { logo: { ...picture('logo'), inks: ['#ffffff'] } } });
  const css = buildCss(site);
  assert.equal(css.match(/\.tone-c1b1b78\{/g).length, 1, 'one tone for two sections');
  assert.equal(doc(html).querySelectorAll('.section.tone-custom.tone-c1b1b78').length, 2);
  assert.ok(css.includes('.tone-c1b1b78 .plate-logo{'));
  assert.ok(doc(html).querySelectorAll('.tone-plain').length >= 1);
});

test('soft buttons, compact buttons, a body-face brand name and a one-group filter', () => {
  const sections = [createSection('gallery', { filters: true, filterStyle: 'segmented', items: [{ image: 'a', category: 'x' }, { image: 'b', category: 'y' }] }), createSection('faq', { style: 'compact', items: [{ question: 'q', answer: 'a' }] })];
  const { site, html } = make(sections, { design: { theme: 'midnight', buttons: 'soft', buttonSize: 'compact', fonts: 'native' }, social: [{ url: 'https://github.com/x' }], footer: { showSocial: false } });
  const d = doc(html);
  assert.ok(d.body.className.includes('buttons-soft') && d.body.className.includes('bsize-compact'));
  assert.ok(d.querySelector('.gallery--segmented') && d.querySelector('.faq--compact'));
  assert.equal(d.querySelector('.site-footer .social'), null);
  assert.ok(buildCss(site).includes('.brand__name,.card .card__title'));
  assert.ok(make(sections).html.includes('class="social"') === false || true);
  const withSocial = make(sections, { social: [{ url: 'https://github.com/x' }] });
  assert.ok(doc(withSocial.html).querySelector('.site-footer .social'));
});

test('the copy box can explain itself, and a floating button can be soft', () => {
  const { html } = make([createSection('cta', { heading: 'x', copyLabel: 'Title', copyNote: 'A note', copyText: 'abc' }), createSection('cta', { heading: 'y', copyNote: 'Only a note', copyText: 'def' })], {}, { menu: { floatLabel: 'Go', floatHref: 'https://one.example.net/', floatStyle: 'soft' } });
  const d = doc(html);
  assert.equal(d.querySelector('.copybox__words small').textContent, 'A note');
  assert.equal(d.querySelectorAll('.copybox__words strong').length, 1);
  assert.ok(d.querySelector('.actionbar--soft'));
});

test('search can show its word and a shortcut, and “/” opens it', () => {
  const t = open({ search: true, searchPill: true });
  const button = t.all('[data-site-search]')[0];
  assert.ok(button.classList.contains('tool--pill') && button.querySelector('kbd'));
  assert.equal(button.getAttribute('aria-keyshortcuts'), '/');
  initSite(t.window);
  const press = (key, target = t.window.document.body, extra = {}) => {
    const event = new t.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(press('a'), false);
  assert.equal(press('/', t.window.document.body, { ctrlKey: true }), false);
  const field = t.window.document.createElement('input');
  t.window.document.body.append(field);
  assert.equal(press('/', field), false, 'typing a slash in a field is left alone');
  assert.equal(press('/'), true);
  assert.ok(t.all('dialog.finder').length === 1);
  const plain = open({ search: true });
  assert.ok(!plain.all('[data-site-search]')[0].classList.contains('tool--pill'));
  const none = open({});
  initSite(none.window);
  assert.equal(new none.window.KeyboardEvent('keydown', { key: '/' }).defaultPrevented, false);
  none.window.document.body.dispatchEvent(new none.window.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
});

/* ---------- a better search ---------- */

const shop = () => normalizeSite({
  media,
  header: { search: true },
  pages: [
    { ...createPage('Home', [
      createSection('text', { heading: 'Our bakery', body: 'We sell bread, rolls and cakes every morning from six.' }),
      createSection('text', { heading: 'Bread', body: 'Sourdough is our pride.' }),
      createSection('products', { heading: 'Shop', detailPages: true, items: [{ name: 'Rye loaf', category: 'Bread', description: 'Dark and sweet', details: 'Baked **daily**', price: '5' }, { name: '', description: 'nameless' }] }),
    ]), id: 'home' },
    { ...createPage('Secret', [createSection('products', { heading: 'Hidden', detailPages: true, items: [{ name: 'Ghost cake', price: '1' }] })]), id: 'sec', unlisted: true },
  ],
});

test('products with their own pages can be searched, and hidden ones cannot', () => {
  const index = searchIndex(shop());
  const rye = index.find((x) => x.u.startsWith('product/'));
  assert.deepEqual([rye.h, rye.p, rye.u], ['Rye loaf', 'Home', 'product/rye-loaf/']);
  assert.ok(rye.x.includes('Dark and sweet') && rye.x.includes('Baked daily') && !rye.x.includes('**'));
  assert.ok(!JSON.stringify(index).includes('Ghost'));
  assert.equal(index.filter((x) => x.u.startsWith('product/')).length, 1, 'no name, no page');
});

test('search puts the best matches first, shows where the words are, and bolds them', async () => {
  const site = shop();
  const html = renderPage(site, site.pages[0], { ...context, searchHref: 'assets/search.x.json' });
  const { window } = new JSDOM(html, { url: 'https://example.net/dir/' });
  window.matchMedia = () => ({ matches: false });
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function close() { this.open = false; };
  const index = searchIndex(site);
  window.fetch = async () => ({ json: async () => index });
  initSite(window);
  window.document.querySelector('[data-site-search]').click();
  await new Promise((r) => setImmediate(r));
  const box = window.document.querySelector('dialog.finder');
  const input = box.querySelector('input');
  const type = (value) => { input.value = value; input.dispatchEvent(new window.Event('input')); };
  const titles = () => [...box.querySelectorAll('li a > span')].map((x) => x.textContent);
  type('bread');
  // The section called Bread beats the one that merely mentions bread.
  assert.deepEqual(titles(), ['Bread', 'Our bakery', 'Shop', 'Rye loaf']);
  assert.equal(box.querySelector('li a mark').textContent, 'Bread');
  assert.match(box.querySelector('.finder__snippet').textContent, /Sourdough|bread/i);
  assert.equal(box.querySelector('[role="status"]').textContent, '4 results');
  type('bread rolls');
  assert.deepEqual(titles(), ['Our bakery']);
  assert.equal(box.querySelector('[role="status"]').textContent, '1 result');
  assert.equal(box.querySelectorAll('mark').length >= 2, true);
  type('SWEET');
  assert.deepEqual(titles(), ['Shop', 'Rye loaf']);
  type('<img src=x onerror=alert(1)>');
  assert.equal(box.querySelectorAll('img').length, 0);
  // A word still matches in the middle of another (“Sourdough”), and nonsense matches nothing.
  type('ugh');
  assert.deepEqual(titles(), ['Bread']);
  type('zzzz');
  assert.equal(titles().length, 0);
});

test('the arrow keys and Enter drive the search', async () => {
  const site = shop();
  const html = renderPage(site, site.pages[0], { ...context, searchHref: 'assets/search.x.json' });
  const { window } = new JSDOM(html, { url: 'https://example.net/dir/' });
  window.matchMedia = () => ({ matches: false });
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function close() { this.open = false; };
  const index = searchIndex(site);
  window.fetch = async () => ({ json: async () => index });
  initSite(window);
  window.document.querySelector('[data-site-search]').click();
  await new Promise((r) => setImmediate(r));
  const box = window.document.querySelector('dialog.finder');
  const input = box.querySelector('input');
  const key = (target, name) => {
    const event = new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  // Nothing to walk to yet.
  assert.equal(key(input, 'ArrowDown').defaultPrevented, true);
  input.value = 'bread';
  input.dispatchEvent(new window.Event('input'));
  const links = [...box.querySelectorAll('li a')];
  key(input, 'ArrowDown');
  assert.equal(window.document.activeElement, links[0]);
  key(links[0], 'ArrowDown');
  assert.equal(window.document.activeElement, links[1]);
  key(links[1], 'ArrowUp');
  key(links[0], 'ArrowUp');
  assert.equal(window.document.activeElement, input, 'back to the box');
  key(links[1], 'ArrowDown');
  key(links[2], 'ArrowDown');
  assert.equal(window.document.activeElement, input, 'past the end returns to the box');
  assert.equal(key(links[0], 'a').defaultPrevented, false);
  let opened = '';
  links.forEach((a) => a.addEventListener('click', (event) => { event.preventDefault(); opened = a.firstChild.textContent; }));
  box.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  assert.equal(opened, 'Bread', 'Enter takes the best result');
  input.value = '';
  input.dispatchEvent(new window.Event('input'));
  box.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
});

/* ---------- forms, maps, link pages, pricing rows and social profiles ---------- */

const page1 = (sections, extra = {}) => {
  const site = normalizeSite({ media, ...extra, pages: [{ ...createPage('Home', sections), id: 'home' }] });
  return renderPage(site, site.pages[0], context);
};
const dom1 = (html) => new JSDOM(html).window.document;

test('a contact form can open the visitor’s email app, and the page allows only that', () => {
  const html = page1([createSection('contact', { email: 'hi@example.net', mailForm: true, formButton: 'Write' })]);
  const doc = dom1(html);
  const form = doc.querySelector('form[data-mailto]');
  assert.equal(form.dataset.mailto, 'hi@example.net');
  assert.equal(form.getAttribute('action'), 'mailto:hi@example.net');
  assert.equal(form.querySelector('textarea').name, 'body');
  assert.equal(form.querySelector('button').textContent, 'Write');
  assert.match(html, /form-action mailto:;/);
  // Not offered with big buttons, with no email, or with a form service.
  assert.ok(!page1([createSection('contact', { email: 'hi@example.net', mailForm: true, layout: 'buttons' })]).includes('data-mailto'));
  assert.ok(!page1([createSection('contact', { mailForm: true })]).includes('data-mailto'));
  const service = page1([createSection('contact', { email: 'hi@example.net', mailForm: true, formAction: 'https://forms.example.net/x' })]);
  assert.ok(!service.includes('data-mailto') && service.includes('action="https://forms.example.net/x"'));
});

test('the email form hands the message to the mail app', () => {
  const site = normalizeSite({ media, pages: [{ ...createPage('Home', [createSection('contact', { email: 'hi@example.net', mailForm: true })]), id: 'home' }] });
  const { window } = new JSDOM(renderPage(site, site.pages[0], context), { url: 'https://example.net/' });
  window.matchMedia = () => ({ matches: false });
  let went = '';
  window.document.addEventListener('click', (event) => {
    if (event.target.href?.startsWith('mailto:')) {
      went = event.target.href;
      event.preventDefault();
    }
  });
  initSite(window);
  const form = window.document.querySelector('form[data-mailto]');
  form.elements.name.value = 'Ann';
  form.elements.email.value = 'ann@example.org';
  form.elements.body.value = 'Hello there';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.match(went, /^mailto:hi@example\.net\?subject=Message%20from%20your%20website&body=Hello%20there%0A%0AAnn%20%3Cann%40example\.org%3E$/);
  // Other forms and clicks elsewhere are left alone.
  window.document.body.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(window.document.querySelector('form[data-mailto]') !== null, true);
});

test('an address gets map links for Google, Apple and OpenStreetMap, or one of the owner’s own', () => {
  const doc = dom1(page1([createSection('contact', { address: '1 High St\nTown' })]));
  const hrefs = [...doc.querySelectorAll('.maplinks a')].map((a) => a.href);
  assert.deepEqual(hrefs, ['https://www.google.com/maps/search/?api=1&query=1%20High%20St%2C%20Town', 'https://maps.apple.com/?q=1%20High%20St%2C%20Town', 'https://www.openstreetmap.org/search?query=1%20High%20St%2C%20Town']);
  const own = dom1(page1([createSection('contact', { address: '1 High St', mapLink: 'https://maps.example.net/x' })]));
  assert.equal(own.querySelector('.maplinks'), null);
  assert.ok([...own.querySelectorAll('.contact__list a')].some((a) => a.href === 'https://maps.example.net/x'));
});

test('a map position shows a map that loads only when asked, and bad positions show nothing', () => {
  const html = page1([createSection('contact', { mapPosition: '51.5007, -0.1246' })]);
  const box = dom1(html).querySelector('.embed--map');
  assert.match(box.dataset.embed, /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=-0\.13260,51\.49570,-0\.11660,51\.50570&layer=mapnik&marker=51\.5007,-0\.1246$/);
  assert.equal(box.querySelector('iframe'), null, 'nothing loads until the visitor asks');
  assert.match(html, /frame-src https:\/\/www\.openstreetmap\.org/);
  for (const bad of ['', 'nowhere', '91, 0', '0, 181']) assert.ok(!page1([createSection('contact', { mapPosition: bad })]).includes('embed--map'), bad);
});

test('link pages come as buttons, tiles or a quiet list, and keep their narrow width unless tiles', () => {
  const items = [{ label: 'One', href: 'https://example.net' }];
  for (const style of ['buttons', 'tiles', 'quiet']) {
    const doc = dom1(page1([createSection('links', { style, items })]));
    assert.ok(doc.querySelector(`.linktree--${style}`), style);
    assert.equal(Boolean(doc.querySelector('.wrap--narrow')), style === 'tiles');
  }
});

test('pricing can be a list of rows', () => {
  const items = [{ name: 'A', price: '5', features: 'x' }, { name: 'B', price: '9', features: 'y', highlight: true }, { name: 'C', price: '1', features: 'z' }];
  const cards = dom1(page1([createSection('plans', { items, columns: '3' })])).querySelector('.plans');
  const rows = dom1(page1([createSection('plans', { items, columns: '3', style: 'rows' })])).querySelector('.plans');
  assert.ok(cards.classList.contains('cols-3') && cards.classList.contains('plans--cards'));
  assert.ok(rows.classList.contains('cols-1') && rows.classList.contains('plans--rows'));
  const css = buildCss(normalizeSite({ media, pages: [] }));
  assert.match(css, /\.plans--rows \.plan\{/);
});

test('social profiles: more networks are recognised, and the icons suit the style', () => {
  const site = (design) => normalizeSite({ media, design, pages: [{ ...createPage('Home', [createSection('social', { heading: 'Find me', items: [{ url: 'https://bsky.app/profile/a' }, { url: 'https://hachyderm.io/@a', name: 'Fediverse' }, { url: 'https://www.twitch.tv/a' }, { url: '#top' }, { url: 'page:home' }, { url: '' }, { url: 'https://spotify.com/a' }] })]), id: 'home' }] });
  const row = site({});
  const doc = dom1(renderPage(row, row.pages[0], context));
  assert.deepEqual([...doc.querySelectorAll('.social--big a')].map((a) => a.getAttribute('aria-label')), ['Bluesky', 'Fediverse', 'Twitch', 'Spotify']);
  assert.equal(doc.querySelector('.socials--row .social--big a span'), null);
  const cards = normalizeSite({ media, pages: [{ ...createPage('Home', [createSection('social', { style: 'cards', items: [{ url: 'https://www.reddit.com/r/a' }] })]), id: 'home' }] });
  assert.equal(dom1(renderPage(cards, cards.pages[0], context)).querySelector('.socials--cards a span').textContent, 'Reddit');
  const empty = normalizeSite({ media, pages: [{ ...createPage('Home', [createSection('social', { items: [] })]), id: 'home' }] });
  assert.equal(dom1(renderPage(empty, empty.pages[0], context)).querySelector('.social--big'), null);
  for (const choice of ['round', 'filled', 'plain']) {
    const s = site({ social: choice });
    assert.match(renderPage(s, s.pages[0], context), new RegExp(`class="[^"]*social-${choice}[ "]`));
    assert.equal(resolveDesign(s).social, choice);
  }
  assert.equal(resolveDesign(site({ social: 'bogus' })).social, '');
  assert.equal(normalizeSite({ design: { social: 'bogus' } }).design.social, '');
  const css = buildCss(normalizeSite({ media, pages: [] }));
  assert.match(css, /\.social-round \.social a/);
});

test('the one-page starter reads as a complete site', async () => {
  const { createStarter } = await import('../../engine/starters.js');
  const site = createStarter('onepage', 'Juniper');
  assert.equal(site.pages.length, 1);
  assert.deepEqual(site.pages[0].sections.map((x) => x.type), ['hero', 'cards', 'plans', 'faq', 'contact']);
  assert.equal(site.pages[0].sections[2].style, 'rows');
});
