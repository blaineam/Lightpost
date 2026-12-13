// The editor driven the way a person uses it: by its visible controls.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FAMILIES, STYLES } from '../../engine/catalog.js';
import { SECTIONS } from '../../engine/schema.js';
import { STARTERS, createStarter } from '../../engine/starters.js';
import { createZip, readZip } from '../../engine/zip.js';
import { TABS, createApp, pagesAddress } from '../../studio/js/app.js';
import { button, check, field, h, input, select, svg, textarea } from '../../studio/js/dom.js';
import { linkChoices, linkProblem } from '../../studio/js/forms.js';
import { frameLoader } from '../../studio/js/preview.js';
import { describe, surprise } from '../../studio/js/panels/gallery.js';
import { qrDefaults, qrTargets } from '../../studio/js/panels/qr.js';
import { memoryDb } from '../../studio/js/storage.js';
import { MEDIA, kitchenSink } from '../fixtures.js';
import { fakeCodecs, fakeGitHub, file, pixels, setupDom, staticFetch, tick, until } from '../helpers.js';

const TOKEN = ['github', 'pat', 'TEST123'].join('_');
const STUDIO = 'https://rosa.github.io/site/studio/';

async function boot({ files = {}, server, db = memoryDb(), codecs = fakeCodecs(), start = true } = {}) {
  const dom = setupDom();
  const { window } = dom;
  const { document } = window;
  const downloads = [];
  const queue = [];
  const timers = new Map();
  let nextTimer = 0;
  const env = {
    window, db, codecs, studioBase: STUDIO,
    fetch: staticFetch(files, STUDIO, server?.fetch),
    URL: { createObjectURL: () => `blob:https://rosa.github.io/${Math.random()}`, revokeObjectURL() {} },
    frameReady: async () => {},
    pickFiles: async () => queue.shift() ?? [],
    download: (name, data, type) => downloads.push({ name, data, type }),
    schedule: (fn, ms) => {
      const id = ++nextTimer;
      if (ms >= 1000) return id; // toast expiry: leave messages on screen
      timers.set(id, setImmediate(() => {
        timers.delete(id);
        fn();
      }));
      return id;
    },
    unschedule: (id) => clearImmediate(timers.get(id)),
    delay: async () => {},
  };
  const app = createApp({ root: document.getElementById('app'), env });
  if (start) await app.start();

  const idle = async () => {
    for (let i = 0; i < 4; i++) await tick(1);
    await app.settled();
    await app.qrReady;
    await tick(1);
  };
  const $ = (selector, within = document) => within.querySelector(selector);
  const $$ = (selector, within = document) => [...within.querySelectorAll(selector)];
  const nameOf = (el) => el.getAttribute('aria-label') || el.textContent.trim();
  const findButton = (name, within = document) => $$('button', within).find((b) => (typeof name === 'string' ? nameOf(b) === name : name.test(nameOf(b))));
  const click = async (target, within) => {
    const el = typeof target === 'string' || target instanceof RegExp ? findButton(target, within) : target;
    assert.ok(el, `button ${target}`);
    el.click();
    await idle();
    return el;
  };
  const control = (label, within = document) => {
    const found = $$('label', within).find((l) => l.textContent.trim() === label);
    if (found) return found.htmlFor ? document.getElementById(found.htmlFor) : found.querySelector('input');
    return $$('[aria-label]', within).find((el) => el.getAttribute('aria-label') === label);
  };
  const type = async (label, value, within) => {
    const el = typeof label === 'string' ? control(label, within) : label;
    assert.ok(el, `field ${label}`);
    el.value = value;
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await idle();
    return el;
  };
  const toggle = async (label, within) => {
    const el = control(label, within);
    assert.ok(el, `checkbox ${label}`);
    el.click();
    await idle();
  };
  const tab = (id) => click($(`[data-tab="${id}"]`));
  const toasts = () => $('.toasts').textContent;
  const panel = () => $('.panel');
  const preview = () => $('.stage iframe').contentDocument;
  const dialog = () => $$('dialog').at(-1);
  const answer = async (choice) => {
    await until(() => dialog()?.querySelector(`[data-choice="${choice}"]`), `dialog ${choice}`);
    await click(dialog().querySelector(`[data-choice="${choice}"]`));
  };
  const openDetails = async (el) => {
    el.open = true;
    el.dispatchEvent(new window.Event('toggle'));
    await idle();
    return el;
  };
  const box = (title) => $$('details', panel()).find((d) => d.querySelector('summary').textContent === title);
  return { app, env, window, document, downloads, queue, idle, $, $$, click, type, toggle, tab, toasts, panel, preview, dialog, answer, openDetails, box, findButton, control, db };
}

const showStarters = (t) => {
  const everything = t.document.querySelector('.all-starters');
  everything.open = true;
  everything.dispatchEvent(new t.window.Event('toggle'));
};
const create = async (t, starter = 'business', name = 'Rosa') => {
  showStarters(t);
  const box = t.$('.all-starters input');
  box.value = name;
  box.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.click(t.$(`[data-starter="${starter}"]`));
};

test('dom helpers', () => {
  setupDom();
  let clicks = 0;
  const el = h('div', { class: 'a', hidden: false, 'data-x': true, dataset: { k: 'v' }, title: null, 'aria-busy': false }, 'text', [null, false, h('b')]);
  assert.equal(el.outerHTML, '<div class="a" data-x="" data-k="v">text<b></b></div>');
  assert.equal(h('p', null, '<img>').innerHTML, '&lt;img&gt;');
  button('x', () => clicks++).click();
  assert.equal(clicks, 1);
  assert.equal(select([['a', 'A'], ['b', 'B']], 'b', () => {}).value, 'b');
  assert.equal(input('v', () => {}).value, 'v');
  assert.equal(textarea('t', () => {}).value, 't');
  assert.equal(check('c', true, () => {}).querySelector('input').checked, true);
  const wrapped = field('Label', input('', () => {}), 'Help');
  assert.equal(wrapped.querySelector('label').htmlFor, wrapped.querySelector('input').id);
  assert.ok(svg('<svg></svg>').querySelector('svg'));
});

test('link helpers explain problems', () => {
  const site = createStarter('restaurant', 'R');
  assert.ok(linkChoices(site).some(([v]) => v === '#menu'));
  assert.equal(linkProblem(''), '');
  assert.equal(linkProblem('example.com'), '');
  assert.match(linkProblem('hello'), /does not look like a link/);
  assert.match(linkProblem(['sk_', 'live_', 'a'.repeat(20)].join('')), /secret key/);
  assert.match(linkProblem('https://buy.stripe.com/test_x', true), /TEST/);
});

test('QR defaults and targets', () => {
  const site = kitchenSink();
  assert.equal(qrTargets(site, '').length, 3);
  assert.equal(qrTargets(createStarter('blank'), '').length, 1);
  assert.equal(qrDefaults(site).logo, true);
  assert.match(qrDefaults({ ...site, design: { theme: 'midnight' } }).foreground, /^#/);
  assert.equal(pagesAddress(''), '');
  assert.equal(pagesAddress('Rosa/rosa.github.io'), 'https://rosa.github.io/');
  assert.equal(pagesAddress('rosa/shop'), 'https://rosa.github.io/shop/');
});

test('first visit: pick a starter, and the work is saved and restored', async () => {
  const t = await boot();
  assert.match(t.document.body.textContent, /get your website online/);
  showStarters(t);
  assert.equal(t.$$('.starter').length, Object.keys(STARTERS).length);
  assert.ok(!t.findButton('Edit this website'));
  await create(t);
  assert.equal(t.preview().querySelector('.brand').textContent, 'Rosa');
  assert.match(t.$('.save-state').textContent, /Not saved: download a backup/);
  assert.equal((await t.db.get('project')).site.meta.name, 'Rosa');
  const again = await boot({ db: t.db });
  assert.equal(again.app.site.meta.name, 'Rosa');
});

test('a website file lying next to the editor is never loaded', async () => {
  const t = await boot({ files: { 'studio/project.json': JSON.stringify(createStarter('shop', 'Live Shop')) } });
  assert.ok(!t.findButton('Edit this website'));
});

test('a saved project from a newer version is reported, not destroyed', async () => {
  const db = memoryDb();
  await db.set('project', { site: { version: 99 } });
  const t = await boot({ db });
  assert.match(t.toasts(), /newer version/);
  assert.ok(await db.get('project'));
});

test('pages: add, rename, reorder, hide from menu and delete', async () => {
  const t = await boot();
  await create(t);
  await t.click('+ New page');
  assert.equal(t.app.site.pages.length, 3);
  await t.type('Page name', 'Our Prices');
  assert.equal(t.app.page.slug, 'our-prices');
  await t.type('Description for search results (optional)', 'Costs');
  await t.toggle('Show in the menu');
  assert.equal(t.app.page.inNav, false);
  await t.click('Move earlier');
  assert.equal(t.app.site.pages[1].title, 'Our Prices');
  await t.click('Move later');
  assert.equal(t.app.site.pages[2].title, 'Our Prices');
  await t.click('Delete page');
  await t.answer('no');
  assert.equal(t.app.site.pages.length, 3);
  await t.click('Delete page');
  await t.answer('yes');
  assert.equal(t.app.site.pages.length, 2);
  assert.equal(t.app.page.title, 'Home');
  await t.type('Page', t.app.site.pages[1].id);
  assert.equal(t.app.page.title, 'Contact');
  await t.type('Page', t.app.site.pages[0].id);
  await t.openDetails(t.box('Page settings'));
  assert.match(t.panel().textContent, /home page/);
  t.box('Page settings').open = false;
  t.box('Page settings').dispatchEvent(new t.window.Event('toggle'));
  assert.ok(!t.app.open.has('page-settings'));
});

test('sections: add every type, edit, move, duplicate, hide and delete', async () => {
  const t = await boot();
  await create(t, 'blank');
  for (const [, def] of Object.entries(SECTIONS)) {
    await t.click('+ Add a section');
    const choice = t.$$('.picker button', t.dialog()).find((b) => b.querySelector('strong').textContent === def.label);
    await t.click(choice);
    assert.equal(t.panel().querySelector('h2').textContent, def.label);
    // Every list in every form can gain a row and open it.
    for (const add of t.$$('button', t.panel()).filter((b) => /^\+ Add (?!several)/.test(b.textContent))) {
      if (add.isConnected) await t.click(add);
    }
    await t.click('← All sections');
    assert.equal(t.app.selected, '');
  }
  assert.equal(t.app.page.sections.length, Object.keys(SECTIONS).length + 1);
  const ids = () => t.app.page.sections.map((s) => s.id);
  const [first, second] = ids();
  await t.click(/^Move Welcome down$|^Move .* down$/, t.$$('.sections li')[0]);
  assert.deepEqual(ids().slice(0, 2), [second, first]);
  await t.click(/ up$/, t.$$('.sections li')[1]);
  assert.deepEqual(ids().slice(0, 2), [first, second]);

  await t.click(t.$$('.sections__open')[0]);
  await t.type('Heading', 'Brand new headline');
  assert.match(t.preview().querySelector('h1').textContent, /Brand new headline/);
  await t.type('Background', 'brand');
  assert.ok(t.preview().querySelector('section.tone-brand'));
  await t.type('Section name', 'Top Part!');
  assert.equal(t.app.page.sections[0].anchor, 'top-part');
  await t.click('Hide');
  assert.ok(t.preview().querySelector('section.is-hidden'));
  await t.click('Show');
  await t.click('Duplicate');
  assert.equal(t.app.page.sections[1].heading, 'Brand new headline');
  const count = ids().length;
  await t.click('Delete');
  assert.equal(ids().length, count - 1);
  await t.click('Undo', t.$('.toasts'));
  assert.equal(ids().length, count);
});

test('lists: add, edit, reorder and delete rows; links can pick a page', async () => {
  const t = await boot();
  await create(t, 'links', '@me');
  await t.click(t.$$('.sections__open')[0]);
  const rows = () => t.$$('details.item', t.panel());
  const labels = () => t.app.page.sections[0].items.map((x) => x.label);
  const before = labels();
  await t.click(`Move ${before[0]} down`);
  assert.deepEqual(labels().slice(0, 2), [before[1], before[0]]);
  await t.click(`Move ${before[0]} up`);
  assert.deepEqual(labels(), before);
  await t.openDetails(rows()[0]);
  await t.type('Title', 'Renamed link', rows()[0]);
  assert.equal(labels()[0], 'Renamed link');
  await t.type('Goes to', 'not a link', rows()[0]);
  assert.match(rows()[0].querySelector('.problem').textContent, /does not look like/);
  await t.type('Goes to: pick a page', `page:${t.app.page.id}`, rows()[0]);
  assert.equal(t.app.page.sections[0].items[0].href, `page:${t.app.page.id}`);
  await t.type('Goes to: pick a page', '', rows()[0]);
  await t.toggle('Highlight this one', rows()[0]);
  assert.equal(t.app.page.sections[0].items[0].featured, false);
  rows()[0].open = false;
  rows()[0].dispatchEvent(new t.window.Event('toggle'));
  await t.idle();
  await t.click('Delete Renamed link');
  assert.equal(labels().length, before.length - 1);
});

test('typing on the page updates the document without rebuilding the preview', async () => {
  const t = await boot();
  await create(t);
  const heading = t.preview().querySelector('h1[data-edit]');
  assert.equal(heading.getAttribute('contenteditable'), 'true', 'headlines hold highlighted words');
  assert.equal(t.preview().querySelector('p[data-edit]').getAttribute('contenteditable'), 'plaintext-only');
  const fire = (el, type, init = {}) => {
    const event = new (type === 'keydown' ? t.window.KeyboardEvent : t.window.Event)(type, { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    return event;
  };
  heading.click();
  await t.idle();
  assert.ok(heading.closest('section').classList.contains('is-selected'));
  heading.textContent = 'Typed\u00a0on the page\n';
  fire(heading, 'input');
  await t.idle();
  assert.equal(t.app.page.sections[0].heading, 'Typed on the page');
  assert.equal(t.preview().querySelector('h1[data-edit]'), heading, 'caret is not lost');
  assert.equal(t.control('Heading').value, 'Typed on the page');
  assert.equal(fire(heading, 'keydown', { key: 'Enter' }).defaultPrevented, true);
  assert.equal(fire(heading, 'keydown', { key: 'a' }).defaultPrevented, false);
  const paragraph = t.preview().querySelector('p[data-edit]');
  assert.equal(fire(paragraph, 'keydown', { key: 'Enter' }).defaultPrevented, false);
  heading.textContent = '';
  fire(heading, 'input');
  assert.equal(t.app.page.sections[0].heading, '');

  const footer = t.preview().querySelector('[data-edit="footer.text"]');
  footer.textContent = 'Footer words';
  fire(footer, 'input');
  const brand = t.preview().querySelector('[data-edit="meta.name"]');
  brand.textContent = 'New Name';
  fire(brand, 'input');
  assert.deepEqual([t.app.site.footer.text, t.app.site.meta.name], ['Footer words', 'New Name']);
  brand.dataset.edit = '__proto__.polluted';
  fire(brand, 'input');
  assert.equal({}.polluted, undefined);
  assert.ok(fire(t.preview().body, 'submit').defaultPrevented);
});

test('tapping the preview opens the matching control', async () => {
  const t = await boot();
  await create(t);
  await t.tab('design');
  // A card inside a list: its row opens in the form.
  t.preview().querySelector('[data-edit$="items.1.title"]').click();
  await t.idle();
  assert.equal(t.app.tab, 'page');
  assert.ok(t.$('details.item[data-item="items.1"]').open);
  // Rich text is typed on the page, so the panel does not take the cursor.
  t.preview().querySelector('[data-rich$="items.0.answer"]').click();
  await t.idle();
  assert.equal(t.document.activeElement.tagName, 'BODY');
  // Clicking a question never collapses it while editing; blank space just selects.
  const click = (el) => {
    const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
  };
  assert.ok(click(t.preview().querySelector('summary')).defaultPrevented);
  assert.ok(click(t.preview().querySelector('section a.btn')).defaultPrevented);
  click(t.preview().querySelector('section'));
  click(t.preview().body);
  await t.idle();
  // Menu links outside sections switch pages.
  click(t.preview().querySelector(`.nav a[href="#page:${t.app.site.pages[1].id}"]`));
  await t.idle();
  assert.equal(t.app.page.title, 'Contact');
});

test('“Try it” behaves like the published site', async () => {
  const t = await boot();
  await create(t);
  await t.click('Try it');
  const doc = t.preview();
  // The published policy would block the preview's inline styles.
  assert.equal(doc.querySelector('meta[http-equiv]').getAttribute('content'), "script-src 'none'");
  assert.ok(doc.querySelector('style'));
  assert.equal(doc.querySelector('[data-section]'), null);
  assert.equal(doc.querySelector('[contenteditable]'), null);
  const click = (el) => {
    const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
  };
  click(doc.querySelector('.nav a:not([aria-current])'));
  await t.idle();
  assert.equal(t.app.page.title, 'Contact');
  click(t.preview().querySelector('main'));
  t.preview().querySelector('main').dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.equal(t.$('.studio').dataset.view, 'preview');
  await t.click('Try it');
  assert.ok(t.preview().querySelector('[data-section]'));
});

test('toolbar: undo, redo, keyboard shortcuts, devices and phone view', async () => {
  const t = await boot();
  await create(t);
  assert.ok(t.findButton('Undo').disabled);
  await t.tab('brand');
  await t.type('Name of your site or business', 'Changed');
  await t.click('Undo');
  assert.equal(t.app.site.meta.name, 'Rosa');
  await t.click('Redo');
  assert.equal(t.app.site.meta.name, 'Changed');
  const press = async (init, target = t.document.body) => {
    target.dispatchEvent(new t.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    await t.idle();
  };
  await press({ key: 'z', metaKey: true });
  assert.equal(t.app.site.meta.name, 'Rosa');
  await press({ key: 'Z', ctrlKey: true, shiftKey: true });
  assert.equal(t.app.site.meta.name, 'Changed');
  await press({ key: 'z' });
  await press({ key: 'y', metaKey: true });
  await press({ key: 'z', metaKey: true }, t.control('Name of your site or business'));
  assert.equal(t.app.site.meta.name, 'Changed', 'text boxes keep native undo');

  const stage = t.$('.stage');
  Object.defineProperty(stage, 'clientWidth', { value: 640, configurable: true });
  Object.defineProperty(stage, 'clientHeight', { value: 800, configurable: true });
  await t.click('Phone');
  assert.equal(t.$('.stage iframe').style.width, '390px');
  assert.equal(t.$('.stage iframe').style.transform, 'scale(1)');
  await t.click('Desktop');
  assert.equal(t.$('.stage iframe').style.width, '1280px');
  assert.equal(t.$('.stage iframe').style.transform, 'scale(0.5)');
  t.window.dispatchEvent(new t.window.Event('resize'));
  await t.click('Preview');
  assert.equal(t.$('.studio').dataset.view, 'preview');
  await t.click('Edit');
  assert.equal(t.$('.studio').dataset.view, 'edit');
  t.window.dispatchEvent(new t.window.Event('pagehide'));
  for (const [id] of TABS) {
    await t.tab(id);
    assert.equal(t.$(`[data-tab="${id}"]`).getAttribute('aria-current'), 'true');
  }
});

test('design and brand: themes, fine-tuning, colours and the contrast badge', async () => {
  const t = await boot();
  await create(t);
  await t.tab('design');
  assert.match(t.panel().textContent, /All \d+ colour pairs pass/);
  openBox(t, 'Classic themes');
  await t.click(t.$$('.theme').find((b) => b.querySelector('strong').textContent === 'Midnight'));
  assert.equal(t.app.site.design.theme, 'midnight');
  await t.type('Light or dark', 'light');
  await t.type('Lettering', 'poster');
  await t.type('Corners', 'round');
  await t.type('Buttons', 'outline');
  await t.type('Animation', 'none');
  assert.deepEqual(t.app.site.design, { theme: 'midnight', layout: {}, mode: 'light', fonts: 'poster', corners: 'round', buttons: 'outline', motion: 'none', art: '', artSeed: 0 });
  await t.toggle('Paint brand artwork where there is no photo');
  assert.equal(t.app.site.design.art, 'off');
  assert.ok(t.findButton('Shuffle artwork').disabled);
  await t.toggle('Paint brand artwork where there is no photo');
  await t.click('Shuffle artwork');
  assert.equal(t.app.site.design.artSeed, 1);
  assert.ok(t.preview().body.classList.contains('buttons-outline'));
  await t.tab('brand');
  await t.type('Main colour code', '#FFEE00');
  assert.equal(t.app.site.brand.colors.primary, '#ffee00');
  await t.type('Main colour code', '#12');
  assert.equal(t.app.site.brand.colors.primary, '#ffee00', 'half-typed codes are ignored');
  assert.match(t.panel().textContent, /All \d+ colour pairs pass/);
  await t.type('Accent colour picker', '#ff0000');
  assert.equal(t.app.site.brand.colors.accent, '#ff0000');
  for (const label of ['Main colour code', 'Accent colour picker']) t.control(label).dispatchEvent(new t.window.Event('change'));
  await t.click('Reset Main colour');
  assert.equal(t.app.site.brand.colors.primary, '');
});

test('uploading a logo suggests brand colours', async () => {
  const sample = pixels([[100, 190, 50, 20], [40, 10, 10, 10], [200, 0, 0, 0, 0]]);
  const t = await boot({ codecs: fakeCodecs({ width: 400, height: 100, sample }) });
  await create(t);
  await t.tab('brand');
  await t.click('Choose Logo');
  t.queue.push([]);
  await t.click('Upload from this device', t.dialog());
  assert.ok(t.dialog(), 'cancelling the file picker keeps the dialog');
  t.queue.push([file('logo.png', 'image/png')]);
  await t.click('Upload from this device', t.dialog());
  await until(() => t.app.site.brand.logo, 'logo');
  await t.idle();
  const logo = t.app.site.media[t.app.site.brand.logo];
  assert.deepEqual(logo.inks.length, 2);
  await t.toggle('Show the name next to the logo');
  assert.equal(t.app.site.brand.showName, false);
  await t.click(/^Use #be3214/);
  assert.equal(t.app.site.brand.colors.primary, '#be3214');
  await t.type('Picture description', 'Our logo');
  assert.equal(t.app.site.media[t.app.site.brand.logo].alt, 'Our logo');
  await t.toggle('Decoration only, no description needed');
  assert.ok(t.control('Picture description').disabled);
  // The library offers it again; choosing an existing file works.
  await t.click('Replace Logo');
  await t.click(t.$('.picker--media button', t.dialog()));
  await t.click('Remove Logo');
  assert.equal(t.app.site.brand.logo, '');
});

test('photos: bulk add, describe, wrong kinds, clean up', async () => {
  const t = await boot();
  await create(t, 'portfolio');
  const gallery = t.app.page.sections.find((s) => s.type === 'gallery');
  // Start from empty frames; the sample photos have a test of their own.
  for (const section of t.app.page.sections) {
    if ('image' in section) section.image = '';
    if (section.type === 'gallery') section.items = [];
  }
  t.app.site.media = {};
  t.app.select(gallery.id);
  await t.idle();
  await t.click('+ Add several at once');
  assert.equal(t.app.page.sections[1].items.length, 0, 'nothing chosen, nothing added');
  t.queue.push([file('one.jpg', 'image/jpeg'), file('two.jpg', 'image/jpeg'), file('bad.exe', '')]);
  await t.click('+ Add several at once');
  await until(() => t.app.page.sections[1].items.length === 2, 'photos');
  await t.idle();
  assert.match(t.toasts(), /not a file type/);
  assert.ok(t.$('.item__thumb'));
  assert.equal(t.preview().querySelectorAll('.shot img').length, 2);

  await t.tab('library');
  assert.equal(t.$$('.asset').length, 2);
  await t.type('Description of one.jpg', 'First photo');
  await t.toggle('Decoration only', t.$$('.asset')[1]);
  t.queue.push([file('three.jpg', 'image/jpeg')]);
  await t.click('+ Add photos');
  await until(() => t.$$('.asset').length === 3, 'third');
  assert.match(t.panel().textContent, /Not used/);
  await t.click('Delete three.jpg');
  assert.equal(t.$$('.asset').length, 2);
  t.queue.push([file('four.jpg', 'image/jpeg')]);
  await t.click('+ Add photos');
  await until(() => t.$$('.asset').length === 3, 'fourth');
  await t.click('Delete 1 unused');
  assert.equal(Object.keys(t.app.site.media).length, 2);

  assert.deepEqual(await t.app.addFiles([file('song.mp3', 'audio/mpeg')], 'video'), []);
  assert.match(t.toasts(), /song\.mp3” is the wrong kind of file/);
  assert.deepEqual(await t.app.addFiles([file('a.mp4', 'video/mp4')], 'image'), []);
  assert.match(t.toasts(), /a\.mp4” is the wrong kind of file/);
});

test('a new design keeps its sample photos, and your first photos replace them', async () => {
  const asked = [];
  const t = await boot();
  const real = t.env.fetch;
  t.env.fetch = async (url, options) => {
    if (!String(url).includes('/samples/')) return real(url, options);
    asked.push(String(url));
    // One photo cannot be fetched: its frame falls back to artwork.
    return String(url).includes('portfolio-7') ? new Response('', { status: 404 }) : new Response(new Uint8Array([1, 2, 3]));
  };
  await create(t, 'portfolio');
  assert.equal(asked.length, 15);
  assert.ok(Object.values(t.app.site.media).every((m) => m.sample));
  assert.ok(!t.app.site.media['sample-portfolio-7']);
  const gallery = t.app.page.sections.find((s) => s.type === 'gallery');
  assert.equal(gallery.items.length, 8);
  t.app.select(gallery.id);
  await t.idle();
  t.queue.push([file('mine.jpg', 'image/jpeg')]);
  await t.click('+ Add several at once');
  await until(() => t.app.page.sections[1].items.length === 1, 'replaced');
  t.queue.push([file('also-mine.jpg', 'image/jpeg')]);
  await t.click('+ Add several at once');
  await until(() => t.app.page.sections[1].items.length === 2, 'added');
});

test('audio and video uploads, and an empty library message', async () => {
  const t = await boot();
  await create(t, 'creator');
  await t.tab('library');
  assert.match(t.panel().textContent, /Nothing here yet/);
  const video = t.app.page.sections.find((s) => s.type === 'video');
  t.app.select(video.id);
  await t.idle();
  await t.click('Choose Or upload a short video');
  t.queue.push([file('notes.txt', 'text/plain')]);
  await t.click('Upload from this device', t.dialog());
  assert.ok(t.dialog());
  t.queue.push([file('clip.mp4', 'video/mp4')]);
  await t.click('Upload from this device', t.dialog());
  await until(() => t.panel().textContent.includes('clip.mp4'), 'video');
  await t.tab('library');
  assert.ok(t.$('.thumb--file'));
});

test('settings update the site', async () => {
  const t = await boot();
  await create(t);
  await t.tab('settings');
  await t.openDetails(t.box('About your site'));
  await t.type('One-sentence description', 'Repairs done well');
  await t.type('What kind of site is this?', 'Restaurant');
  await t.openDetails(t.box('Announcement bar'));
  await t.type('Announcement', 'Open late', t.box('Announcement bar'));
  assert.deepEqual([t.app.site.meta.description, t.app.site.meta.businessType, t.app.site.banner.text], ['Repairs done well', 'Restaurant', 'Open late']);
  t.box('Announcement bar').open = false;
  t.box('Announcement bar').dispatchEvent(new t.window.Event('toggle'));
  await t.click('+ Add social link');
  const row = t.$('details.item[data-item="social.0"]');
  await t.type('Link', 'instagram.com/rosa', row);
  await t.tab('settings');
  assert.match(t.panel().textContent, /Showing: Instagram/);
});

test('QR panel draws, adjusts and downloads', async () => {
  const t = await boot();
  await create(t);
  await t.tab('qr');
  assert.match(t.panel().textContent, /Type a link or some text/);
  await t.type('Link or text', 'https://rosa.example.net/');
  assert.match(t.$('.qr img').src, /^data:image\/svg\+xml/);
  await t.type('Code colour', '#ffff00');
  assert.match(t.panel().textContent, /adjusted your colours/);
  await t.type('Background colour', '#ffffff');
  await t.type('Code colour', '#000000');
  assert.match(t.panel().textContent, /Test it with your phone/);
  await t.type('Style', 'dots');
  await t.type('Words under the code (optional)', 'Scan me');
  await t.click('Download SVG (for print)');
  await t.click('Download PNG');
  assert.deepEqual(t.downloads.map((d) => d.name), ['qr-rosa.svg', 'qr-rosa.png']);
  assert.match(t.downloads[0].data, /<circle[\s\S]*Scan me/);
  assert.match(new TextDecoder().decode(t.downloads[1].data), /^png 2048x\d+/);
  await t.type('Link or text', 'x'.repeat(4000));
  assert.match(t.panel().textContent, /too much text/);
  t.app.config = { siteUrl: 'https://rosa.example.net/' };
  await t.tab('qr');
  assert.ok(t.control('The code opens').options.length > 1);
  await t.type('The code opens', 'custom');
  await t.type('The code opens', 'https://rosa.example.net/');
});

test('QR can carry the logo', async () => {
  const t = await boot();
  await create(t);
  await t.tab('brand');
  await t.click('Choose Logo');
  t.queue.push([file('logo.png', 'image/png')]);
  await t.click('Upload from this device', t.dialog());
  await until(() => t.app.site.brand.logo, 'logo');
  await t.tab('qr');
  await t.type('Link or text', 'https://a.example.net');
  assert.match(decodeURIComponent(t.$('.qr img').src), /<image href="data:image\/webp;base64,/);
  await t.toggle('Put my logo in the middle');
  assert.doesNotMatch(decodeURIComponent(t.$('.qr img').src), /<image/);
});

test('check-up blocks publishing until errors are fixed', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Rosa') });
  const t = await boot({ server });
  await create(t);
  t.app.update((d) => {
    d.pages[0].sections.push({ ...d.pages[0].sections[0], id: 's_bad', buttons: [{ label: 'x', href: 'nonsense', style: 'primary' }] });
  });
  await t.click('Publish', t.$('.topbar'));
  assert.match(t.panel().textContent, /Must fix/);
  assert.ok(!t.findButton(/Download my website/));
  await t.app.publish();
  assert.equal(t.app.deploy, null);
  await t.click('Show me', t.$('.issues .error'));
  assert.equal(t.app.selected, 's_bad');
});

/** The Publish button shows what will change first; this presses it and agrees. */
async function publishNow(t) {
  await t.click('Publish my website');
  await until(() => t.dialog()?.querySelector('[data-choice="publish"]'), 'review');
  await t.click(t.dialog().querySelector('[data-choice="publish"]'));
}

async function connectInEditor(t, choice = 'mine') {
  await t.tab('publish');
  await t.type('Your website’s repository', 'rosa/site');
  await t.type('Access token', TOKEN);
  await t.click('Connect');
  await t.answer(choice);
}

test('connect, publish, watch it go live, restore a version and disconnect', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Old') });
  const t = await boot({ server });
  await create(t);
  await t.tab('publish');
  await t.type('Access token', 'wrong');
  await t.click('Connect');
  assert.match(t.$('.connect .problem').textContent, /does not look like a GitHub token|your-name/);
  await t.toggle('Remember me on this device (leave off on a shared computer)');
  await t.toggle('Remember me on this device (leave off on a shared computer)');
  await connectInEditor(t, 'mine');
  assert.match(t.panel().textContent, /Connected to rosa\/site/);

  server.runs = [
    [{ name: 'Publish website', status: 'in_progress', html_url: 'https://github.com/r' }],
    [{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://github.com/r' }],
  ];
  await publishNow(t);
  await until(() => t.app.deploy?.state === 'live', 'live');
  await t.idle();
  assert.equal(JSON.parse(server.read('content/site.json')).meta.name, 'Rosa');
  assert.match(t.panel().textContent, /Your website is live[\s\S]*Visit https:\/\/rosa\.github\.io\/site\//);
  assert.equal(t.app.project.status.dirty, false);

  await t.click('Earlier versions');
  await until(() => t.$$('.versions li').length, 'history');
  await t.click(t.$$('.versions button').at(-1));
  assert.equal(t.app.site.meta.name, 'Old');
  assert.match(t.toasts(), /Earlier version loaded/);
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.site.meta.name, 'Rosa');
  await t.app.restoreVersion('commit999');
  server.failures.set('GET /commits', { status: 500, message: 'no history' });
  await t.tab('publish');
  await t.click('Earlier versions');
  await until(() => t.panel().textContent.includes('no history'), 'error');

  await t.click('Disconnect');
  await t.answer('no');
  assert.ok(t.app.project.connection);
  await t.click('Disconnect');
  await t.answer('yes');
  assert.equal(t.app.project.connection, null);
});

test('publishing: failures, missing permission and slow builds', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);

  server.failures.set('POST /git/blobs', { status: 403, message: 'no' });
  await publishNow(t);
  assert.equal(t.app.deploy.state, 'error');
  assert.match(t.panel().textContent, /not allowed/);
  server.failures.clear();

  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'failure', html_url: 'https://x' }]];
  await publishNow(t);
  await until(() => t.app.deploy.state === 'failed', 'failed');
  assert.match(t.toasts(), /Publishing failed/);

  server.failures.set('GET /actions/runs', { status: 403, message: 'no actions permission' });
  await t.app.publish();
  assert.equal(t.app.deploy.state, 'saved');
  server.failures.clear();
  server.runs = [];
  await t.tab('design');
  await t.app.watchDeploy('abc', 2);
  assert.equal(t.app.deploy.state, 'slow');
  t.app.busy = true;
  await t.app.publish();
  t.app.busy = false;
  await t.app.project.disconnect();
  await t.app.watchDeploy('abc', 2);
  assert.equal(t.app.deploy.state, 'waiting');
});

test('two devices: conflicts ask which version wins', async () => {
  // These copies carry no photos: the pretend GitHub holds no picture files.
  const plain = (name) => createStarter('business', name, { photos: '' });
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  const theirs = JSON.stringify(plain('Theirs'));

  server.commitElsewhere('content/site.json', theirs);
  await publishNow(t);
  await t.answer('theirs');
  await until(() => t.app.site.meta.name === 'Theirs', 'theirs');
  await t.idle();

  await t.tab('brand');
  await t.type('Name of your site or business', 'Mine again');
  server.commitElsewhere('content/site.json', JSON.stringify(plain('Third')));
  await t.tab('publish');
  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://x' }]];
  await publishNow(t);
  await t.answer('mine');
  await until(() => t.app.deploy?.state === 'live', 'live');
  assert.equal(JSON.parse(server.read('content/site.json')).meta.name, 'Mine again');

  // Dismissing the question changes nothing.
  await t.tab('brand');
  await t.type('Name of your site or business', 'Undecided');
  server.commitElsewhere('content/site.json', theirs);
  await t.tab('publish');
  await publishNow(t);
  await until(() => t.dialog(), 'dialog');
  await t.click('Close', t.dialog());
  assert.equal(t.app.site.meta.name, 'Undecided');

  // Pulling over unpublished work asks first.
  await t.click('Get the latest from GitHub');
  await t.answer('no');
  assert.equal(t.app.site.meta.name, 'Undecided');
  await t.click('Get the latest from GitHub');
  await t.answer('yes');
  await until(() => t.app.site.meta.name === 'Theirs', 'pulled');
  await t.idle();
  server.offline = true;
  await t.click('Get the latest from GitHub');
  assert.match(t.toasts(), /Could not reach GitHub/);
});

test('connecting can adopt the GitHub copy, or be cancelled', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Remote') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t, 'theirs');
  assert.equal(t.app.site.meta.name, 'Remote');

  const other = await boot({ server });
  await create(other);
  await other.tab('publish');
  await other.type('Your website’s repository', 'rosa/site');
  await other.type('Access token', TOKEN);
  other.findButton('Connect').click();
  await until(() => other.dialog(), 'dialog');
  other.dialog().dispatchEvent(new other.window.Event('cancel'));
  await other.idle();
  assert.equal(other.app.project.connection, null);
});

test('open from GitHub on a new device, then pick up later changes', async () => {
  const server = fakeGitHub({ site: createStarter('links', 'From GitHub') });
  // The owner's own copy of the editor, which may remember the token.
  const files = { 'studio/config.json': '{"repo":""}' };
  const t = await boot({ server, files });
  const form = t.$('.welcome');
  await t.type('Your website’s repository', 'rosa/site', form);
  await t.type('Access token', TOKEN, form);
  await t.click('Open my website', form);
  await until(() => t.app.project.connection && t.$('.studio'), 'editor');
  await t.idle();
  assert.equal(t.app.site.meta.name, 'From GitHub');
  assert.match(t.$('.save-state').textContent, /Published version|Not saved/);

  server.commitElsewhere('content/site.json', JSON.stringify(createStarter('links', 'Newer')));
  t.app.project.status.dirty = false;
  await t.app.flush();
  const next = await boot({ server, db: t.db, files });
  await next.idle();
  assert.equal(next.app.site.meta.name, 'Newer');
  assert.match(next.toasts(), /newest version/);

  next.app.update((d) => {
    d.meta.name = 'Local edit';
  });
  await next.idle();
  server.commitElsewhere('content/site.json', JSON.stringify(createStarter('links', 'Newest')));
  const clash = await boot({ server, db: t.db });
  await clash.idle();
  assert.equal(clash.app.site.meta.name, 'Local edit');
  assert.match(clash.toasts(), /unpublished changes/);

  server.offline = true;
  const offline = await boot({ server, db: t.db });
  await offline.idle();
  assert.match(offline.toasts(), /Could not reach GitHub/);
  assert.equal(offline.app.site.meta.name, 'Local edit');
});

test('download, backup, restore and start over', async () => {
  const t = await boot();
  await t.click('Choose backup .zip');
  t.queue.push([file('bad.zip', 'application/zip', 'not a zip')]);
  await t.click('Choose backup .zip');
  await until(() => t.dialog(), 'error dialog');
  assert.match(t.dialog().textContent, /not a ZIP/);
  await t.click('Close', t.dialog());
  const zip = createZip(new Map([['content/site.json', JSON.stringify(createStarter('shop', 'Restored'))]]));
  t.queue.push([new File([zip], 'b.zip')]);
  await t.click('Choose backup .zip');
  await until(() => t.$('.studio'), 'editor');
  await t.idle();
  assert.equal(t.app.site.meta.name, 'Restored');

  await t.tab('publish');
  await t.click('Download my website (.zip)');
  await until(() => t.downloads.length, 'zip');
  await t.click('Back up my whole site');
  await until(() => t.downloads.length === 2, 'backup');
  assert.deepEqual(t.downloads.map((d) => d.name), ['restored-website.zip', 'restored-backup.zip']);
  assert.ok((await readZip(t.downloads[0].data)).has('shop/index.html'));

  t.app.update((d) => {
    d.media = structuredClone(MEDIA);
    d.brand.logo = 'logo';
    d.footer.text = ['sk_', 'live_', 'a'.repeat(20)].join('');
  });
  await t.idle();
  await t.app.downloadWebsite();
  const before = t.downloads.length;
  await t.app.downloadBackup();
  assert.match(t.toasts(), /secret key/);
  assert.equal(t.downloads.length, before);
  t.app.update((d) => {
    d.footer.text = '';
  });
  await t.app.downloadBackup();
  assert.match(t.toasts(), /could not be included/);

  t.queue.push([file('bad.zip', 'application/zip', 'nope')]);
  await t.tab('publish');
  await t.click('Restore from a backup');
  await until(() => t.toasts().includes('not a ZIP'), 'toast');
  t.queue.push([new File([zip], 'b.zip')]);
  await t.click('Restore from a backup');
  await t.answer('yes');
  await until(() => t.app.site.brand.logo === '', 'restored');
  await t.idle();

  await t.tab('settings');
  await t.click('Start over with a new site');
  await t.answer('no');
  assert.ok(t.$('.studio'));
  await t.click('Start over with a new site');
  await t.answer('yes');
  await until(() => t.$('.welcome'), 'welcome');
  assert.equal(await t.db.get('project'), undefined);
});

test('storage failures, preview failures and message limits', async () => {
  const db = { ...memoryDb(), persistent: true };
  const t = await boot({ db });
  await create(t);
  assert.match(t.$('.save-state').textContent, /Saved on this device/);
  db.set = async () => {
    throw new Error('quota');
  };
  await t.app.flush();
  assert.match(t.toasts(), /could not save your work/);
  for (let i = 0; i < 5; i++) t.app.toast(`m${i}`);
  assert.equal(t.$$('.toast').length, 3);
  await t.click('Dismiss', t.$$('.toast')[0]);
  assert.equal(t.$$('.toast').length, 2);
  Object.defineProperty(t.$('.stage iframe'), 'contentDocument', { get: () => {
    throw new Error('frame gone');
  } });
  await t.app.draw();
  assert.match(t.toasts(), /preview hit a problem: frame gone/);
});

test('calls made before the editor exists are harmless', async () => {
  const t = await boot({ start: false });
  t.app.toast('nothing');
  t.app.refresh();
  await t.app.draw();
  t.window.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'z', metaKey: true }));
  t.window.dispatchEvent(new t.window.Event('pagehide'));
  await t.app.syncOnStart();
});

test('native dialogs are used when the browser has them', async () => {
  const t = await boot();
  const calls = [];
  t.window.HTMLDialogElement.prototype.showModal = function showModal() {
    calls.push('show');
    this.open = true;
  };
  await create(t);
  const answer = t.app.confirm('Sure?');
  await t.idle();
  t.dialog().dispatchEvent(new t.window.Event('close'));
  assert.equal(await answer, false);
  assert.deepEqual(calls, ['show']);
});

test('the frame loader waits for a blank standards page', async () => {
  const { window } = setupDom();
  const frame = window.document.createElement('iframe');
  let loaded = 0;
  const ready = frameLoader();
  const wait = (reload) => ready(frame, reload).then(() => loaded++);
  const a = wait(false);
  assert.equal(frame.getAttribute('src'), 'preview.html');
  frame.dispatchEvent(new window.Event('load'));
  await a;
  await wait(false);
  const c = wait(true);
  frame.dispatchEvent(new window.Event('load'));
  await c;
  assert.equal(loaded, 3);
});

test('with real browser timers the editor saves and redraws on its own', async () => {
  const dom = setupDom();
  const db = memoryDb();
  const app = createApp({
    root: dom.window.document.getElementById('app'),
    env: { window: dom.window, db, codecs: fakeCodecs(), studioBase: STUDIO, fetch: staticFetch({}, STUDIO), URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [], download() {} },
  });
  await app.start();
  await app.createFrom('blank', 'Timers');
  app.update((d) => {
    d.meta.name = 'Saved later';
  }, { key: 'meta.name' });
  app.update((d) => {
    d.meta.name = 'Saved last';
  }, { key: 'meta.name' });
  await until(() => dom.window.document.querySelector('.stage iframe').contentDocument.querySelector('.brand')?.textContent === 'Saved last', 'redraw');
  await tick(500);
  assert.equal((await db.get('project')).site.meta.name, 'Saved last');
  app.toast('goes away');
  const watching = app.watchDeploy('x', 1);
  dom.window.close();
  void watching;
});

test('the editor’s default delay waits on the window timer', async () => {
  const dom = setupDom();
  const waits = [];
  dom.window.setTimeout = (fn, ms) => {
    waits.push(ms);
    return setTimeout(fn, 0);
  };
  const server = fakeGitHub({ site: createStarter('blank', 'D') });
  const app = createApp({
    root: dom.window.document.getElementById('app'),
    env: { window: dom.window, db: memoryDb(), codecs: fakeCodecs(), studioBase: STUDIO, fetch: staticFetch({}, STUDIO, server.fetch), URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [], download() {} },
  });
  await app.start();
  await app.project.connect({ repo: 'rosa/site', token: TOKEN });
  await app.openFromGitHub();
  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'u' }]];
  await app.watchDeploy('x', 2);
  assert.ok(waits.includes(3000));
  assert.equal(app.deploy.state, 'live');
});

test('the preview never follows links, and can jump to a section', async () => {
  const t = await boot();
  await create(t, 'links');
  const link = t.preview().createElement('a');
  link.href = 'https://elsewhere.example.net/';
  t.preview().body.append(link);
  const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  const scrolled = [];
  t.window.document.querySelector('.stage iframe').contentWindow.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
    scrolled.push(this.id);
  };
  await create2(t);
  assert.ok(scrolled.includes('menu'));
});

async function create2(t) {
  const restaurant = createStarter('restaurant', 'R');
  t.app.update((d) => {
    d.pages = restaurant.pages;
  }, { rerender: true });
  await t.idle();
  const menuLink = t.preview().querySelector('a[href$="#menu"]');
  const target = restaurant.pages[1].id;
  // From the menu bar (outside a section) a link both switches page and scrolls.
  const outside = t.preview().createElement('a');
  outside.href = menuLink.getAttribute('href');
  t.preview().body.append(outside);
  outside.click();
  await t.idle();
  assert.equal(t.app.page.id, target);
}

/* ---------- code that arrives in somebody's backup ---------- */

function codedBackup(js, domains = '') {
  const site = createStarter('blank', 'Shared');
  Object.assign(site.custom, { js, domains, css: '' });
  return new File([createZip(new Map([['content/site.json', JSON.stringify(site)]]))], 'shared.zip');
}

test('code in a restored backup is left out unless knowingly kept', async () => {
  const t = await boot();
  // Before there is any website: declining still restores everything else.
  t.queue.push([codedBackup('steal()', 'https://evil.example.net')]);
  await t.click('Choose backup .zip');
  await until(() => t.dialog(), 'code question');
  assert.match(t.dialog().textContent, /steal\(\)/);
  assert.ok([...t.dialog().querySelectorAll('*')].some((el) => el.children.length === 0 && el.textContent === 'https://evil.example.net'));
  await t.click('Restore without the code', t.dialog());
  await until(() => t.$('.studio'), 'editor');
  await t.idle();
  assert.deepEqual([t.app.site.meta.name, t.app.site.custom.js, t.app.site.custom.domains], ['Shared', '', '']);
  assert.match(t.toasts(), /left out/);

  const restore = async (js, domains) => {
    await t.tab('publish');
    t.queue.push([codedBackup(js, domains)]);
    await t.click('Restore from a backup');
    await t.answer('yes');
    await until(() => t.dialog(), 'code question');
  };
  // Closing the question counts as no.
  await restore('steal()');
  await t.click('Close', t.dialog());
  await t.idle();
  assert.equal(t.app.site.custom.js, '');
  // So does pressing Escape, however the browser reports it.
  for (const type of ['cancel', 'close']) {
    await restore('steal()');
    const dialog = t.dialog();
    dialog.dispatchEvent(new t.window.Event(type));
    await t.idle();
    assert.equal(t.app.site.custom.js, '');
    dialog.remove();
  }
  // Keeping it takes the typed words.
  await restore('hello()');
  await t.click('Keep the code', t.dialog());
  assert.match(t.dialog().textContent, /Type the words exactly/);
  await t.type('Type I UNDERSTAND to continue', 'i understand', t.dialog());
  await t.click('Keep the code', t.dialog());
  await t.idle();
  assert.equal(t.app.site.custom.js.trim(), 'hello()');
  // The same code again is not asked about twice.
  await t.tab('publish');
  t.queue.push([codedBackup(t.app.site.custom.js)]);
  await t.click('Restore from a backup');
  await t.answer('yes');
  await t.idle();
  assert.ok(!t.dialog());
});

test('tapping something that cannot be typed on opens its field in the panel', async () => {
  const t = await boot();
  await create(t, 'shop');
  await t.type('Page', t.app.site.pages[1].id);
  const price = t.preview().querySelector('[data-focus]');
  price.click();
  await t.idle();
  assert.equal(t.app.view, 'edit');
  assert.equal(t.document.activeElement.closest('[data-field]').dataset.field, price.dataset.focus.split('.').slice(1).join('.'));
});

function openBox(t, label) {
  const box = t.$$('details', t.panel()).find((d) => d.querySelector('summary').textContent === label);
  box.open = true;
  box.dispatchEvent(new t.window.Event('toggle'));
  return box;
}

test('the style library: search, apply, surprise, siblings and mixing parts', async () => {
  const t = await boot();
  await create(t);
  await t.tab('design');
  const total = STYLES.length;
  await t.click(`Browse all ${total} styles`);
  const dialog = () => t.dialog();
  const cards = () => t.$$('.themes--gallery li', dialog());
  const names = () => cards().map((li) => li.querySelector('strong').textContent);
  assert.equal(cards().length, 12);
  // The first page shows twelve different layouts, not twelve colours.
  assert.equal(new Set(names().map((n) => n.split(' · ')[0])).size, 12);
  assert.match(dialog().textContent, new RegExp(`${total} styles`));
  await t.click('Show more styles', dialog());
  assert.equal(cards().length, 24);
  await t.type('Search styles', 'zzzz', dialog());
  assert.match(dialog().textContent, /No styles match/);
  await t.type('Search styles', 'ruled', dialog());
  await t.type('Mood or business', 'writing', dialog());
  await t.type('Light or dark', 'dark', dialog());
  assert.ok(cards().length > 0);
  const before = t.app.site.pages[0].sections[0].heading;
  const chosen = cards()[0].querySelector('button');
  const id = chosen.dataset.style;
  await t.click(chosen);
  assert.equal(t.app.site.design.theme, id);
  assert.equal(t.app.site.pages[0].sections[0].heading, before, 'words are untouched');
  assert.ok(!t.dialog());
  assert.match(t.toasts(), /New style applied/);
  // One press puts the old look back, and Redo brings the new one.
  await t.click(lastUndo(t));
  assert.notEqual(t.app.site.design.theme, id);
  t.app.redo();
  await t.idle();

  // Filters are remembered, and the same layout can be had in other colours.
  await t.tab('design');
  await t.click(`Browse all ${total} styles`);
  assert.equal(t.control('Search styles', dialog()).value, 'ruled');
  await t.click('Close', dialog());
  const pair = openBox(t, 'This layout in other colours');
  assert.equal(t.$$('li', pair).length, 7);
  const other = pair.querySelector('button.theme');
  await t.click(other);
  assert.equal(t.app.site.design.theme, other.dataset.style);
  assert.equal(t.app.site.design.theme.split('--')[0], id.split('--')[0]);

  await t.tab('design');
  await t.click('Surprise me');
  assert.notEqual(t.app.site.design.theme.split('--')[0], id.split('--')[0]);
  assert.match(t.toasts(), /Now trying/);
  const tried = t.app.site.design.theme;
  await t.click(lastUndo(t));
  assert.notEqual(t.app.site.design.theme, tried);

  // One part at a time.
  openBox(t, 'Mix your own: change one part at a time');
  await t.type('Picture frames', 'print');
  assert.deepEqual(t.app.site.design.layout, { frames: 'print' });
  assert.ok(t.preview().body.classList.contains('x-frames-print'));
  openBox(t, 'Mix your own: change one part at a time');
  await t.type('Picture frames', '');
  assert.deepEqual(t.app.site.design.layout, {});
});

test('with brand colours, the library keeps them and shows each layout once', async () => {
  const t = await boot();
  await create(t);
  t.app.update((d) => {
    d.brand.colors.primary = '#123456';
  });
  await t.tab('design');
  await t.click(`Browse all ${STYLES.length} styles`);
  assert.match(t.dialog().textContent, new RegExp(`${Object.keys(FAMILIES).length} layouts in your colours`));
  await t.toggle('Keep my brand colours', t.dialog());
  assert.match(t.dialog().textContent, new RegExp(`${STYLES.length} styles`));
  await t.toggle('Keep my brand colours', t.dialog());
  await t.click(t.dialog().querySelector('.themes--gallery button'));
  assert.equal(t.app.site.brand.colors.primary, '#123456');
  await t.tab('design');
  await t.click(`Browse all ${STYLES.length} styles`);
  await t.toggle('Keep my brand colours', t.dialog());
  await t.click(t.dialog().querySelector('.themes--gallery button'));
  assert.equal(t.app.site.brand.colors.primary, '');
  // Choosing again from the Design tab keeps nothing stale behind.
  surprise(t.app, () => 0);
  assert.ok(t.app.site.design.theme.includes('--'));
});

function lastUndo(t) {
  return t.$$('.toast button').filter((b) => b.textContent.trim() === 'Undo').at(-1);
}

test('a page gets its own style and menu from page settings, and can give them back', async () => {
  const t = await boot();
  await create(t, 'business');
  const page = () => t.app.site.pages[1];
  t.app.showPage(page().id);
  await t.idle();
  await t.openDetails(t.box('This page’s own style'));
  await t.click('Give this page its own style');
  assert.ok(t.dialog().querySelector('[data-style]'));
  const first = t.dialog().querySelector('[data-style]');
  const chosen = first.dataset.style;
  await t.click(first);
  assert.equal(page().look.theme, chosen);
  assert.equal(t.app.site.pages[0].look, null, 'the home page is untouched');
  assert.ok(t.preview().body.className.includes(`theme-${chosen.split('--')[0]}`));

  await t.type('Light or dark', 'dark');
  await t.type('Main colour', '#123ABC');
  assert.equal(page().look.colors.primary, '#123abc');
  await t.type('Main colour', '#12');
  assert.equal(page().look.colors.primary, '#123abc', 'half-typed colours wait');
  await t.type('Main colour', '');
  assert.equal(page().look.colors.primary, '');
  // Choosing again keeps the page's own colours.
  await t.type('Accent colour', 'ff0000');
  await t.click('Choose another style for this page');
  await t.click(t.dialog().querySelectorAll('[data-style]')[1]);
  assert.equal(page().look.colors.accent, '#ff0000');
  await t.click('Use the site’s style again');
  assert.equal(page().look, null);

  await t.openDetails(t.box('This page’s own menu and footer'));
  await t.type('Name shown at the top of this page', 'My App');
  await t.click('+ Add link', t.box('This page’s own menu and footer'));
  assert.equal(page().menu.name, 'My App');
  assert.equal(page().menu.links.length, 1);
  await t.type('Footer line on this page', 'Just this page');
  assert.match(t.preview().querySelector('.site-header').textContent, /My App/);
  assert.match(t.preview().querySelector('.site-footer').textContent, /Just this page/);
});

test('holiday cheer: switch it on, plan the year, preview it and let a page opt out', async () => {
  const t = await boot();
  await create(t, 'business');
  await t.tab('design');
  const open = async () => t.openDetails(t.box('Holiday cheer'));
  await open();
  assert.equal(t.app.site.cheer.mode, 'off');
  await t.type('Holiday cheer', 'on');
  await open();
  await t.type('Occasion', 'halloween');
  await t.type('Greeting', 'Boo!');
  await t.type('From', '10-0');
  assert.equal(t.app.site.cheer.items[0].from, '', 'half a date is not kept');
  await t.type('From', '10-01');
  t.control('From').dispatchEvent(new t.window.Event('change', { bubbles: true }));
  await t.idle();
  await open();
  await t.type('What drifts across the page', 'stars');
  assert.deepEqual(t.app.site.cheer.items, [{ id: 'halloween', from: '10-01', to: '', greeting: 'Boo!', effect: 'stars' }]);
  await t.toggle('Let shapes drift across the page');
  assert.equal(t.app.site.cheer.falling, false);
  await t.toggle('Hang decorations along the top');
  await t.toggle('Show the greeting');
  assert.deepEqual([t.app.site.cheer.lights, t.app.site.cheer.greet], [false, false]);

  await t.type('Holiday cheer', 'schedule');
  await open();
  await t.toggle('Diwali');
  assert.match(t.panel().textContent, /Add the dates below, or it will not appear/);
  await t.toggle('Winter holidays');
  assert.ok(t.app.site.cheer.items.some((x) => x.id === 'winter'));
  assert.match(t.panel().textContent, /Next:/);
  await t.toggle('Winter holidays');
  assert.ok(!t.app.site.cheer.items.some((x) => x.id === 'winter'));

  // A preview decorates the editor only.
  await t.type('Preview an occasion', 'winter');
  await open();
  assert.ok(t.preview().querySelector('.cheer--winter .cheer__note'));
  await t.click('Stop the preview');
  assert.equal(t.preview().querySelector('.cheer'), null);

  await t.type('Holiday cheer', 'on');
  await t.tab('page');
  await t.openDetails(t.box('Page settings'));
  await t.toggle('No holiday decorations on this page');
  assert.equal(t.app.page.noCheer, true);
  await t.click('Try it');
  assert.equal(t.preview().querySelector('.cheer'), null, 'this page opted out');
});

test('finer type choices work for the whole site and for one page', async () => {
  const t = await boot();
  await create(t, 'business');
  await t.tab('design');
  const set = [['Small line above headings', 'caps'], ['Headline size', 'calm'], ['Soft light behind sections', 'none'], ['Section heading colour', 'accent']];
  for (const [label, value] of set) await t.type(label, value);
  const keys = ['eyebrow', 'type', 'light', 'titles'];
  assert.deepEqual(keys.map((k) => t.app.site.design[k]), ['caps', 'calm', 'none', 'accent']);
  assert.ok(t.preview().body.className.includes('type-calm'));

  await t.tab('page');
  await t.openDetails(t.box('This page’s own style'));
  await t.click('Give this page its own style');
  await t.click(t.dialog().querySelector('[data-style]'));
  for (const [label, value] of [...set, ['Lettering', 'native']]) await t.type(label, value);
  assert.deepEqual([...keys, 'fonts'].map((k) => t.app.page.look[k]), ['caps', 'calm', 'none', 'accent', 'native']);
});

test('a section can be coloured by hand, and buttons can be soft and compact', async () => {
  const t = await boot();
  await create(t, 'business');
  const section = () => t.app.page.sections[0];
  t.app.select(section().id);
  await t.idle();
  await t.openDetails(t.box('Design this section'));
  await t.type('Background colour: code', '#1B1B78');
  assert.equal(section().bgColor, '#1b1b78');
  assert.ok(t.preview().querySelector('.tone-c1b1b78'));
  assert.equal(t.control('Background colour: picker').value, '#1b1b78');
  const picker = t.control('Background colour: picker');
  picker.value = '#2c4a7a';
  picker.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.idle();
  assert.equal(section().bgColor, '#2c4a7a');
  assert.equal(t.control('Background colour: code').value, '#2c4a7a');
  await t.type('Background colour: code', '#12');
  assert.equal(section().bgColor, '#2c4a7a', 'half a code is left alone');
  await t.type('Background colour: code', '');
  assert.equal(section().bgColor, '');

  t.app.select('');
  await t.tab('design');
  await t.type('Buttons', 'soft');
  await t.type('Button size', 'compact');
  await t.type('Social icons', 'round');
  assert.equal(t.app.site.design.social, 'round');
  assert.deepEqual([t.app.site.design.buttons, t.app.site.design.buttonSize], ['soft', 'compact']);
  assert.ok(t.preview().body.className.includes('buttons-soft') && t.preview().body.className.includes('bsize-compact'));
});

test('languages: add one, write its texts, see progress, and take it away again', async () => {
  const t = await boot();
  await create(t, 'business');
  await t.tab('settings');
  await t.openDetails(t.box('Languages'));
  assert.deepEqual(t.app.site.languages, []);
  await t.type('Add a language', '');
  assert.deepEqual(t.app.site.languages, [], 'the empty choice adds nothing');
  await t.type('Add a language', 'es');
  assert.deepEqual(t.app.site.languages, ['es']);
  // Adding one opens its texts.
  assert.match(t.panel().textContent, /Español/);
  const first = t.$$('.translator__row textarea')[0];
  first.value = 'Hola';
  first.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.idle();
  assert.equal(Object.values(t.app.site.translations.es)[0], 'Hola');
  await t.click('Done');
  await t.openDetails(t.box('Languages'));
  assert.match(t.panel().textContent, /Translated: 1 \//);
  // Back into the same texts, then drop the language.
  await t.click('Translate');
  assert.ok(t.$$('.translator__row').length > 5);
  await t.click('Done');
  await t.openDetails(t.box('Languages'));
  await t.click('Remove');
  await t.answer('no');
  assert.deepEqual(t.app.site.languages, ['es']);
  await t.click('Remove');
  await t.answer('yes');
  assert.deepEqual([t.app.site.languages, t.app.site.translations], [[], {}]);
});

test('a family without a sentence of its own is described by the parts it is built from', () => {
  // Which cards the style library shows first depends on a shuffle, so this is checked directly.
  assert.deepEqual(describe('alcove'), ['A small picture and a letter', ' · ', 'Circles', ' · ', 'Between two lines']);
  assert.deepEqual(describe('broadsheet'), [FAMILIES.broadsheet.note]);
});

test('languages: drafts from the browser’s translator are marked until they are read', async () => {
  const t = await boot();
  await create(t, 'business');
  const calls = [];
  t.app.env.machineTranslate = async ({ from, to, texts, progress }) => {
    calls.push({ from, to, count: texts.length });
    texts.forEach((_, i) => progress(i + 1));
    return texts.map((x) => `«${x}»`);
  };
  t.app.update((d) => {
    d.pages[0].sections[0].text = 'Plain words\n- a list\nSee [this](https://example.net)';
    d.languages = ['pt-BR'];
    d.translations = { 'pt-BR': { [`page.${d.pages[0].id}.title`]: 'Início' } };
    d.drafts = { 'pt-BR': [] };
  }, { rerender: true });
  const heroId = t.app.site.pages[0].sections[0].id;
  t.app.translating = 'pt-BR';
  await t.tab('settings');
  await t.click('Draft the empty ones');
  await t.idle();
  assert.deepEqual([calls[0].from, calls[0].to], ['en', 'pt'], 'the browser knows Brazilian Portuguese as pt');
  const mine = t.app.site.translations['pt-BR'];
  assert.equal(mine[`page.${t.app.site.pages[0].id}.title`], 'Início', 'what is written is left alone');
  assert.match(mine[`${heroId}.heading`], /^«.*»$/);
  assert.ok(!(`${heroId}.text` in mine), 'text with a link is left for a person');
  assert.ok(t.app.site.drafts['pt-BR'].includes(`${heroId}.heading`));
  assert.ok(!t.app.site.drafts['pt-BR'].includes(`page.${t.app.site.pages[0].id}.title`));
  assert.match(t.toasts(), /Drafted \d+ texts\./);
  assert.match(t.toasts(), /1 texts were left for you because they contain links\./);
  assert.ok(t.$$('.translator__draft').length >= 3);
  // Writing over a draft marks it read; the badge goes at once.
  const row = t.$$('.translator__row').find((r) => r.textContent.includes('Welcome banner: Heading'));
  const box = row.querySelector('textarea');
  box.value = 'Mi propio texto';
  box.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.idle();
  assert.equal(row.querySelector('.translator__draft'), null);
  assert.ok(!t.app.site.drafts['pt-BR'].includes(`${heroId}.heading`));
  // Everything else at once.
  await t.click('Mark all as reviewed');
  assert.deepEqual(t.app.site.drafts['pt-BR'], []);
  assert.equal(t.$$('.translator__draft').length, 0);
  // Undo takes a whole batch of drafts away.
  t.app.update((d) => {
    d.translations['pt-BR'] = {};
  }, { rerender: true });
  await t.click('Draft the empty ones');
  await t.idle();
  const batch = t.$$('.toast').filter((x) => /Drafted/.test(x.textContent)).at(-1);
  await t.click('Undo', batch);
  assert.deepEqual(t.app.site.translations['pt-BR'], {});
  assert.equal(t.$$('.translator__draft').length, 0);
});

test('languages: drafting says so when the browser cannot, when it fails, and when nothing is left', async () => {
  const t = await boot();
  await create(t, 'links');
  t.app.update((d) => {
    d.languages = ['es'];
    d.translations = { es: {} };
    d.drafts = { es: [] };
  }, { rerender: true });
  t.app.translating = 'es';
  await t.tab('settings');
  t.app.env.machineTranslate = async () => { throw new Error('unsupported'); };
  await t.click('Draft the empty ones');
  await t.idle();
  assert.match(t.toasts(), /This browser cannot draft translations on this device/);
  t.app.env.machineTranslate = async () => { throw new Error('The language pack could not be downloaded.'); };
  await t.click('Draft the empty ones');
  await t.idle();
  assert.match(t.toasts(), /language pack could not be downloaded/);
  // Every text written already: nothing to do, and nothing is asked of the translator.
  const { translatableStrings } = await import('../../engine/translate.js');
  t.app.update((d) => {
    d.translations.es = Object.fromEntries(translatableStrings(d).map((x) => [x.key, 'x']));
  }, { rerender: true });
  let asked = false;
  t.app.env.machineTranslate = async () => { asked = true; return []; };
  await t.click('Draft the empty ones');
  await t.idle();
  assert.match(t.toasts(), /Nothing left to draft\./);
  assert.equal(asked, false);
});

test('the browser’s own translator is used when it has one, and never otherwise', async () => {
  const { machineTranslator } = await import('../../studio/js/env.js');
  const made = [];
  const window = { Translator: {
    availability: async (o) => (o.targetLanguage === 'xx' ? 'unavailable' : 'available'),
    create: async (o) => {
      made.push(o);
      return { translate: async (x) => `${o.targetLanguage}:${x}`, destroy() { made.push('destroyed'); } };
    },
  } };
  const seen = [];
  assert.deepEqual(await machineTranslator(window)({ from: 'en', to: 'es', texts: ['a', 'b'], progress: (n) => seen.push(n) }), ['es:a', 'es:b']);
  assert.deepEqual([seen, made.at(-1)], [[1, 2], 'destroyed']);
  assert.deepEqual(await machineTranslator(window)({ from: 'en', to: 'es', texts: [] }), []);
  await assert.rejects(machineTranslator(window)({ from: 'en', to: 'xx', texts: ['a'] }), /unsupported/);
  await assert.rejects(machineTranslator({})({ from: 'en', to: 'es', texts: ['a'] }), /unsupported/);
  // A translator without a way to be closed still works.
  const plain = { Translator: { availability: async () => 'downloadable', create: async () => ({ translate: async (x) => x }) } };
  assert.deepEqual(await machineTranslator(plain)({ from: 'en', to: 'fr', texts: ['z'] }), ['z']);
});

test('languages: choose what happens when a visitor’s device uses another language', async () => {
  const t = await boot();
  await create(t, 'business');
  await t.tab('settings');
  await t.openDetails(t.box('Languages'));
  assert.equal(t.panel().textContent.includes('When a visitor’s device'), false, 'nothing to choose until a second language exists');
  await t.type('Add a language', 'es');
  await t.click('Done');
  await t.openDetails(t.box('Languages'));
  assert.equal(t.app.site.languageAuto, 'ask');
  await t.type('When a visitor’s device uses another language', 'switch');
  assert.equal(t.app.site.languageAuto, 'switch');
  await t.type('When a visitor’s device uses another language', 'off');
  assert.equal(t.app.site.languageAuto, 'off');
});

const dnsAnswer = (data) => new Response(JSON.stringify({ Answer: data.map((d) => ({ data: d })) }));

test('put my website online: hosting, own domain, records check, secure address', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Rosa') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  const online = () => t.$('.online');
  await until(() => t.findButton('Turn on free hosting', online()), 'hosting button');
  await t.click('Turn on free hosting', online());
  await until(() => /Hosting is on/.test(online().textContent), 'hosting on');
  assert.deepEqual(server.dispatched, ['main']);
  assert.match(online().textContent, /Free address/);

  // A bad domain is explained; a good one is saved to GitHub.
  await t.type('Your domain', 'nope', online());
  await t.click('Use this domain', online());
  assert.match(online().textContent, /like rosasbakery\.com/);
  await t.type('Your domain', 'https://Rosasbakery.com/', online());
  await t.click('Use this domain', online());
  await until(() => /Domain:/.test(online().textContent), 'domain saved');
  assert.equal(server.pages.cname, 'rosasbakery.com');
  assert.equal(t.$$('tbody tr', online()).length, 9);

  const original = t.env.fetch;
  const dns = { A: [], CNAME: [], NS: ['ns17.domaincontrol.com.'], fail: false };
  t.env.fetch = async (url, init) => {
    if (new URL(String(url), 'https://example.invalid').hostname !== 'cloudflare-dns.com') return original(url, init);
    if (dns.fail) throw new TypeError('offline');
    return dnsAnswer(dns[new URL(url).searchParams.get('type')]);
  };
  const check = async (expected) => {
    await t.click('Check my records', online());
    await until(() => expected.test(online().textContent), String(expected));
  };
  await t.tab('publish');
  await until(() => /Open GoDaddy/.test(online().textContent), 'provider found');
  assert.equal(t.$$('.steps li', online()).length, 4);
  dns.fail = true;
  await check(/Could not look/);
  dns.fail = false;
  await check(/cannot be seen yet/);
  dns.A = ['104.21.1.1'];
  await check(/orange cloud/);
  dns.A = ['9.9.9.9'];
  await check(/still points somewhere else/);
  dns.A = ['185.199.108.153'];
  dns.CNAME = ['rosa.github.io.'];
  await check(/making the security certificate/);
  server.pages.https_certificate = { state: 'approved' };
  await check(/uses the secure address/);
  assert.equal(server.pages.https_enforced, true);
  await t.tab('publish');
  await until(() => /secure address on/.test(online().textContent), 'secure');
  await t.click('Check my records', online());
  await until(() => /Your domain is live/.test(online().textContent), 'live');

  await t.click('Use the free address instead', online());
  await until(() => !server.pages.cname, 'back to free address');
  assert.match(online().textContent, /Your own domain/);
});

test('put my website online: errors from GitHub are shown, an old setup is switched over', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Rosa') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  const online = () => t.$('.online');
  await until(() => t.findButton('Turn on free hosting', online()), 'hosting button');
  server.pages = { html_url: 'https://rosa.github.io/site/', build_type: 'legacy' };
  server.failures.set('POST /actions/workflows', { status: 403, message: 'no' });
  await t.click('Turn on free hosting', online());
  await until(() => /Hosting is on/.test(online().textContent), 'hosting on');
  assert.equal(server.pages.build_type, 'workflow');
  server.failures.set('PUT /pages', { status: 403, message: 'Resource not accessible' });
  await t.type('Your domain', 'rosasbakery.com', online());
  await t.click('Use this domain', online());
  await until(() => /not allowed to do that/.test(online().textContent), 'permission message');
  server.failures.set('GET /pages', { status: 401, message: 'Bad credentials' });
  await t.tab('publish');
  await until(() => /did not accept/.test(online().textContent), 'auth message');
});

test('the Publish tab leads newcomers to the Lightpost Helper, for their own computer', async () => {
  const { detectSystem, HELPER_FILES } = await import('../../studio/js/panels/helper.js');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }), 'windows');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel' }), 'mac');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64' }), 'linux');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17)', platform: 'iPhone' }), 'phone');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (Linux; Android 14)', platform: 'Linux armv8l' }), 'phone');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }), 'phone', 'an iPad that asks for the desktop site');
  assert.equal(detectSystem({ userAgent: 'something else' }), '');
  assert.equal(detectSystem(undefined), '');
  assert.deepEqual(HELPER_FILES.map((f) => f[0]), ['windows', 'mac', 'mac-intel', 'linux']);

  const on = async (userAgent, platform) => {
    const t = await boot();
    Object.defineProperty(t.window.navigator, 'userAgent', { value: userAgent, configurable: true });
    Object.defineProperty(t.window.navigator, 'platform', { value: platform, configurable: true });
    await create(t);
    await t.tab('publish');
    return t;
  };
  const card = (t) => t.$('.helper-card');
  const hrefs = (t) => [...card(t).querySelectorAll('a')].map((a) => a.getAttribute('href'));

  const windows = await on('Mozilla/5.0 (Windows NT 10.0)', 'Win32');
  assert.match(card(windows).textContent, /The easy way: Lightpost Helper/);
  assert.equal(card(windows).querySelector('a.primary').getAttribute('href'), 'https://apps.microsoft.com/detail/9PMPBWLH4X17');
  assert.equal(card(windows).querySelector('a.primary').textContent, 'Get it from the Microsoft Store');
  assert.ok(!/Run anyway|More info/.test(card(windows).textContent), 'the Store build needs no warning hint');
  assert.ok(!hrefs(windows).some((href) => /\.exe$/.test(href)), 'no unsigned program is offered here');
  assert.equal(hrefs(windows).length, 5, 'its own download, three more systems, and how it works');
  assert.ok(windows.panel().textContent.indexOf('The easy way') < windows.panel().textContent.indexOf('Or set it up yourself'), 'the easy way comes first');

  const mac = await on('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 'MacIntel');
  assert.match(card(mac).querySelector('a.primary').getAttribute('href'), /mac-apple-silicon\.dmg$/);
  assert.ok(!/Run anyway/.test(card(mac).textContent));
  assert.ok(hrefs(mac).some((h) => { const u = new URL(h, 'https://x.example/'); return u.host === 'apps.microsoft.com' && u.pathname === '/detail/9PMPBWLH4X17'; }), 'a Mac owner choosing Windows for someone else gets the Store too');
  assert.ok(!/Microsoft Store/.test(card(mac).querySelector('a.primary').textContent));

  const unknown = await on('something else', '');
  assert.equal(card(unknown).querySelector('a.primary'), null);
  assert.match(card(unknown).textContent, /Download for:/);

  const phone = await on('Mozilla/5.0 (iPhone; CPU iPhone OS 17)', 'iPhone');
  assert.match(card(phone).textContent, /runs on a computer/);
  assert.equal(card(phone).querySelector('a.linkbutton'), null);
});

test('the Helper is offered again where the owner is about to choose a domain', async () => {
  const server = fakeGitHub({ site: createStarter('business', 'Rosa') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  const online = () => t.$('.online');
  await until(() => t.findButton('Turn on free hosting', online()), 'hosting button');
  assert.equal(t.$('.helper-card'), null, 'connected owners do not get the big card');
  await t.click('Turn on free hosting', online());
  await until(() => /Free address/.test(online().textContent), 'hosting on');
  const nudge = online().querySelector('.helper-card--compact');
  assert.match(nudge.textContent, /Want it easier\?[\s\S]*buys your domain and sets up all the technical settings/);
  assert.ok(nudge.querySelector('a[href$="05-your-own-domain.md"]'));
});

/* ---------- what will change, history and whole-site backup ---------- */

const plain = (name) => createStarter('business', name, { photos: '' });

test('publishing shows what will change first, and Show me opens the section', async () => {
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  await t.click('Publish my website');
  await until(() => t.dialog()?.querySelector('.changes'), 'changes');
  const show = t.findButton('Show me', t.dialog());
  assert.ok(show);
  await t.click(show);
  assert.ok(!t.dialog());

  // Cancelling publishes nothing.
  await t.tab('publish');
  await t.click('Publish my website');
  await until(() => t.dialog()?.querySelector('.changes'), 'changes');
  await t.click(t.dialog().querySelector('[data-choice="cancel"]'));
  assert.equal(JSON.parse(server.read('content/site.json')).meta.name, 'Old');
  assert.equal(t.app.deploy, null);

  // Publish it, then there is nothing left to say.
  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://x' }]];
  await publishNow(t);
  await until(() => t.app.deploy?.state === 'live', 'live');
  await t.tab('publish');
  await t.click('Publish my website');
  await until(() => /Nothing is different/.test(t.dialog()?.textContent ?? ''), 'no changes');
  await t.click(t.dialog().querySelector('[data-choice="cancel"]'));

  // Not being able to compare does not stop publishing.
  server.failures.set('GET /git/ref', { status: 500, message: 'offline-ish' });
  await t.click('Publish my website');
  await until(() => /could not compare/.test(t.dialog()?.textContent ?? ''), 'could not compare');
  assert.match(t.dialog().textContent, /GitHub said: offline-ish/);
  assert.ok(t.dialog().querySelector('[data-choice="publish"]'));
  await t.click('Close', t.dialog());
  server.failures.clear();

  // Busy or with items to fix, the button does not open anything.
  t.app.busy = true;
  await t.app.reviewPublish();
  t.app.busy = false;
  assert.ok(!t.dialog());
  t.app.update((d) => {
    d.pages[0].sections.push({ ...d.pages[0].sections[0], id: 's_bad', buttons: [{ label: 'x', href: 'nonsense', style: 'primary' }] });
  });
  await t.app.reviewPublish();
  assert.ok(!t.dialog());
});

test('history lists published versions and drafts, previews them and restores with a way back', async () => {
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  // Not connected: drafts only.
  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  assert.match(t.dialog().textContent, /Connect to GitHub[\s\S]*No drafts yet[\s\S]*Nothing yet/);
  await t.click('Close', t.dialog());

  await connectInEditor(t);
  await t.tab('brand');
  await t.type('Name of your site or business', 'Middle');
  await t.app.saveDraft('Idea');
  await t.tab('publish');
  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://x' }]];
  await publishNow(t);
  await until(() => t.app.deploy?.state === 'live', 'live');
  await t.tab('brand');
  await t.type('Name of your site or business', 'Newest');

  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  await until(() => t.$$('.history .revision small:last-child', t.dialog()).every((small) => small.textContent), 'lines');
  const text = t.dialog().textContent;
  assert.match(text, /Idea/);
  assert.match(text, /If opened:/);
  assert.match(text, /The earliest version listed/);

  // Preview toggles a read-only outline.
  const preview = t.findButton(/^Preview Idea/, t.dialog());
  await t.click(preview);
  assert.ok(t.$('.outline', t.dialog()));
  await t.click(preview);
  assert.ok(t.$('.preview[hidden]', t.dialog()));
  const first = t.$$('.history .versions li', t.dialog()).find((li) => /first/.test(li.textContent));
  await t.click(t.findButton(/^Preview \d/, first));
  assert.ok(first.querySelector('.outline'));

  // Compare lists what restoring would change, with the same Show me buttons.
  const compareFirst = t.findButton(/^Compare \d.* with my site/, first);
  await t.click(compareFirst);
  await until(() => first.querySelector('.compare .changes'), 'comparison');
  assert.match(first.querySelector('.compare').textContent, /Restoring this version would change/);
  await t.click(compareFirst);
  assert.ok(first.querySelector('.compare[hidden]'));
  // A draft equal to the site has nothing to compare.
  await t.click(t.findButton(/^Compare Idea/, t.dialog()));
  await until(() => t.dialog().querySelector('.compare:not([hidden])'), 'draft comparison');

  // Any two entries can be compared with each other.
  const both = t.findButton('Compare the two I picked', t.dialog());
  assert.ok(both.disabled);
  const boxes = t.$$('.history input[type="checkbox"]', t.dialog());
  boxes[0].click();
  boxes[1].click();
  assert.ok(!both.disabled);
  assert.ok(boxes.slice(2).every((box) => box.disabled), 'only two can be picked');
  await t.click(both);
  await until(() => /From .+ to /.test(t.$('.compare-two', t.dialog()).textContent), 'two compared');
  boxes[1].click();
  assert.ok(both.disabled && t.$('.compare-two[hidden]', t.dialog()));
  boxes[1].click();
  boxes[0].click();
  boxes[1].click();
  // A draft can be compared with a published version too.
  boxes[0].click();
  boxes.at(-1).click();
  await t.click(both);
  await until(() => /From .+ to Idea/.test(t.$('.compare-two', t.dialog()).textContent), 'draft compared');
  boxes[0].click();
  boxes.at(-1).click();

  // Restore asks first; declining changes nothing.
  await t.click(t.findButton(/^Restore \d/, first));
  await t.answer('no');
  assert.equal(t.app.site.meta.name, 'Newest');
  await t.click(t.findButton(/^Restore \d/, first));
  await t.answer('yes');
  await until(() => t.app.site.meta.name === 'Old', 'restored');
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.site.meta.name, 'Newest');

  // A saved draft comes back the same way.
  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  await t.click(t.findButton(/^Restore Idea/, t.dialog()));
  await t.answer('yes');
  await until(() => t.app.site.meta.name === 'Middle', 'draft restored');

  // Versions that cannot be read, and history that cannot be fetched.
  await t.tab('publish');
  server.failures.set('GET /git/blobs', { status: 500, message: 'broken' });
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  await until(() => /Could not read this version/.test(t.dialog().textContent), 'unreadable');
  await t.click(t.findButton(/^Preview \d/, t.dialog()));
  assert.match(t.dialog().textContent, /GitHub said: broken/);
  const unreadable = t.$$('.history .pick input', t.dialog());
  unreadable[0].click();
  unreadable[1].click();
  await t.click(t.findButton('Compare the two I picked', t.dialog()));
  await until(() => t.$('.compare-two .problem', t.dialog()), 'two unreadable');
  await t.click(t.findButton(/^Compare \d/, t.dialog()));
  await until(() => t.dialog().querySelector('.compare .problem'), 'comparison problem');
  await t.click('Close', t.dialog());
  server.failures.clear();
  server.failures.set('GET /commits', { status: 500, message: 'no history' });
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  assert.match(t.dialog().textContent, /no history/);
  await t.click('Close', t.dialog());
  server.failures.clear();
  // Closing the dialog while versions are still being read stops the work.
  await t.click('See earlier versions and drafts');
  await t.click('Close', t.dialog());
  await t.app.historyReady;
});

test('a whole-site backup carries drafts and the version list, and restoring checks first', async () => {
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  await t.app.saveDraft('Holiday');
  await t.tab('publish');
  await t.click('Back up my whole site');
  await until(() => t.downloads.length, 'backup');
  assert.match(t.toasts(), /Backup saved, with 1 draft/);
  const files = await readZip(t.downloads[0].data);
  assert.ok([...files.keys()].some((k) => /^drafts\/.+\.json$/.test(k)));
  assert.match(new TextDecoder().decode(files.get('lightpost-backup.json')), /"revisions": \[\n\s+\{/);
  // Even if GitHub's list cannot be fetched, the backup is made.
  server.failures.set('GET /commits', { status: 500, message: 'x' });
  await t.app.downloadBackup();
  assert.equal(t.downloads.length, 2);
  server.failures.clear();

  // Restoring on another browser: confirmation, drafts and the version list arrive.
  const other = await boot({});
  await create(other, 'blank', 'Other');
  await other.tab('publish');
  other.queue.push([new File([t.downloads[0].data], 'b.zip')]);
  await other.click('Restore from a backup');
  await other.answer('no');
  assert.equal(other.app.site.meta.name, 'Other');
  other.queue.push([new File([t.downloads[0].data], 'b.zip')]);
  await other.click('Restore from a backup');
  await other.answer('yes');
  await until(() => other.app.site.meta.name === t.app.site.meta.name, 'restored');
  await other.click('Undo', other.$$('.toast').at(-1));
  assert.equal(other.app.site.meta.name, 'Other');
  assert.equal((await other.app.project.drafts()).length, 1);
  assert.equal((await other.app.project.backupRevisions()).length > 0, true);
  await other.tab('publish');
  await other.click('See earlier versions and drafts');
  await other.app.historyReady;
  assert.match(other.dialog().textContent, /Holiday[\s\S]*From your last backup[\s\S]*first/);
  await other.click('Close', other.dialog());

  // The same drafts again are not duplicated; a different one with the same id is kept apart.
  const [draft] = await other.app.project.drafts();
  await other.app.project.applyBackup({ media: new Map(), drafts: [draft], revisions: [], site: other.app.site });
  assert.equal((await other.app.project.drafts()).length, 1);
  await other.app.project.applyBackup({ media: new Map(), drafts: [{ ...draft, site: { ...draft.site, meta: { name: 'Different' } } }], revisions: [], site: other.app.site });
  const all = await other.app.project.drafts();
  assert.equal(all.length, 2);
  assert.ok(all.some((d) => /\(restored\)/.test(d.name)));

  // A secret is refused when making a backup, and when opening one.
  t.app.update((d) => {
    d.footer.text = ['sk_', 'live_', 'a'.repeat(20)].join('');
  });
  const count = t.downloads.length;
  await t.app.downloadBackup();
  assert.equal(t.downloads.length, count);
  const evil = createZip(new Map([['content/site.json', JSON.stringify({ footer: { text: ['sk_', 'live_', 'b'.repeat(20)].join('') } })]]));
  other.queue.push([new File([evil], 'e.zip')]);
  await other.click('Restore from a backup');
  await until(() => /secret/.test(other.toasts()), 'refused');
  assert.equal(other.app.site.meta.name, 'Other');
});

test('backups show when the last one was made and can remind you', async () => {
  const t = await boot({});
  await create(t);
  await t.tab('publish');
  await until(() => /No backup made on this device yet/.test(t.$('.help[role="status"]')?.textContent ?? ''), 'none yet');
  await until(() => t.$('select option[value="30"]'), 'schedule');
  const every = t.$('select option[value="30"]').parentNode;
  every.value = '30';
  every.dispatchEvent(new every.ownerDocument.defaultView.Event('change'));
  await until(async () => (await t.app.project.backupSchedule()).every === 30, 'reminder saved');
  await t.app.project.setBackupEvery(7);
  await t.app.remindBackup();
  assert.match(t.toasts(), /not made a backup yet/);
  await t.app.downloadBackup();
  await t.tab('publish');
  await until(() => /Last backup: /.test(document.body.textContent), 'last backup');
  await t.app.project.setBackupEvery(7);
  // Recently backed up: no nudge. Long ago: a nudge that backs up.
  const before = t.downloads.length;
  await t.app.remindBackup();
  assert.ok(!/since your last backup/.test(t.toasts()));
  await t.app.project.setBackupEvery(0);
  await t.app.remindBackup();
  await t.app.project.setBackupEvery(30);
  const db = t.app.project.backupSchedule;
  assert.equal((await db()).every, 30);
  const real = Date.now;
  Date.now = () => real() + 40 * 86400000;
  try {
    await t.app.remindBackup();
  } finally {
    Date.now = real;
  }
  assert.match(t.toasts(), /more than 30 days since your last backup/);
  await t.click('Back up now');
  await until(() => t.downloads.length > before, 'downloaded');
});

test('one page can be brought back from an earlier version without touching the rest', async () => {
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  const pages = t.app.site.pages.length;
  server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://x' }]];
  await publishNow(t);
  await until(() => t.app.deploy?.state === 'live', 'live');
  const [first, second] = t.app.site.pages;
  t.app.update((d) => {
    d.pages.shift();
    d.meta.name = 'Changed since';
  });
  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  const row = t.$$('.history .versions li', t.dialog())[0];
  const open = t.findButton(/^Restore one page from/, row);
  await t.click(open);
  await until(() => row.querySelector('.pages li'), 'pages listed');
  assert.match(row.querySelector('.pages').textContent, /not on your site now/);
  await t.click(t.findButton(`Restore the page ${first.title}`, row));
  await t.answer('no');
  assert.equal(t.app.site.pages.length, pages - 1);
  await t.click(t.findButton(`Restore the page ${first.title}`, row));
  await t.answer('yes');
  await until(() => t.app.site.pages.length === pages, 'page back');
  assert.equal(t.app.site.meta.name, 'Changed since');
  assert.match(t.toasts(), /added back/);
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.site.pages.length, pages - 1);

  // A page that is still there is put back where it stands.
  t.app.update((d) => {
    d.pages[0].title = 'Scribbled';
  });
  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  const again = t.$$('.history .versions li', t.dialog())[0];
  await t.click(t.findButton(/^Restore one page from/, again));
  await until(() => again.querySelector('.pages li'), 'pages listed again');
  await t.click(t.findButton(`Restore the page ${second.title}`, again));
  await t.answer('yes');
  await until(() => /put back the way/.test(t.toasts()), 'replaced');
  // A version that cannot be read says so, and the list can be closed again.
  await t.tab('publish');
  server.failures.set('GET /git/blobs', { status: 500, message: 'broken' });
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  const broken = t.$$('.history .versions li', t.dialog())[0];
  const toggle = t.findButton(/^Restore one page from/, broken);
  await t.click(toggle);
  await until(() => broken.querySelector('.pages .problem'), 'page list problem');
  await t.click(toggle);
  assert.ok(broken.querySelector('.pages[hidden]'));
  server.failures.clear();
  await t.app.restorePage({ pages: [] }, 'missing');
});

test('restoring a page fetches its pictures from the old version, and says when one is gone', async () => {
  const old = plain('Old');
  const entry = (path) => ({ kind: 'image', name: path, alt: 'x', files: [{ path, width: 10, height: 10, type: 'image/webp' }] });
  old.media = { pic: entry('media/pic.webp'), gone: entry('media/gone.webp') };
  old.pages[0].sections[0].image = 'pic';
  old.pages[0].sections[0].bgImage = 'gone';
  const server = fakeGitHub({ site: old, files: { 'content/media/pic.webp': 'bytes' } });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  await t.tab('publish');
  await t.click('See earlier versions and drafts');
  await t.app.historyReady;
  const row = t.$$('.history .versions li', t.dialog())[0];
  await t.click(t.findButton(/^Restore one page from/, row));
  await until(() => row.querySelector('.pages li'), 'pages listed');
  await t.click(t.findButton(`Restore the page ${old.pages[0].title}`, row));
  await t.answer('yes');
  await until(() => /could not be found/.test(t.toasts()), 'missing picture');
  assert.match(t.toasts(), /1 picture\(s\) from that page could not be found/);
  assert.ok(t.app.site.media.pic);
  assert.deepEqual(await t.app.project.bringPictures(['media/pic.webp'], server.head), []);
  assert.deepEqual(await t.app.project.bringPictures(['media/gone.webp'], server.head), ['media/gone.webp']);
  server.failures.set('GET /git/commits', { status: 500, message: 'down' });
  assert.deepEqual(await t.app.project.bringPictures(['media/other.webp'], 'nope'), ['media/other.webp']);
});

test('the publish review lists things worth fixing before going live, and Show me goes to them', async () => {
  const server = fakeGitHub({ site: plain('Old') });
  const t = await boot({ server });
  await create(t);
  await connectInEditor(t);
  t.app.update((d) => {
    d.pages.push({ ...structuredClone(d.pages[0]), id: 'p_blank', title: 'Blank', slug: 'blank', sections: [] });
  });
  await t.click('Publish my website');
  await until(() => t.dialog()?.querySelector('.changes'), 'changes');
  const golive = t.dialog().querySelector('.golive');
  assert.ok(golive);
  assert.match(golive.textContent, /Before you go live[\s\S]*The page “Blank” is empty/);
  const item = [...golive.querySelectorAll('li')].find((li) => /“Blank” is empty/.test(li.textContent));
  await t.click(t.findButton('Show me', item));
  assert.ok(!t.dialog());
  assert.equal(t.app.pageId, 'p_blank');

  // Once it is fixed it is no longer listed.
  t.app.update((d) => {
    d.pages.pop();
  });
  await t.tab('publish');
  await t.click('Publish my website');
  await until(() => t.dialog()?.querySelector('.changes'), 'changes again');
  assert.ok(!/“Blank” is empty/.test(t.dialog().textContent));
});

test('Check a backup file shows what is inside and changes nothing', async () => {
  const t = await boot();
  await create(t);
  const before = JSON.stringify(t.app.site);
  const other = createStarter('blank', 'Other');
  other.media.pic = { kind: 'image', name: 'pic', alt: 'x', files: [{ path: 'media/pic.webp', width: 10, height: 10, type: 'image/webp' }] };
  t.queue.push([new File([createZip(new Map([['content/site.json', JSON.stringify(other)]]))], 'other.zip')]);
  await t.tab('publish');
  await t.click('Check a backup file');
  await until(() => t.dialog(), 'backup summary');
  const text = t.dialog().textContent;
  assert.match(text, /“Other”/);
  assert.match(text, /missing 1 picture file/);
  assert.match(text, /no list of contents/);
  assert.match(text, /Compared with your site now/);
  assert.ok(t.dialog().querySelector('.changes'));
  await t.click('Close', t.dialog());
  assert.ok(!t.dialog());
  assert.equal(JSON.stringify(t.app.site), before);

  // A good backup of this very site matches it; a bad file is explained.
  await t.app.downloadBackup();
  const mine = t.downloads.at(-1).data;
  t.queue.push([new File([mine], 'mine.zip')]);
  await t.click('Check a backup file');
  await until(() => t.dialog(), 'second summary');
  assert.match(t.dialog().textContent, /complete and safe to restore/);
  assert.match(t.dialog().textContent, /matches your site now/);
  await t.click('Close', t.dialog());
  t.queue.push([file('bad.zip', 'application/zip', 'nope')]);
  await t.click('Check a backup file');
  await until(() => t.toasts().includes('not a ZIP'), 'toast');
  t.queue.push([]);
  await t.click('Check a backup file');
  await t.idle();
  assert.ok(!t.dialog());
});

test('the "Request an account" link from the Hosted site (#hosted) opens the account box: first on the start screen, in Publish for an open site', async () => {
  const fresh = await boot({ start: false });
  fresh.window.location.hash = '#hosted';
  await fresh.app.start();
  await fresh.idle();
  assert.ok(fresh.$('.welcome .hosted'), 'account box on the start screen');
  assert.ok(fresh.$('.welcome .hosted h3').textContent.includes('Lightpost Hosted'));
  const plain = await boot();
  assert.equal(plain.$('.welcome .hosted'), null, 'no account box without the link');

  const db = memoryDb();
  const first = await boot({ db });
  await first.app.createFrom('blank', 'Rosa');
  await first.idle();
  const again = await boot({ db, start: false });
  again.window.location.hash = '#hosted';
  let scrolled = 0;
  again.window.Element.prototype.scrollIntoView = function scroll() { scrolled += this.classList.contains('hosted') ? 1 : 0; };
  await again.app.start();
  await again.idle();
  assert.equal(again.app.tab, 'publish');
  assert.ok(again.$('.panel .hosted'));
  assert.equal(scrolled, 1);
});
