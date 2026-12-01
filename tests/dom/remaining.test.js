// Smaller paths through the newer features.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { createSection, normalizeSite } from '../../engine/model.js';
import { sealPage } from '../../engine/private.js';
import { renderPage } from '../../engine/render.js';
import { initSite } from '../../engine/runtime.js';
import { createStarter } from '../../engine/starters.js';
import { ENGINE_ROOT } from '../../scripts/build.mjs';
import { exportEditor, stamp } from '../../scripts/export-editor.mjs';
import { SOURCES } from '../../scripts/extract-strings.mjs';
import { createPreview } from '../../studio/js/preview.js';
import { fixAllSeo } from '../../studio/js/panels/insights.js';
import { copyRow } from '../../studio/js/panels/extras.js';
import { createStore } from '../../studio/js/store.js';
import { thumbnailHtml } from '../../studio/js/thumbnail.js';
import { setupDom } from '../helpers.js';

const context = { asset: (p) => p, page: (p) => p.slug || './', product: (slug) => `product/${slug}/` };

test('private pages can link to other pages and products', async () => {
  const site = normalizeSite({ pages: [{ sections: [] }, { title: 'Hidden', sections: [{ type: 'cta', buttons: [{ label: 'Home', href: 'page:home' }] }] }] });
  const [home, hidden] = site.pages;
  hidden.sections = [
    { ...createSection('cta'), buttons: [{ label: 'Home', href: `page:${home.id}`, style: 'primary' }] },
    createSection('products', { detailPages: true, items: [{ name: 'Cup' }] }),
  ];
  home.private = true;
  home.sections = [{ ...createSection('cta'), buttons: [{ label: 'There', href: `page:${hidden.id}`, style: 'primary' }] }];
  for (const page of [home, hidden]) assert.ok((await sealPage(site, page, 'a long enough password')).html);
});

test('links inside bullet points and package features resolve', () => {
  const site = normalizeSite({ pages: [{ sections: [] }, { title: 'Work', sections: [] }] });
  const to = `page:${site.pages[1].id}`;
  site.pages[0].sections = [
    createSection('resume', { experience: [{ role: 'r', bullets: `Built [this](${to}) and [that](page:gone)` }] }),
    createSection('plans', { items: [{ name: 'P', features: `See [work](${to}) or [gone](page:gone)` }] }),
    createSection('products', { items: [{ name: 'Tee', options: [{ label: 'S', url: 'https://buy.stripe.com/a' }] }] }),
  ];
  const html = renderPage(site, site.pages[0], context);
  assert.equal((html.match(/href="work"/g) ?? []).length >= 2, true);
  assert.match(html, /href="#">that/);
  assert.match(html, /Payments are completed/);
});

test('miniatures and the visitor preview can show product links', async () => {
  const dom = setupDom('<!doctype html><body><iframe></iframe></body>');
  const site = createStarter('shop', 'S');
  site.pages = [{ ...site.pages[1], slug: '' }];
  assert.match(thumbnailHtml(site), /product__link/);
  const frame = dom.window.document.querySelector('iframe');
  // No onBlur handler given: leaving a headline is still harmless.
  const preview = createPreview({ frame, project: { prepare: async () => {}, url: () => '' }, frameReady: async () => {}, onSelect() {}, onEdit() {}, onNavigate() {} });
  await preview.render(site, site.pages[0].id, { visitor: true });
  assert.ok(frame.contentDocument.querySelector('a.product__link[href="#"]'));
  await preview.render(site, site.pages[0].id);
  const heading = frame.contentDocument.querySelector('[data-raw]');
  heading.dispatchEvent(new dom.window.Event('focusout', { bubbles: true }));
});

test('showing a headline’s stars keeps a caret to type at', async () => {
  const dom = setupDom('<!doctype html><body><iframe></iframe></body>');
  const site = createStarter('business', 'S');
  const frame = dom.window.document.querySelector('iframe');
  const preview = createPreview({ frame, project: { prepare: async () => {}, url: () => '' }, frameReady: async () => {}, onSelect() {}, onEdit() {}, onNavigate() {} });
  await preview.render(site, site.pages[0].id);
  const doc = frame.contentDocument;
  const heading = doc.querySelector('h1[data-raw]');
  const calls = [];
  doc.getSelection = () => ({ selectAllChildren: (el) => calls.push(el), collapseToEnd: () => calls.push('end') });
  const focus = () => heading.dispatchEvent(new dom.window.Event('focusin', { bubbles: true }));
  focus();
  assert.equal(heading.textContent, heading.dataset.raw);
  assert.deepEqual(calls, [heading, 'end']);
  // Already showing the stars: the caret stays where the person clicked.
  focus();
  assert.equal(calls.length, 2);
});

test('read-only copy boxes ignore typing', () => {
  const dom = setupDom();
  const row = copyRow({ copy() {} }, 'Link', 'https://a.example.net');
  const box = row.querySelector('input');
  box.dispatchEvent(new dom.window.Event('input'));
  box.dispatchEvent(new dom.window.Event('focus'));
  assert.equal(box.value, 'https://a.example.net');
});

test('one tap fills every missing search description', () => {
  const words = 'We repair bicycles and electric bikes in the old town, usually the same day, with care.';
  const store = createStore(normalizeSite({ meta: { name: 'Spoke and Company' }, pages: [{ sections: [{ type: 'hero', heading: 'Bikes fixed', text: words }] }, { title: 'Private', private: true, sections: [] }] }));
  const messages = [];
  fixAllSeo({ get site() {
    return store.site;
  }, update: (fn, info) => store.update(fn, info), toast: (m) => messages.push(m) });
  assert.equal(store.site.pages[0].description, words);
  assert.match(messages[0], /Filled in/);
});

test('built-in wording in the viewer can carry values', () => {
  const dom = setupDom('<!doctype html><body><a data-lightbox="g" href="https://a.example.net/1.jpg"><img alt="x"></a></body>');
  const { window } = dom;
  window.porchlightText = { Close: 'Close {0}', 'Previous photo': 'Back' };
  window.HTMLDialogElement.prototype.showModal = function showModal() {};
  initSite(window, () => {});
  window.document.querySelector('a').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(window.document.querySelector('[data-act=close]').textContent, 'Close {0}');
  assert.equal(window.document.querySelector('[data-act=prev]').getAttribute('aria-label'), 'Back');
});

test('the language build runs as a program on a chosen folder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'porchlight-build-lang-'));
  const run = promisify(execFile);
  const env = { NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE ?? '' };
  const script = join(ENGINE_ROOT, 'scripts/build-locales.mjs');
  try {
    for (const folder of ['engine', 'studio', 'translations']) await mkdir(join(root, folder), { recursive: true });
    for (const name of SOURCES) await cp(join(ENGINE_ROOT, name), join(root, name));
    await cp(join(ENGINE_ROOT, 'translations'), join(root, 'translations'), { recursive: true });
    const ok = await run(process.execPath, [script, '--root', root], { env });
    assert.match(ok.stdout, /de: \d+ translated, 0 missing, 0 broken/);
    assert.match(await readFile(join(root, 'studio/locales/de.json'), 'utf8'), /"Pages":"Seiten"/);
    await writeFile(join(root, 'translations/de.json'), JSON.stringify({ 'Delete {0}': 'Weg' }));
    await assert.rejects(run(process.execPath, [script, '--root', root], { env }), (error) => error.code === 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the editor can be exported on its own, keeping other files', async () => {
  const out = await mkdtemp(join(tmpdir(), 'porchlight-export-'));
  const run = promisify(execFile);
  const env = { NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE ?? '' };
  const script = join(ENGINE_ROOT, 'scripts/export-editor.mjs');
  try {
    await writeFile(join(out, 'index.html'), 'landing page');
    const files = await exportEditor(out);
    assert.ok(files.includes('studio/index.html') && files.includes('engine/render.js') && files.includes('studio/locales/de.json'));
    assert.ok(!files.some((f) => f.startsWith('content/') || f.startsWith('scripts/')));
    assert.equal(await readFile(join(out, 'index.html'), 'utf8'), 'landing page');
    assert.deepEqual(JSON.parse(await readFile(join(out, 'studio/manifest.json'), 'utf8')), files);
    const { shared, version } = JSON.parse(await readFile(join(out, 'studio/config.json'), 'utf8'));
    assert.equal(shared, true);
    // Every module reference carries the same version, so long caching is safe.
    assert.match(version, /^[0-9a-f]{10}$/);
    assert.ok((await readFile(join(out, 'studio/index.html'), 'utf8')).includes(`src="js/main.js?v=${version}"`));
    assert.ok((await readFile(join(out, 'studio/sw.js'), 'utf8')).includes(`const VERSION = '${version}';`));
    for (const file of files.filter((f) => f.endsWith('.js'))) {
      const code = await readFile(join(out, file), 'utf8');
      assert.doesNotMatch(code, /(?:\bfrom|\bimport\s*\(?)\s*(['"])\.{1,2}\/[^'"?]+\.m?js\1/, file);
    }
    assert.match((await run(process.execPath, [script, out], { env })).stdout, /Copied \d+ editor files/);
    await assert.rejects(run(process.execPath, [script], { env }), (error) => error.code === 1 && /Say where/.test(error.stderr));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('a shared copy of the editor does not remember tokens unless asked', async () => {
  const { createApp } = await import('../../studio/js/app.js');
  const { memoryDb } = await import('../../studio/js/storage.js');
  const { fakeCodecs, staticFetch } = await import('../helpers.js');
  const base = 'https://tools.example.net/porchlight/studio/';
  // Remembered only when the settings loaded and say this is the owner's copy.
  for (const [files, expected] of [[{ 'studio/config.json': '{"shared":true,"repo":""}' }, false], [{ 'studio/config.json': '{"repo":""}' }, true], [{}, false]]) {
    const dom = setupDom();
    const app = createApp({ root: dom.window.document.getElementById('app'), env: { window: dom.window, db: memoryDb(), codecs: fakeCodecs(), studioBase: base, fetch: staticFetch(files, base), URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [], download() {} } });
    await app.start();
    const label = [...dom.window.document.querySelectorAll('label.check')].find((l) => /Remember me/.test(l.textContent));
    assert.equal(label.querySelector('input').checked, expected);
    assert.equal(/hosted for everyone/.test(dom.window.document.body.textContent), /shared/.test(files['studio/config.json'] ?? ''));
  }
});

test('version stamps go on our own scripts only', () => {
  const out = stamp(`import a from './a.js';\nawait import('../b.mjs');\n<script src="https://cdn.example.net/x.js"></script><link href="s.css"><img src="i.png">`, 'v1');
  assert.ok(out.includes("'./a.js?v=v1'") && out.includes("'../b.mjs?v=v1'") && out.includes('href="s.css?v=v1"'));
  assert.ok(out.includes('"https://cdn.example.net/x.js"') && out.includes('"i.png"'));
});
