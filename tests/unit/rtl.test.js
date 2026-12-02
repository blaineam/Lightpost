import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { buildCss } from '../../engine/css.js';
import { isRtl } from '../../engine/languages.js';
import { normalizeSite, pageView } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { RTL_EXTRA, rtlCss } from '../../engine/rtl.js';
import { initSite } from '../../engine/runtime.js';
import { siteDictionary, siteText } from '../../engine/site-text.js';

/** The mirrored rules for a little stylesheet, without the fixed additions. */
const flipped = (css) => rtlCss(css).replace(RTL_EXTRA, '').trim();

test('which languages read from the right', () => {
  for (const code of ['ar', 'he', 'fa', 'ur', 'ar-EG', 'HE', 'fa-IR']) assert.equal(isRtl(code), true, code);
  for (const code of ['en', 'es', 'zh-Hans', 'pt-BR', '', undefined, null]) assert.equal(isRtl(code), false, String(code));
});

test('offsets, spacing and borders are traded from side to side', () => {
  assert.equal(flipped('.a{left:1rem;color:red}'), '[dir=rtl] .a{right:1rem;left:auto}');
  assert.equal(flipped('.a{left:1px;right:2px}'), '[dir=rtl] .a{right:1px;left:2px}', 'two sides trade with nothing to undo');
  assert.equal(flipped('.a{right:3px}'), '[dir=rtl] .a{left:3px;right:auto}');
  assert.equal(flipped('.a{margin-left:1rem}'), '[dir=rtl] .a{margin-right:1rem;margin-left:0}');
  assert.equal(flipped('.a{padding-right:2px;padding-left:5px}'), '[dir=rtl] .a{padding-left:2px;padding-right:5px}');
  assert.equal(flipped('.a{border-left:3px solid red}'), '[dir=rtl] .a{border-right:3px solid red;border-left:0 none}');
  assert.equal(flipped('.a{border-right-width:2px}'), '[dir=rtl] .a{border-left-width:2px;border-right-width:0}');
  assert.equal(flipped('.a{border-left-color:red}'), '[dir=rtl] .a{border-right-color:red;border-left-color:transparent}');
  assert.equal(flipped('.a{border-left-style:dashed}'), '[dir=rtl] .a{border-right-style:dashed;border-left-style:none}');
  assert.equal(flipped('.a{margin:0 auto 0 2rem}'), '[dir=rtl] .a{margin:0 2rem 0 auto}');
  assert.equal(flipped('.a{inset:1px 2px 3px 4px}'), '[dir=rtl] .a{inset:1px 4px 3px 2px}');
  assert.equal(flipped('.a{padding:1px 2px}'), '', 'even sides change nothing');
  assert.equal(flipped('.a{margin:0 var(--a) 0 calc(1px + 2px)}'), '[dir=rtl] .a{margin:0 calc(1px + 2px) 0 var(--a)}');
  assert.equal(flipped('.a{margin:1px 2px 3px 2px}'), '', 'the same on both sides stays put');
});

test('corners, alignment, floats and arrows', () => {
  assert.equal(flipped('.a{border-top-left-radius:4px}'), '[dir=rtl] .a{border-top-right-radius:4px;border-top-left-radius:0}');
  assert.equal(flipped('.a{border-bottom-right-radius:4px;border-bottom-left-radius:0}'), '[dir=rtl] .a{border-bottom-left-radius:4px;border-bottom-right-radius:0}');
  assert.equal(flipped('.a{border-radius:4px 0 0 4px}'), '[dir=rtl] .a{border-radius:0 4px 4px 0}');
  assert.equal(flipped('.a{border-radius:4px 8px}'), '[dir=rtl] .a{border-radius:8px 4px}');
  assert.equal(flipped('.a{border-radius:1px 2px 3px}'), '[dir=rtl] .a{border-radius:2px 1px 2px 3px}');
  assert.equal(flipped('.a{border-radius:50%}'), '');
  assert.equal(flipped('.a{border-radius:4px 8px / 2px 6px}'), '', 'elliptical corners are left alone');
  assert.equal(flipped('.a{border-radius:4px 4px}'), '');
  assert.equal(flipped('.a{text-align:left}'), '[dir=rtl] .a{text-align:right}');
  assert.equal(flipped('.a{text-align:center;float:right;clear:left}'), '[dir=rtl] .a{float:left;clear:right}');
  assert.equal(flipped('.a{text-align:center}'), '');
  assert.equal(flipped('.a::after{content:"\\2192";color:red}'), '[dir=rtl] .a::after{content:"\\2190"}');
  assert.equal(flipped('.a::after{content:"\\203a x \\2039"}'), '[dir=rtl] .a::after{content:"\\2039 x \\203a"}');
  assert.equal(flipped('.a::after{content:"plain"}'), '');
});

test('movement, shadows, gradients and backgrounds lean the other way', () => {
  assert.equal(flipped('.a{transform:translateX(-50%) rotate(3deg)}'), '[dir=rtl] .a{transform:translateX(50%) rotate(3deg)}');
  assert.equal(flipped('.a{transform:translate(10px,5px)}'), '[dir=rtl] .a{transform:translate(-10px, 5px)}');
  assert.equal(flipped('.a{transform:translate3d(0,1px,0)}'), '[dir=rtl] .a{transform:translate3d(0, 1px, 0)}');
  assert.equal(flipped('.a{transform:translateX(var(--x))}'), '[dir=rtl] .a{transform:translateX(calc(-1 * var(--x)))}');
  assert.equal(flipped('.a{transform:translateX(.5rem)}'), '[dir=rtl] .a{transform:translateX(-.5rem)}');
  assert.equal(flipped('.a{transform:scale(2)}'), '');
  assert.equal(flipped('.a{box-shadow:6px 0 0 #000,0 2px 4px red}'), '[dir=rtl] .a{box-shadow:-6px 0 0 #000, 0 2px 4px red}');
  assert.equal(flipped('.a{box-shadow:inset -3px 0 0 #000}'), '[dir=rtl] .a{box-shadow:inset 3px 0 0 #000}');
  assert.equal(flipped('.a{box-shadow:0 2px 4px red}'), '');
  assert.equal(flipped('.a{background:linear-gradient(to right,#fff,#000)}'), '[dir=rtl] .a{background:linear-gradient(to left,#fff,#000)}');
  assert.equal(flipped('.a{background:linear-gradient(to bottom right,#fff,#000)}'), '[dir=rtl] .a{background:linear-gradient(to bottom left,#fff,#000)}');
  assert.equal(flipped('.a{background:url(left.png) left top no-repeat}'), '[dir=rtl] .a{background:url(left.png) right top no-repeat}');
  assert.equal(flipped('.a{object-position:left center;transform-origin:right top}'), '[dir=rtl] .a{object-position:right center;transform-origin:left top}');
  assert.equal(flipped('.a{background:#fff}'), '');
});

test('only rules that depend on direction are written, tied to right-to-left pages', () => {
  assert.equal(flipped('.a{color:red}.b{margin:0}'), '');
  assert.equal(flipped(':root{--a:1;margin-left:2px}'), ':root[dir=rtl]{margin-right:2px;margin-left:0}');
  assert.equal(flipped('html.x .b{padding-left:3px}'), 'html[dir=rtl].x .b{padding-right:3px;padding-left:0}');
  assert.equal(flipped('.a,.b > .c{left:0}'), '[dir=rtl] .a,[dir=rtl] .b > .c{right:0;left:auto}');
  assert.equal(flipped('.a{left:0!important}'), '[dir=rtl] .a{right:0!important;left:auto!important}');
  assert.equal(flipped('.a{--gap:1px;broken;left:1px}'), '[dir=rtl] .a{right:1px;left:auto}', 'custom properties and fragments are ignored');
  assert.equal(flipped('/* note */.a{margin-left:1px}'), '[dir=rtl] .a{margin-right:1px;margin-left:0}');
  assert.equal(flipped('@media (min-width:700px){.a{margin-right:2rem}.b{color:red}}'), '@media (min-width:700px){[dir=rtl] .a{margin-left:2rem;margin-right:0}}');
  assert.equal(flipped('@media (min-width:700px){.b{color:red}}'), '', 'an empty media block is dropped');
  assert.equal(flipped('@supports (display:grid){.a{left:1px}}'), '@supports (display:grid){[dir=rtl] .a{right:1px;left:auto}}');
  assert.equal(flipped('@keyframes slide{from{transform:translateX(-10px)}to{transform:none}}'), '', 'animations are shared');
  assert.equal(flipped('@font-face{font-family:x;src:url("a{b}.woff2")}'), '');
  assert.equal(flipped('@import url(x.css);.a{left:1px}'), '[dir=rtl] .a{right:1px;left:auto}');
  assert.equal(flipped('.a[data-x="}"]{left:1px}'), '[dir=rtl] .a[data-x="}"]{right:1px;left:auto}', 'braces inside quotes do not end a rule');
  assert.equal(flipped('.a{content:"a;b";left:1px;font-family:\'x;y\'}'), '[dir=rtl] .a{right:1px;left:auto}');
  assert.equal(flipped('.a{content:"a\\"b";left:1px}'), '[dir=rtl] .a{right:1px;left:auto}');
  assert.equal(flipped('.a{unterminated'), '');
});

test('sliders, the before and after picture and the word band keep their own direction', () => {
  const css = '.compare__line{left:50%;margin-left:-1px}.ribbon__row{margin-left:1px}.slider--full{padding-left:0}.slide__body{padding-left:2px}.compare-table th{text-align:left}.slider__prev{left:.5rem}';
  assert.equal(flipped(css), '[dir=rtl] .compare-table th{text-align:right}', 'a table of comparisons is not the picture slider');
  assert.match(RTL_EXTRA, /\[dir=rtl\] \.compare,\[dir=rtl\] \.ribbon,\[dir=rtl\] \.slider\{direction:ltr\}/);
  assert.match(RTL_EXTRA, /:lang\(ar\) \*[^{]*\{letter-spacing:0!important\}/, 'letters that join must not be spaced out');
  assert.match(RTL_EXTRA, /font-style:normal/);
});

test('a real stylesheet is mirrored into something small and complete', () => {
  const site = normalizeSite({ pages: [{ id: 'h', title: 'H', sections: [{ type: 'contact', id: 'c', email: 'a@b.co' }, { type: 'plans', id: 'p', items: [{ name: 'A' }] }] }] });
  const css = buildCss(pageView(site, site.pages[0]));
  const mirrored = rtlCss(css);
  assert.ok(mirrored.length < css.length / 4, 'only what changes');
  assert.match(mirrored, /\[dir=rtl\] \.skip\{right:1rem;left:auto\}/);
  assert.ok(!/\.compare__line/.test(mirrored.replace(RTL_EXTRA, '')));
  assert.equal(mirrored.includes('\\2190'), true, 'arrows point the other way');
  assert.equal(rtlCss('').trim(), RTL_EXTRA.trim());
});

const arabic = (extra = {}) => ({
  meta: { name: 'مخبز', language: 'ar', description: 'خبز طازج' },
  languages: ['en', 'he'],
  header: { search: true },
  pages: [
    { id: 'home', title: 'الرئيسية', sections: [{ type: 'hero', id: 's1', heading: 'أهلاً *بكم*', text: 'خبز طازج كل صباح.', buttons: [{ label: 'تواصل', href: '#c', style: 'primary' }] }, { type: 'tabs', id: 's2', items: [{ title: 'أ', text: 'x' }, { title: 'ب', text: 'y' }, { title: 'ج', text: 'z' }] }] },
    { id: 'shop', title: 'المتجر', slug: 'shop', sections: [{ type: 'products', id: 's3', detailPages: true, items: [{ name: 'خبز', price: '5' }] }] },
  ],
  ...extra,
});

test('a right to left site says so, and only those pages load the mirrored sheet', async () => {
  const { files } = await buildSite(arabic(), { read: async () => null, siteUrl: 'https://example.net/' });
  const get = (path) => new JSDOM(files.get(path)).window.document;
  const home = get('index.html');
  assert.equal(home.documentElement.dir, 'rtl');
  assert.equal(home.documentElement.lang, 'ar');
  const sheets = [...home.querySelectorAll('link[rel=stylesheet]')].map((l) => l.getAttribute('href'));
  assert.equal(sheets.length, 2);
  assert.match(sheets[1], /^assets\/site\.[0-9a-f]{12}\.rtl\.css$/);
  assert.ok(files.has(sheets[1]));
  // Pages deeper down, product pages, and the 404 find it too.
  assert.match(get('shop/index.html').querySelector('link[href*=".rtl."]').getAttribute('href'), /^\.\.\/assets\//);
  const product = [...files.keys()].find((k) => k.startsWith('product/') && k.endsWith('index.html'));
  assert.match(get(product).querySelector('link[href*=".rtl."]').getAttribute('href'), /^\.\.\/\.\.\/assets\//);
  // The English copy of the same site stays left to right with the one sheet.
  const en = get('en/index.html');
  assert.equal(en.documentElement.getAttribute('dir'), null);
  assert.equal(en.querySelectorAll('link[rel=stylesheet]').length, 1);
  assert.equal(get('he/index.html').documentElement.dir, 'rtl');
  // A left to right site with no right to left language writes no extra sheet.
  const plain = await buildSite({ meta: { name: 'T', language: 'en' }, languages: ['es'], pages: [{ id: 'h', title: 'H', sections: [] }] }, { read: async () => null });
  assert.ok(![...plain.files.keys()].some((k) => k.endsWith('.rtl.css')));
  assert.equal(new JSDOM(plain.files.get('index.html')).window.document.documentElement.getAttribute('dir'), null);
  // An English site that adds Arabic: the English pages stay as they were, the Arabic ones mirror.
  const mixed = await buildSite({ meta: { name: 'T', language: 'en' }, languages: ['ar'], pages: [{ id: 'h', title: 'H', sections: [] }] }, { read: async () => null });
  assert.equal(new JSDOM(mixed.files.get('index.html')).window.document.querySelectorAll('link[href*=".rtl."]').length, 0);
  assert.equal(new JSDOM(mixed.files.get('ar/index.html')).window.document.querySelectorAll('link[href*=".rtl."]').length, 1);
});

test('the editor preview mirrors right to left sites inline', () => {
  const site = normalizeSite(arabic());
  const css = buildCss(pageView(site, site.pages[0]));
  const html = renderPage(site, site.pages[0], { asset: (p) => p, page: () => '#', product: () => '#', inlineCss: css });
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /\[dir=rtl\] \.skip\{right:1rem;left:auto\}/);
  const english = normalizeSite({ pages: [{ id: 'h', title: 'H', sections: [] }] });
  assert.ok(!renderPage(english, english.pages[0], { asset: (p) => p, page: () => '#', product: () => '#', inlineCss: buildCss(pageView(english, english.pages[0])) }).includes('[dir=rtl]'));
});

test('built-in words speak Arabic and Hebrew, whatever the region', () => {
  const ar = siteText('ar');
  assert.equal(ar('Search'), 'بحث');
  assert.equal(siteText('ar-EG')('Menu'), 'القائمة');
  assert.equal(ar('{0} of {1}', 2, 5), '2 من 5');
  assert.equal(siteText('he')('Close'), 'סגירה');
  assert.equal(siteText('he-IL')('Send message'), 'שליחת הודעה');
  assert.equal(siteText('en')('Search'), 'Search');
  assert.equal(siteText('fa')('Search'), 'Search', 'languages with no words of their own stay in English');
  assert.ok(siteDictionary('ar')['Skip to content']);
  assert.equal(siteDictionary('en'), null);
});

test('tab keys follow the reading direction', () => {
  const page = (dir) => {
    const dom = new JSDOM(`<html dir="${dir}"><body><div data-tabs class="tabs-box"><section class="tab" id="t1"><h3 class="tab__title">A</h3><p>1</p></section><section class="tab" id="t2"><h3 class="tab__title">B</h3><p>2</p></section><section class="tab" id="t3"><h3 class="tab__title">C</h3><p>3</p></section></div></body></html>`);
    dom.window.matchMedia = () => ({ matches: false });
    initSite(dom.window);
    return dom.window;
  };
  const press = (window, key, from) => {
    const bar = window.document.querySelector('[role="tablist"]');
    const tabs = [...bar.querySelectorAll('[role="tab"]')];
    tabs[from].focus();
    tabs[from].dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    return tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  };
  assert.equal(press(page('ltr'), 'ArrowRight', 0), 1);
  assert.equal(press(page('rtl'), 'ArrowRight', 1), 0, 'the next tab is to the left');
  assert.equal(press(page('rtl'), 'ArrowLeft', 0), 1);
});
