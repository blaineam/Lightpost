// Locked downloads, private pages, catalogs, SEO, scores, coaching and the
// marketing tools.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { ART_STYLES, artwork, seededRandom } from '../../engine/art.js';
import { auditSite, pageWeight } from '../../engine/audit.js';
import { buildSite } from '../../engine/build.js';
import { PRODUCT_COLUMNS, parseCsv, productsFromCsv, productsToCsv } from '../../engine/csv.js';
import { embedDocument } from '../../engine/embed-frame.js';
import { FONT_PAIRS, fontFiles, fontStack } from '../../engine/fonts.js';
import { checkSite } from '../../engine/health.js';
import { LANGUAGES, createTranslator, matchLanguage } from '../../engine/i18n.js';
import { unlocker } from '../../engine/lock.js';
import { markdown } from '../../engine/markdown.js';
import { createSection, customDomains, normalizeSite, productPages, usedMediaIds, verificationCode } from '../../engine/model.js';
import { MIN_PASSWORD, openPage, sealPage, sealSite } from '../../engine/private.js';
import { proofSite, proofText } from '../../engine/proofread.js';
import { accented, analyticsTag, countdownTarget, renderPage } from '../../engine/render.js';
import { bulletsOf, coachResume, endYear } from '../../engine/resume-coach.js';
import { plainText } from '../../engine/safe.js';
import { crc32, createZip, readZip } from '../../engine/zip.js';
import { analysePage, pageDescription, pageTitle, plainMarkdown, suggestDescription, trimTo } from '../../engine/seo.js';
import { SITE_STRINGS, siteDictionary, siteText } from '../../engine/site-text.js';
import { createStarter } from '../../engine/starters.js';
import { TOOLBOX, campaignUrl, toolbox } from '../../engine/toolbox.js';
import { notify } from '../../scripts/indexnow.mjs';
import { MEDIA, kitchenSink } from '../fixtures.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (b) => new TextDecoder().decode(b);
const read = async (path) => bytes(path);
const readFont = async (name) => bytes(name);
const parse = (html) => new JSDOM(html).window.document;
const site = (data) => normalizeSite(data);
const section = (type, data = {}, extra = {}) => ({ ...createSection(type, data), ...extra });
const one = (s, extra = {}) => site({ meta: { name: 'One', url: 'https://one.example.net', ...extra.meta }, ...extra, pages: [{ title: 'Home', sections: [s] }, ...(extra.pages ?? [])] });
const html = async (s, extra) => (await buildSite(one(s, extra), { read, readFont })).files;

/* ---------- locked downloads ---------- */

test('a locked download opens only with the right key for the right product', async () => {
  const seller = unlocker.createSellerKey();
  assert.ok(unlocker.isSellerKey(seller));
  assert.ok(!unlocker.isSellerKey('seller-short') && !unlocker.isSellerKey('hello'));
  const salt = unlocker.createSalt();
  const key = await unlocker.productKey(seller, salt, 'p1');
  assert.deepEqual(await unlocker.productKey(seller, salt, 'p1'), key, 'recreated on any device');
  assert.notDeepEqual(await unlocker.productKey(seller, salt, 'p2'), key);
  assert.notDeepEqual(await unlocker.productKey(unlocker.createSellerKey(), salt, 'p1'), key);
  const sealed = await unlocker.lock(bytes('the secret recipe'), { name: 'recipe.pdf', type: 'application/pdf' }, key, 'p1');
  const visible = Buffer.from(sealed).toString('latin1');
  assert.ok(!visible.includes('secret recipe') && !visible.includes('recipe.pdf'), 'contents and name are hidden');
  const opened = await unlocker.open(sealed, key, 'p1');
  assert.deepEqual([opened.name, opened.type, text(opened.bytes)], ['recipe.pdf', 'application/pdf', 'the secret recipe']);
  await assert.rejects(unlocker.open(sealed, key, 'p2'), /does not open/);
  await assert.rejects(unlocker.open(sealed, new Uint8Array(32), 'p1'), /does not open/);
  const damaged = Uint8Array.from(sealed);
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(unlocker.open(damaged, key, 'p1'), /does not open/);
  await assert.rejects(unlocker.open(bytes('plain file'), key, 'p1'), /not a locked download/);
  assert.deepEqual(unlocker.fromText(unlocker.toText(key)), key);
});

test('a personal code needs the buyer’s email', async () => {
  const key = new Uint8Array(32).fill(7);
  const code = await unlocker.personalCode(key, ' Buyer@Example.NET ', 'p1');
  assert.match(code, /^PL1\.[\w-]+$/);
  assert.deepEqual(await unlocker.keyFromCode(` ${code.slice(0, 30)}\n${code.slice(30)} `, 'buyer@example.net', 'p1'), key);
  await assert.rejects(unlocker.keyFromCode(code, 'other@example.net', 'p1'), /do not open/);
  await assert.rejects(unlocker.keyFromCode(code, 'buyer@example.net', 'p2'), /do not open/);
  await assert.rejects(unlocker.keyFromCode('PL1.@@@', 'buyer@example.net', 'p1'), /do not open/);
  await assert.rejects(unlocker.keyFromCode('abc', 'a@b.co', 'p1'), /not complete/);
});

/* ---------- private pages ---------- */

const privateSite = () => site({
  meta: { name: 'Private Co', url: 'https://p.example.net' },
  analytics: { provider: 'goatcounter', code: 'me' },
  custom: { js: 'window.x = 1', css: '.x{}', domains: 'cdn.example.net' },
  media: MEDIA,
  pages: [
    { title: 'Home', sections: [{ type: 'hero', heading: 'Public' }] },
    { title: 'Family', private: true, description: 'secret description', sections: [
      { type: 'text', heading: 'Wedding plans', body: 'The surprise is on Tuesday' },
      { type: 'gallery', items: [{ image: 'photo' }] },
      { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' },
      { type: 'contact', formAction: 'https://forms.example.net/x' },
      { type: 'html', code: '<b>widget-code</b>' },
    ] },
  ],
});

test('a private page exists on disk and online only as ciphertext', async () => {
  const draft = privateSite();
  const id = draft.pages[1].id;
  await assert.rejects(sealSite(draft, new Map()), /no password/);
  await assert.rejects(buildSite(draft, { read, readFont }), /Nothing was published/);
  await assert.rejects(sealPage(draft, draft.pages[1], 'short'), new RegExp(`at least ${MIN_PASSWORD}`));
  const cache = new Map();
  const locked = new Map();
  const io = { read: async (path) => locked.get(path) ?? read(path), write: async (path, bytes) => void locked.set(path, bytes) };
  const sealed = await sealSite(draft, new Map([[id, 'quiet river lantern']]), cache, io);
  const written = JSON.stringify(sealed);
  for (const secret of ['surprise is on Tuesday', 'Wedding plans', 'secret description', 'widget-code', 'quiet river lantern']) {
    assert.ok(!written.includes(secret), secret);
  }
  // Its own photo is encrypted, and no longer listed or published readably.
  assert.deepEqual(sealed.pages[1].protected.media, []);
  assert.equal(sealed.pages[1].protected.assets.length, locked.size);
  assert.equal(sealed.media.photo, undefined);
  assert.deepEqual(sealed.pages[1].protected.forms, ['https://forms.example.net']);
  assert.equal(sealed.pages[1].protected.frames.length, 1);
  assert.equal(draft.pages[1].sections.length, 5, 'the open copy is untouched');
  // Sealing is slow on purpose, so unchanged pages are not sealed again.
  const again = await sealSite(draft, new Map([[id, 'quiet river lantern']]), cache, io);
  assert.equal(again.pages[1].protected.data, sealed.pages[1].protected.data);
  assert.deepEqual((await sealSite(sealed, new Map())).pages[1].protected, sealed.pages[1].protected);

  const stored = normalizeSite(JSON.parse(written));
  assert.ok(!usedMediaIds(stored).has('photo'));
  const sections = await openPage(stored.pages[1], 'quiet river lantern');
  assert.equal(sections[0].heading, 'Wedding plans');
  await assert.rejects(openPage(stored.pages[1], 'wrong password!!'), /not right/);

  const { files } = await buildSite(stored, { read: io.read, readFont });
  const page = files.get('family/index.html');
  const doc = parse(page);
  assert.ok(doc.querySelector('[data-gate][data-salt] input[type=password]'));
  assert.ok(!page.includes('surprise is on Tuesday') && !page.includes('secret description'));
  assert.equal(doc.querySelector('meta[name=robots]').content, 'noindex');
  assert.doesNotMatch(page, /goatcounter|custom\.[0-9a-f]+\.js|cdn\.example\.net/, 'no outside code beside a password box');
  assert.doesNotMatch(files.get('sitemap.xml'), /family/);
  assert.ok(![...files.keys()].some((f) => f.startsWith('embeds/')));
  assert.ok(!files.has('media/photo-480.webp'), 'the readable photo stays off the site');
  assert.ok(stored.pages[1].protected.assets.every((path) => files.has(path)));
  assert.match([...files].find(([f]) => /site\.\w+\.js$/.test(f))[1], /initLocks/);
});

test('a private page with readable content never builds', async () => {
  const sealed = await sealSite(privateSite(), new Map([[privateSite().pages[1].id, 'x'.repeat(12)]])).catch(() => null);
  assert.equal(sealed, null, 'ids differ between copies, so nothing was sealed silently');
  const draft = privateSite();
  const ready = await sealSite(draft, new Map([[draft.pages[1].id, 'x'.repeat(12)]]), new Map(), { read, write: async () => {} });
  ready.pages[1].sections = draft.pages[1].sections;
  await assert.rejects(buildSite(ready, { read, readFont }), /not locked/);
  const broken = normalizeSite({ pages: [{}, { title: 'B', private: true, protected: { salt: 'a b', data: 'x', html: 'y' } }] });
  assert.deepEqual([broken.pages[1].private, broken.pages[1].protected], [true, null]);
  assert.match(checkSite(draft).map((i) => i.message).join(), /custom HTML embed is left out/);
});

/* ---------- pages, embeds, custom code ---------- */

test('unlisted pages are hidden from menus, search and the sitemap', async () => {
  const s = site({ meta: { url: 'https://u.example.net' }, actionBar: { label: 'Go', href: 'https://x.example.net' }, pages: [{ sections: [] }, { title: 'Visible' }, { title: 'Thanks', unlisted: true }] });
  const { files } = await buildSite(s, { read, readFont });
  assert.doesNotMatch(files.get('index.html'), /href="thanks\//);
  assert.doesNotMatch(files.get('sitemap.xml'), /thanks/);
  assert.match(files.get('thanks/index.html'), /name="robots" content="noindex"/);
  assert.doesNotMatch(files.get('thanks/index.html'), /class="actionbar/);
  assert.match(files.get('index.html'), /class="actionbar/);
});

test('custom HTML runs only in a sandbox, and never in the editor', async () => {
  const s = section('html', { code: '<script>steal()</script><p>héllo</p>', title: 'Booking', size: 'large' });
  const files = await html(s);
  const doc = parse(files.get('index.html'));
  const frame = doc.querySelector('iframe.html-embed--large');
  assert.equal(frame.getAttribute('src'), `embeds/${s.id}.html`);
  assert.doesNotMatch(frame.getAttribute('sandbox'), /same-origin|top-navigation/);
  assert.doesNotMatch(files.get('index.html'), /steal\(\)/);
  const inner = files.get(`embeds/${s.id}.html`);
  assert.doesNotMatch(inner, /steal\(\)/, 'stored encoded, so a direct visit runs nothing');
  const run = (origin) => {
    let written = '';
    new Function('self', 'document', 'atob', 'TextDecoder', 'Uint8Array', inner.split('<script>')[1].split('</script>')[0])({ origin }, { write: (v) => (written += v) }, atob, TextDecoder, Uint8Array);
    return written;
  };
  assert.equal(run('https://one.example.net'), '', 'same-origin: nothing happens');
  assert.equal(run('null'), '<script>steal()</script><p>héllo</p>', 'sandboxed: it renders');
  const editing = renderPage(one(s), one(s).pages[0], { asset: (p) => p, page: () => '#', editing: true });
  assert.doesNotMatch(editing, /<iframe|steal/);
  assert.match(editing, /not run in the editor/);
  assert.match(renderPage(one(section('html', { code: '' })), one(section('html', { code: '' })).pages[0], { asset: (p) => p, page: () => '#', editing: true }), /Paste your embed code/);
  assert.match(embedDocument(''), /self\.origin === 'null'/);
});

test('custom CSS and JavaScript are separate files with a narrow allow-list', async () => {
  const files = await html(section('hero'), { custom: { css: 'body{color:red}', js: 'console.log(1)', domains: 'https://CDN.example.net/x, *.img.example.org\nbad domain, javascript:alert(1)' } });
  const names = [...files.keys()];
  assert.ok(names.some((n) => /assets\/custom\.\w+\.css/.test(n)) && names.some((n) => /assets\/custom\.\w+\.js/.test(n)));
  const doc = parse(files.get('index.html'));
  const csp = doc.querySelector('meta[http-equiv]').content;
  assert.match(csp, /script-src 'self' https:\/\/cdn\.example\.net https:\/\/\*\.img\.example\.org;/);
  assert.match(csp, /connect-src https:\/\/cdn\.example\.net/);
  assert.doesNotMatch(csp, /unsafe/);
  assert.equal(doc.querySelectorAll('script[src*="custom."]').length, 1);
  assert.deepEqual(customDomains('a.example.com a.example.com localhost http://x'), ['a.example.com']);
});

test('analytics is off unless chosen, and never on pages that take secrets', async () => {
  assert.equal(analyticsTag({ provider: 'goatcounter', code: '' }), null);
  assert.equal(analyticsTag({ provider: '', code: 'x' }), null);
  assert.equal(site({ analytics: { provider: 'goatcounter', code: 'a"><script>' } }).analytics.code, '');
  const withButton = section('cta', { heading: 'Go', buttons: [{ label: 'Buy *now*', href: 'https://a.example.net' }] });
  const goat = (await html(withButton, { analytics: { provider: 'goatcounter', code: 'rosa' } })).get('index.html');
  assert.match(goat, /data-goatcounter="https:\/\/rosa\.goatcounter\.com\/count"/);
  assert.match(goat, /data-goatcounter-click="home: Buy now"/);
  assert.match(goat, /connect-src https:\/\/rosa\.goatcounter\.com/);
  const cloud = (await html(withButton, { analytics: { provider: 'cloudflare', code: 'abc123' } })).get('index.html');
  assert.match(cloud, /src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"/);
  const lock = (await html(section('unlock', { good: 'x' }), { analytics: { provider: 'cloudflare', code: 'abc123' }, media: { x: { kind: 'locked', name: 'Guide', salt: 'a'.repeat(22), files: [{ path: 'media/x.lock' }] } } })).get('index.html');
  assert.doesNotMatch(lock, /cloudflareinsights/);
  assert.match(parse(lock).querySelector('meta[http-equiv]').content, /connect-src 'self'/);
  assert.match(lock, /data-unlock="media\/x\.lock" data-product="x"/);
});

/* ---------- new sections ---------- */

test('every new section renders its content and its editing hints', async () => {
  const media = { ...MEDIA, shot: MEDIA.photo, guide: { kind: 'locked', name: 'Guide', salt: 'a'.repeat(22), files: [{ path: 'media/g.lock' }] }, pdf: { kind: 'file', name: 'menu.pdf', files: [{ path: 'media/menu.pdf' }] } };
  const sections = [
    section('slideshow', { heading: 'Slides', autoplay: true, transition: 'fade', items: [{ image: 'photo', title: 'A', href: 'https://a.example.net', linkLabel: 'Go' }, { text: 'B' }, {}] }),
    section('slideshow', { style: 'carousel', transition: 'fade', items: [{ title: 'Only' }] }),
    section('slideshow', { items: [] }),
    section('compare', { before: 'photo', after: 'second', caption: 'See' }),
    section('compare', {}),
    section('plans', { items: [{ name: 'A', price: '5', period: 'a month', features: 'One\n**Two**', buttonLabel: 'Pick', href: 'https://a.example.net', highlight: true, badge: 'Best' }, { name: 'B', buttonLabel: 'x', href: 'nope' }] }),
    section('steps', {}),
    section('steps', { style: 'timeline', heading: '', items: [{ label: '4pm', title: 'Go' }] }),
    section('ribbon', {}),
    section('ribbon', { items: [] }),
    section('signup', { formAction: 'https://list.example.net/subscribe', askName: true, emailField: 'EMAIL', nameField: 'bad name!', benefits: 'x\ny', image: 'photo' }),
    section('signup', { formAction: '', consent: '' }),
    section('countdown', { date: '2030-02-28 09:30', zone: '+01:00', buttons: [{ label: 'RSVP', href: '#x' }] }),
    section('countdown', { date: 'soon' }),
    section('unlock', { good: 'guide', price: '9', buyUrl: 'https://buy.stripe.com/x', image: 'photo' }),
    section('unlock', {}),
    section('table', { columns: 'Us\nThem\nOther', highlight: '1', items: [{ label: 'Free', values: 'yes | no |' }, { label: 'Cost', values: '$1 | $2 | $3' }] }),
    section('table', { columns: '' }),
    section('resume', { photo: 'photo', phone: '555 0100', links: [{ label: '', url: 'linkedin.com/in/dana' }, { url: 'nope' }], projects: [{ name: 'P', url: 'a.example.net', description: 'D', bullets: '- one' }, { name: 'Q' }, {}], extras: [{ title: 'Cert', detail: '2020' }, { title: 'Award' }, {}], education: [{ school: 'S', details: 'Honours' }] }),
    section('resume', { name: '', summary: '', experience: [], skills: [], education: [], privateContact: false, downloadButton: false, phone: '1', email: '', location: '', paper: 'a4' }),
    section('hero', { layout: 'fade', image: 'shot' }),
    section('hero', { layout: 'fade' }),
    section('hero', { layout: 'glass', image: 'shot', icon: 'logo', peek: true }),
    section('hero', { layout: 'editorial', image: 'shot', frame: 'window' }),
    section('hero', { layout: 'center', image: 'shot', frame: 'phone', peek: true }, { bgImage: 'photo', bgEffect: 'zoom', entrance: 'left', space: 'roomy', height: 'screen', edge: 'wave', align: 'left', tone: 'deep' }),
    section('media', { image: 'shot', frame: 'watch', caption: 'Cap', boxed: true }),
    section('cards', { style: 'rows', items: [{ emoji: '🔒', title: 'A', href: 'download:pdf' }, { icon: 'star', title: 'B' }] }),
    section('cards', { style: 'strip', items: [{ title: 'C' }], buttons: [{ label: 'More', href: 'https://a.example.net', style: 'link' }] }),
    section('cards', { style: 'numbered', items: [{ title: 'D', tags: 'go, swift', icon: 'star' }] }),
    section('gallery', { filters: true, items: [{ image: 'photo', category: 'Sky' }, { image: 'second', category: 'Dogs' }] }),
    section('products', { filters: true, detailPages: true, items: [{ name: 'Mug', category: 'Cups', price: '5', details: '**big** [x](page:nope)', image: 'photo', photos: [{ image: 'deco' }, { image: 'gone' }], url: 'https://buy.stripe.com/m', badge: 'New' }, { name: 'Mug', category: 'Other' }, { name: '' }] }, { anchor: 'shop' }),
    section('faq', { eyebrow: 'Q', buttons: [{ label: 'All', href: 'https://a.example.net' }], items: [{ question: 'Q?', answer: '**A** [link](https://a.example.net)' }] }),
    section('text', { align2: 'statement', body: 'Big' }),
  ];
  const s = site({ meta: { name: 'All', url: 'https://all.example.net' }, header: { backLabel: 'Home', backHref: 'https://a.example.net' }, footer: { links: [{ label: 'Elsewhere', href: 'https://a.example.net' }, { label: 'Dead', href: 'x y' }] }, publish: { googleVerification: '<meta name="google-site-verification" content="abc12345XYZ">', bingVerification: 'ABCDEF1234567890', indexNowKey: 'a'.repeat(32) }, media, pages: [{ sections }] });
  const { files, missing } = await buildSite(s, { read, readFont });
  assert.deepEqual(missing, []);
  const doc = parse(files.get('index.html'));
  const q = (selector) => doc.querySelector(selector);
  assert.equal(doc.querySelectorAll('h1').length, 1);
  assert.equal(doc.querySelectorAll('[style]').length, 0);
  assert.ok(q('.slider[data-autoplay="6"][data-transition="fade"] .slider__play'));
  assert.ok(q('.slider--carousel[data-transition="slide"]'));
  assert.ok(q('.compare input[type=range]'));
  assert.equal(doc.querySelectorAll('.compare').length, 1);
  assert.ok(q('.plan--best .badge') && q('.plan__features strong'));
  assert.ok(q('.process--timeline .step__label'));
  assert.equal(doc.querySelectorAll('.ribbon__set:not([aria-hidden])').length, 1);
  const forms = doc.querySelectorAll('.signup__form');
  assert.equal(forms.length, 1, 'a sign-up without a service address shows no form');
  assert.ok(forms[0].querySelector('input[name=EMAIL]') && forms[0].querySelector('input[name=first_name]') && forms[0].querySelector('input[name=consent][required]'));
  assert.equal(q('[data-countdown]').dataset.countdown, '2030-02-28T09:30:00+01:00');
  assert.equal(doc.querySelectorAll('[data-countdown]').length, 1);
  assert.ok(q('[data-unlock="media/g.lock"]'));
  assert.equal(q('.compare-table tbody tr td').textContent.includes('✓'), true);
  assert.match(q('.compare-table').textContent, /Not stated/);
  assert.ok(q('.cv li.print-only a[href^="tel:"]'));
  assert.ok(q('.cv__photo') && q('.cv [data-print]'));
  assert.ok(q('.hero--fade .hero__fadeimg') && q('.hero--fade svg.hero__fadeimg'));
  assert.ok(q('.hero--glass .appicon--app'));
  assert.ok(q('.device--window') && q('.device--phone') && q('.device--watch'));
  assert.ok(q('.hero--peek.has-bg.enter-left.space-roomy.tall-screen.align-left.tone-deep'));
  assert.ok(q('[data-parallax="zoom"] img.bg__img'));
  assert.ok(q('.media--boxed figcaption'));
  assert.ok(q('a.card__row[download][href="media/menu.pdf"]'));
  assert.ok(q('.badgeline') && q('.textlink'));
  assert.equal(doc.querySelectorAll('.tags li').length, 2);
  assert.equal(doc.querySelectorAll('[data-catalog][hidden]').length, 2);
  assert.ok(q('.shot[data-item][data-category="Sky"]'));
  assert.ok(q('.product__link[href="product/mug/"]'));
  assert.ok(q('.backlink[title="Home"]'));
  assert.equal(doc.querySelectorAll('.footer-more a').length, 1);
  assert.equal(q('meta[name=google-site-verification]').content, 'abc12345XYZ');
  assert.equal(q('meta[name="msvalidate.01"]').content, 'ABCDEF1234567890');
  assert.equal(files.get(`${'a'.repeat(32)}.txt`), 'a'.repeat(32));
  const faq = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((x) => JSON.parse(x.textContent)).find((d) => d['@type'] === 'FAQPage');
  assert.equal(faq.mainEntity.at(-1).acceptedAnswer.text, 'A link');

  // Product pages.
  assert.deepEqual(productPages(s).map((p) => p.slug), ['mug', 'mug-2']);
  const product = parse(files.get('product/mug/index.html'));
  assert.equal(product.querySelector('h1').textContent, 'Mug');
  assert.equal(product.querySelectorAll('.detail__photos img').length, 2);
  assert.ok(product.querySelector('a.btn[href="https://buy.stripe.com/m"]'));
  assert.match(product.querySelector('.detail__back a').getAttribute('href'), /^\.\.\/\.\.\//);
  assert.equal(product.querySelector('link[rel=canonical]').href, 'https://all.example.net/product/mug/');
  assert.ok(parse(files.get('product/mug-2/index.html')).querySelector('.detail__photos svg'));
  assert.match(files.get('sitemap.xml'), /product\/mug-2\//);

  // The editor's version shows hints and artwork instead.
  const editing = parse(renderPage(s, s.pages[0], { asset: (p) => p, page: (p) => `#page:${p.id}`, product: () => '#', editing: true }));
  assert.ok(editing.querySelector('[data-raw]'));
  assert.ok(editing.querySelectorAll('.empty').length >= 4);
  const blankGallery = one(section('gallery', { items: [] }));
  assert.equal(parse(renderPage(blankGallery, blankGallery.pages[0], { asset: (p) => p, page: () => '#', editing: true })).querySelectorAll('.shot--ghost').length, 6);
  const noArt = one(section('hero', { layout: 'split' }), { design: { art: 'off' } });
  assert.doesNotMatch((await buildSite(noArt, { read, readFont })).files.get('index.html'), /class="art/);
});

test('offline copies link straight to files', async () => {
  const s = createStarter('shop', 'Off');
  const { files } = await buildSite(s, { read, readFont, offline: true });
  assert.match(files.get('index.html'), /href="shop\/index\.html"/);
  assert.match(files.get('shop/index.html'), /href="\.\.\/product\/sample-product\/index\.html"/);
  assert.deepEqual((await buildSite(s, { read })).missing.some((m) => m.startsWith('fonts/')), true);
});

test('brand fonts replace bundled ones, and only needed files ship', async () => {
  const font = { kind: 'font', name: 'f', files: [{ path: 'media/f.woff2', type: 'font/woff2' }] };
  const base = { design: { theme: 'gallery' }, media: { f: font } };
  const names = async (brand) => [...(await buildSite(site({ ...base, brand }), { read, readFont })).files.keys()].filter((n) => n.startsWith('assets/fonts/'));
  assert.equal((await names({})).length, 3);
  assert.equal((await names({ headingFont: 'f' })).length, 1);
  assert.equal((await names({ bodyFont: 'f' })).length, 2);
  assert.equal([...(await buildSite(site({ design: { fonts: 'system' } }), { read, readFont })).files.keys()].filter((n) => n.includes('/fonts/')).length, 0);
  assert.match(fontStack('system'), /^system-ui/);
  assert.match(fontStack('anton'), /^"PL Anton"/);
  assert.equal(fontFiles(['inter', 'inter']).length, 1);
  assert.ok(Object.values(FONT_PAIRS).every((p) => p.label));
});

test('artwork is deterministic, unique per site and decorative', () => {
  const make = (seed, style) => artwork({ seed, style, colors: { primary: '#4c3df5', accent: '#e5366f' }, background: '#ffffff', id: 'a b' });
  for (const style of [...ART_STYLES, 'unknown']) {
    assert.equal(make('Rosa', style), make('Rosa', style));
    assert.notEqual(make('Rosa', style), make('Sam', style));
    assert.match(make('Rosa', style), /aria-hidden="true"/);
    for (let i = 0; i < 40; i++) assert.doesNotMatch(make(`s${i}`, style), /NaN|undefined/);
  }
  const random = seededRandom('x');
  assert.ok([random(), random()].every((n) => n >= 0 && n < 1));
});

/* ---------- formatting, SEO and scores ---------- */

test('formatting stays safe Markdown', () => {
  assert.equal(markdown('==a== ++b++ ~~c~~'), '<p><mark>a</mark> <u>b</u> <s>c</s></p>');
  assert.equal(markdown('{center}{large}Hi'), '<p class="t-center t-large">Hi</p>');
  assert.equal(markdown('{right}- a\n- b'), '<ul class="t-right"><li>a</li><li>b</li></ul>');
  assert.equal(markdown('{evil}x'), '<p>{evil}x</p>');
  assert.equal(accented('a *b* <c>\n'), 'a <em class="hl">b</em> &lt;c&gt;<br>');
  assert.equal(plainText('a *b*'), 'a b');
  assert.equal(plainText(undefined), '');
  assert.equal(plainMarkdown('## T\n- **a** [l](u) ==m== {center}'), 'T a l m {center}');
  assert.equal(plainMarkdown('{center}x'), 'x');
  assert.equal(countdownTarget('2027-02-30 10:00'), '');
  assert.equal(countdownTarget('2027-13-01'), '');
  assert.equal(countdownTarget('2027-06-14'), '2027-06-14T00:00:00');
  assert.equal(countdownTarget(undefined, 'x'), '');
  assert.equal(verificationCode('short'), '');
});

test('search suggestions come from the page itself', () => {
  const long = 'We repair bicycles and e-bikes in the old town, usually the same day, and we have done it since 2009 with care.';
  const s = one(section('hero', { heading: 'Bikes', text: long }), { meta: { name: 'Spoke & Co', description: '' }, pages: [{ title: 'Prices', sections: [] }] });
  const [home, prices] = s.pages;
  assert.equal(suggestDescription(home), long);
  assert.ok(trimTo(`${long} ${long} ${long}`).length <= 155);
  assert.equal(trimTo('a'.repeat(300), 50).length, 50);
  assert.equal(pageDescription(s, home), long);
  assert.equal(pageDescription(s, prices), '');
  assert.equal(pageTitle(s, prices), 'Prices · Spoke & Co');
  assert.equal(pageTitle(s, { ...prices, seoTitle: 'T' }), 'T');
  assert.equal(pageDescription({ ...s, meta: { ...s.meta, description: 'Site words' } }, home), 'Site words');
  const result = analysePage(s, home);
  assert.ok(result.score > 0 && result.score < 100);
  assert.deepEqual(result.checks.filter((c) => c.fix).map((c) => c.fix.field), ['seoTitle', 'description']);
  assert.match(analysePage(s, { ...prices, unlisted: true }).checks.at(-1).advice, /on purpose/);
  assert.match(analysePage({ ...s, publish: { searchEngines: false, domain: '' } }, prices).checks.at(-1).advice, /switched off/);
});

test('the score report covers four areas and points at fixes', async () => {
  const weak = site({
    meta: { name: 'x' }, media: MEDIA, custom: { css: 'a{}', js: 'x()', domains: 'a.example.com' },
    pages: [{ sections: [
      { type: 'hero', layout: 'cover', image: 'photo' },
      { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }, { type: 'gallery', items: [{ image: 'second' }, { image: 'photo' }] },
      { type: 'slideshow', autoplay: true }, { type: 'html', code: '<i></i>' }, { type: 'html', code: '<i></i>' },
      { type: 'text', body: 'Visit the the shop at [here](http://old.example.net) today!!!' },
      { type: 'products', items: [{ name: 'p', url: 'https://buy.stripe.com/test_1' }] },
    ] }, { title: 'Other', sections: [{ type: 'text', heading: 'x' }] }, { title: 'Open private', private: true, sections: [{ type: 'text' }] }],
  });
  const sizes = new Map([['media/photo-960.webp', 5e6], ['media/second-960.webp', 12e6]]);
  const report = await auditSite(weak, { read, readFont, sizes });
  assert.deepEqual(Object.keys(report.scores), ['accessibility', 'seo', 'performance', 'practices']);
  for (const value of Object.values(report.scores)) assert.ok(value >= 0 && value <= 100);
  const failing = report.checks.filter((c) => c.value < 1).map((c) => c.title).join('|');
  for (const expected of [/descriptions/, /Videos are described/, /main heading/, /widgets have names/, /accessible design is intact/, /Motion/, /First screen/, /All pictures on a page/, /extra scripts/, /third-party widgets/, /secure https/, /Ready for real visitors/, /outside services/, /proofread/]) assert.match(failing, expected);
  assert.ok(report.weight.first > 1000);
  const strong = await auditSite(createStarter('links', 'Fine Name Here'), { read: async () => null });
  assert.equal(strong.scores.accessibility, 100);
  assert.equal(strong.scores.performance, 100);
  const hidden = await auditSite(site({ pages: [{ unlisted: true, sections: [] }] }), { read, readFont });
  assert.equal(hidden.scores.seo, 100);
  assert.deepEqual(pageWeight(weak, weak.pages[0], new Map(), new Map()), { text: 0, fonts: 0, eager: 0, total: 0, first: 0 });
});

test('proofreading catches slips without nagging', () => {
  assert.deepEqual(proofText('It was the the best').map((x) => x.kind), ['repeat']);
  assert.deepEqual(proofText('He had had enough of that that'), []);
  assert.deepEqual(proofText('Hello , friend').map((x) => x.kind), ['space-before']);
  assert.deepEqual(proofText('fresh,local food').map((x) => x.kind), ['space-after']);
  assert.deepEqual(proofText('Sale!!!').map((x) => x.kind), ['punctuation']);
  assert.deepEqual(proofText('これはこれは'), []);
  assert.deepEqual(proofText(''), []);
  const found = proofSite(one(section('faq', { items: [{ question: 'Why why', answer: 'ok' }] }), { pages: [{ title: 'h', sections: [section('text', { body: 'no no', }, { hidden: true })] }] }));
  assert.equal(found.length, 1);
});

/* ---------- résumé coach ---------- */

test('the coach encourages good practice without inventing problems', () => {
  const blank = coachResume(createSection('resume', { name: '', headline: '', email: '', summary: '', experience: [], skills: [], education: [], location: '' }));
  assert.ok(blank.score < 20);
  const ids = (r) => r.tips.map((t) => t.id);
  for (const id of ['name', 'headline', 'email', 'links', 'summary-missing', 'experience', 'skills-few', 'education']) assert.ok(ids(blank).includes(id), id);
  const messy = coachResume(createSection('resume', {
    email: 'sexy69@example.net', phone: '555', privateContact: false, photo: 'x', location: '12 Oak Street, Town',
    summary: 'I am a hard-working team player.',
    skills: [{ items: Array.from({ length: 40 }, (_, i) => `s${i}`).join(',') }],
    experience: [
      { role: 'Old', start: '2010', end: '2012', bullets: 'Responsible for things\nHelped with stuff\nDuties included filing\nWorked on projects' },
      { role: 'New', start: 'Mar 2020', end: 'Present', bullets: `${'word '.repeat(40)}\nAlpha one\nAlpha two\nAlpha three\nBeta\nGamma\nDelta\nEpsilon` },
      { company: 'Bare', start: '', end: '', bullets: '' },
      { role: 'Numbers', start: '3/2001', end: '2002', bullets: '' },
    ],
    projects: [{ name: 'p', description: 'x '.repeat(1300) }],
  }));
  for (const id of ['email-pro', 'address', 'phone-public', 'photo', 'summary-short', 'summary-person', 'order', 'dates', 'start-2', 'bullets-2', 'recent-few', 'many-1', 'weak-0-0', 'long-1-0', 'numbers', 'verbs', 'repeat', 'skills-many', 'cliches', 'length', 'tailor']) {
    assert.ok(ids(messy).includes(id) || id === 'recent-few', id);
  }
  const longSummary = coachResume(createSection('resume', { summary: 'word '.repeat(120), experience: [{ role: 'A', start: '2020', end: '2021', bullets: 'Did one thing' }] }));
  assert.ok(ids(longSummary).includes('summary-long') && ids(longSummary).includes('recent-few'));
  assert.deepEqual(bulletsOf('- a\n• b\n\n* c'), ['a', 'b', 'c']);
  assert.deepEqual([endYear({ start: '2001', end: '' }), endYear({ start: '', end: 'now' }), endYear({ start: '', end: '' })], [2001, 9999, 0]);
});

/* ---------- spreadsheets ---------- */

test('product spreadsheets round-trip and cannot run formulas', () => {
  const items = [{ name: '=HYPERLINK("x")', price: '5', category: 'a,b', description: 'say "hi"\nbye', details: '', url: 'https://a.example.net', badge: '-5%', soldOut: true }];
  const csv = productsToCsv(items);
  assert.ok(csv.startsWith(PRODUCT_COLUMNS.join(',')));
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.deepEqual(productsFromCsv(`﻿${csv}`), items);
  assert.deepEqual(productsFromCsv('Price, NAME ,extra\n2,Cup,z\n,,\n'), [{ name: 'Cup', price: '2' }]);
  assert.deepEqual(productsFromCsv('name,soldout\nA,Sold out\nB'), [{ name: 'A', soldOut: true }, { name: 'B', soldOut: false }]);
  assert.deepEqual(parseCsv('a,"b\r\nc"\rd\r\ne'), [['a', 'b\r\nc'], ['d'], ['e']]);
  assert.deepEqual(parseCsv(undefined), []);
  assert.throws(() => productsFromCsv(''), /empty/);
  assert.throws(() => productsFromCsv('title\nx'), /column names/);
  assert.equal(productsToCsv([{}]).split('\r\n')[1], ',,,,,,,');
});

/* ---------- marketing and search pings ---------- */

test('the toolbox fills in the live address and tags campaign links', () => {
  const waiting = toolbox('');
  assert.equal(waiting.length, TOOLBOX.length);
  assert.equal(waiting[2].items[0].href, '');
  assert.match(toolbox('https://a.example.net/')[2].items[0].href, /url=https%3A%2F%2Fa\.example\.net%2F$/);
  assert.ok(toolbox('')[3].items.some((i) => i.name === 'Monkr'));
  assert.equal(campaignUrl('https://a.example.net/x', { source: ' Insta Gram ', medium: '', campaign: '!!!' }), 'https://a.example.net/x?utm_source=insta-gram');
  assert.equal(campaignUrl('https://a.example.net/'), 'https://a.example.net/');
});

test('search engines are told only when it is switched on, and failures are harmless', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-ping-'));
  try {
    await mkdir(join(root, 'content'), { recursive: true });
    await mkdir(join(root, 'dist'), { recursive: true });
    const key = 'b'.repeat(32);
    const write = (publish) => writeFile(join(root, 'content/site.json'), JSON.stringify({ publish }));
    const calls = [];
    const logs = [];
    const fetch = async (url, init) => (calls.push([url, JSON.parse(init.body)]), { ok: calls.length === 1, status: 429 });
    const run = () => notify({ root, fetch, log: (l) => logs.push(l) });
    await write({});
    assert.deepEqual(await run(), { sent: 0 });
    await write({ indexNowKey: key });
    assert.deepEqual(await run(), { sent: 0 }, 'no sitemap, nothing to send');
    await writeFile(join(root, 'dist/sitemap.xml'), '<loc>https://a.example.net/s/</loc><loc>https://a.example.net/s/x?a=1&amp;b=2</loc>');
    assert.deepEqual(await run(), { sent: 2 });
    assert.equal(calls[0][1].keyLocation, `https://a.example.net/s/${key}.txt`);
    assert.equal(calls[0][1].urlList[1], 'https://a.example.net/s/x?a=1&b=2');
    await writeFile(join(root, 'dist/sitemap.xml'), '<loc>https://a.example.net/s/</loc><loc>https://evil.example.org/x</loc><loc>http://a.example.net/y</loc><loc>not a url</loc>');
    calls.length = 0;
    assert.deepEqual(await run(), { sent: 1 });
    assert.deepEqual(calls[0][1].urlList, ['https://a.example.net/s/'], 'other hosts and plain http are never sent');
    assert.deepEqual(await run(), { sent: 0 });
    assert.match(logs.at(-1), /429; your website is still published/);
    assert.ok((await readFile(join(root, 'content/site.json'), 'utf8')).includes(key));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/* ---------- languages ---------- */

test('translation works by sentence, including sentences with changing parts', () => {
  const t = createTranslator({ Save: 'Speichern', 'Move {0} up': '{0} nach oben', Gallery: 'Galerie', 'Delete {0}': 'Lösche {0}', '{0}: {1}': 'x', 'Empty one': '', 'Bad entry': 5 });
  assert.equal(t('Save'), 'Speichern');
  assert.equal(t('  Save \n'), '  Speichern \n');
  assert.equal(t('Move Gallery up'), 'Galerie nach oben', 'filled-in words are translated too');
  assert.equal(t('Move {0} up', 'Save'), 'Save nach oben', 'explicit values are left alone');
  assert.equal(t('Unknown {1} {0}', 'a'), 'Unknown {1} a');
  assert.equal(t('a: b'), 'a: b', 'vague patterns are ignored');
  assert.equal(t('Empty one'), 'Empty one');
  assert.equal(t('   '), '   ');
  assert.equal(createTranslator()('x'), 'x');
  assert.deepEqual(['zh-CN', 'zh', 'pt', 'pt-PT', 'DE-at', 'xx', undefined].map(matchLanguage), ['zh-Hans', 'zh-Hans', 'pt-BR', 'pt-BR', 'de', 'en', 'en']);
  assert.equal(LANGUAGES.length, 9);
  assert.equal(siteText('en')('Menu'), 'Menu');
  assert.equal(siteDictionary('en'), null);
  assert.ok(SITE_STRINGS.length > 90 && new Set(SITE_STRINGS).size === SITE_STRINGS.length);
});

test('headline and kitchen-sink pages stay sound with the new options', async () => {
  const { files } = await buildSite(kitchenSink({ design: { theme: 'journal' } }), { read, readFont });
  assert.match(files.get('index.html'), /class="theme-journal/);
});

test('sealing refuses readable text on a locked page and drops its search wording', async () => {
  const record = { salt: 's', data: 'd', html: 'h', media: [], frames: [], forms: [] };
  const page = { id: 'p', title: 'Family', slug: 'family', private: true, protected: record, sections: [], seoTitle: 'Secret title', description: 'Secret words' };
  const sealed = await sealSite({ pages: [page] }, new Map());
  assert.deepEqual([sealed.pages[0].seoTitle, sealed.pages[0].description], ['', '']);
  await assert.rejects(sealSite({ pages: [{ ...page, sections: [{ type: 'text' }] }] }, new Map()), /unencrypted sections/);
});

test('a ZIP entry cannot unpack to more than it declares', async () => {
  const big = new Uint8Array(200000);
  const packed = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const zip = (declared) => {
    const stored = createZip(new Map([['a.bin', packed]]));
    const view = new DataView(stored.buffer, stored.byteOffset, stored.byteLength);
    const end = stored.length - 22;
    const central = view.getUint32(end + 16, true);
    view.setUint16(central + 10, 8, true);
    view.setUint32(central + 24, declared, true);
    view.setUint32(central + 16, crc32(big), true);
    return stored;
  };
  assert.equal((await readZip(zip(big.length), { maxBytes: 300000 })).get('a.bin').length, big.length);
  await assert.rejects(readZip(zip(100), { maxBytes: 1000 }), /damaged/);
  await assert.rejects(readZip(zip(big.length + 5)), /damaged/);
});
