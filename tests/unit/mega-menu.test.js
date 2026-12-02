import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { checkSite } from '../../engine/health.js';
import { normalizeSite, usedMediaIds } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { localizeSite, translatableStrings } from '../../engine/translate.js';
import { kitchenSink } from '../fixtures.js';

const ctx = { asset: (p) => p, page: (p) => `/${p.slug}`, inlineCss: 'body{}', editing: false };
const link = (label, href, description = '') => ({ label, href, description });

function withMenu(items, extra = {}) {
  const site = kitchenSink();
  const about = site.pages[1].id;
  site.menu = { items: items(about, site.pages[0].id) };
  return normalizeSite({ ...site, ...extra });
}

const MENU = (about, home) => [
  { label: 'Home', panel: 'none', href: `page:${home}` },
  { label: 'Shop', panel: 'mega', width: 'full', align: 'center', image: 'photo', featureTitle: 'New in', featureText: 'Fresh things', featureLabel: 'See', featureHref: 'https://shop.example.net/new',
    groups: [
      { title: 'Browse', links: [link('About us', `page:${about}`, 'Who we are'), link('Partner', 'https://partner.example.net/'), link('', 'https://x.example.net/'), link('Bad', 'javascript:alert(1)')] },
      { title: '', links: [link('Cups', 'https://cups.example.net/')] },
      { title: 'Empty', links: [] },
    ] },
  { label: 'Help', panel: 'list', align: 'end', groups: [{ title: 'Ask', links: [link('Mail us', 'mailto:hi@rosa.com')] }] },
  { label: 'Hollow', panel: 'mega', groups: [{ title: 'x', links: [] }] },
  { label: '', panel: 'none', href: 'https://nope.example.net/' },
  { label: 'Nowhere', panel: 'none', href: '' },
];

const html = (site, page = site.pages[0]) => new JSDOM(renderPage(site, page, ctx)).window.document;

test('a menu is cleaned: unknown choices fall back, lists are capped', () => {
  const site = normalizeSite({ ...kitchenSink(), menu: { items: [{ label: 'A', panel: 'weird', width: 'huge', align: 'up', groups: 'no' }, ...Array.from({ length: 12 }, (_, i) => ({ label: String(i) }))] } });
  assert.equal(site.menu.items.length, 8);
  assert.deepEqual([site.menu.items[0].panel, site.menu.items[0].width, site.menu.items[0].align, site.menu.items[0].groups], ['none', 'wide', 'start', []]);
  assert.deepEqual(normalizeSite(kitchenSink()).menu, { items: [] });
});

test('the header shows the owner’s menu instead of the page list, in the order given', () => {
  const site = withMenu(MENU);
  const doc = html(site);
  const nav = doc.querySelector('nav.nav');
  const top = [...nav.querySelectorAll(':scope > ul > li')].map((li) => li.querySelector('summary')?.firstChild.textContent ?? li.querySelector('a').textContent);
  assert.deepEqual(top, ['Home', 'Shop', 'Help']);
  assert.ok(nav.querySelector('a[aria-current="page"]'), 'the current page is marked');
  // The same menu is in the phone menu.
  assert.equal(doc.querySelectorAll('.menu-toggle .mega').length, 2);
});

test('a mega menu has columns, headings, descriptions, internal and external links, and a feature', () => {
  const site = withMenu(MENU);
  const shop = html(site).querySelector('nav.nav .mega');
  assert.ok(shop.querySelector('.mega__panel--full'));
  assert.ok(shop.closest('li').classList.contains('mega-item--center'));
  assert.deepEqual([...shop.querySelectorAll('.mega__title')].map((x) => x.textContent), ['Browse', 'New in']);
  assert.equal(shop.querySelectorAll('.mega__col').length, 2, 'empty columns are left out');
  const hrefs = [...shop.querySelectorAll('a.mega__link')].map((a) => a.getAttribute('href'));
  assert.deepEqual(hrefs, ['/about', 'https://partner.example.net/', 'https://cups.example.net/']);
  assert.equal(shop.querySelector('.mega__desc').textContent, 'Who we are');
  assert.equal(shop.querySelector('a[href="https://partner.example.net/"]').getAttribute('rel'), 'noopener');
  assert.ok(shop.querySelector('.mega__picture'));
  assert.equal(shop.querySelector('.mega__feature a').getAttribute('href'), 'https://shop.example.net/new');
  assert.ok(!shop.innerHTML.includes('javascript:'));
  // On the page it links to, its heading is marked.
  const there = html(site, site.pages[1]);
  assert.ok(there.querySelector('nav.nav summary.is-here'));
});

test('a dropdown is one plain list; entries with nothing to show are dropped', () => {
  const site = withMenu(MENU);
  const help = html(site).querySelectorAll('nav.nav .mega')[1];
  assert.ok(help.querySelector('.mega__panel--list'));
  assert.ok(help.closest('li').classList.contains('mega-item--end'));
  assert.ok(!help.querySelector('.mega__feature'));
  // A mega menu without a picture or words has no feature box.
  const plain = withMenu(() => [{ label: 'Go', panel: 'mega', groups: [{ title: '', links: [link('A', 'https://a.example.net/')] }] }]);
  const doc = html(plain);
  assert.ok(!doc.querySelector('.mega__feature'));
  assert.ok(doc.querySelector('.mega__panel--wide'));
  // A feature with only a picture still shows.
  const picture = withMenu(() => [{ label: 'Go', panel: 'mega', image: 'photo', groups: [{ title: '', links: [link('A', 'https://a.example.net/')] }] }]);
  assert.ok(html(picture).querySelector('.mega__feature .mega__picture'));
  // With no usable entries the page list is used again.
  const empty = withMenu(() => [{ label: 'Hollow', panel: 'mega', groups: [] }]);
  assert.ok(!html(empty).querySelector('.mega'));
  assert.ok(html(empty).querySelector('nav.nav li a'));
});

test('a page’s own menu still wins, and a focused page shows no menu', () => {
  const site = withMenu(MENU);
  site.pages[0].menu.links = [{ label: 'Own', href: 'https://own.example.net/' }];
  site.pages[0].menu.name = 'Own';
  assert.ok(!html(site).querySelector('.mega'));
  const focus = withMenu(MENU);
  focus.pages[0].focus = true;
  assert.ok(!html(focus).querySelector('nav.nav'));
});

test('the footer lists the menu’s links without the panels', () => {
  const site = withMenu(MENU);
  const doc = html(site);
  const labels = [...doc.querySelectorAll('.footer-nav a')].map((a) => a.textContent);
  assert.deepEqual(labels, ['Home', 'About us', 'Partner', 'Cups', 'Mail us']);
  assert.ok(!doc.querySelector('.footer-nav .mega'));
  assert.ok(doc.querySelector('.footer-nav a[aria-current="page"]'), 'home is current');
  const other = html(site, site.pages[1]);
  assert.ok(other.querySelector('.footer-nav a[aria-current="page"]'));
  const none = withMenu(() => []);
  assert.ok(html(none).querySelector('.footer-nav'));
});

test('menu pictures count as used, and the words can be translated', () => {
  const site = withMenu(MENU);
  assert.ok(usedMediaIds(normalizeSite({ ...kitchenSink(), media: kitchenSink().media, menu: { items: [{ label: 'x', panel: 'mega', image: 'second', groups: [] }] } })).has('second'));
  const keys = translatableStrings(site).filter((x) => x.key.startsWith('site.menu')).map((x) => x.key);
  assert.ok(keys.includes('site.menu.items.1.label'));
  assert.ok(keys.includes('site.menu.items.1.groups.0.title'));
  assert.ok(keys.includes('site.menu.items.1.groups.0.links.0.description'));
  assert.ok(keys.includes('site.menu.items.1.featureText'));
  const es = localizeSite({ ...site, languages: ['es'], translations: { es: { 'site.menu.items.1.label': 'Tienda', 'site.menu.items.1.groups.0.links.0.label': 'Nosotros' } } }, 'es');
  assert.equal(es.menu.items[1].label, 'Tienda');
  assert.equal(es.menu.items[1].groups[0].links[0].label, 'Nosotros');
});

test('the checker flags broken menu links and empty panels', () => {
  const site = withMenu((about) => [
    { label: 'Gone', panel: 'none', href: 'page:deleted' },
    { label: 'Feature', panel: 'mega', featureHref: 'page:deleted', groups: [{ title: '', links: [link('Bad', 'page:deleted'), link('Fine', `page:${about}`)] }] },
    { label: 'Empty', panel: 'list', groups: [{ title: '', links: [link('', ''), link('Unnamed', '')] }] },
    { label: 'Nameless link', panel: 'list', groups: [{ title: '', links: [link('', 'https://x.example.net/')] }] },
  ]);
  const messages = checkSite(site).map((x) => x.message);
  assert.ok(messages.some((m) => /Menu “Gone”.*page that was deleted/.test(m)));
  assert.ok(messages.some((m) => /Menu “Feature” featured button.*deleted/.test(m)));
  assert.ok(messages.some((m) => /Menu “Feature” → Bad.*deleted/.test(m)));
  assert.ok(messages.some((m) => /Menu “Empty” opens a panel but has no links/.test(m)));
  assert.ok(messages.some((m) => /Menu “Nameless link” opens a panel/.test(m)), 'a link needs words to count');
  assert.ok(!messages.some((m) => /Fine/.test(m)));
});
