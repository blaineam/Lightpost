// The editor's non-visual parts: store, storage, media, GitHub and project.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createStarter } from '../../engine/starters.js';
import { createZip, readZip } from '../../engine/zip.js';
import { browserCodecs } from '../../studio/js/codecs.js';
import { browserEnv, downloader, filePicker } from '../../studio/js/env.js';
import { createGitHub, fromBase64, guessRepo, parseRepo, toBase64, tokenUrl } from '../../studio/js/github.js';
import { IMAGE_WIDTHS, MAX_FILE, analysePixels, planWidths, processFile, suggestColors } from '../../studio/js/media.js';
import { createProject, mimeOf } from '../../studio/js/project.js';
import { dbName, memoryDb, openDb } from '../../studio/js/storage.js';
import { createStore, getPath, setPath } from '../../studio/js/store.js';
import { MEDIA, kitchenSink } from '../fixtures.js';
import { fakeCodecs, fakeGitHub, fakeIndexedDB, file, pixels, setupDom, staticFetch, tick, until } from '../helpers.js';

const TOKEN = ['github', 'pat', 'TEST123'].join('_');
const decode = (b) => new TextDecoder().decode(b);

/* ---------- store ---------- */

test('store: undo, redo and typing that collapses into one step', () => {
  let time = 0;
  const store = createStore({ a: { b: 0 } }, { now: () => time });
  const seen = [];
  const off = store.subscribe((site, info) => seen.push([site.a?.b, info.source]));
  assert.ok(!store.canUndo && !store.canRedo);
  store.undo();
  store.redo();
  for (const value of [1, 2, 3]) {
    time += 100;
    store.update((d) => {
      d.a.b = value;
    }, { key: 'typing' });
  }
  store.undo();
  assert.equal(store.site.a.b, 0);
  store.redo();
  assert.equal(store.site.a.b, 3);
  time += 5000;
  store.update((d) => {
    d.a.b = 4;
  }, { key: 'typing' });
  store.undo();
  assert.equal(store.site.a.b, 3, 'a pause starts a new step');
  for (let i = 10; i < 20; i++) store.update((d) => {
    d.a.b = i;
  });
  let steps = 0;
  while (store.canUndo) {
    store.undo();
    steps++;
  }
  assert.equal(steps, 11, 'every step is kept');
  store.replace({ z: 1 });
  assert.deepEqual(store.site, { z: 1 });
  assert.ok(!store.canRedo);
  store.reset({ y: 2 });
  assert.ok(!store.canUndo);
  off();
  const count = seen.length;
  store.update((d) => {
    d.y = 3;
  });
  assert.equal(seen.length, count);
});

test('store paths refuse prototype tricks', () => {
  const o = { list: [{ n: 1 }] };
  assert.equal(getPath(o, 'list.0.n'), 1);
  assert.equal(getPath(o, 'nope.0.n'), undefined);
  assert.ok(setPath(o, 'list.0.n', 2));
  assert.equal(o.list[0].n, 2);
  assert.ok(!setPath(o, 'missing.n', 1));
  assert.ok(!setPath(o, '__proto__', {}));
  assert.ok(!setPath(o, 'list.0.constructor', 1));
});

/* ---------- storage ---------- */

test('storage works with IndexedDB and falls back to memory', async () => {
  const idb = fakeIndexedDB();
  for (const db of [await openDb('a', idb), memoryDb()]) {
    await db.set('k', { v: 1 });
    assert.deepEqual(await db.get('k'), { v: 1 });
    assert.deepEqual(await db.keys(), ['k']);
    await db.delete('k');
    assert.equal(await db.get('k'), undefined);
    await db.set('k', 1);
    await db.clear();
    assert.deepEqual(await db.keys(), []);
  }
  assert.equal((await openDb('a', idb)).persistent, true);
  assert.equal((await openDb('a', fakeIndexedDB({ failOpen: true }))).persistent, false);
  assert.equal((await openDb('a', null)).persistent, false);
  const full = await openDb('b', fakeIndexedDB({ failWrite: true }));
  await assert.rejects(full.set('k', 1), /quota/);
  assert.notEqual(dbName('/one/studio/'), dbName('/two/studio/'));
  assert.equal(dbName('/one/studio/index.html'), dbName('/one/studio/'));
});

/* ---------- media ---------- */

test('widths never upscale and cap very large photos', () => {
  assert.deepEqual(planWidths(300), [300]);
  assert.deepEqual(planWidths(1000), [480, 1000]);
  assert.deepEqual(planWidths(8000), IMAGE_WIDTHS);
});

test('logo analysis keeps every significant colour', () => {
  const mixed = analysePixels(pixels([[500, 200, 70, 10], [60, 10, 10, 10], [400, 0, 0, 0, 0]]));
  assert.equal(mixed.transparent, true);
  assert.deepEqual(mixed.inks, ['#c8460a', '#0a0a0a']);
  const opaque = analysePixels(pixels([[100, 1, 2, 3], [1, 255, 255, 255]]));
  assert.deepEqual([opaque.transparent, opaque.inks.length], [false, 1]);
  assert.deepEqual(analysePixels(pixels([[10, 0, 0, 0, 0]])).inks, []);
});

test('brand colour suggestions skip greys and near-duplicates', () => {
  const sample = pixels([[90, 200, 40, 40], [40, 205, 45, 42], [60, 30, 60, 200], [500, 250, 250, 250], [500, 20, 20, 20], [99, 0, 200, 0, 10], [20, 30, 160, 60], [10, 200, 180, 20], [5, 120, 20, 180]]);
  const out = suggestColors(sample);
  assert.equal(out.length, 4);
  assert.ok(out[0].startsWith('#c'));
  assert.equal(suggestColors(sample, 2).length, 2);
  assert.deepEqual(suggestColors(pixels([[10, 128, 128, 128]])), []);
});

test('photos become sized WebP files with safe names', async () => {
  const codecs = fakeCodecs({ width: 4000, height: 3000 });
  const result = await processFile(file('My Holiday (1).JPG', 'image/jpeg'), codecs);
  assert.deepEqual(result.entry.files.map((f) => f.width), [480, 960, 1600, 2400]);
  assert.deepEqual([result.entry.width, result.entry.height, result.entry.kind], [2400, 1800, 'image']);
  for (const f of result.entry.files) assert.match(f.path, /^media\/my-holiday-1-[0-9a-f]{12}-\d+\.webp$/);
  assert.equal(result.files.size, 4);
  assert.deepEqual(result.entry.inks, [], 'opaque photos need no plate');
  assert.equal(result.colors.length, 1);
});

test('browsers without WebP output get PNG or JPEG', async () => {
  const jpeg = await processFile(file('a.png', 'image/png'), fakeCodecs({ webp: false, width: 400, height: 400 }));
  assert.equal(jpeg.entry.files[0].type, 'image/jpeg');
  const clear = pixels([[50, 0, 0, 0], [50, 0, 0, 0, 0]]);
  const png = await processFile(file('.png', 'image/png'), fakeCodecs({ webp: false, width: 400, height: 400, sample: clear }));
  assert.equal(png.entry.files[0].type, 'image/png');
  assert.deepEqual(png.entry.inks, ['#000000']);
  assert.match(png.entry.files[0].path, /^media\/(png|file)-/);
});

test('SVG logos are rasterised so they cannot carry scripts', async () => {
  const result = await processFile(file('logo.svg', 'image/svg+xml', '<svg onload="x()"/>'), fakeCodecs({ width: 100, height: 50 }));
  assert.ok(result.entry.files.every((f) => /\.webp$/.test(f.path)));
  assert.deepEqual([result.entry.width, result.entry.height], [1200, 600]);
});

test('GIFs stay animated; other files keep their bytes', async () => {
  const gif = await processFile(file('dance.gif', 'image/gif', 'GIF89a'), fakeCodecs());
  assert.equal(decode([...gif.files.values()][0]), 'GIF89a');
  for (const [name, kind] of [['a.mp4', 'video'], ['a.mp3', 'audio'], ['a.woff2', 'font'], ['Menu.PDF', 'file']]) {
    const out = await processFile(file(name, ''), fakeCodecs());
    assert.equal(out.entry.kind, kind, name);
  }
});

test('unusable and oversize files are explained', async () => {
  await assert.rejects(processFile(file('x.exe', 'application/x'), fakeCodecs()), /not a file type/);
  await assert.rejects(processFile(file('x.heic', 'image/heic'), fakeCodecs({ fail: true })), /Save it as a JPG/);
  const big = { name: 'x.mp4', type: 'video/mp4', size: MAX_FILE + 1 };
  await assert.rejects(processFile(big, fakeCodecs()), /larger than 25 MB/);
  await assert.rejects(processFile({ ...big, name: 'x.gif', type: 'image/gif' }, fakeCodecs()), /larger than 25 MB/);
});

/* ---------- browser glue ---------- */

test('canvas codecs draw, encode and rasterise', async () => {
  const drawn = [];
  let blobOk = true;
  let loads = true;
  const revoked = [];
  const window = {
    Blob,
    URL: { createObjectURL: () => 'blob:1', revokeObjectURL: (u) => revoked.push(u) },
    Image: class {
      set src(_) {
        this.naturalWidth = this.constructor.width;
        this.naturalHeight = this.constructor.width / 2;
        queueMicrotask(() => (loads ? this.onload() : this.onerror()));
      }
    },
    document: {
      createElement: () => ({
        getContext: () => ({ drawImage: (_i, _x, _y, w, h) => drawn.push([w, h]), getImageData: () => ({ data: [1, 2, 3, 4] }) }),
        toBlob: (done, type) => done(blobOk ? new Blob(['x'], { type }) : null),
      }),
    },
  };
  window.Image.width = 800;
  const codecs = browserCodecs(window);
  const image = await codecs.decode(new Blob(['a']));
  assert.deepEqual([image.width, image.height], [800, 400]);
  image.close();
  assert.deepEqual(revoked, ['blob:1']);
  assert.equal((await codecs.encode(image, 10, 5, 'image/webp', 0.8)).type, 'image/webp');
  assert.deepEqual(await codecs.pixels(image, 2, 2), [1, 2, 3, 4]);
  let painted = 0;
  assert.ok(codecs.render(image, 10, 5, () => painted++));
  await codecs.encode(image, 10, 5, 'image/webp', 0.8, () => painted++);
  assert.equal(painted, 2, 'a watermark is painted before the picture is saved');
  assert.equal(decode(await codecs.rasterize('<svg/>', 4, 4)), 'x');
  blobOk = false;
  await assert.rejects(codecs.encode(image, 10, 5, 'image/png'), /too large/);
  window.Image.width = 0;
  assert.deepEqual([(await codecs.decode(new Blob(['a']))).width], [1200]);
  loads = false;
  await assert.rejects(codecs.decode(new Blob(['a'])), /decode failed/);
});

test('file picker, downloads and environment', async () => {
  const { window } = setupDom();
  window.HTMLInputElement.prototype.click = function click() {};
  const pick = filePicker(window);
  const chosen = pick({ accept: '.zip', multiple: true });
  const input = window.document.querySelector('input[type=file]');
  assert.deepEqual([input.accept, input.multiple], ['.zip', true]);
  input.dispatchEvent(new window.Event('change'));
  assert.deepEqual(await chosen, []);
  assert.equal(window.document.querySelector('input[type=file]'), null);
  const cancelled = pick();
  window.document.querySelector('input[type=file]').dispatchEvent(new window.Event('cancel'));
  assert.deepEqual(await cancelled, []);

  const clicked = [];
  const revoked = [];
  window.URL.createObjectURL = () => 'blob:x';
  window.URL.revokeObjectURL = (u) => revoked.push(u);
  window.HTMLAnchorElement.prototype.click = function click() {
    clicked.push(this.download);
  };
  const timers = [];
  window.setTimeout = (fn) => timers.push(fn);
  downloader(window)('site.zip', 'data');
  downloader(window)('a.bin', new Uint8Array(1), 'application/zip');
  timers.forEach((fn) => fn());
  assert.deepEqual(clicked, ['site.zip', 'a.bin']);
  assert.equal(revoked.length, 2);

  window.fetch = async () => new Response('');
  const env = await browserEnv(window);
  assert.equal(env.studioBase, 'https://rosa.github.io/site/studio/');
  assert.equal(env.db.persistent, false);
  for (const key of ['codecs', 'frameReady', 'pickFiles', 'download', 'fetch']) assert.ok(env[key], key);
});

/* ---------- GitHub ---------- */

test('repository names and token links', () => {
  for (const value of ['rosa/site', 'https://github.com/rosa/site', 'github.com/rosa/site/', 'git@github.com:rosa/site.git']) {
    assert.equal(parseRepo(value), 'rosa/site', value);
  }
  for (const bad of ['rosa', 'rosa/site/tree/main', 'https://evil.example/rosa/site', '', undefined]) assert.equal(parseRepo(bad), '');
  assert.equal(guessRepo({ hostname: 'rosa.github.io', pathname: '/shop/studio/' }), 'rosa/shop');
  assert.equal(guessRepo({ hostname: 'rosa.github.io', pathname: '/studio/' }), 'rosa/rosa.github.io');
  assert.equal(guessRepo({ hostname: 'rosa.github.io', pathname: '/' }), 'rosa/rosa.github.io');
  assert.equal(guessRepo({ hostname: 'localhost', pathname: '/' }), '');
  const url = new URL(tokenUrl());
  assert.deepEqual([url.searchParams.get('contents'), url.searchParams.get('actions'), url.searchParams.get('expires_in')], ['write', 'write', '366']);
  assert.ok(url.searchParams.get('name').length <= 40);
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});

const client = (server, extra = {}) => createGitHub({ token: TOKEN, repo: 'rosa/site', fetch: server.fetch, ...extra });

test('publish makes one commit, uploads only new media and removes unused', async () => {
  const server = fakeGitHub({ site: { v: 1 }, files: { 'content/media/old.webp': 'old', 'content/media/keep.webp': 'keep', 'README.md': 'hi' } });
  const gh = client(server);
  assert.deepEqual(await gh.connect(), { repo: 'rosa/site', branch: 'main', private: false });
  assert.equal(gh.branch, 'main');
  const before = await gh.siteSha();
  const progress = [];
  const result = await gh.publish({
    site: { v: 2 },
    paths: ['media/keep.webp', 'media/new.webp', 'media/../../etc.png'],
    read: async (p) => new TextEncoder().encode(p),
    expectedSha: before,
    onProgress: (m) => progress.push(m),
  });
  assert.equal(result.unchanged, false);
  assert.equal(server.head, result.commit);
  assert.deepEqual([...server.tree().keys()].sort(), ['README.md', 'content/media/keep.webp', 'content/media/new.webp', 'content/site.json']);
  assert.equal(server.read('content/media/keep.webp'), 'keep');
  assert.deepEqual(JSON.parse(server.read('content/site.json')), { v: 2 });
  assert.deepEqual(progress, ['Uploading file 1 of 1…', 'Saving your website…']);
  assert.ok(server.requests.every((r) => r.auth === `Bearer ${TOKEN}`));
  const again = await gh.publish({ site: { v: 2 }, paths: ['media/keep.webp', 'media/new.webp'], read: async () => null });
  assert.equal(again.unchanged, true);
});

test('publishing over someone else’s change is refused', async () => {
  const server = fakeGitHub({ site: { v: 1 } });
  const gh = client(server, { branch: 'main' });
  const base = await gh.siteSha();
  server.commitElsewhere('content/site.json', '{"v":"theirs"}');
  await assert.rejects(gh.publish({ site: {}, paths: [], read: async () => null, expectedSha: base }), { code: 'conflict' });
  await assert.rejects(gh.publish({ site: {}, paths: ['media/gone.webp'], read: async () => null }), { code: 'missing-media' });
});

test('a branch that moves mid-publish is not overwritten', async () => {
  const server = fakeGitHub({ site: { v: 1 } });
  const original = server.fetch;
  const racing = async (url, init) => {
    if (init.method === 'POST' && url.endsWith('/git/commits')) {
      const response = await original(url, init);
      server.commitElsewhere('README.md', 'race');
      return response;
    }
    return original(url, init);
  };
  const gh = createGitHub({ token: TOKEN, repo: 'rosa/site', branch: 'main', fetch: racing });
  await assert.rejects(gh.publish({ site: { v: 2 }, paths: [], read: async () => null }), { code: 'moved' });
  assert.equal(server.read('content/site.json'), '{"v":1}');
});

test('loading, history and earlier versions', async () => {
  const server = fakeGitHub({ site: { v: 1 }, files: { 'content/media/a.webp': 'AAA' } });
  const gh = client(server, { branch: 'main' });
  const first = server.head;
  server.commitElsewhere('content/site.json', '{"v":2}', 'second');
  const now = await gh.load();
  assert.deepEqual(now.site, { v: 2 });
  assert.equal(decode(await now.media('media/a.webp')), 'AAA');
  assert.equal(await now.media('media/zzz.webp'), null);
  assert.deepEqual((await gh.load(first)).site, { v: 1 });
  const history = await gh.history();
  assert.deepEqual(history.map((h) => h.message), ['second', 'first']);
});

test('repositories that are not Lightpost sites are explained', async () => {
  await assert.rejects(client(fakeGitHub({}), { branch: 'main' }).load(), { code: 'not-lightpost' });
  await assert.rejects(client(fakeGitHub({ site: '{oops' }), { branch: 'main' }).load(), { code: 'damaged' });
  assert.equal(await client(fakeGitHub({}), { branch: 'main' }).siteSha(), '');
  const server = fakeGitHub({ site: {} });
  server.failures.set('GET /git/blobs', { status: 500, message: 'boom' });
  await assert.rejects(client(server, { branch: 'main' }).load(), /GitHub said: boom/);
  const truncated = async (url, init) => (url.includes('/git/trees/') ? new Response(JSON.stringify({ truncated: true, tree: [] })) : server.fetch(url, init));
  await assert.rejects(createGitHub({ token: TOKEN, repo: 'rosa/site', branch: 'main', fetch: truncated }).load(), { code: 'large' });
});

test('GitHub errors become advice', async () => {
  const cases = [
    [401, 'Bad credentials', 'auth', /expired/],
    [403, 'API rate limit exceeded', 'rate', /slow down/],
    [429, 'secondary rate limit', 'rate', /slow down/],
    [403, 'Resource not accessible', 'permission', /Contents: Read and write/],
    [404, 'Not Found', 'missing', /could not find/],
    [409, 'conflict', 'moved', /changed on GitHub/],
    [500, '', '', /GitHub said: 500/],
  ];
  for (const [status, message, code, pattern] of cases) {
    const gh = createGitHub({ token: TOKEN, repo: 'rosa/site', fetch: async () => new Response(JSON.stringify({ message }), { status }) });
    await assert.rejects(gh.connect(), (e) => e.code === code && pattern.test(e.message) && e.status === status);
  }
  const html = createGitHub({ token: TOKEN, repo: 'rosa/site', fetch: async () => new Response('<html>', { status: 502 }) });
  await assert.rejects(html.connect(), /502/);
  const empty = createGitHub({ token: TOKEN, repo: 'rosa/site', fetch: async () => new Response(null, { status: 204 }) });
  await assert.rejects(empty.connect(), TypeError);
  const server = fakeGitHub({ site: {} });
  server.offline = true;
  await assert.rejects(client(server).connect(), { code: 'offline' });
  await assert.rejects(client(fakeGitHub({ site: {}, canPush: false })).connect(), /cannot save/);
});

test('deployment status follows the build', async () => {
  const server = fakeGitHub({ site: {} });
  const gh = client(server, { branch: 'main' });
  assert.equal((await gh.deployment('x')).state, 'waiting');
  const run = (extra) => [[{ name: 'CI', html_url: 'ci', status: 'completed', conclusion: 'success' }, { name: 'Publish website', html_url: 'u', ...extra }]];
  server.runs = run({ status: 'in_progress' });
  assert.deepEqual(await gh.deployment('x'), { state: 'building', url: 'u' });
  server.runs = run({ status: 'completed', conclusion: 'success' });
  assert.equal((await gh.deployment('x')).state, 'live');
  server.runs = run({ status: 'completed', conclusion: 'failure' });
  assert.equal((await gh.deployment('x')).state, 'failed');
  server.runs = [[{ name: 'Other', html_url: 'o', status: 'queued' }]];
  assert.equal((await gh.deployment('x')).url, 'o');
});

/* ---------- project ---------- */

const STUDIO = 'https://rosa.github.io/site/studio/';

function makeProject({ files = {}, server, db = memoryDb() } = {}) {
  const made = [];
  const revoked = [];
  const urls = { createObjectURL: (blob) => (made.push(blob.type), `blob:${made.length}`), revokeObjectURL: (u) => revoked.push(u) };
  const project = createProject({ db, fetch: staticFetch(files, STUDIO, server?.fetch), URL: urls, studioBase: STUDIO });
  return { project, db, made, revoked };
}

test('project saves locally and restores', async () => {
  const { project, db } = makeProject();
  assert.equal(await project.saved(), null);
  assert.equal(project.persistent, false);
  project.status.dirty = true;
  await project.save(createStarter('links', 'Me'));
  const again = makeProject({ db }).project;
  assert.equal((await again.saved()).meta.name, 'Me');
  assert.equal(again.status.dirty, true);
  await db.set('project', { site: {} });
  assert.deepEqual([(await again.saved()).pages.length, again.status.baseSha], [1, '']);
});

test('media comes from the device, then the live site, then GitHub', async () => {
  const server = fakeGitHub({ site: {}, files: { 'content/media/gh.webp': 'from-github' } });
  const { project, db, made, revoked } = makeProject({ files: { 'media/live.webp': 'from-site' }, server });
  await project.put('media/local.webp', new TextEncoder().encode('local'));
  assert.equal(decode(await project.read('media/local.webp')), 'local');
  assert.equal(decode(await project.read('media/live.webp')), 'from-site');
  assert.ok(await db.get('media:media/live.webp'), 'cached for next time');
  assert.equal(await project.read('media/gh.webp'), null);
  assert.equal(await project.read('../secrets.png'), null);
  await project.connect({ repo: 'rosa/site', token: TOKEN });
  await project.pull();
  assert.equal(decode(await project.read('media/gh.webp')), 'from-github');
  assert.equal(project.url('media/local.webp'), '');
  await project.prepare(['media/local.webp', 'media/nowhere.png']);
  await project.prepare(['media/local.webp']);
  assert.equal(project.url('media/local.webp'), 'blob:1');
  assert.deepEqual(made, ['image/webp']);
  assert.equal(project.size('media/local.webp'), 5);
  assert.equal(project.size('media/other.webp'), 0);
  assert.equal(project.sizes().get('media/gh.webp'), 11);
  await project.reset();
  assert.deepEqual(revoked, ['blob:1']);
  assert.equal(project.connection, null);
  assert.equal(mimeOf('a.zzz'), 'application/octet-stream');
});

test('a network failure while fetching published files is not fatal', async () => {
  const project = createProject({ db: memoryDb(), fetch: async () => {
    throw new TypeError('down');
  }, studioBase: STUDIO });
  assert.deepEqual(await project.published(), { site: null, config: {} });
  assert.equal(await project.read('media/a.webp'), null);
});

test('published site and config are discovered', async () => {
  const { project } = makeProject({ files: { 'studio/project.json': JSON.stringify(createStarter('shop', 'Pub')), 'studio/config.json': '{"repo":"rosa/site"}' } });
  const found = await project.published();
  assert.equal(found.site, null, 'a published copy of the document is ignored');
  assert.equal(found.config.repo, 'rosa/site');
});

test('connecting validates input and can forget the token', async () => {
  const server = fakeGitHub({ site: {} });
  const { project, db } = makeProject({ server });
  await assert.rejects(project.connect({ repo: 'nope', token: TOKEN }), /your-name\/your-website/);
  await assert.rejects(project.connect({ repo: 'rosa/site', token: 'hunter2' }), /does not look like a GitHub token/);
  await assert.rejects(project.connect({ repo: 'rosa/site' }), /token/);
  await project.connect({ repo: 'rosa/site', token: ` ${TOKEN} `, remember: false });
  assert.equal(await db.get('connection'), undefined);
  assert.ok(project.github);
  await project.connect({ repo: 'rosa/site', token: TOKEN });
  assert.equal((await db.get('connection')).token, TOKEN);
  const second = makeProject({ db, server }).project;
  assert.equal((await second.restoreConnection()).repo, 'rosa/site');
  await second.disconnect();
  assert.equal(await db.get('connection'), undefined);
  assert.equal(await second.restoreConnection(), null);
});

test('sync keeps devices in step without losing work', async () => {
  const server = fakeGitHub({ site: createStarter('links', 'V1') });
  const { project } = makeProject({ server });
  assert.deepEqual(await project.sync(), { action: 'none' });
  await project.connect({ repo: 'rosa/site', token: TOKEN });
  assert.equal((await project.sync()).action, 'none');
  await project.pull();
  assert.equal((await project.sync()).action, 'none');
  server.commitElsewhere('content/site.json', JSON.stringify(createStarter('links', 'V2')));
  const updated = await project.sync();
  assert.deepEqual([updated.action, updated.site.meta.name], ['updated', 'V2']);
  server.commitElsewhere('content/site.json', JSON.stringify(createStarter('links', 'V3')));
  project.status.dirty = true;
  assert.equal((await project.sync()).action, 'conflict');
});

test('publish through the project marks it clean and can force', async () => {
  const server = fakeGitHub({ site: createStarter('links', 'V1') });
  const { project } = makeProject({ server });
  await project.connect({ repo: 'rosa/site', token: TOKEN });
  const site = await project.pull();
  site.meta.name = 'Mine';
  server.commitElsewhere('content/site.json', '{"x":1}');
  await assert.rejects(project.publish(site), { code: 'conflict' });
  await project.publish(site, { force: true });
  assert.equal(JSON.parse(server.read('content/site.json')).meta.name, 'Mine');
  assert.equal(project.status.dirty, false);
});

test('backup and restore round-trip the whole project', async () => {
  const { project } = makeProject();
  const site = kitchenSink();
  for (const entry of Object.values(MEDIA)) {
    for (const f of entry.files) if (!f.path.includes('song')) await project.put(f.path, new TextEncoder().encode(f.path));
  }
  const { zip, missing } = await project.backup(site);
  assert.deepEqual(missing, ['media/song.mp3']);
  const other = makeProject().project;
  const restored = await other.restoreBackup(zip);
  assert.deepEqual(restored, site);
  assert.equal(decode(await other.read('media/clip.mp4')), 'media/clip.mp4');
  await assert.rejects(other.restoreBackup(createZip(new Map([['x.txt', 'y']]))), /not a Lightpost backup/);
  await assert.rejects(other.restoreBackup(createZip(new Map([['site.json', '{']]))), /could not be read/);
  assert.ok(await other.restoreBackup(createZip(new Map([['site.json', '{}'], ['evil.html', '<script>']]))));
});

test('website download includes the editor when it is available', async () => {
  const published = { 'studio/manifest.json': JSON.stringify(['studio/index.html', 'engine/qr.js']), 'studio/index.html': 'editor', 'engine/qr.js': 'qr' };
  const withStudio = await readZip((await makeProject({ files: published }).project.website(createStarter('blank', 'Z'))).zip);
  assert.ok(withStudio.has('index.html') && withStudio.has('studio/index.html'));
  assert.ok(!withStudio.has('studio/project.json'), 'the whole document is never published');
  // A versioned host is asked for the current files, not an old cached copy.
  const asked = [];
  const host = staticFetch({ ...published, 'studio/config.json': '{"version":"abc"}' }, STUDIO);
  const versionedProject = createProject({ db: memoryDb(), studioBase: STUDIO, fetch: (url, init) => {
    asked.push(String(url));
    return host(String(url).split('?')[0], init);
  } });
  assert.ok((await readZip((await versionedProject.website(createStarter('blank', 'Z'))).zip)).has('studio/index.html'));
  assert.ok(asked.some((url) => url.endsWith('engine/qr.js?v=abc')));
  const partial = { ...published };
  delete partial['engine/qr.js'];
  const broken = await readZip((await makeProject({ files: partial }).project.website(createStarter('blank', 'Z'))).zip);
  assert.ok(!broken.has('studio/index.html'), 'never ship half an editor');
  const none = await makeProject().project.website(kitchenSink());
  assert.ok(none.missing.length && none.count > 5);
  const off = createStarter('blank', 'Z');
  off.publish.includeStudio = false;
  assert.ok(!(await readZip((await makeProject({ files: published }).project.website(off)).zip)).has('studio/index.html'));
  await tick();
  await until(() => true);
});

test('GitHub hiccups while fetching media or syncing are survivable', async () => {
  const server = fakeGitHub({ site: createStarter('links', 'V1'), files: { 'content/media/gh.webp': 'x' } });
  const { project } = makeProject({ server });
  await project.connect({ repo: 'rosa/site', token: TOKEN });
  await project.pull();
  server.failures.set('GET /git/blobs', { status: 500, message: 'flaky' });
  assert.equal(await project.read('media/gh.webp'), null);

  const fresh = makeProject({ server }).project;
  await fresh.connect({ repo: 'rosa/site', token: TOKEN });
  fresh.status.baseSha = await fresh.github.siteSha();
  assert.deepEqual(await fresh.sync(), { action: 'none' });
});

test('domains: clean input, the records to add, and what DNS says', async () => {
  const { cleanHost, isApex, dnsRecords, checkDomain, PAGES_IPV4 } = await import('../../studio/js/domain.js');
  assert.equal(cleanHost(' https://Rosasbakery.com/menu?x=1 '), 'rosasbakery.com');
  assert.equal(cleanHost('rosasbakery.com.'), 'rosasbakery.com');
  for (const bad of ['', 'nope', 'a b.com', '-x.com', 'x.c0m', undefined]) assert.equal(cleanHost(bad), '', String(bad));
  assert.deepEqual([isApex('a.com'), isApex('a.co.uk'), isApex('shop.a.com'), isApex('www.a.co.uk')], [true, true, false, false]);
  assert.equal(dnsRecords('a.com', 'Rosa').length, 9);
  assert.deepEqual(dnsRecords('shop.a.com', 'Rosa'), [{ type: 'CNAME', name: 'shop', value: 'rosa.github.io' }]);

  const dns = (answers) => async (url) => {
    const type = new URL(url).searchParams.get('type');
    const value = answers[type];
    if (value === 'down') throw new TypeError('offline');
    if (value === 'bad') return new Response('', { status: 500 });
    return new Response(JSON.stringify(value === undefined ? {} : { Answer: value.map((data) => ({ data })) }));
  };
  assert.deepEqual(await checkDomain('shop.a.com', 'rosa', dns({ CNAME: 'down' })), { state: 'unknown' });
  assert.deepEqual(await checkDomain('shop.a.com', 'rosa', dns({})), { state: 'missing' });
  assert.equal((await checkDomain('shop.a.com', 'rosa', dns({ CNAME: ['other.example.'] }))).state, 'wrong');
  assert.equal((await checkDomain('shop.a.com', 'rosa', dns({ CNAME: ['Rosa.github.io.'] }))).state, 'ready');
  assert.equal((await checkDomain('a.com', 'rosa', dns({ A: 'bad', CNAME: [] }))).state, 'unknown');
  assert.equal((await checkDomain('a.com', 'rosa', dns({ A: [PAGES_IPV4[0]] }))).www, false);
});

test('hosting calls: status, switching an old setup, domain, secure address', async () => {
  const server = fakeGitHub({ site: {} });
  const gh = client(server, { branch: 'main' });
  assert.deepEqual(await gh.hosting(), { enabled: false });
  await gh.enableHosting();
  assert.equal(server.pages.build_type, 'workflow');
  server.pages.build_type = 'legacy';
  await gh.enableHosting();
  assert.equal(server.pages.build_type, 'workflow');
  await gh.setDomain('a.com');
  await gh.enforceHttps();
  await gh.buildNow();
  assert.deepEqual(await gh.hosting(), { enabled: true, url: 'https://rosa.github.io/site/', domain: 'a.com', httpsEnforced: true, certificate: '', workflow: true });
  await gh.setDomain('');
  assert.equal(server.pages.cname, null);
  server.failures.set('POST /pages', { status: 403, message: 'no' });
  server.pages = null;
  await assert.rejects(gh.enableHosting(), { code: 'permission' });
  server.failures.set('GET /pages', { status: 401, message: 'no' });
  await assert.rejects(gh.hosting(), { code: 'auth' });
});

test('domains: who runs the DNS, and what to do there', async () => {
  const { detectProvider, PROVIDERS, DNS_STEPS } = await import('../../studio/js/domain.js');
  const ns = (names) => async () => new Response(JSON.stringify({ Answer: names.map((data) => ({ data })) }));
  const cases = [
    ['a.com', ['ns17.domaincontrol.com.'], 'godaddy'], ['a.com', ['dns1.registrar-servers.com.'], 'namecheap'],
    ['a.com', ['bob.ns.cloudflare.com.'], 'cloudflare'], ['a.com', ['ns-cloud-a1.googledomains.com.'], 'squarespace'],
    ['a.com', ['curitiba.ns.porkbun.com.'], 'porkbun'], ['a.com', ['ns1020.ui-dns.com.'], 'ionos'],
    ['shop.a.com', ['ns1.wixdns.net.'], 'wix'], ['a.com', ['ns1.hover.com.'], 'hover'],
    ['a.com', ['ns-1.awsdns-01.org.'], 'route53'], ['a.com', ['ns1.gandi.net.'], 'gandi'],
  ];
  for (const [host, names, id] of cases) assert.equal((await detectProvider(host, ns(names))).id, id, id);
  assert.deepEqual(await detectProvider('a.com', ns(['ns1.smallhost.example.'])), { id: 'other', name: 'smallhost.example', url: '', where: '' });
  assert.equal((await detectProvider('a.com', ns([]))).name, '');
  assert.equal((await detectProvider('a.com', async () => {
    throw new TypeError('down');
  })).id, 'unknown');
  assert.ok(PROVIDERS.every((p) => p.url.startsWith('https://') && p.where) && DNS_STEPS.length === 4);
});
