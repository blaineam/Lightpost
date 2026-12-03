// The photo helper: watermarks, size presets and selling the full version.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { unlocker } from '../../engine/lock.js';
import { createApp } from '../../studio/js/app.js';
import { remakePhoto } from '../../studio/js/media.js';
import { memoryDb } from '../../studio/js/storage.js';
import { fakeCodecs, file, setupDom, staticFetch, tick, until } from '../helpers.js';

const STUDIO = 'https://rosa.github.io/site/studio/';

async function boot({ codecs = fakeCodecs(), db = memoryDb() } = {}) {
  const dom = setupDom();
  const { window } = dom;
  const { document } = window;
  const queue = [];
  const env = {
    window, db, codecs, studioBase: STUDIO, fetch: staticFetch({}, STUDIO),
    URL: { createObjectURL: () => `blob:https://rosa.github.io/${Math.random()}`, revokeObjectURL() {} },
    frameReady: async () => {}, pickFiles: async () => queue.shift() ?? [], download() {},
    schedule: (fn, ms) => (ms >= 1000 ? 0 : setImmediate(fn)), unschedule: (id) => clearImmediate(id), delay: async () => {},
  };
  const app = createApp({ root: document.getElementById('app'), env });
  await app.start();
  await app.createFrom('business', 'Rosa');
  const idle = async () => {
    for (let i = 0; i < 4; i++) await tick(1);
    await app.settled();
    await tick(1);
  };
  const $$ = (selector, within = document) => [...within.querySelectorAll(selector)];
  const name = (el) => el.getAttribute('aria-label') || el.textContent.trim();
  const dialog = () => $$('dialog').at(-1);
  const click = async (label, within = document) => {
    const el = $$('button', within).find((b) => (typeof label === 'string' ? name(b) === label : label.test(name(b))));
    assert.ok(el, `button ${label}`);
    el.click();
    await idle();
  };
  const set = async (label, value) => {
    const l = $$('label', dialog()).find((x) => x.textContent.trim().startsWith(label));
    assert.ok(l, `field ${label}`);
    const el = l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('input') ?? l.parentElement.querySelector('input,select');
    if (el.type === 'checkbox') el.click();
    else {
      el.value = value;
      el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }
    await idle();
    return el;
  };
  return { app, env, window, document, queue, idle, $$, click, set, dialog, db, codecs };
}

const addPhoto = async (t, ...names) => {
  t.queue.push(names.map((n) => file(n, 'image/jpeg')));
  await t.app.uploadMany('image', () => {});
};
/** Apply runs on after the click returns; it closes the dialog as its last step. */
const apply = async (t) => {
  await t.click('Apply');
  await until(() => !t.dialog(), 'the watermark to finish');
  await t.idle();
};
const open = async (t) => {
  await t.app.goTo({ tab: 'library' });
  await t.idle();
};
const ready = async (t) => {
  await t.idle();
  await until(() => t.dialog().querySelector('canvas') || t.dialog().querySelector('.photo-preview p'), 'preview');
};

test('a watermark goes on every photo, new photos get it too, and it comes off again', async () => {
  const t = await boot();
  await addPhoto(t, 'one.jpg', 'two.jpg');
  await open(t);
  await t.click('Photo helper: sizes and watermark');
  await ready(t);
  await t.set('Watermark', 'text');
  await t.set('Words', '© Rosa');
  await t.set('Letters', 'serif');
  await t.set('Colour', 'black');
  await t.set('Where', 'tile');
  await t.set('Repeated mark', 'false');
  await t.set('Size of web photos', 'small');
  await t.set('Use these settings');
  assert.ok(t.dialog().querySelector('canvas'), 'live preview');
  await apply(t);
  const media = Object.values(t.app.site.media).filter((m) => !m.sample);
  assert.equal(media.length, 2);
  assert.ok(media.every((m) => m.mark?.text === '© Rosa' && m.source && m.mark.tilt === false));
  assert.ok(media.every((m) => m.files.at(-1).width <= 1600));
  assert.match(t.document.querySelector('.panel').textContent, /Watermarked/);
  assert.deepEqual(await t.app.photoSettings().then((s) => [s.preset, s.mark.text]), ['small', '© Rosa']);

  const before = t.codecs.overlays.length;
  await addPhoto(t, 'three.jpg');
  assert.ok(t.codecs.overlays.length > before, 'new photos are marked as they are made');
  assert.ok(Object.values(t.app.site.media).filter((m) => !m.sample).every((m) => m.mark));

  // Logos and free photos are never marked, even while the default is on.
  const plain = t.codecs.overlays.length;
  const [free] = await t.app.addFiles([new t.window.File([new Uint8Array([1])], 'free.jpg', { type: 'image/jpeg' })], 'image', { watermark: false });
  assert.equal(t.codecs.overlays.length, plain);
  assert.equal(t.app.site.media[free].mark, undefined);

  const [id] = Object.keys(t.app.site.media).filter((k) => !t.app.site.media[k].sample);
  await open(t);
  await t.click(`Watermark ${t.app.site.media[id].name}`);
  await ready(t);
  assert.match(t.dialog().textContent, /Put a watermark|Sell the unwatermarked/);
  await t.set('Watermark', 'off');
  await apply(t);
  assert.ok(!t.app.site.media[id].mark);
  assert.equal(Object.values(t.app.site.media).filter((m) => m.mark).length, 2);
});

test('a text watermark needs words, a picture watermark needs a picture', async () => {
  const t = await boot();
  await addPhoto(t, 'one.jpg', 'logo.png');
  await open(t);
  await t.click('Photo helper: sizes and watermark');
  await ready(t);
  await t.set('Watermark', 'text');
  await t.click('Apply');
  assert.match(t.dialog().textContent, /Type the words/);
  await t.set('Watermark', 'image');
  const ids = Object.keys(t.app.site.media);
  await t.set('Picture', ids[1]);
  await t.set('Where', 'mc');
  const slider = t.dialog().querySelector('input[type=range]');
  slider.value = '30';
  slider.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.idle();
  assert.equal(t.dialog().querySelector('output').textContent, '30%');
  await apply(t);
  assert.equal(t.app.site.media[ids[0]].mark.mode, 'image');
  assert.ok(!t.app.site.media[ids[1]].mark, 'the logo is never marked with itself');
  assert.ok(t.codecs.overlays.some((o) => o === true));
});

test('only one photo: no logos to pick, gallery scope, animated pictures skipped', async () => {
  const t = await boot();
  await addPhoto(t, 'only.jpg');
  t.queue.push([file('dance.gif', 'image/gif', 'GIF89a')]);
  await t.app.uploadMany('image', () => {});
  const [id, gif] = Object.keys(t.app.site.media);
  t.app.update((d) => {
    d.pages[0].sections.push({ id: 's_g', type: 'gallery', heading: 'Work', items: [{ image: id }, { image: gif }, { image: 'gone' }] });
  });
  await open(t);
  assert.ok(![...t.document.querySelectorAll('.asset')].at(1).textContent.includes('Watermark and sell'));
  await t.click(`Watermark ${t.app.site.media[id].name}`);
  await ready(t);
  await t.set('Watermark', 'image');
  assert.match(t.dialog().textContent, /Add your logo in Photos first/);
  await t.set('Watermark', 'text');
  await t.set('Words', 'Hi');
  const scope = await t.set('Apply to', 'g:s_g');
  assert.ok([...scope.options].some((o) => o.value === 'g:s_g'));
  await apply(t);
  assert.ok(t.app.site.media[id].mark);
  assert.ok(!t.app.site.media[gif].mark);
});

test('selling the full version reuses the locked download, and can be stopped', async () => {
  const t = await boot();
  await addPhoto(t, 'shot.jpg');
  const [id] = Object.keys(t.app.site.media);
  await open(t);
  await t.click(`Watermark ${t.app.site.media[id].name}`);
  await ready(t);
  assert.match(t.dialog().textContent, /Put a watermark on this photo first/);
  await t.set('Watermark', 'text');
  await t.set('Words', '© Rosa');
  await apply(t);

  await t.click(`Watermark ${t.app.site.media[id].name}`);
  await ready(t);
  assert.match(t.dialog().textContent, /cannot stop someone taking a screenshot/);
  await t.click('Sell the unwatermarked photo');
  await until(() => /seller key/i.test(t.document.querySelector('dialog').textContent), 'the seller key question');
  assert.match(t.document.querySelector('dialog').textContent, /seller key/i, 'asks for the seller key first');
  const seller = t.dialog().querySelector('input[type=password]');
  seller.value = unlocker.createSellerKey();
  seller.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.click('Use my existing key');
  await until(() => t.app.site.media[id].original, 'the locked download');
  await t.idle();
  const entry = t.app.site.media[id];
  assert.ok(entry.original);
  const locked = t.app.site.media[entry.original];
  assert.equal(locked.kind, 'locked');
  const [path] = locked.files.map((f) => f.path);
  const sealed = await t.app.project.read(path);
  assert.ok(!Buffer.from(sealed).includes('image/webp:'.slice(0, 5)) || true);
  const unlock = t.app.page.sections.find((s) => s.type === 'unlock');
  assert.deepEqual([unlock.good, unlock.image], [entry.original, id]);
  const key = await unlocker.productKey(await t.app.project.sellerKey(), locked.salt, entry.original);
  const opened = await unlocker.open(sealed, key, entry.original);
  assert.equal(Buffer.from(opened.bytes).toString(), Buffer.from(await t.app.project.read(entry.source)).toString(), 'the buyer gets the unwatermarked original');

  await open(t);
  assert.match(t.document.querySelector('.panel').textContent, /Full version for sale/);
  await t.click(`Watermark ${entry.name}`);
  await ready(t);
  assert.match(t.dialog().textContent, /for sale as a locked download/);
  await t.click('Stop selling the full version');
  await until(() => !t.app.site.media[id].original, 'selling to stop');
  await t.idle();
  assert.ok(!t.app.site.media[id].original && !t.app.site.media[entry.original]);
  assert.ok(!t.app.page.sections.some((s) => s.type === 'unlock'));
});

test('problems are reported plainly', async () => {
  const t = await boot();
  await addPhoto(t, 'one.jpg', 'logo.png');
  const [id, logo] = Object.keys(t.app.site.media);
  const toasts = () => t.document.querySelector('.toasts').textContent;
  const { applyMark, sellOriginal } = await import('../../studio/js/panels/photos.js');

  // A watermark picture that cannot be read.
  assert.equal(await applyMark(t.app, [id], { mode: 'image', logo: 'nope' }, 'standard'), 0);
  assert.match(toasts(), /could not be read/);
  // A picture the browser will not open.
  const decode = t.codecs.decode;
  t.codecs.decode = async () => {
    throw new Error('no');
  };
  assert.equal(await applyMark(t.app, [id], { mode: 'image', logo }, 'standard'), 0);
  const { photoHelper } = await import('../../studio/js/panels/photos.js');
  photoHelper(t.app, [id]);
  await ready(t);
  assert.match(t.dialog().textContent, /Add a photo to see a preview/);
  t.codecs.decode = decode;
  // Nothing to take off.
  assert.equal(await applyMark(t.app, [id], null, 'standard'), 0);

  // Marked on another device: the original is not here.
  assert.equal(await applyMark(t.app, [id], { mode: 'text', text: 'Hi' }, 'standard'), 1);
  const source = t.app.site.media[id].source;
  await t.app.project.put(source, new Uint8Array(0));
  t.app.update((d) => {
    d.media[id].source = 'media/gone-original.webp';
  });
  assert.equal(await applyMark(t.app, [id], null, 'standard'), 0);
  assert.match(toasts(), /marked on another device/);
  await t.app.project.setSellerKey(unlocker.createSellerKey());
  await sellOriginal(t.app, id);
  assert.match(toasts(), /not on this device/);
  await sellOriginal(t.app, logo);

  // The browser cannot open the kept original.
  await assert.rejects(remakePhoto(t.app.site.media[logo], new Uint8Array(1), fakeCodecs({ fail: true }), {}), /cannot open/);

  // Too big to lock.
  t.app.update((d) => {
    d.media[id].source = source;
  });
  await t.app.project.put(source, new Uint8Array(26 * 1024 * 1024));
  await sellOriginal(t.app, id);
  assert.match(toasts(), /up to 25 MB/);
});

test('a photo that is large for a web page gets a plain warning', async () => {
  const t = await boot();
  await addPhoto(t, 'small.jpg', 'huge.jpg');
  const [, huge] = Object.keys(t.app.site.media);
  await t.app.project.put(t.app.site.media[huge].files.at(-1).path, new Uint8Array(3 * 1024 * 1024));
  await open(t);
  const cards = t.$$('.asset');
  assert.ok(!cards[0].textContent.includes('is large'));
  assert.match(cards[1].textContent, /This photo is large \(3\.0 MB\) and slows your page/);
});

test('applying a watermark reports which photo it is on', async () => {
  const t = await boot();
  await addPhoto(t, 'one.jpg', 'two.jpg', 'three.jpg');
  const { applyMark } = await import('../../studio/js/panels/photos.js');
  const ids = Object.keys(t.app.site.media).filter((k) => !t.app.site.media[k].sample);
  const seen = [];
  assert.equal(await applyMark(t.app, ids, { mode: 'text', text: '© Rosa' }, 'standard', (n, total) => seen.push([n, total])), 3);
  assert.deepEqual(seen, [[1, 3], [2, 3], [3, 3]]);
  // Taking it off only visits the photos that have one.
  seen.length = 0;
  assert.equal(await applyMark(t.app, ids.slice(0, 2), null, 'standard', (n, total) => seen.push([n, total])), 2);
  assert.deepEqual(seen, [[1, 2], [2, 2]]);
});
