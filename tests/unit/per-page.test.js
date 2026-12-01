// A page can have a style and a front door of its own.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import { blankPageMenu, cleanLook, createPage, createSection, normalizeSite, pageView } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';

const context = { asset: (p) => p, page: (p) => `${p.slug}/`, product: () => '#', cssHref: 'x.css' };
const document = (extra = {}) => normalizeSite({
  meta: { name: 'Main House' },
  design: { theme: 'daylight' },
  media: { icon: { kind: 'image', name: 'i', alt: 'App icon', width: 64, height: 64, files: [{ path: 'media/icon.webp', width: 64 }] } },
  header: { ctaLabel: 'Site button', ctaHref: 'https://one.example.net/' },
  footer: { links: [{ label: 'Site footer link', href: 'https://two.example.net/' }] },
  pages: [
    { ...createPage('Home', [createSection('text', { heading: 'Hello', body: 'Words' })]), id: 'home' },
    {
      ...createPage('App', [createSection('products', { detailPages: true, items: [{ name: 'Thing', price: '1' }] })]),
      id: 'app',
      look: { theme: 'midnight', mode: 'dark', fonts: 'poster', colors: { primary: '#8ef0ff', background: '#0b0b26', accent: 'nonsense' } },
      menu: { name: 'My App', logo: 'icon', links: [{ label: 'Pricing', href: '#pricing' }, { label: 'This page', href: 'page:app' }, { label: '', href: '#x' }], ctaLabel: 'Get it', ctaHref: 'https://store.example.net/', footerText: 'App footer', footerLinks: [{ label: 'Support', href: 'https://help.example.net/' }] },
    },
  ],
  ...extra,
});

test('a page’s look is cleaned, and anything unknown means the site’s own style', () => {
  assert.equal(cleanLook(null), null);
  assert.equal(cleanLook({ theme: 'no-such-style' }), null);
  const look = cleanLook({ theme: 'midnight', mode: 'sideways', fonts: 'nope', corners: 'sharp', buttons: 'solid', motion: 'none', layout: { opening: 'nope' }, colors: { primary: 'red;}' } });
  assert.deepEqual(look, { theme: 'midnight', layout: {}, mode: '', fonts: '', corners: 'sharp', buttons: 'solid', motion: 'none', eyebrow: '', type: '', titles: '', light: '', buttonSize: '', social: '', colors: { primary: '', accent: '', background: '' } });
  const site = document();
  assert.equal(pageView(site, site.pages[0]), site);
  assert.equal(pageView(site, site.pages[1]).design.theme, 'midnight');
  assert.equal(site.design.theme, 'daylight', 'the site keeps its own');
  assert.deepEqual(createPage('New').menu, blankPageMenu());
});

test('a page with its own menu shows it, with a way home; others are unchanged', () => {
  const site = document();
  const home = renderPage(site, site.pages[0], context);
  const app = renderPage(site, site.pages[1], context);
  assert.ok(home.includes('theme-daylight') && app.includes('theme-midnight'));
  assert.ok(home.includes('Site button') && home.includes('Site footer link') && !home.includes('My App'));
  assert.ok(app.includes('<span class="brand__name">My App</span>'));
  assert.ok(app.includes('brand__logo--page') && app.includes('title="Main House"'));
  assert.ok(app.includes('href="#pricing"') && app.includes('Get it') && app.includes('App footer') && app.includes('Support'));
  assert.ok(app.includes('aria-current="page">This page'));
  assert.ok(!app.includes('Site button') && !app.includes('Site footer link'));
  // A menu with only a button keeps the site's name, and no links means no nav.
  site.pages[1].menu = { ...blankPageMenu(), ctaLabel: 'Only a button', ctaHref: '#a' };
  const bare = renderPage(site, site.pages[1], context);
  assert.ok(bare.includes('Only a button') && bare.includes('<span class="brand__name" data-') === false && !bare.includes('class="nav"'));
  // On the home page there is nowhere to go back to.
  site.pages[0].menu = { ...blankPageMenu(), name: 'Front' };
  assert.ok(!renderPage(site, site.pages[0], context).includes('class="backlink"'));
});

test('each distinct look gets one stylesheet, and product pages wear their page’s', async () => {
  const site = document();
  site.pages.push({ ...createPage('Plain', []), id: 'plain' });
  const { files } = await buildSite(site, { read: async () => new Uint8Array([1]), readFont: async () => new Uint8Array([1]) });
  const sheets = [...files.keys()].filter((x) => /^assets\/site\..*\.css$/.test(x));
  assert.equal(sheets.length, 2);
  const used = (path) => /assets\/(site\.[\w-]+\.css)/.exec(files.get(path))[1];
  assert.notEqual(used('index.html'), used('app/index.html'));
  assert.equal(used('index.html'), used('plain/index.html'));
  assert.equal(used('product/thing/index.html'), used('app/index.html'));
  assert.ok(files.get('product/thing/index.html').includes('My App'));
  assert.ok([...files.keys()].some((x) => x.includes('anton')), 'fonts for every look are published');
});

test('the site check follows links in a page’s menu', () => {
  const site = document();
  site.pages[1].menu.links.push({ label: 'Gone', href: 'page:deleted' });
  assert.ok(checkSite(site).some((x) => /this page’s menu: points to a page that was deleted/.test(x.message)));
});

test('a locked page cannot carry a menu that would be readable', () => {
  const site = document();
  const raw = structuredClone(site);
  raw.pages[1].private = true;
  assert.deepEqual(normalizeSite(raw).pages[1].menu, blankPageMenu());
});
