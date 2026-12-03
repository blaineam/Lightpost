import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { HEADERS_FILE, buildSite, faviconSvg, publicUrl, shortHash } from '../../engine/build.js';
import { canPublish, checkSite, LIMITS } from '../../engine/health.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { contentSecurityPolicy, renderPage } from '../../engine/render.js';
import { SECTIONS } from '../../engine/schema.js';
import { sealMembers } from '../../engine/members.js';
import { STARTERS, createStarter } from '../../engine/starters.js';
import { MEDIA, kitchenSink } from '../fixtures.js';

const read = async (path) => new TextEncoder().encode(path);
const readFont = async (name) => new TextEncoder().encode(name);
const parse = (html) => new JSDOM(html).window.document;

const editContext = { asset: (p) => p, page: (p) => `#page:${p.id}`, inlineCss: 'body{}', editing: true };

test('the build produces a complete website', async () => {
  const { files, missing } = await buildSite(kitchenSink(), { read, readFont, basePath: '/repo/' });
  assert.deepEqual(missing, []);
  const names = [...files.keys()];
  for (const expected of ['index.html', 'about/index.html', '404.html', 'robots.txt', 'sitemap.xml', 'favicon.svg', '_headers', '.nojekyll', 'media/photo-1600.webp', 'media/clip.mp4']) {
    assert.ok(names.includes(expected), expected);
  }
  assert.ok(names.some((n) => /^assets\/site\.[0-9a-f]{12}\.css$/.test(n)));
  assert.ok(names.some((n) => /^assets\/site\.[0-9a-f]{12}\.js$/.test(n)));
  assert.ok(!names.includes('CNAME'));
  assert.equal(files.get('_headers'), HEADERS_FILE);
  assert.match(files.get('sitemap.xml'), /<loc>https:\/\/rosa\.example\.net\/about\/<\/loc>/);
});

test('every page has sound structure and no unsafe markup', async () => {
  const { files } = await buildSite(kitchenSink(), { read, basePath: 'repo' });
  for (const [name, html] of files) {
    if (!name.endsWith('.html')) continue;
    const doc = parse(html);
    assert.equal(doc.querySelectorAll('h1').length, 1, `${name}: exactly one h1`);
    assert.equal(doc.documentElement.lang, 'en');
    assert.ok(doc.title);
    assert.ok(doc.querySelector('a.skip[href="#main"]') && doc.querySelector('main#main'));
    assert.equal(doc.querySelectorAll('[style]').length, 0, 'no inline styles (CSP)');
    assert.equal(doc.querySelectorAll('script:not([src]):not([type="application/ld+json"])').length, 0, 'no inline scripts');
    for (const el of doc.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        assert.ok(!/^on/i.test(attr.name), `${name}: ${attr.name}`);
        if (['href', 'src', 'action'].includes(attr.name)) assert.ok(!/^\s*(javascript|vbscript|data:text)/i.test(attr.value));
      }
    }
    for (const img of doc.querySelectorAll('img')) assert.ok(img.hasAttribute('alt'), `${name}: img alt`);
    const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, `${name}: unique ids`);
    // Nothing is loaded from another company until a visitor asks.
    for (const el of doc.querySelectorAll('img[src],script[src],link[rel=stylesheet],iframe,video[src],audio[src]')) {
      assert.ok(!/^(https?:)?\/\//.test(el.getAttribute('src') ?? el.getAttribute('href') ?? ''), el.outerHTML);
    }
    assert.ok(!/hidden draft|Secret draft/.test(html));
    assert.ok(!doc.querySelector('[data-edit],[data-section]'));
  }
});

test('home page details: links, media, shop, embeds, SEO', async () => {
  const site = kitchenSink();
  const { files } = await buildSite(site, { read });
  const html = files.get('index.html');
  const doc = parse(html);
  assert.match(html, /Big &lt;headline&gt;/);
  assert.equal(doc.querySelector('a.btn[href="about/"]').textContent, 'About');
  assert.ok(doc.querySelector('a[href="#prices"]'));
  assert.ok(doc.querySelector('.banner a[href="#prices"]'));
  assert.equal(doc.querySelector('.site-header a[href="tel:5550100"]').textContent, 'Call');
  assert.equal(doc.querySelector('.nav a[aria-current="page"]').textContent, 'Home');
  assert.match(doc.querySelector('img[srcset]').srcset, /media\/photo-480\.webp 480w/);
  assert.equal(doc.querySelector('img[fetchpriority="high"][width="1600"]') !== null, true);
  assert.ok(doc.querySelector('a.zoom[data-lightbox][aria-label^="Open photo 2"]'));
  assert.ok(doc.querySelector('.hero--cover .bg__scrim'), 'photo behind text always gets a scrim');
  const buys = [...doc.querySelectorAll('.shop a.btn')].map((a) => a.href);
  assert.deepEqual(buys, ['https://buy.stripe.com/abc', 'https://paypal.me/rosa', 'https://buy.stripe.com/x']);
  assert.match(doc.querySelector('.shop').textContent, /\$18\.00[\s\S]*Sold out/);
  assert.equal(doc.querySelectorAll('[data-embed]').length, 3);
  assert.ok(doc.querySelector('video[controls][poster]'));
  assert.ok(doc.querySelector('audio[controls]'));
  assert.equal(doc.querySelectorAll('form.form').length, 1, 'insecure form addresses get no form');
  assert.ok(doc.querySelector('a[href^="https://www.openstreetmap.org/search?query=1%20Main"]'));
  assert.ok(doc.querySelector('a[href="https://maps.example.net/x"]'));
  assert.equal(doc.querySelectorAll('.site-footer .social a').length, 2);
  assert.match(doc.querySelector('.credit').textContent, /Lightpost/);
  assert.ok(doc.querySelector('.logo-link img.plate-logo[alt="Acme"]'));
  const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/open\.spotify\.com/);
  assert.match(csp, /form-action https:\/\/forms\.example\.net/);
  assert.equal(doc.querySelector('link[rel=canonical]').href, 'https://rosa.example.net/');
  assert.equal(doc.querySelector('meta[property="og:image"]').content, 'https://rosa.example.net/media/photo-1600.webp');
  const data = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((x) => JSON.parse(x.textContent));
  assert.equal(data[0]['@type'], 'LocalBusiness');
  assert.equal(data[0].telephone, '(555) 010-2000');
  assert.deepEqual(data.filter((d) => d['@type'] === 'Product').map((d) => [d.name, d.offers.price, d.offers.availability.split('/').pop()]), [['Mug', '18', 'InStock'], ['Gone', '5', 'SoldOut']]);
  // Links to an anchor on another page point at that page.
  assert.ok(parse(files.get('about/index.html')).querySelector('.rich a[href="../#prices"]'));
});

test('404 uses absolute paths so it works at any depth', async () => {
  const project = await buildSite(kitchenSink(), { read, basePath: '/my-repo' });
  assert.match(project.files.get('404.html'), /href="\/my-repo\/assets\/site/);
  assert.match(project.files.get('404.html'), /name="robots" content="noindex"/);
  const domain = await buildSite(kitchenSink({ publish: { domain: 'rosa.com' } }), { read, basePath: '/my-repo' });
  assert.match(domain.files.get('404.html'), /href="\/assets\/site/);
  assert.equal(domain.files.get('CNAME'), 'rosa.com\n');
  assert.match(domain.files.get('sitemap.xml'), /<loc>https:\/\/rosa\.com\/<\/loc>/);
});

test('hidden-from-search sites and sites without an address', async () => {
  const hidden = await buildSite(kitchenSink({ publish: { searchEngines: false } }), { read: async () => null });
  assert.match(hidden.files.get('robots.txt'), /Disallow: \//);
  assert.ok(!hidden.files.has('sitemap.xml'));
  assert.ok(hidden.missing.includes('media/photo-480.webp'));
  const local = await buildSite(createStarter('links', 'Me'), { read });
  assert.ok(!local.files.has('sitemap.xml'));
  assert.doesNotMatch(local.files.get('index.html'), /canonical|ld\+json|og:image|site-header/);
});

test('publicUrl normalises and refuses bad addresses', () => {
  const site = normalizeSite({});
  assert.equal(publicUrl(site, 'https://a.github.io/b?x#y'), 'https://a.github.io/b/');
  assert.equal(publicUrl(site, 'ftp://a'), '');
  assert.equal(publicUrl(site, 'nonsense'), '');
  assert.equal(publicUrl(site), '');
});

test('favicon is generated with the first letter', async () => {
  assert.match(faviconSvg(normalizeSite({ meta: { name: ' éclair' } })), />É<\/text>/);
  assert.match(faviconSvg({ meta: { name: '' }, design: { mode: 'dark' }, brand: {} }), />P<\/text>/);
  assert.equal((await shortHash('a')).length, 12);
});

test('every starter builds cleanly with nothing blocking publish', async () => {
  for (const id of Object.keys(STARTERS)) {
    const site = createStarter(id, 'Test');
    // Pages kept for members are sealed first, as the editor does before anything is written down.
    const { files, missing } = await buildSite(sealMembers(site).site, { read, readFont });
    assert.ok(files.has('index.html'), id);
    assert.deepEqual(missing, []);
    assert.deepEqual(checkSite(site).filter((i) => i.level === 'error'), [], id);
  }
});

test('edit mode adds hooks and placeholders but never allows scripts', () => {
  const site = kitchenSink();
  for (const page of site.pages) {
    const html = renderPage(site, page, editContext);
    assert.match(html, /script-src &#39;none&#39;/);
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /data-section="s_/);
  }
  const empty = normalizeSite({ pages: [{ sections: Object.keys(SECTIONS).map((type) => ({ ...createSection(type), heading: '', items: [], groups: [], buttons: [], body: '', text: '' })) }] });
  const doc = parse(renderPage(empty, empty.pages[0], editContext));
  assert.ok(doc.querySelector('[data-edit][data-placeholder]'));
  assert.ok(doc.querySelector('[data-rich]'));
  assert.ok(doc.querySelectorAll('.empty').length >= 3);
  // Empty list rows can still be typed into while editing.
  const rows = normalizeSite({ pages: [{ sections: [{ type: 'links', items: [{}] }] }] });
  assert.ok(parse(renderPage(rows, rows.pages[0], editContext)).querySelector('[data-edit$="items.0.label"]'));
  const bare = normalizeSite({ pages: [{ sections: [] }] });
  bare.pages[0].sections = [];
  assert.match(renderPage(bare, bare.pages[0], editContext), /This page is empty/);
});

test('header variants', () => {
  const site = kitchenSink({ header: { style: 'centered', sticky: false } });
  let html = renderPage(site, site.pages[1], editContext);
  assert.match(html, /site-header--centered"/);
  const one = normalizeSite({ meta: { name: 'Solo' }, brand: { logo: 'logo', showName: false }, media: MEDIA, banner: { text: 'Plain' } });
  html = renderPage(one, one.pages[0], editContext);
  assert.doesNotMatch(html, /class="nav"/);
  assert.match(html, /alt="Solo"/);
  assert.match(html, /<span>Plain<\/span>/);
});

test('content security policy defaults to nothing', () => {
  assert.match(contentSecurityPolicy(), /frame-src 'none'; form-action 'none'; base-uri 'none'/);
});

test('check-up explains problems in plain words', () => {
  const site = createStarter('shop', 'My website');
  const clean = (x) => x.map((i) => i.message).join('\n');
  let messages = clean(checkSite(site));
  assert.match(messages, /own name/);
  assert.match(messages, /description/);
  assert.match(messages, /starter text/);
  assert.match(messages, /no payment link/);

  const bad = kitchenSink({ meta: { name: 'X', description: 'y' }, header: { ctaLabel: 'a', ctaHref: 'page:gone' }, banner: { text: 'a', href: '#missing' }, social: [{ url: 'not a link' }, { url: 'https://example.com' }], brand: { logo: 'logo', colors: { primary: '#ffff66' } }, pages: [
    { sections: [
      { type: 'video', url: 'https://example.net/v' },
      { type: 'audio', url: 'https://example.net/a' },
      { type: 'contact', formAction: 'mailto:a@b.co' },
      { type: 'products', items: [{ name: 'A', url: 'not a link' }, { name: 'B', url: 'https://buy.stripe.com/test_1' }, { url: '' }] },
      { type: 'gallery', items: [{ image: 'second' }] },
      { type: 'text', body: ['sk_', 'live_', 'z'.repeat(30)].join('') },
    ] },
    { title: 'Empty', sections: [] },
  ] });
  const issues = checkSite(bad);
  messages = clean(issues);
  for (const expected of [/Stripe secret key/, /page that was deleted/, /nothing on the site is named/, /is not a link that works/, /example address/, /not a YouTube/, /not a Spotify/, /start with https/, /not a web link/, /TEST link/, /“a product” has no payment link/, /no description/, /“Empty” is empty/, /nearby shade/]) {
    assert.match(messages, expected);
  }
  assert.equal(canPublish(issues), false);
  assert.equal(canPublish([{ level: 'warning' }]), true);
});

test('check-up enforces hosting limits', () => {
  const site = kitchenSink();
  const huge = new Map([['media/clip.mp4', LIMITS.fileBytes + 1], ['media/song.mp3', LIMITS.siteBytes]]);
  const messages = checkSite(site, { sizes: huge }).map((i) => i.message).join('\n');
  assert.match(messages, /larger than 25 MB/);
  assert.match(messages, /more than free hosting/);
  const many = normalizeSite({ pages: [{ sections: [{ type: 'gallery', items: [{ image: 'big' }] }] }], media: { big: { kind: 'image', alt: 'x', files: Array.from({ length: 1000 }, (_, i) => ({ path: `media/${i}.webp`, width: i })) } } });
  assert.match(checkSite(many).map((i) => i.message).join(), /1,000/);
});
