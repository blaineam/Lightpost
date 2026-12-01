// Free photo search, against a stand-in Pexels.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { createStarter } from '../../engine/starters.js';
import { createApp } from '../../studio/js/app.js';
import { setLanguage } from '../../studio/js/i18n.js';
import { createStock } from '../../studio/js/stock.js';
import { memoryDb } from '../../studio/js/storage.js';
import { fakeCodecs, setupDom, staticFetch, tick, until } from '../helpers.js';

const KEY = 'k'.repeat(56);
const STUDIO = 'https://rosa.github.io/site/studio/';
const photo = (id, extra = {}) => ({
  id, alt: `Loaf ${id}`, photographer: `Sam ${id}`, url: `https://www.pexels.com/photo/${id}/`,
  src: { medium: `https://images.pexels.com/photos/${id}/m.jpg`, large2x: `https://images.pexels.com/photos/${id}/l.jpg` }, ...extra,
});

function pexels() {
  const server = { status: 200, calls: [], offline: false, photoStatus: 200, type: 'image/jpeg' };
  server.fetch = async (url, init = {}) => {
    server.calls.push({ url: String(url), auth: init.headers?.Authorization });
    if (server.offline) throw new TypeError('down');
    if (String(url).startsWith('https://images.pexels.com/')) {
      return new Response('jpeg-bytes', { status: server.photoStatus, headers: server.type ? { 'content-type': server.type } : {} });
    }
    const query = new URL(url).searchParams;
    if (server.status !== 200) return new Response('{}', { status: server.status });
    if (query.get('query') === 'nothing') return new Response('{}');
    const first = query.get('page') === '1';
    return new Response(JSON.stringify({ photos: first ? [photo(1), photo(2, { src: { medium: 'https://evil.example/x.jpg' } })] : [photo(3)], next_page: first ? 'more' : '' }));
  };
  return server;
}

test('the key stays on this device and bad ones are refused', async () => {
  const db = memoryDb();
  const stock = createStock({ fetch: pexels().fetch, db });
  assert.equal(await stock.key(), '');
  await assert.rejects(stock.setKey('short'), /does not look like/);
  await stock.setKey(` ${KEY} `);
  assert.equal(await db.get('pexelsKey'), KEY);
  await stock.setKey(KEY, { remember: false });
  assert.equal(await db.get('pexelsKey'), undefined);
  assert.equal(await stock.key(), KEY, 'still usable for this visit');
  await stock.forgetKey();
  assert.equal(await stock.key(), '');
});

test('search keeps only safe addresses and explains failures', async () => {
  const server = pexels();
  const stock = createStock({ fetch: server.fetch, db: memoryDb() });
  await stock.setKey(KEY);
  const found = await stock.search('bread & butter');
  assert.deepEqual(found.photos.map((p) => p.id), [1], 'pictures from anywhere else are dropped');
  assert.equal(found.more, true);
  assert.equal(server.calls[0].auth, KEY);
  assert.deepEqual(await stock.search('nothing'), { photos: [], more: false });
  for (const [status, why] of [[401, /did not accept/], [429, /limit/], [500, /could not search/]]) {
    server.status = status;
    await assert.rejects(stock.search('x'), why);
  }
  server.status = 200;
  const file = await stock.download(found.photos[0]);
  assert.deepEqual([file.name, file.type], ['pexels-1.jpg', 'image/jpeg']);
  server.type = 'image/png';
  assert.equal((await stock.download(found.photos[0])).name, 'pexels-1.png');
  server.type = '';
  assert.equal((await stock.download(found.photos[0])).type, 'image/jpeg');
  server.photoStatus = 404;
  await assert.rejects(stock.download(found.photos[0]), /could not be downloaded/);
  server.offline = true;
  await assert.rejects(stock.search('x'), /Could not reach Pexels/);
});

test('credits are cleaned, and shown on published pages that use stock photos', () => {
  const entry = (credit) => ({ kind: 'image', name: 'a', files: [{ path: 'media/a.webp', width: 10 }], credit });
  const site = normalizeSite({
    media: {
      a: entry({ name: 'Sam <b>', url: 'https://www.pexels.com/photo/1/' }),
      b: entry({ name: 'Bad', url: 'javascript:alert(1)' }),
      unused: entry({ name: 'Nobody', url: 'https://www.pexels.com/photo/9/' }),
    },
    pages: [{ sections: [createSection('media', { image: 'a' }), createSection('media', { image: 'b' })] }],
  });
  assert.equal(site.media.b.credit, undefined);
  const html = renderPage(site, site.pages[0], { asset: (p) => p, page: () => './', product: () => '#' });
  assert.match(html, /Photos from Pexels<\/a>: <a href="https:\/\/www\.pexels\.com\/photo\/1\/" rel="noopener">Sam &lt;b&gt;<\/a>/);
  assert.doesNotMatch(html, /Nobody/);
});

async function boot(server, { config } = {}) {
  const dom = setupDom();
  const { window } = dom;
  const files = config ? { 'studio/config.json': config } : {};
  const base = staticFetch(files, STUDIO);
  await setLanguage('en', async () => ({}));
  const db = memoryDb();
  const app = createApp({ root: window.document.getElementById('app'), env: {
    window, db, codecs: fakeCodecs(), studioBase: STUDIO,
    fetch: (url, init) => (/pexels\.com/.test(String(url)) ? server.fetch(url, init) : base(url, init)),
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [], download() {},
  } });
  await app.start();
  await app.createFrom('business', 'Rosa');
  const find = (text) => [...window.document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === text);
  const settle = async () => {
    for (let i = 0; i < 4; i++) await tick(2);
    await app.settled();
  };
  const submit = async (form) => {
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await settle();
  };
  const type = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const dialog = () => window.document.querySelector('dialog');
  return { app, db, window, find, settle, submit, type, dialog };
}

test('add a free photo from the picture chooser', async () => {
  const server = pexels();
  const t = await boot(server, { config: '{"repo":""}' });
  const chosen = [];
  t.app.pickMedia('image', (id) => chosen.push(id));
  t.find('Find a free photo').click();
  await until(() => t.dialog().querySelector('input[type="password"]'), 'key form');
  const keep = t.dialog().querySelector('input[type="checkbox"]');
  for (const on of [false, true]) {
    keep.checked = on;
    keep.dispatchEvent(new t.window.Event('change', { bubbles: true }));
  }
  assert.match(t.dialog().textContent, /Download a photo from Unsplash/);
  const key = t.dialog().querySelector('input[type="password"]');
  t.type(key, 'nope');
  await t.submit(key.closest('form'));
  assert.match(t.dialog().textContent, /does not look like/);
  t.type(key, KEY);
  await t.submit(key.closest('form'));
  const box = () => t.dialog().querySelector('input[type="search"]');
  await until(box, 'search box');
  const search = async (words) => {
    t.type(box(), words);
    await t.submit(box().closest('form'));
  };
  await search('   ');
  assert.equal(server.calls.length, 0);
  await search('nothing');
  assert.match(t.dialog().textContent, /No photos found/);
  server.status = 429;
  await search('bread');
  assert.match(t.dialog().textContent, /limit/);
  server.status = 200;
  await search('bread');
  assert.equal(t.dialog().querySelectorAll('.stock__grid li').length, 1);
  t.find('Show more photos').click();
  await t.settle();
  assert.equal(t.dialog().querySelectorAll('.stock__grid li').length, 2);
  server.photoStatus = 500;
  t.dialog().querySelector('.stock__pick').click();
  await t.settle();
  assert.match(t.dialog().textContent, /could not be downloaded/);
  server.photoStatus = 200;
  t.dialog().querySelector('.stock__pick').click();
  await until(() => chosen.length, 'photo added');
  await t.settle();
  const media = t.app.site.media[chosen[0]];
  assert.deepEqual([media.alt, media.credit.name, media.credit.source], ['Loaf 1', 'Sam 1', 'Pexels']);
  assert.ok(!JSON.stringify(t.app.site).includes(KEY), 'the key never enters the website');
  assert.equal(await t.db.get('pexelsKey'), KEY);
});

test('the photo library offers the same search, and the key can be removed', async () => {
  const t = await boot(pexels());
  await t.app.stock.setKey(KEY);
  t.app.showTab('library');
  t.find('Find a free photo').click();
  await until(() => t.dialog()?.querySelector('input[type="search"]'), 'search');
  t.type(t.dialog().querySelector('input[type="search"]'), 'bread');
  await t.submit(t.dialog().querySelector('form'));
  t.dialog().querySelector('.stock__pick').click();
  await until(() => Object.keys(t.app.site.media).length, 'added');
  await t.settle();
  t.find('Find a free photo').click();
  await until(() => t.dialog()?.querySelector('input[type="search"]'), 'search again');
  assert.equal(t.dialog().querySelector('input[type="search"]').value, 'bread', 'remembers the last search');
  t.find('Change or remove my Pexels key').click();
  await t.settle();
  assert.equal(await t.db.get('pexelsKey'), undefined);
  // Settings did not load, so nothing is remembered unless asked.
  const remember = t.dialog().querySelector('input[type="checkbox"]');
  assert.equal(remember.checked, true);
});
