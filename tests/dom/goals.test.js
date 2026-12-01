// Starting from a goal, and the "Make it yours" checklist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { GOALS, createFromDesign, guideSteps, sampleLeft } from '../../engine/goals.js';
import { checkSite } from '../../engine/health.js';
import { normalizeSite } from '../../engine/model.js';
import { findTheme } from '../../engine/theme.js';
import { createApp } from '../../studio/js/app.js';
import { setLanguage } from '../../studio/js/i18n.js';
import { memoryDb } from '../../studio/js/storage.js';
import { MEDIA } from '../fixtures.js';
import { fakeCodecs, setupDom, staticFetch, tick, until } from '../helpers.js';

const STUDIO = 'https://rosa.github.io/site/studio/';

test('every goal offers several complete, publishable designs', async () => {
  assert.ok(GOALS.length >= 6);
  for (const goal of GOALS) {
    assert.ok(goal.designs.length >= 3, goal.id);
    assert.equal(new Set(goal.designs.map((d) => d.id)).size, goal.designs.length);
    for (const design of goal.designs) {
      assert.ok(findTheme(design.theme), design.theme);
      const site = createFromDesign(goal.id, design.id, 'Test Studio');
      assert.equal(site.design.theme, design.theme);
      assert.equal(site.guide.goal, goal.id);
      assert.deepEqual(normalizeSite(JSON.parse(JSON.stringify(site))), site);
      const { files } = await buildSite(site, { read: async () => null });
      assert.ok(files.has('index.html'), design.id);
      assert.deepEqual(checkSite(site).filter((i) => i.level === 'error'), [], design.id);
    }
  }
  assert.equal(createFromDesign('nope', 'nope', 'X').guide.goal, GOALS[0].id);
});

test('the checklist notices what is still sample and what is done', () => {
  const site = createFromDesign('sell', 'shop-coastal', '');
  const state = (s, options) => Object.fromEntries(guideSteps(s, options).map((x) => [x.id, x.done]));
  assert.deepEqual(state(site), { name: false, brand: false, words: false, photos: false, action: false, describe: false, publish: false });
  const left = sampleLeft(site);
  assert.ok(left.length > 10);
  assert.ok(left.every((x) => x.pageId && x.sectionId && x.text.length >= 14));
  assert.deepEqual(guideSteps(site).find((s) => s.id === 'words').where, { pageId: left[0].pageId, sectionId: left[0].sectionId });

  // Rewrite every sample line, add a photo, a payment link and details.
  const mine = structuredClone(site);
  mine.meta = { ...mine.meta, name: 'Tidewater', description: 'Hand made goods' };
  mine.brand.colors.primary = '#123456';
  const sample = new Set(mine.guide.sample);
  const rewrite = (v) => {
    if (typeof v === 'string') return sample.has(v) ? 'ours' : v;
    if (Array.isArray(v)) return v.map(rewrite);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x)]));
    return v;
  };
  mine.pages = rewrite(mine.pages);
  mine.media = MEDIA;
  mine.pages[0].sections[0].image = 'photo';
  mine.pages[1].sections[0].items[0].url = 'https://buy.stripe.com/abc';
  const done = state(mine, { published: true });
  assert.deepEqual(done, { name: true, brand: true, words: true, photos: true, action: true, describe: true, publish: true });
  assert.equal(guideSteps(mine).find((s) => s.id === 'words').hint, 'Every sample line is now your own.');
  mine.pages[0].sections[0].hidden = true;
  assert.ok(Array.isArray(sampleLeft(mine)));

  // Each goal asks for the thing that matters to it.
  const action = (goal, design, edit) => {
    const s = createFromDesign(goal, design, 'N');
    s.pages = [{ ...s.pages[0], sections: [] }];
    edit?.(s.pages[0].sections);
    return guideSteps(s).find((x) => x.id === 'action');
  };
  assert.equal(action('sell', 'shop-coastal').label, 'Connect your payment links');
  assert.equal(action('customers', 'business-daylight', (x) => x.push({ email: 'a@b.example' })).done, true);
  assert.equal(action('hired', 'resume-ledger').done, false);
  assert.equal(action('hired', 'resume-ledger', (x) => x.push({ email: 'you@yourname.com' })).done, false);
  assert.equal(action('music', 'album-midnight', (x) => x.push({ url: 'https://open.spotify.com/track/x' })).done, true);
  assert.equal(action('fans', 'links-bloom', (x) => x.push({ href: 'https://a.test' })).done, true);
  assert.equal(action('event', 'event-bloom').label, 'Add how people can reach you');
  assert.equal(action('brand', 'brand-atelier', (x) => x.push({ href: 'https://example.com' })).done, false);
});

async function boot(db = memoryDb()) {
  const dom = setupDom();
  const { window } = dom;
  const { document } = window;
  const downloads = [];
  await setLanguage('en', async () => ({}));
  const app = createApp({
    root: document.getElementById('app'),
    env: {
      window, db, codecs: fakeCodecs(), studioBase: STUDIO, fetch: staticFetch({}, STUDIO),
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [],
      download: (name) => downloads.push(name), schedule: (fn, ms) => (ms >= 1000 ? 0 : setImmediate(fn)), unschedule: (id) => clearImmediate(id), delay: async () => {},
    },
  });
  await app.start();
  const idle = async () => {
    for (let i = 0; i < 4; i++) await tick(1);
    await app.settled();
    await app.draftsReady;
    await app.flush();
    await tick(1);
  };
  const name = (el) => el.getAttribute('aria-label') || el.textContent.trim();
  const find = (label, within = document) => [...within.querySelectorAll('button')].find((b) => (typeof label === 'string' ? name(b) === label : label.test(name(b))));
  const click = async (label, within) => {
    const el = typeof label === 'string' || label instanceof RegExp ? find(label, within) : label;
    assert.ok(el, `button ${label}`);
    el.click();
    await idle();
  };
  return { app, window, document, db, downloads, click, find, idle, $: (s) => document.querySelector(s), $$: (s) => [...document.querySelectorAll(s)] };
}

test('welcome: choose a goal, look around, then use a design', async () => {
  const t = await boot();
  assert.equal(t.$$('.goal').length, GOALS.length);
  assert.equal(t.$$('.thumbframe').length, 0, 'previews wait until a goal is chosen');
  await t.click(t.$('[data-goal="hired"]'));
  assert.equal(t.$('[data-goal="hired"]').getAttribute('aria-pressed'), 'true');
  assert.equal(t.$$('.designs .thumbframe').length, 3);
  await t.click(t.$('[data-goal="music"]'));
  assert.match(t.$('.designs').textContent, /After dark/);
  await t.click(t.$('[data-goal="hired"]'));

  await t.click('Look around: Personal story and résumé');
  const frame = t.$('.lookframe');
  assert.equal(frame.getAttribute('sandbox'), 'allow-same-origin');
  assert.doesNotMatch(frame.srcdoc, /<script/);
  assert.match(frame.srcdoc, /calm systems/);
  await t.click('Résumé', t.$('.dialog'));
  assert.match(frame.srcdoc, /cv__name/);
  assert.ok(t.$('.dialog--wide'));
  await t.click('Close', t.$('.dialog'));
  await t.click('Look around: Personal story and résumé');
  await t.click('Use this design', t.$('.dialog'));
  assert.equal(t.app.site.guide.goal, 'hired');
  assert.equal(t.app.site.design.theme, 'swiss--cobalt');
  assert.match(t.$('.guide summary').textContent, /Make it yours: \d of 7 done/);
});

test('welcome: the full list of starting points opens on request', async () => {
  const t = await boot();
  const all = t.$('.all-starters');
  assert.equal(all.querySelectorAll('.starter').length, 0);
  all.open = true;
  all.dispatchEvent(new t.window.Event('toggle'));
  await t.idle();
  const count = all.querySelectorAll('.starter').length;
  assert.ok(count >= 14);
  all.dispatchEvent(new t.window.Event('toggle'));
  assert.equal(all.querySelectorAll('.starter').length, count, 'built once');
  await t.click(all.querySelector('[data-starter="blank"]'));
  assert.equal(t.$('.guide'), null, 'no checklist without a goal');
});

test('a single-page design needs no page buttons, and the checklist leads onward', async () => {
  const db = memoryDb();
  const t = await boot(db);
  await t.click(t.$('[data-goal="fans"]'));
  const input = t.$('.designs input');
  input.value = 'Violet';
  input.dispatchEvent(new t.window.Event('input'));
  await t.click('Look around: Link page');
  assert.equal(t.$('.dialog [role="group"]'), null);
  await t.click('Close', t.$('.dialog'));
  await t.click('Use this design: Link page');
  assert.equal(t.app.site.meta.name, 'Violet');

  await t.click('Take me there: Replace the sample words');
  assert.ok(t.app.selected);
  await t.click('← All sections');
  await t.click('Take me there: Make the colours yours');
  assert.equal(t.app.tab, 'brand');
  await t.app.showTab('page');

  const guide = t.$('.guide');
  guide.open = false;
  guide.dispatchEvent(new t.window.Event('toggle'));
  t.app.refresh();
  assert.equal(t.$('.guide').open, false);
  t.$('.guide').open = true;
  t.$('.guide').dispatchEvent(new t.window.Event('toggle'));
  t.app.refresh();
  assert.equal(t.$('.guide').open, true);

  await t.app.downloadWebsite();
  await t.idle();
  t.app.refresh();
  assert.ok(t.$$('.guide__steps .is-done').length >= 2, 'downloading counts as putting it online');

  await t.click('Hide this checklist');
  assert.equal(t.$('.guide'), null);
  const again = await boot(db);
  assert.equal(again.$('.guide'), null);
  again.app.showTab('publish');
  await again.idle();
  await again.click('Show the “Make it yours” checklist');
  again.app.showTab('page');
  assert.ok(again.$('.guide'));

  // Finishing every step is celebrated.
  again.app.update((d) => {
    d.guide.sample = [];
    d.meta.description = 'x';
    d.brand.colors.primary = '#123456';
    d.media = structuredClone(MEDIA);
    d.pages[0].sections[0].avatar = 'photo';
    d.pages[0].sections[0].items = [{ label: 'a', href: 'https://a.test', note: '', icon: '', featured: false }];
  }, { rerender: true });
  again.app.downloaded = true;
  again.app.refresh();
  await until(() => /truly yours/.test(again.$('.guide')?.textContent ?? ''), 'celebration');
  db.set = async () => {
    throw new Error('full');
  };
  again.app.hideGuide(true);
});

test('the checklist remembers whether all steps are showing', async () => {
  const { guideBox } = await import('../../studio/js/panels/guide.js');
  const { createFromDesign: design } = await import('../../engine/goals.js');
  const { setupDom: page } = await import('../helpers.js');
  const dom = page();
  const app = { site: design('sell', undefined, 'Shop'), project: { status: {} }, open: new Set(), goTo() {}, hideGuide() {} };
  const box = guideBox(app);
  dom.window.document.body.append(box);
  const all = box.querySelector('.guide__all');
  for (const [open, kept] of [[true, true], [false, false]]) {
    all.open = open;
    all.dispatchEvent(new dom.window.Event('toggle'));
    assert.equal(app.open.has('guide-all'), kept);
  }
});
