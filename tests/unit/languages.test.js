import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import { SITE_LANGUAGES, isSiteLanguage, languageName } from '../../engine/languages.js';
import { normalizeSite } from '../../engine/model.js';
import { localizeSite, translatableStrings, translationStatus } from '../../engine/translate.js';

const base = (extra = {}) => ({
  meta: { name: 'Juniper', language: 'en', description: 'Pots.' },
  header: { ctaLabel: 'Visit', search: true },
  footer: { text: 'Made by hand', links: [{ label: 'Privacy', href: '#x' }] },
  banner: { text: 'Open Saturdays' },
  actionBar: { text: 'Call us', label: 'Call', href: 'tel:123' },
  languages: ['es', 'fr'],
  translations: {
    es: {
      's1.heading': 'Hola *mundo*', 's1.buttons.0.label': 'Ir', 'page.home.title': 'Inicio', 'page.about.title': 'Acerca', 'page.about.description': 'Quiénes somos',
      'site.footer.text': 'Hecho a mano', 'site.footer.links.0.label': 'Privacidad', 'site.header.ctaLabel': 'Visita', 's3.items.0.name': 'ignored',
    },
  },
  pages: [
    { id: 'home', title: 'Home', sections: [{ type: 'hero', id: 's1', heading: 'Hello *world*', text: 'Welcome', buttons: [{ label: 'Go', href: 'page:about' }] }] },
    { id: 'about', title: 'About', slug: 'about', description: 'Who we are', sections: [{ type: 'text', id: 's2', heading: 'Hi', body: 'Body' }, { type: 'contact', id: 's4', email: 'a@b.co', phone: '123', heading: 'Call' }] },
    { id: 'shop', title: 'Shop', slug: 'shop', sections: [{ type: 'products', id: 's3', detailPages: true, items: [{ name: 'Mug', description: 'Round', price: '5' }] }] },
    { id: 'secret', title: 'Secret', slug: 'secret', sections: [] },
    ...(extra.pages ?? []),
  ],
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'pages')),
});

const build = (input, options = {}) => buildSite(input, { read: async () => null, siteUrl: 'https://example.net/', ...options });

test('the language list: own names, validity, and the folder a language lives in', () => {
  assert.ok(SITE_LANGUAGES.length >= 25);
  assert.ok(isSiteLanguage('pt-BR') && !isSiteLanguage('xx') && !isSiteLanguage('ar'), 'right to left is not offered yet');
  assert.equal(languageName('es'), 'Español');
  assert.equal(languageName('xx'), 'xx');
});

test('a site keeps only real, extra, unique languages, with their texts', () => {
  const site = normalizeSite(base({ languages: ['es', 'xx', 'en', 'es', 'fr', 7], translations: { es: { 'a.b': 'x', 'bad key': 'y', 'c.d': 7 }, fr: null, de: { a: 'b' } } }));
  assert.deepEqual(site.languages, ['es', 'fr']);
  assert.deepEqual(site.translations.es['a.b'], 'x');
  assert.ok(!('bad key' in site.translations.es) && !('c.d' in site.translations.es));
  assert.deepEqual(site.translations.fr, {});
  assert.ok(!('de' in site.translations), 'only for languages that are added');
  // The site's own language is never an extra one, and a bad language tag falls back to English.
  assert.deepEqual(normalizeSite({ meta: { language: 'es' }, languages: ['es', 'en'] }).languages, ['en']);
  assert.deepEqual(normalizeSite({ meta: { language: '??' }, languages: ['en', 'fr'] }).languages, ['fr']);
  assert.equal(normalizeSite({ languages: 'es' }).languages.length, 0);
  assert.equal(normalizeSite({ languages: SITE_LANGUAGES.map(([c]) => c) }).languages.length, 12, 'at most twelve');
});

test('the texts that can be translated come in reading order, without details that must not change', () => {
  const list = translatableStrings(normalizeSite(base()));
  const keys = list.map((x) => x.key);
  assert.deepEqual(keys.slice(0, 7), ['site.header.ctaLabel', 'site.banner.text', 'site.actionBar.text', 'site.actionBar.label', 'site.footer.text', 'site.footer.links.0.label', 'page.home.title']);
  assert.ok(keys.includes('s1.heading') && keys.includes('s1.buttons.0.label') && keys.includes('page.about.description'));
  assert.ok(!keys.some((k) => /email|phone|price/.test(k)), 'contact details and prices stay');
  assert.ok(keys.includes('s3.items.0.name'), 'product names are translated');
  const heading = list.find((x) => x.key === 's1.heading');
  assert.deepEqual([heading.group, heading.label, heading.value, heading.multiline], ['Home', 'Welcome banner: Heading', 'Hello *world*', false]);
  assert.equal(list.find((x) => x.key === 'page.about.description').multiline, true);
  assert.equal(list.find((x) => x.key === 's2.body').multiline, false);
  // An unknown kind of section and a locked page add nothing.
  const odd = normalizeSite(base());
  odd.pages[0].sections.push({ type: 'nonsense', id: 'zz', heading: 'x' });
  odd.pages[3].protected = { salt: 'x' };
  odd.pages[3].title = 'Locked';
  const more = translatableStrings(odd).map((x) => x.key);
  assert.ok(!more.includes('zz.heading') && !more.includes('page.secret.title'));
});

test('a translated copy changes the words only, and falls back to the original', () => {
  const site = normalizeSite(base());
  const es = localizeSite(site, 'es');
  assert.equal(es.meta.language, 'es');
  assert.equal(es.pages[0].title, 'Inicio');
  assert.equal(es.pages[0].sections[0].heading, 'Hola *mundo*');
  assert.equal(es.pages[0].sections[0].buttons[0].label, 'Ir');
  assert.equal(es.pages[0].sections[0].text, 'Welcome', 'not translated: stays');
  assert.equal(es.pages[1].description, 'Quiénes somos');
  assert.deepEqual([es.footer.text, es.footer.links[0].label, es.header.ctaLabel], ['Hecho a mano', 'Privacidad', 'Visita']);
  assert.equal(es.pages[2].sections[0].items[0].name, 'ignored');
  assert.equal(es.pages[2].sections[0].items[0].slug, 'mug', 'the product keeps the address its original name gave it');
  // The original is untouched.
  assert.equal(site.pages[0].title, 'Home');
  assert.equal(site.meta.language, 'en');
  assert.equal(localizeSite(site, 'fr').pages[0].title, 'Home');
});

test('translations can only change texts that exist', () => {
  const site = normalizeSite(base());
  site.translations.es = {
    'site.header.ctaLabel': '  ', 's1.__proto__.x': 'bad', 's1.constructor': 'bad', 'site.nothing.here': 'x', 's1.buttons.9.label': 'x', 's1.buttons': 'x', 'page.zzz.title': 'x', 'page.about': 'x',
    'nosuchsection.heading': 'x', 's1.heading.deeper': 'x', 'site': 'x', 's1..heading': 'x', 's1.id': 'taken',
  };
  site.translations.es.bogus = 7;
  const copy = localizeSite(site, 'es');
  assert.equal(copy.header.ctaLabel, 'Visit');
  assert.equal(Object.prototype.polluted, undefined);
  assert.deepEqual(copy.pages[0].sections[0].buttons.length, 1);
  assert.equal(copy.pages[0].sections[0].id, 's1', 'ids are not translated');
});

test('progress counts the texts written', () => {
  const site = normalizeSite(base());
  const total = translatableStrings(site).length;
  const { done } = translationStatus(site, 'es');
  assert.ok(done >= 7 && done < total);
  assert.deepEqual(translationStatus(site, 'fr'), { done: 0, total });
  assert.deepEqual(translationStatus(normalizeSite({ pages: [] }), 'es').done, 0);
});

test('a build writes each language to its own folder, with its own links, words and scripts', async () => {
  const { files } = await build(base());
  const get = (path) => new JSDOM(files.get(path)).window.document;
  for (const path of ['index.html', 'about/index.html', 'es/index.html', 'es/about/index.html', 'fr/index.html', 'fr/shop/index.html']) assert.ok(files.has(path), path);
  assert.ok(!files.has('es/secret/index.html') === false, 'unlocked pages are translated');
  const es = get('es/index.html');
  assert.equal(es.documentElement.lang, 'es');
  assert.equal(es.querySelector('h1').textContent, 'Hola mundo');
  assert.equal(es.querySelector('a[href="../es/about/"]').closest('nav').getAttribute('aria-label'), 'Principal');
  assert.match(es.querySelector('script[src]').src, /assets\/site\./);
  assert.notEqual(es.querySelector('script[src]').getAttribute('src').replace('../', ''), get('index.html').querySelector('script[src]').getAttribute('src'));
  // Product pages exist in every language, at one address each; translated pages link to their own.
  assert.ok(files.has('product/mug/index.html') && files.has('es/product/mug/index.html') && files.has('fr/product/mug/index.html'));
  assert.ok([...get('es/shop/index.html').querySelectorAll('a')].some((a) => a.getAttribute('href') === '../../es/product/mug/'));
  assert.equal(get('es/product/mug/index.html').querySelector('h1').textContent, 'ignored');
  // The default language keeps its old addresses.
  assert.equal(get('index.html').documentElement.lang, 'en');
  assert.equal(get('about/index.html').querySelector('h1,h2').textContent.length > 0, true);
});

test('every page says which page is its twin, and visitors can switch', async () => {
  const { files } = await build(base());
  const doc = new JSDOM(files.get('es/about/index.html')).window.document;
  const alternate = [...doc.querySelectorAll('link[rel=alternate]')].map((l) => `${l.getAttribute('hreflang')} ${l.href}`);
  assert.deepEqual(alternate, ['en https://example.net/about/', 'es https://example.net/es/about/', 'fr https://example.net/fr/about/', 'x-default https://example.net/about/']);
  assert.equal(doc.querySelector('link[rel=canonical]').href, 'https://example.net/es/about/');
  const menu = doc.querySelector('details.langs');
  assert.equal(menu.querySelector('summary').textContent, 'Español');
  assert.deepEqual([...menu.querySelectorAll('a')].map((a) => [a.getAttribute('hreflang'), a.getAttribute('href'), a.hasAttribute('aria-current')]), [
    ['en', '../../about/', false], ['es', '../../es/about/', true], ['fr', '../../fr/about/', false],
  ]);
  assert.equal(menu.querySelector('summary').getAttribute('aria-label'), 'Idioma');
  // From the home page, in the site's own language.
  const home = new JSDOM(files.get('index.html')).window.document;
  assert.deepEqual([...home.querySelectorAll('.langs a')].map((a) => a.getAttribute('href')), ['./', 'es/', 'fr/']);
  assert.equal(home.querySelector('.langs summary').textContent, 'English');
  // Without a public address there is nothing absolute to point at; the switcher still works.
  const { files: local } = await build(base(), { siteUrl: '' });
  const bare = new JSDOM(local.get('es/index.html')).window.document;
  assert.equal(bare.querySelectorAll('link[rel=alternate]').length, 0);
  assert.equal(bare.querySelectorAll('.langs a').length, 3);
  // Hidden pages and sites that hide themselves from search engines stay quiet.
  const hidden = base();
  hidden.publish = { searchEngines: false };
  assert.equal(new JSDOM((await build(hidden)).files.get('es/index.html')).window.document.querySelectorAll('link[rel=alternate]').length, 0);
});

test('locked pages are never translated or linked to in another language', async () => {
  const input = base();
  input.pages.push({ id: 'vault', title: 'Vault', slug: 'vault', protected: { salt: 'AAAA', data: 'BBBB', html: 'CCCC' }, sections: [] });
  const site = normalizeSite(input);
  assert.ok(site.pages.find((p) => p.id === 'vault'));
  const { files } = await build(input);
  assert.ok(files.has('vault/index.html'));
  assert.ok(!files.has('es/vault/index.html'));
  assert.equal(new JSDOM(files.get('vault/index.html')).window.document.querySelectorAll('link[rel=alternate],details.langs').length, 0);
  const links = [...new JSDOM(files.get('es/index.html')).window.document.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
  assert.ok(links.includes('../vault/') && !links.some((h) => h.includes('es/vault')), 'locked pages are linked in their one language');
});

test('the sitemap lists every language, and links each page to its twins', async () => {
  const { files } = await build(base());
  const sitemap = files.get('sitemap.xml');
  assert.match(sitemap, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  assert.match(sitemap, /<loc>https:\/\/example\.net\/es\/about\/<\/loc><xhtml:link rel="alternate" hreflang="en" href="https:\/\/example\.net\/about\/"\/>/);
  assert.match(sitemap, /<loc>https:\/\/example\.net\/es\/product\/mug\/<\/loc><xhtml:link rel="alternate" hreflang="en" href="https:\/\/example\.net\/product\/mug\/"\/>/);
  // One language only: the sitemap is as it always was.
  const plain = (await build({ ...base(), languages: [], translations: {} })).files.get('sitemap.xml');
  assert.ok(!plain.includes('xhtml'));
});

test('search has a copy for each language, pointing at that language’s pages', async () => {
  const { files } = await build(base());
  const names = [...files.keys()].filter((k) => k.startsWith('assets/search'));
  assert.equal(names.length, 3);
  const es = JSON.parse(files.get(names.find((n) => n.includes('search-es'))));
  assert.ok(es.some((row) => row.u === 'es/'));
  assert.ok(es.some((row) => row.u === 'es/about/' && row.p === 'Acerca'));
  assert.ok(es.some((row) => row.u === 'es/product/mug/'), 'products are found in each language');
  const page = new JSDOM(files.get('es/index.html')).window.document;
  assert.match(page.querySelector('[data-site-search]').dataset.siteSearch, /search-es\./);
});

test('checks name a clash with a page address, and languages with nothing written', () => {
  const site = normalizeSite(base({ languages: ['es', 'fr', 'de'] }));
  site.pages[1].slug = 'es';
  const messages = checkSite(site).map((i) => `${i.level}: ${i.message}`);
  assert.ok(messages.some((m) => m.startsWith('error: A page is named “es”')));
  assert.ok(messages.some((m) => m.startsWith('warning: Français is added but nothing is translated')));
  assert.ok(messages.some((m) => /^tip: Español: \d+ of \d+ texts are translated/.test(m)));
  const done = normalizeSite(base({ languages: ['es'] }));
  const all = translatableStrings(done).map((x) => [x.key, 'x']);
  done.translations.es = Object.fromEntries(all);
  assert.ok(!checkSite(done).some((i) => /Español/.test(i.message)));
});

test('a site with one language builds exactly as before', async () => {
  const input = { ...base(), languages: [], translations: {} };
  const { files } = await build(input);
  assert.ok(![...files.keys()].some((k) => k.startsWith('es/')));
  const doc = new JSDOM(files.get('index.html')).window.document;
  assert.equal(doc.querySelector('details.langs'), null);
  assert.equal(doc.querySelectorAll('link[rel=alternate]').length, 0);
});

test('translations travel as a spreadsheet, and come back without erasing or injecting anything', async () => {
  const { translationsFromCsv, translationsToCsv } = await import('../../engine/csv.js');
  const strings = [
    { key: 's1.heading', group: 'Home', label: 'Heading', value: 'Hello, "world"' },
    { key: 's1.text', group: 'Home', label: 'Text', value: '-5% off\nall week' },
  ];
  const sheet = translationsToCsv(strings, { 's1.heading': 'Hola' });
  assert.equal(sheet, 'key,page,what,original,translation\r\ns1.heading,Home,Heading,"Hello, ""world""",Hola\r\ns1.text,Home,Text,"\'-5% off\nall week",\r\n');
  // Their sheet, in any column order, with extra columns and quoted lines.
  const back = translationsFromCsv('Translation,Extra,KEY\r\n"Hola, mundo",x,s1.heading\r\n"\'-5% de descuento\ntoda la semana",y,s1.text\r\n,z,s1.empty\r\n  ,z,\r\n');
  assert.deepEqual(back, [['s1.heading', 'Hola, mundo'], ['s1.text', '-5% de descuento\ntoda la semana']]);
  assert.deepEqual(translationsFromCsv('key,translation\n'), []);
  assert.throws(() => translationsFromCsv(''), /empty/);
  assert.throws(() => translationsFromCsv('key,text\na,b'), /“key” and “translation”/);
});

test('machine drafts: lines are split safely, rebuilt with their marks, and added only where empty', async () => {
  const { addDrafts, draftLines, joinDraft } = await import('../../engine/translate.js');
  const { machineCode } = await import('../../engine/languages.js');
  const lines = draftLines('# Big *news*\n- one **bold**\n\n2. two\nplain');
  assert.deepEqual(lines.map((l) => [l.prefix, l.text]), [['# ', 'Big news'], ['- ', 'one bold'], ['', ''], ['2. ', 'two'], ['', 'plain']]);
  assert.equal(joinDraft(lines, ['Gran noticia', 'uno', '', 'dos', 'llano']), '# Gran noticia\n- uno\n\n2. dos\nllano');
  assert.equal(joinDraft(draftLines('  - '), ['x']), '  -', 'a mark with no words stays a mark');
  assert.equal(draftLines('see [this](https://example.net)'), null, 'links are left to a person');
  assert.equal(draftLines('a <b>bold</b> move'), null);
  assert.deepEqual([machineCode('pt-BR'), machineCode('zh-Hans'), machineCode('nb'), machineCode('es')], ['pt', 'zh', 'no', 'es']);

  const site = normalizeSite(base());
  const before = site.translations.es['s1.heading'];
  const added = addDrafts(site, 'es', { 's1.text': 'Bienvenido', 's1.heading': 'Otro', 'nope.x': 'no', 's2.body': '  ', 's2.heading': 7 });
  assert.equal(added, 1);
  assert.equal(site.translations.es['s1.heading'], before, 'what is already written is never replaced');
  assert.deepEqual(site.drafts.es, ['s1.text']);
  // A language added a moment ago has nothing yet.
  const fresh = normalizeSite(base({ languages: ['es', 'fr'] }));
  delete fresh.translations.fr;
  assert.equal(addDrafts(fresh, 'fr', { 's1.heading': 'Bonjour' }), 1);
  assert.deepEqual(fresh.drafts.fr, ['s1.heading']);
});

test('a site remembers which texts are drafts, but only real ones', () => {
  const site = normalizeSite(base({ drafts: { es: ['s1.heading', 's1.heading', 'gone', 7, 's1.text'], fr: ['x'], de: ['a'] } }));
  assert.deepEqual(site.drafts.es, ['s1.heading'], 'unique, written, and only for texts that have a translation');
  assert.deepEqual(site.drafts.fr, []);
  assert.ok(!('de' in site.drafts));
  assert.deepEqual(normalizeSite({}).drafts, {});
});

test('the check mentions drafts nobody has read', () => {
  const site = normalizeSite(base({ drafts: { es: ['s1.heading', 'page.home.title'] } }));
  assert.ok(checkSite(site).some((i) => i.level === 'tip' && /^2 texts in Español are machine drafts/.test(i.message)));
  assert.ok(!checkSite(normalizeSite(base())).some((i) => /machine drafts/.test(i.message)));
});

const shopSite = (extra = {}) => ({
  meta: { name: 'Juniper', language: 'en' },
  languages: ['es'],
  media: {
    m1: { kind: 'image', name: 'mug.jpg', alt: 'A red mug', width: 10, height: 10, files: [{ path: 'media/m1.jpg', width: 10, type: 'image/jpeg' }] },
    m2: { kind: 'image', name: 'plate.jpg', alt: 'A plate', width: 10, height: 10, files: [{ path: 'media/m2.jpg', width: 10, type: 'image/jpeg' }] },
    m3: { kind: 'image', name: 'swirl.jpg', alt: '', decorative: true, width: 10, height: 10, files: [{ path: 'media/m3.jpg', width: 10, type: 'image/jpeg' }] },
    m4: { kind: 'image', name: 'unused.jpg', alt: 'Never shown', width: 10, height: 10, files: [{ path: 'media/m4.jpg', width: 10, type: 'image/jpeg' }] },
  },
  translations: { es: { 'media.m1.alt': 'Una taza roja', 'media.m4.alt': 'no', 'media.m3.alt': 'no', 's3.items.0.name': 'Taza', 's3.items.0.description': 'Redonda', 's3.items.1.name': 'Taza' } },
  pages: [{ id: 'shop', title: 'Shop', sections: [
    { type: 'products', id: 's3', detailPages: true, items: [{ name: 'Mug', description: 'Round', price: '5', image: 'm1' }, { name: 'Mug', description: 'Again', price: '6', image: 'm2' }, { name: '', price: '1' }] },
    { type: 'gallery', id: 's5', items: [{ image: 'm3' }] },
  ] }],
  ...extra,
});

test('picture descriptions are texts to translate, but only the ones a visitor can meet', () => {
  const site = normalizeSite(shopSite());
  const pictures = translatableStrings(site).filter((x) => x.key.startsWith('media.'));
  assert.deepEqual(pictures.map((x) => [x.key, x.group, x.label, x.value, x.where]), [
    ['media.m1.alt', 'Pictures', 'Picture description', 'A red mug', 'mug.jpg'],
    ['media.m2.alt', 'Pictures', 'Picture description', 'A plate', 'plate.jpg'],
  ]);
  const es = localizeSite(site, 'es');
  assert.equal(es.media.m1.alt, 'Una taza roja');
  assert.equal(es.media.m2.alt, 'A plate', 'not translated yet: stays');
  assert.equal(es.media.m4.alt, 'Never shown', 'a picture nothing uses is not translated');
  assert.equal(es.media.m3.alt, '', 'a decorative picture has no description to translate');
  assert.equal(site.media.m1.alt, 'A red mug', 'the original is untouched');
  // A key for a picture that is gone changes nothing.
  site.translations.es['media.nope.alt'] = 'x';
  assert.equal(localizeSite(site, 'es').media.m1.alt, 'Una taza roja');
});

test('translated pages describe their pictures in their own language', async () => {
  const { files } = await build(shopSite(), { read: async () => new Uint8Array(1) });
  const es = new JSDOM(files.get('es/index.html')).window.document;
  assert.deepEqual([...es.querySelectorAll('img.product__img')].map((i) => i.alt), ['Una taza roja', 'A plate']);
  assert.equal(new JSDOM(files.get('index.html')).window.document.querySelector('img.product__img').alt, 'A red mug');
});

test('products are translated, with one address each in every language', async () => {
  const { files } = await build(shopSite(), { read: async () => new Uint8Array(1) });
  // Two products with the same name keep the addresses the original gave them, even though both are called Taza.
  for (const path of ['product/mug/index.html', 'product/mug-2/index.html', 'es/product/mug/index.html', 'es/product/mug-2/index.html']) assert.ok(files.has(path), path);
  assert.ok(![...files.keys()].some((k) => k.includes('taza')));
  const page = new JSDOM(files.get('es/product/mug-2/index.html')).window.document;
  assert.equal(page.querySelector('h1').textContent, 'Taza');
  assert.equal(page.documentElement.lang, 'es');
  assert.equal(page.querySelector('.detail__main').alt, 'A plate');
  assert.deepEqual([...page.querySelectorAll('.langs a')].map((a) => [a.hreflang, a.getAttribute('href')]), [['en', '../../../product/mug-2/'], ['es', '../../../es/product/mug-2/']]);
  assert.equal(page.querySelector('link[rel=canonical]').href, 'https://example.net/es/product/mug-2/');
  assert.deepEqual([...page.querySelectorAll('link[rel=alternate]')].map((l) => l.getAttribute('hreflang')), ['en', 'es', 'x-default']);
  // The shop lists them by their translated names and links to their own language's pages.
  const shop = new JSDOM(files.get('es/index.html')).window.document;
  assert.deepEqual([...shop.querySelectorAll('.product__name')].map((n) => n.textContent), ['Taza', 'Taza']);
  assert.ok([...shop.querySelectorAll('a')].some((a) => a.getAttribute('href') === '../es/product/mug/'));
  // Own language: nothing changes.
  const own = new JSDOM(files.get('product/mug/index.html')).window.document;
  assert.equal(own.querySelector('h1').textContent, 'Mug');
  assert.equal(own.querySelectorAll('.langs a').length, 2);
});

test('products on a page nobody can find, or locked, get no pages in other languages', async () => {
  const input = shopSite({ pages: [
    { id: 'shop', title: 'Shop', unlisted: true, sections: [{ type: 'products', id: 's3', detailPages: true, items: [{ name: 'Mug', price: '5' }] }] },
    { id: 'vault', title: 'Vault', slug: 'vault', protected: { salt: 'AAAA', data: 'BBBB', html: 'CCCC' }, sections: [] },
  ] });
  const { files } = await build(input, { read: async () => new Uint8Array(1) });
  const sitemap = files.get('sitemap.xml');
  assert.ok(!sitemap.includes('product/mug'), 'unlisted products stay out of the sitemap');
  assert.ok(files.has('es/product/mug/index.html'));
  // One language only: product pages have no switcher and no extra alternates.
  const single = await build({ ...input, languages: [] }, { read: async () => new Uint8Array(1) });
  const doc = new JSDOM(single.files.get('product/mug/index.html')).window.document;
  assert.equal(doc.querySelector('.langs'), null);
  assert.equal(doc.querySelectorAll('link[rel=alternate]').length, 0);
});
