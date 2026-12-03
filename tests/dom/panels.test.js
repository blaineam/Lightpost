// The newer editor screens, driven by their visible controls, and saving to a
// folder on this computer.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { createSection } from '../../engine/model.js';
import { createStarter } from '../../engine/starters.js';
import { readZip } from '../../engine/zip.js';
import { ENGINE_ROOT } from '../../scripts/build.mjs';
import { extract, isInterfaceText, literals } from '../../scripts/extract-strings.mjs';
import { buildLocales, placeholders } from '../../scripts/build-locales.mjs';
import { serve } from '../../scripts/serve.mjs';
import { createApp } from '../../studio/js/app.js';
import { setLanguage } from '../../studio/js/i18n.js';
import { cardDefaults } from '../../studio/js/panels/cards.js';
import { unlockLink } from '../../studio/js/panels/extras.js';
import { fixAllSeo } from '../../studio/js/panels/insights.js';
import { memoryDb } from '../../studio/js/storage.js';
import { fakeCodecs, fakeGitHub, file, setupDom, staticFetch, tick, until } from '../helpers.js';

const STUDIO = 'https://rosa.github.io/site/studio/';
const TOKEN = ['github', 'pat', 'TEST123'].join('_');
const PASS = 'quiet river lantern';

async function boot({ files = {}, db = memoryDb(), server, local } = {}) {
  const dom = setupDom();
  const { window } = dom;
  const { document } = window;
  const downloads = [];
  const queue = [];
  const copied = [];
  const timers = new Map();
  let next = 0;
  let clipboard = true;
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => {
    if (!clipboard) throw new Error('denied');
    copied.push(v);
  } } });
  const base = staticFetch(files, STUDIO, server?.fetch);
  const env = {
    window, db, codecs: fakeCodecs(), studioBase: STUDIO,
    fetch: local ? async (url, init) => (String(url).endsWith('__lightpost') ? local(init) : base(url, init)) : base,
    URL: { createObjectURL: () => `blob:${Math.random()}`, revokeObjectURL() {} },
    frameReady: async () => {},
    pickFiles: async () => queue.shift() ?? [],
    download: (name, data, type) => downloads.push({ name, data, type }),
    schedule: (fn, ms) => {
      const id = ++next;
      if (ms >= 1000) return id;
      timers.set(id, setImmediate(fn));
      return id;
    },
    unschedule: (id) => clearImmediate(timers.get(id)),
    delay: async () => {},
  };
  await setLanguage('en', async () => ({}));
  const app = createApp({ root: document.getElementById('app'), env });
  await app.start();
  const idle = async () => {
    for (let i = 0; i < 5; i++) await tick(1);
    await app.settled();
    await app.qrReady;
    await app.cardsReady;
    await app.auditReady;
    await app.draftsReady;
    await app.flush();
    await tick(1);
  };
  const $ = (s, w = document) => w.querySelector(s);
  const $$ = (s, w = document) => [...w.querySelectorAll(s)];
  const name = (el) => el.getAttribute('aria-label') || el.textContent.trim();
  const find = (label, w = document) => $$('button', w).find((b) => (typeof label === 'string' ? name(b) === label : label.test(name(b))));
  const click = async (target, w) => {
    const el = typeof target === 'string' || target instanceof RegExp ? find(target, w) : target;
    assert.ok(el, `button ${target}`);
    el.click();
    await idle();
    return el;
  };
  const control = (label, w = document) => {
    const found = $$('label', w).find((l) => l.textContent.trim() === label);
    if (found) return found.htmlFor ? document.getElementById(found.htmlFor) : found.querySelector('input');
    return $$('[aria-label]', w).find((el) => el.getAttribute('aria-label') === label);
  };
  const type = async (label, value, w) => {
    const el = typeof label === 'string' ? control(label, w) : label;
    assert.ok(el, `field ${label}`);
    el.value = value;
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await idle();
    return el;
  };
  const toggle = async (label, w) => {
    const el = control(label, w);
    assert.ok(el, `checkbox ${label}`);
    el.click();
    await idle();
  };
  const tab = (id) => click($(`[data-tab="${id}"]`));
  const panel = () => $('.panel');
  const toasts = () => $('.toasts')?.textContent ?? '';
  const dialog = () => $$('dialog').at(-1);
  const create = async (starter = 'blank', title = 'Rosa') => {
    const everything = $('.all-starters');
    everything.open = true;
    everything.dispatchEvent(new window.Event('toggle'));
    await type($('.all-starters input'), title);
    await click($(`[data-starter="${starter}"]`));
  };
  const add = async (kind, data = {}) => {
    const section = createSection(kind, data);
    app.update((d) => {
      d.pages.find((p) => p.id === app.page.id).sections.push(section);
    });
    app.select(section.id);
    await idle();
    return section;
  };
  return { app, env, window, document, downloads, queue, copied, db, idle, $, $$, find, click, control, type, toggle, tab, panel, toasts, dialog, create, add, preview: () => $('.stage iframe').contentDocument, denyClipboard: () => (clipboard = false) };
}

test('asking, copying and dismissing', async () => {
  const t = await boot();
  await t.create();
  const answer = t.app.ask('Name?', 'before');
  await t.idle();
  await t.type('Name?', ' after ', t.dialog());
  t.dialog().querySelector('form').dispatchEvent(new t.window.Event('submit', { cancelable: true }));
  assert.equal(await answer, 'after');
  const cancelled = t.app.ask('Name?');
  await t.idle();
  await t.click('Close', t.dialog());
  assert.equal(await cancelled, '');
  const escaped = t.app.ask('Name?');
  await t.idle();
  t.dialog().dispatchEvent(new t.window.Event('cancel'));
  assert.equal(await escaped, '');
  await t.app.copy('abc');
  assert.deepEqual(t.copied, ['abc']);
  t.denyClipboard();
  await t.app.copy('abc');
  assert.match(t.toasts(), /Could not copy/);
  t.app.dismiss('x:y');
  await t.idle();
  assert.deepEqual(await t.db.get('dismissed'), ['x:y']);
  t.db.set = async () => {
    throw new Error('full');
  };
  t.app.dismiss('x:z');
});

test('the formatting box and writing fields use the site’s language', async () => {
  const t = await boot();
  await t.create();
  t.app.update((d) => {
    d.meta.language = 'fr';
  });
  await t.add('text', { body: 'Bonjour' });
  const area = t.$('.rich__area');
  assert.deepEqual([area.getAttribute('lang'), area.getAttribute('spellcheck')], ['fr', 'true']);
  assert.equal(t.control('Heading').getAttribute('spellcheck'), 'true');
  area.innerHTML = '<p>Salut</p>';
  area.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  await t.idle();
  assert.equal(t.app.page.sections.at(-1).body, 'Salut');
  // The link button asks where to go.
  const range = t.document.createRange();
  range.selectNodeContents(area.querySelector('p'));
  t.window.getSelection().removeAllRanges();
  t.window.getSelection().addRange(range);
  t.find('Link', t.panel()).click();
  await t.idle();
  await t.type(t.dialog().querySelector('input'), 'example.com');
  t.dialog().querySelector('form').dispatchEvent(new t.window.Event('submit', { cancelable: true }));
  await t.idle();
  assert.equal(t.app.page.sections.at(-1).body, '[Salut](example.com)');
  await t.add('html', { code: '<b>x</b>' });
  assert.ok(t.$('textarea.code'));
  assert.match(t.panel().textContent, /sealed box/);
});

test('headlines are typed as they look, and saved with their highlights', async () => {
  const t = await boot();
  await t.create('business');
  const heading = t.preview().querySelector('h1[data-raw]');
  assert.ok(heading.querySelector('em.hl'));
  const fire = (type, el = heading, init = {}) => el.dispatchEvent(new t.window.FocusEvent(type, { bubbles: true, ...init }));
  fire('focusin');
  assert.ok(heading.querySelector('em.hl'), 'no stars appear');
  assert.equal(t.app.formatBar.el.hidden, false);
  heading.innerHTML = 'New <em class="hl">words </em>here';
  fire('input');
  await t.idle();
  assert.equal(t.app.page.sections[0].heading, 'New *words* here');
  fire('focusout');
  assert.equal(t.app.formatBar.el.hidden, true);
  await until(() => t.preview().querySelector('h1 em.hl')?.textContent === 'words', 'redraw');
  for (const type of ['focusin', 'focusout']) fire(type, t.preview().querySelector('main'));
});

test('locked downloads: make a seller key, lock a file, deliver it', async () => {
  const t = await boot();
  await t.create();
  await t.add('unlock');
  await t.click('Choose a file to lock');
  assert.match(t.dialog().textContent, /seller key/);
  await t.click('Use this new key', t.dialog());
  assert.match(t.dialog().textContent, /Save the key first/);
  await t.type('Already have a seller key? Paste it', 'nope', t.dialog());
  await t.click('Use my existing key', t.dialog());
  assert.match(t.dialog().textContent, /not a seller key/);
  await t.toggle('I have saved this key somewhere safe', t.dialog());
  const fresh = t.control('Your new seller key', t.dialog()).value;
  t.control('Your new seller key', t.dialog()).dispatchEvent(new t.window.Event('focus'));
  await t.click('Copy Your new seller key', t.dialog());
  assert.equal(t.copied.at(-1), fresh);
  await t.click('Use this new key', t.dialog());
  assert.equal(await t.db.get('sellerKey'), fresh);

  // Setting up continues straight into choosing the file.
  await t.click('Choose a file to lock');
  t.queue.push([file('book.pdf', 'application/pdf', 'pages')]);
  t.find('Choose a file to lock').click();
  await until(() => t.dialog(), 'title prompt');
  await t.idle();
  await t.click('Close', t.dialog());
  assert.equal(Object.keys(t.app.site.media).length, 0);
  t.queue.push([file('book.pdf', 'application/pdf', 'pages')]);
  t.find('Choose a file to lock').click();
  await until(() => t.dialog(), 'title prompt');
  await t.idle();
  t.dialog().querySelector('form').dispatchEvent(new t.window.Event('submit', { cancelable: true }));
  await until(() => t.app.page.sections.at(-1).good, 'locked');
  await t.idle();
  const id = t.app.page.sections.at(-1).good;
  assert.equal(t.app.site.media[id].name, 'book');
  assert.doesNotMatch(JSON.stringify(t.app.site), new RegExp(fresh.slice(7)), 'the seller key never enters the site');

  await t.click('Delivery links and codes');
  await until(() => /Automatic delivery/.test(t.panel().textContent), 'delivery', 10000);
  assert.match(t.panel().textContent, /Add your website address/);
  t.app.config = { siteUrl: 'https://rosa.example.net/' };
  await t.click('Delivery links and codes');
  await until(() => t.control('Unlock link (set as your payment link’s after-payment page)'), 'link', 10000);
  assert.match(t.control('Unlock link (set as your payment link’s after-payment page)').value, new RegExp(`^https://rosa\\.example\\.net/#key=${id}\\.[\\w-]{43}$`));
  await t.click('Make their code');
  assert.match(t.panel().textContent, /Type the buyer’s email/);
  await t.type('Buyer’s email', 'buyer@example.net');
  t.find('Make their code').click();
  await until(() => t.control('Code for buyer@example.net'), 'code', 30000);
  assert.match(t.control('Code for buyer@example.net').value, /^PL1\./);
  assert.equal(unlockLink(t.app, 'missing', new Uint8Array(32)), '');

  // On a new device the key is asked for again.
  await t.db.delete('sellerKey');
  await t.click('Delivery links and codes');
  const existing = fresh;
  await t.type('Already have a seller key? Paste it', existing, t.dialog());
  await t.click('Use my existing key', t.dialog());
  await until(() => /Automatic delivery/.test(t.panel().textContent), 'delivery', 10000);

  t.queue.push([{ name: 'huge.bin', size: 30 * 1024 * 1024, type: '' }]);
  t.find('Replace the file').click();
  await until(() => t.dialog(), 'prompt');
  await t.idle();
  t.dialog().querySelector('form').dispatchEvent(new t.window.Event('submit', { cancelable: true }));
  await until(() => /up to 25 MB/.test(t.toasts()), 'too big');
  await t.click('Remove', t.panel().querySelector('[data-field="good"]'));
  assert.equal(t.app.page.sections.at(-1).good, '');
});

test('private pages: lock, reload, unlock and remove the password', async () => {
  const db = memoryDb();
  const t = await boot({ db });
  await t.create();
  await t.click('+ New page');
  const box = () => t.$$('details', t.panel()).find((d) => d.querySelector('summary').textContent === 'Page settings');
  await t.type('Title for search results (optional)', 'SEO title', box());
  await t.toggle('Unlisted: only people with the address will find it');
  await t.toggle('Landing page: hide the menu so there is one clear action');
  assert.deepEqual([t.app.page.seoTitle, t.app.page.unlisted, t.app.page.focus], ['SEO title', true, true]);
  t.app.update((d) => {
    d.pages[1].sections[0].heading = 'Secret plans';
  }, { rerender: true });
  await t.idle();
  assert.match(JSON.stringify(await db.get('project')), /Secret plans/, 'readable before locking');
  await t.type('Protect with a password', 'short');
  await t.click('Lock this page');
  assert.match(t.panel().textContent, /Use at least 10/);
  await t.type('Protect with a password', PASS);
  await t.click('Lock this page');
  assert.equal(t.app.page.private, true, 'the lock was applied');
  // Undo cannot walk back past the lock and publish the page in the clear.
  t.app.undo();
  await t.idle();
  assert.equal(t.app.page.private, true);
  assert.ok(!t.panel().textContent.includes('Title for search results'), 'search wording would be stored readably');
  await t.app.flush();
  const stored = JSON.stringify(await db.get('project'));
  assert.ok(!stored.includes('Secret plans') && !stored.includes(PASS));
  assert.equal(await db.get('history'), undefined, 'no plain-text history on disk');

  const again = await boot({ db });
  await again.type('Page', again.app.site.pages[1].id);
  assert.match(again.panel().textContent, /Unlock to edit/);
  await again.type('Password for this page', 'not the password');
  again.panel().querySelector('form').dispatchEvent(new again.window.Event('submit', { cancelable: true }));
  await until(() => /not right/.test(again.panel().textContent), 'refused', 30000);
  await again.type('Password for this page', PASS);
  again.panel().querySelector('form').dispatchEvent(new again.window.Event('submit', { cancelable: true }));
  await until(() => /Secret plans/.test(again.panel().textContent), 'unlocked', 30000);
  await again.idle();
  assert.ok(!JSON.stringify(await db.get('project')).includes('Secret plans'));
  const settings = again.$$('details', again.panel()).find((d) => d.querySelector('summary').textContent === 'Page settings');
  settings.open = true;
  await again.click('Remove the password');
  assert.equal(again.app.page.private, false);
  assert.ok(JSON.stringify(await db.get('project')).includes('Secret plans'));
});

test('a private page without its password cannot be saved or downloaded', async () => {
  const t = await boot();
  await t.create();
  t.app.update((d) => {
    d.pages[0].private = true;
  });
  await t.idle();
  assert.match(t.toasts(), /no password yet/);
  await t.app.downloadWebsite();
  assert.equal(t.downloads.length, 0);
  await t.app.saveDraft('x');
  assert.deepEqual(await t.app.project.drafts(), []);
  assert.match(t.toasts(), /private/);
});

test('products: spreadsheet export and import', async () => {
  const t = await boot();
  await t.create();
  await t.add('products', { heading: '', items: [{ name: 'Mug', price: '5', image: 'keepme' }] });
  await t.click('Export spreadsheet (CSV)');
  assert.equal(t.downloads.at(-1).name, 'products.csv');
  await t.click('Import spreadsheet');
  t.queue.push([file('p.csv', 'text/csv', 'name,price\nMug,7\nCup,3\n')]);
  await t.click('Import spreadsheet');
  await until(() => t.app.page.sections.at(-1).items.length === 2, 'import');
  assert.deepEqual(t.app.page.sections.at(-1).items.map((x) => [x.name, x.price, x.image]), [['Mug', '7', 'keepme'], ['Cup', '3', '']]);
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.page.sections.at(-1).items.length, 1);
  t.queue.push([file('p.csv', 'text/csv', '')]);
  await t.click('Import spreadsheet');
  await until(() => /empty/.test(t.toasts()), 'error');
});

test('tables: import and export a spreadsheet file', async () => {
  const t = await boot();
  await t.create();
  await t.add('datatable', { heading: '', caption: 'Hours', data: 'a | b\n1 | 2' });
  await t.click('Export table (CSV)');
  assert.equal(t.downloads.at(-1).name, 'hours.csv');
  await t.click('Import a CSV file');
  t.queue.push([file('t.csv', 'text/csv', 'Day,Opens\nMon,9\n')]);
  await t.click('Import a CSV file');
  await until(() => t.app.page.sections.at(-1).data.startsWith('Day,Opens'), 'import');
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.page.sections.at(-1).data, 'a | b\n1 | 2');
  t.queue.push([file('t.csv', 'text/csv', '')]);
  await t.click('Import a CSV file');
  await until(() => /empty/.test(t.toasts()), 'error');
});

test('the résumé coach suggests, and suggestions can be hidden', async () => {
  const t = await boot();
  await t.create('resume', 'Dana');
  await t.click(t.$$('.sections__open')[0]);
  assert.match(t.panel().querySelector('.coach summary').textContent, /Résumé coach: \d+\/100 · ideas: \d+/);
  const before = t.$$('.coach__tips li').length;
  await t.click(/^Hide tip:/, t.panel());
  assert.equal(t.$$('.coach__tips li').length, before - 1);
  t.app.update((d) => {
    Object.assign(d.pages[0].sections[0], {
      name: 'Dana', headline: 'Ops', email: 'd@a.example', links: [{ label: 'x', url: 'linkedin.com/in/d' }], phone: '',
      summary: 'Operations manager with nine years running distribution teams. Cut errors by 38 percent and led a warehouse move with no missed shipments. Looking to run several sites next.',
      experience: [{ role: 'Manager', company: 'A', location: '', start: 'Mar 2021', end: 'Present', bullets: 'Led 24 people\nReduced errors by 38%\nLaunched training for 18' }],
      education: [{ degree: 'BA', school: 'S', dates: '', details: '' }], skills: [{ group: '', items: 'a,b,c,d,e' }],
    });
  }, { rerender: true });
  for (const tip of ['tailor']) t.app.dismiss(`${t.app.page.sections[0].id}:${tip}`);
  await t.idle();
  assert.match(t.panel().querySelector('.coach summary').textContent, /looking good/);
});

test('advanced code needs a typed acknowledgement', async () => {
  const t = await boot();
  await t.create();
  await t.tab('settings');
  const zone = () => t.$$('details', t.panel()).find((d) => d.querySelector('summary').textContent.startsWith('Advanced'));
  assert.match(zone().textContent, /can break your website/);
  await t.type('Type I UNDERSTAND to continue', 'sure');
  await t.click('Show the code boxes');
  assert.match(zone().textContent, /exactly/);
  await t.type('Type I UNDERSTAND to continue', 'i understand');
  await t.click('Show the code boxes');
  await t.type('Custom CSS', 'body{color:red}</style><script>x</script>');
  await t.type('Custom JavaScript', 'window.parent.__ran = true');
  await t.type('Outside web addresses your code may load (one per line)', 'cdn.example.net');
  await t.tab('settings');
  assert.match(zone().textContent, /Allowed: cdn\.example\.net/);
  const doc = t.preview();
  assert.match(doc.querySelector('style').textContent, /color:red/);
  assert.equal(doc.querySelectorAll('script').length, 0, 'custom JavaScript never runs in the editor');
  await t.click('Remove all custom code');
  assert.deepEqual(t.app.site.custom, { css: '', js: '', domains: '' });
  assert.match(zone().textContent, /Remove all custom code|Type I UNDERSTAND/);
});

test('scores show four dials and fix problems in one tap', async () => {
  const t = await boot();
  await t.create('business', 'Rosa Repairs and Sons');
  await t.tab('scores');
  await until(() => t.$$('.gauge').length === 4, 'scores', 10000);
  const fixes = t.$$('.issues button.primary', t.panel());
  assert.ok(fixes.length);
  await t.click(fixes[0]);
  await until(() => t.$$('.gauge').length === 4, 'scores again', 10000);
  assert.ok(t.app.page.seoTitle || t.app.page.description);
  await t.click(t.$$('button', t.panel()).find((b) => b.getAttribute('aria-label')?.startsWith('Show me')));
  await t.tab('scores');
  await t.click('Fill in missing titles and descriptions');
  fixAllSeo(t.app);
  await t.idle();
  assert.match(t.toasts(), /Nothing left to fill in|Filled in/);
  for (const [where, expected] of [[{ tab: 'library' }, 'library'], [{ tab: 'advanced' }, 'settings'], [{ pageId: t.app.site.pages[0].id }, 'page']]) {
    t.app.goTo(where);
    await t.idle();
    assert.equal(t.app.tab, expected);
  }
  t.app.update((d) => {
    d.pages[0].private = true;
    d.pages[0].protected = null;
  });
  t.app.project.readFont = async () => {
    throw new Error('no fonts');
  };
  await t.tab('scores');
  await until(() => /Could not score|Safety/.test(t.panel().textContent), 'handled');
});

test('the grow tab: tools, verification, search pings, campaigns and funnels', async () => {
  const t = await boot();
  await t.create();
  await t.tab('grow');
  assert.match(t.panel().textContent, /Publish first/);
  assert.match(t.panel().textContent, /needs your website address/);
  await t.type('Where will you post it?', 'insta');
  assert.match(t.panel().textContent, /Publish once|publish once/i);
  const group = (title) => t.$$('details', t.panel()).find((d) => d.querySelector('summary').textContent === title);
  await t.type('Google verification code', 'abcdefgh12345', group('Search engine verification'));
  await t.type('Button text', 'Book', group('A button that follows visitors'));
  await t.type('Service', 'goatcounter', group('Visitor counts (optional, cookie-free)'));
  assert.deepEqual([t.app.site.publish.googleVerification, t.app.site.actionBar.label, t.app.site.analytics.provider], ['abcdefgh12345', 'Book', 'goatcounter']);
  await t.toggle('Tell Bing and other IndexNow search engines when I publish');
  assert.match(t.app.site.publish.indexNowKey, /^[0-9a-f]{32}$/);
  await t.toggle('Tell Bing and other IndexNow search engines when I publish');
  assert.equal(t.app.site.publish.indexNowKey, '');
  t.app.config = { siteUrl: 'https://rosa.example.net/' };
  await t.tab('grow');
  assert.ok(t.$$('a', t.panel()).some((a) => a.href.includes('pagespeed.web.dev/analysis?url=https%3A%2F%2Frosa')));
  await t.type('Where will you post it?', 'insta');
  await t.type('What kind of post?', 'bio');
  await t.type('Campaign name', 'spring');
  assert.equal(t.control('Tagged link').value, 'https://rosa.example.net/?utm_source=insta&utm_medium=bio&utm_campaign=spring');
  await t.type('Add a funnel page', 'signup');
  assert.equal(t.app.page.sections.at(-1).type, 'signup');
  await t.tab('grow');
  await t.type('Add a funnel page', 'funnel');
  assert.equal(t.app.site.pages.length, 3);
  assert.deepEqual(t.app.site.pages.slice(1).map((p) => [p.slug, p.focus, p.unlisted, p.inNav]), [['free-download', true, false, false], ['thank-you', true, true, false]]);
  await t.tab('grow');
  await t.type('Add a funnel page', '');
  await t.click('Make a QR code');
  assert.equal(t.app.tab, 'qr');
  await t.type('Campaign tag (optional)', 'stall');
  await t.type('The code opens', t.control('The code opens').options[0].value);
  assert.match(decodeURIComponent(t.$('.qr img').alt), /utm_campaign=stall/);
});

test('drafts save, open, update and delete', async () => {
  const t = await boot();
  await t.create();
  await t.tab('publish');
  await t.type('Draft name', 'Holiday');
  await t.click('Save as draft');
  await t.click('Save as draft');
  assert.equal((await t.app.project.drafts()).length, 2);
  t.app.update((d) => {
    d.meta.name = 'Changed';
  });
  await t.tab('publish');
  await t.click('Open draft Holiday');
  assert.equal(t.app.site.meta.name, 'Rosa');
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.equal(t.app.site.meta.name, 'Changed');
  await t.tab('publish');
  await t.click('Update draft Holiday with what is on screen');
  const holiday = (await t.app.project.drafts()).find((d) => d.name === 'Holiday');
  assert.equal(holiday.site.meta.name, 'Changed');
  await t.app.openDraft('gone');
  assert.match(t.toasts(), /no longer here/);
  await t.tab('publish');
  t.find('Delete draft Holiday').click();
  await until(() => t.dialog(), 'confirm');
  await t.click(t.dialog().querySelector('[data-choice="no"]'));
  t.find('Delete draft Holiday').click();
  await until(() => t.dialog(), 'confirm');
  await t.click(t.dialog().querySelector('[data-choice="yes"]'));
  assert.equal((await t.app.project.drafts()).length, 1);
  assert.deepEqual(await t.app.project.saveDraft('  ', t.app.site).then((d) => d.name), 'Untitled draft');
  await t.tab('publish');
  await t.click('See accessibility, search and speed scores');
  assert.equal(t.app.tab, 'scores');
  await t.tab('publish');
  await t.click('Download for offline viewing (no web server needed)');
  await until(() => t.downloads.length, 'zip');
  assert.equal(t.downloads[0].name, 'changed-offline.zip');
  assert.ok(![...(await readZip(t.downloads[0].data)).keys()].some((n) => n.startsWith('studio/')));
});

test('undo history is still there after reopening the editor', async () => {
  const db = memoryDb();
  const t = await boot({ db });
  await t.create();
  t.app.update((d) => {
    d.meta.name = 'Second';
  });
  await t.idle();
  const again = await boot({ db });
  assert.equal(again.app.site.meta.name, 'Second');
  await again.click('Undo');
  assert.equal(again.app.site.meta.name, 'Rosa');
});

test('saving to a folder on this computer', async () => {
  const saved = [];
  let fail = null;
  const local = async (init) => {
    if (!init?.method) return new Response('{"local":true}');
    if (fail) return new Response(fail, { status: 400 });
    saved.push(JSON.parse(init.body));
    return new Response('{"saved":true}');
  };
  const t = await boot({ local });
  assert.equal(t.app.project.localMode, true);
  await t.create();
  t.app.update((d) => {
    d.media = { a: { kind: 'image', name: 'a', alt: 'A', decorative: false, width: 20, height: 10, files: [{ path: 'media/a.webp', width: 10 }, { path: 'media/gone.webp', width: 20 }], inks: [] } };
    d.brand.logo = 'a';
  });
  await t.app.project.put('media/a.webp', new Uint8Array([1, 2]));
  await t.tab('publish');
  assert.match(t.panel().textContent, /Save to this folder/, t.panel().textContent.slice(0, 500));
  await t.click('Save to folder');
  await until(() => saved.length, 'saved');
  assert.deepEqual(saved[0].files.map((f) => f.path), ['media/a.webp']);
  fail = '{"error":"Disk full"}';
  await t.click('Save to folder');
  assert.match(t.toasts(), /Disk full/);
  fail = 'not json';
  await t.app.saveToFolder();
  assert.match(t.toasts(), /could not be saved/);
});

test('business cards: preview, options and print files', async () => {
  const t = await boot();
  await t.create('business', 'Rosa Repairs');
  await t.tab('cards');
  const images = () => t.$$('.cards-preview img');
  await until(() => images().length === 2, 'preview');
  const art = () => decodeURIComponent(images()[0].src);
  assert.match(art(), /Rosa Repairs/);
  await t.type('Name on the card', 'Dana');
  await t.type('Website', 'rosa.example.net');
  await t.type('Layout', 'band');
  await t.type('Card colour', 'deep');
  await t.toggle('QR code to my website on the back');
  await t.toggle('QR code to my website on the back');
  await t.toggle('Two sides');
  assert.equal(images().length, 1);
  await t.toggle('Two sides');
  await t.toggle('Show cutting guides');
  assert.doesNotMatch(art(), /e5007a/);
  await t.type('Where are you ordering?', 'moo');
  await t.type('Card sheets', 'avery-a4');
  await t.click('Download print PDF');
  await until(() => t.downloads.length === 1, 'pdf');
  await t.click('Download card sheet PDF');
  await until(() => t.downloads.length === 2, 'sheet');
  await t.click('Download PNG images');
  await until(() => t.downloads.length === 4, 'png');
  assert.deepEqual(t.downloads.map((d) => d.name), ['business-card-dana-print.pdf', 'business-card-dana-sheet.pdf', 'business-card-dana-front.png', 'business-card-dana-back.png']);
  assert.ok(Buffer.from(t.downloads[0].data).toString('latin1').startsWith('%PDF'));
  assert.match(t.panel().textContent, /Saved\. Check the file/);
  t.env.codecs.rasterize = async () => {
    throw new Error('too large');
  };
  await t.click('Download print PDF');
  assert.match(t.panel().textContent, /too large/);

  // With a logo and a bundled font to embed.
  await t.tab('brand');
  await t.click('Choose Logo');
  t.queue.push([file('logo.png', 'image/png')]);
  await t.click('Upload from this device', t.dialog());
  await until(() => t.app.site.brand.logo, 'logo');
  t.app.cards = null;
  t.app.project.readFont = async () => new Uint8Array([1]);
  await t.tab('cards');
  await until(() => /<image /.test(art()), 'logo on card');
  assert.match(art(), /@font-face/);
  await t.toggle('Include my logo');
  assert.doesNotMatch(art(), /<image /);
  const defaults = cardDefaults(createStarter('blank', 'N'), 'https://live.example.net/');
  assert.equal(defaults.details.web, 'live.example.net');
  assert.equal(cardDefaults(createStarter('blank', 'N')).qr, false);
});

test('switching the editor language', async () => {
  const dictionary = JSON.stringify({ Pages: 'Seiten', 'Let’s get your website online': 'Bring deine Website online', 'Saved on this device': 'Gespeichert' });
  const t = await boot({ files: { 'studio/locales/de.json': dictionary } });
  await t.type('Editor language', 'de');
  assert.match(t.document.body.textContent, /Bring deine Website online/);
  assert.equal(t.document.documentElement.lang, 'de');
  await t.create();
  assert.equal(t.$('[data-tab="page"]').textContent, 'Seiten');
  await t.type(t.$('.topbar .languages'), 'en');
  assert.equal(t.$('[data-tab="page"]').textContent, 'Pages');
  assert.equal(await t.db.get('uiLanguage'), 'en');
});

test('publishing from a connected repository still seals private pages', async () => {
  const server = fakeGitHub({ site: createStarter('blank', 'G') });
  const t = await boot({ server });
  await t.create();
  await t.app.project.connect({ repo: 'rosa/site', token: TOKEN });
  await t.app.project.pull();
  t.app.project.passwords.set(t.app.site.pages[0].id, PASS);
  t.app.update((d) => {
    d.pages[0].private = true;
    d.pages[0].sections[0].heading = 'Only for family';
  });
  await t.idle();
  await t.app.project.publish(t.app.site, { force: true });
  assert.doesNotMatch(server.read('content/site.json'), /Only for family/);
});

/* ---------- the local save endpoint ---------- */

test('the local save endpoint only obeys the editor on this computer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-local-'));
  await mkdir(join(root, 'content'), { recursive: true });
  const original = createStarter('blank', 'Original');
  original.publish.includeStudio = false;
  await writeFile(join(root, 'content/site.json'), JSON.stringify(original));
  const server = await serve({ root, port: 0, watchFiles: false, log: () => {} });
  const { port } = server.address();
  const send = (headers = {}, body = '', method = 'POST') => new Promise((resolve) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: '/__lightpost', method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve([res.statusCode, JSON.parse(text)]));
    });
    req.end(body);
  });
  const good = { 'x-lightpost': '1', 'content-type': 'application/json' };
  const read = async () => JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8')).meta.name;
  try {
    const [status, hello] = await send({}, '', 'GET');
    assert.deepEqual([status, hello.local, hello.site.meta.name], [200, true, 'Original']);
    // The preview itself also answers only to this machine's own name.
    const rebound = await new Promise((resolve) => httpRequest({ host: '127.0.0.1', port, path: '/', headers: { host: 'evil.example.net' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).end());
    assert.equal(rebound, 403);
    await writeFile(join(root, 'content/site.json'), '{ broken');
    assert.deepEqual(await send({}, '', 'GET'), [200, { local: true, site: null }]);
    await writeFile(join(root, 'content/site.json'), JSON.stringify(original));
    const next = createStarter('blank', 'Saved');
    next.media = { a: { kind: 'image', name: 'a', files: [{ path: 'media/a.webp', width: 1 }] } };
    const payload = JSON.stringify({ site: next, files: [{ path: 'media/a.webp', data: Buffer.from('img').toString('base64') }] });
    for (const [headers, why] of [
      [{ ...good, host: 'evil.example.net' }, 'rebound name'],
      [{ 'content-type': 'application/json' }, 'no custom header'],
      [{ ...good, origin: 'https://evil.example.net' }, 'other origin'],
    ]) {
      assert.equal((await send(headers, payload))[0], 403, why);
    }
    assert.equal((await send(good, payload, 'PUT'))[0], 403);
    assert.equal(await read(), 'Original');
    for (const bad of ['{', JSON.stringify({ site: next, files: [{ path: '../evil.js', data: 'eA==' }] }), JSON.stringify({ site: next, files: [{ path: 'media/unlisted.webp', data: 'eA==' }] }), JSON.stringify({ site: { meta: { name: ['sk_', 'live_', 'a'.repeat(24)].join('') } } })]) {
      assert.equal((await send(good, bad))[0], 400, bad.slice(0, 40));
    }
    assert.equal(await read(), 'Original');
    assert.deepEqual(await send({ ...good, origin: `http://127.0.0.1:${port}` }, payload), [200, { saved: true }]);
    assert.equal(await read(), 'Saved');
    assert.equal(await readFile(join(root, 'content/media/a.webp'), 'utf8'), 'img');
    assert.equal((await send(good, JSON.stringify({ site: next })))[0], 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
  } finally {
    server.close();
    await rm(root, { recursive: true, force: true });
  }
});

/* ---------- translation tooling ---------- */

test('the string scanner reads code the way JavaScript does', () => {
  const source = "// 'comment'\n/* \"block\" */\nconst a = 'One two'; const b = \"it's \\u2019 \\n here\";\nconst c = `Hello ${name} and ${list.map((x) => `inner ${x}`).join(', ')} end \\` `;\nconst re = /['\"`]/g; const d = a / 2 / b; return /x[/]y/.test('after regex');\nconst o = { k: 'In object' }; '\\u{1F600} smile';";
  const found = literals(source);
  for (const expected of ['One two', "it's ’ \n here", 'Hello {0} and {1} end ` ', 'inner {0}', ', ', 'after regex', 'In object', '😀 smile']) assert.ok(found.includes(expected), expected);
  assert.ok(!found.includes('comment') && !found.includes('block'));
  for (const yes of ['Publish my website', 'Delete {0}', 'Pages', 'Opening…']) assert.ok(isInterfaceText(yes), yes);
  for (const no of ['x', 'btn quiet', 'text/html', 'media/a.png', 'camelCase', 'btn btn--ghost', 'var(--x)', '<div>', '{0}', 'https://a.example', '12px solid', '.class', 'input[type="text"], textarea', 'a\nb']) assert.ok(!isInterfaceText(no), no);
});

test('every language is complete and keeps its placeholders', async () => {
  const strings = await extract();
  assert.ok(strings.length > 900);
  const report = await buildLocales({ write: false, log: () => {} });
  assert.equal(report.length, 10, 'eight editor languages and the visitor wording of Arabic and Hebrew');
  for (const { code, missing, broken } of report) assert.deepEqual({ code, missing, broken }, { code, missing: [], broken: [] });
  assert.equal(placeholders('a {1} {0}'), '0,1');
});

test('language files are written, and damaged translations are reported', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-lang-'));
  try {
    for (const folder of ['engine', 'studio', 'translations']) await mkdir(join(root, folder), { recursive: true });
    const { SOURCES, HELPER_SOURCES } = await import('../../scripts/extract-strings.mjs');
    const { cp } = await import('node:fs/promises');
    for (const name of [...SOURCES, ...HELPER_SOURCES]) await cp(join(ENGINE_ROOT, name), join(root, name), { recursive: true });
    await writeFile(join(root, 'translations/de.json'), JSON.stringify({ 'Delete {0}': 'Löschen', Menu: 'Menü' }));
    const logs = [];
    const report = await buildLocales({ root, log: (l) => logs.push(l) });
    const german = report.find((r) => r.code === 'de');
    assert.deepEqual(german.broken, ['Delete {0}']);
    assert.ok(logs.some((l) => l.startsWith('fr: ')));
    assert.match(await readFile(join(root, 'engine/locales-site.js'), 'utf8'), /"Menu":"Menü"/);
    assert.doesNotMatch(await readFile(join(root, 'studio/locales/de.json'), 'utf8'), /Löschen/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the translation and search-ping scripts run as programs', async () => {
  const run = promisify(execFile);
  const env = { NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE ?? '' };
  const listed = await run(process.execPath, [join(ENGINE_ROOT, 'scripts/extract-strings.mjs')], { env, maxBuffer: 1e7 });
  assert.ok(JSON.parse(listed.stdout).includes('Publish my website'));
  const root = await mkdtemp(join(tmpdir(), 'lightpost-cli-'));
  try {
    await mkdir(join(root, 'content'), { recursive: true });
    await writeFile(join(root, 'content/site.json'), '{}');
    const script = join(ENGINE_ROOT, 'scripts/indexnow.mjs');
    assert.match((await run(process.execPath, [script, '--root', root], { env })).stdout, /IndexNow is off/);
    assert.match((await run(process.execPath, [script, '--root', join(root, 'nope')], { env })).stdout, /IndexNow skipped/);
    assert.match((await run(process.execPath, [script], { env })).stdout, /IndexNow/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the folder on this computer opens in the editor', async () => {
  const site = createStarter('shop', 'In The Folder');
  const t = await boot({ local: async () => new Response(JSON.stringify({ local: true, site })) });
  assert.match(t.window.document.body.textContent, /folder on this computer/);
  await t.click('Edit this website');
  assert.equal(t.app.site.meta.name, 'In The Folder');
});

test('nothing readable can be added to a page that is still locked', async () => {
  const t = await boot();
  await t.create();
  t.app.update((d) => {
    d.pages[0].sections = [];
    d.pages[0].private = true;
    d.pages[0].protected = { salt: 's', data: 'd', html: 'h', media: [], frames: [], forms: [] };
  }, { rerender: true });
  await t.idle();
  t.app.addFunnel('signup');
  await t.idle();
  assert.equal(t.app.page.sections.length, 0);
  assert.match(t.window.document.body.textContent, /Unlock that page first/);
});

test('formatting on the page: toolbar, links, shortcuts and paste', async () => {
  const t = await boot();
  await t.create('business');
  const doc = t.preview();
  const rich = doc.querySelector('[data-rich]');
  const bar = t.app.formatBar.el;
  const fire = (el, type, init = {}) => {
    const Type = type === 'keydown' ? t.window.KeyboardEvent : type.startsWith('focus') ? t.window.FocusEvent : t.window.Event;
    const event = new Type(type, { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    return event;
  };
  const value = () => {
    const [id, ...rest] = rich.dataset.rich.split('.');
    return rest.reduce((o, k) => o[k], t.app.site.pages.flatMap((p) => p.sections).find((s) => s.id === id));
  };
  fire(rich, 'focusin');
  fire(rich, 'focusin');
  assert.equal(bar.hidden, false);
  rich.innerHTML = '<p>Hello world</p>';
  fire(rich, 'input');
  await t.idle();
  assert.equal(value(), 'Hello world');
  // jsdom has no layout, so give the preview a selection to work on.
  const range = doc.createRange();
  range.setStart(rich.querySelector('p').firstChild, 0);
  range.setEnd(rich.querySelector('p').firstChild, 5);
  const fakeSelection = () => ({ rangeCount: 1, getRangeAt: () => range, selectAllChildren() {}, collapseToEnd() {} });
  doc.getSelection = fakeSelection;
  doc.defaultView.getSelection = fakeSelection;
  assert.ok(fire(rich, 'keydown', { key: 'b', metaKey: true }).defaultPrevented);
  await t.idle();
  assert.equal(value(), '**Hello** world');
  const pasted = fire(rich, 'paste');
  assert.ok(pasted.defaultPrevented);
  for (const type of ['keyup', 'mouseup', 'scroll']) fire(rich, type);
  // Asking for a link takes focus away; the words stay put meanwhile.
  range.setStart(rich.querySelector('p').lastChild, 1);
  range.setEnd(rich.querySelector('p').lastChild, rich.querySelector('p').lastChild.length);
  range.cloneRange = () => range;
  const asking = t.click(bar.querySelector('[aria-label="Link"]'));
  await until(() => t.dialog(), 'link question');
  fire(rich, 'focusout');
  assert.equal(bar.hidden, false);
  t.dialog().querySelector('input').value = 'https://a.example.net';
  fire(t.dialog().querySelector('input'), 'input');
  t.dialog().querySelector('form').dispatchEvent(new t.window.Event('submit', { cancelable: true }));
  await asking;
  await t.idle();
  assert.match(value(), /\]\(https:\/\/a\.example\.net\)/);
  // Moving to other words keeps the page as it is; leaving tidies it up.
  const heading = doc.querySelector('h1[data-raw]');
  fire(rich, 'focusout', { relatedTarget: heading });
  assert.equal(bar.hidden, true);
  await t.idle();
  assert.equal(t.preview().querySelector('[data-rich]'), rich);
  fire(heading, 'focusin');
  assert.ok(fire(heading, 'keydown', { key: 'b', ctrlKey: true }).defaultPrevented);
  assert.equal(fire(heading, 'keydown', { key: 'z' }).defaultPrevented, false);
  assert.ok(fire(heading, 'keydown', { key: 'Escape' }).defaultPrevented);
  // Empty text gets a paragraph to type in.
  rich.replaceChildren();
  fire(heading, 'focusout');
  fire(rich, 'focusin');
  assert.equal(rich.innerHTML, '<p><br></p>');
  heading.textContent = '';
  fire(heading, 'focusin');
  fire(heading, 'input');
  assert.equal(heading.innerHTML, '');
  const plain = doc.querySelector('p[data-edit]');
  fire(plain, 'focusin');
  assert.equal(bar.hidden, true, 'plain lines have nothing to format');
  fire(plain, 'paste');
  assert.equal(fire(plain, 'keydown', { key: 'b', ctrlKey: true }).defaultPrevented, false);
});

test('a locked page keeps its photos secret, and gives them back when unlocked', async () => {
  const db = memoryDb();
  const t = await boot({ db });
  await t.create();
  await t.app.project.put('media/private-photo.webp', new TextEncoder().encode('the private photo'));
  t.app.update((d) => {
    d.media.mine = { kind: 'image', name: 'holiday.webp', alt: 'Our holiday', decorative: false, width: 20, height: 10, files: [{ path: 'media/private-photo.webp', width: 20, type: 'image/webp' }], inks: [] };
    d.pages.push({ ...structuredClone(d.pages[0]), id: 'secretpage', title: 'Album', slug: 'album', sections: [{ ...createSection('media'), image: 'mine' }] });
  }, { rerender: true });
  await t.idle();
  const id = 'secretpage';
  t.app.lockPage(id, PASS);
  await t.app.flush();
  await t.idle();
  const stored = JSON.stringify((await db.get('project')).site);
  assert.ok(!stored.includes('Our holiday') && !stored.includes('holiday.webp'), 'nothing about the photo is saved readably');
  assert.match(stored, /media\/locked-[0-9a-f]+\.lock/);

  // A fresh visit that does not have the original: unlocking restores it.
  await db.delete('media:media/private-photo.webp');
  const again = await boot({ db });
  await again.type('Page', id);
  assert.equal(again.app.site.media.mine, undefined);
  await again.type('Password for this page', PASS);
  again.panel().querySelector('form').dispatchEvent(new again.window.Event('submit', { cancelable: true }));
  await until(() => again.app.site.media.mine, 'photo back in the library', 60000);
  await again.idle();
  assert.equal(again.app.site.media.mine.alt, 'Our holiday');
  assert.equal(new TextDecoder().decode(await again.app.project.files.read('media/private-photo.webp')), 'the private photo');
});


test('languages: a spreadsheet for a translator, and their finished sheet imported', async () => {
  const t = await boot();
  await t.create('business', 'Rosa');
  const id = t.app.site.pages[0].id;
  t.app.update((d) => {
    d.languages = ['es'];
    d.translations = { es: { [`page.${id}.description`]: 'Kept' } };
  }, { rerender: true });
  t.app.translating = 'es';
  await t.tab('settings');
  await t.click('Download spreadsheet');
  assert.equal(t.downloads.at(-1).name, 'rosa-es.csv');
  const sheet = String(t.downloads.at(-1).data);
  assert.match(sheet, /^key,page,what,original,translation\r\n/);
  assert.match(sheet, new RegExp(`page\\.${id}\\.title,`));
  // Cancelling the file picker changes nothing.
  await t.click('Import spreadsheet');
  assert.equal(t.app.site.translations.es[`page.${id}.title`], undefined);
  // A sheet with answers, one empty, one for text that is not on this site.
  t.queue.push([file('es.csv', 'text/csv', `key,translation\r\npage.${id}.title,Inicio\r\n${t.app.site.pages[0].sections[0].id}.heading,\r\nnothing.here,Hola\r\n`)]);
  await t.click('Import spreadsheet');
  await until(() => t.app.site.translations.es[`page.${id}.title`] === 'Inicio', 'import');
  assert.equal(t.app.site.translations.es[`page.${id}.description`], 'Kept', 'empty cells and other work are left alone');
  assert.match(t.toasts(), /Imported 1 translations\./);
  assert.match(t.toasts(), /1 rows did not match this site and were skipped\./);
  await t.click('Undo', t.$$('.toast').find((x) => /Imported/.test(x.textContent)));
  assert.equal(t.app.site.translations.es[`page.${id}.title`], undefined);
  // A sheet that matches nothing, one without the right columns, and an empty one.
  t.queue.push([file('x.csv', 'text/csv', 'key,translation\nnothing.here,Hola\n')]);
  await t.click('Import spreadsheet');
  await until(() => /No translations were found/.test(t.toasts()), 'nothing found');
  t.queue.push([file('x.csv', 'text/csv', 'name,price\nMug,7\n')]);
  await t.click('Import spreadsheet');
  await until(() => /columns “key” and “translation”/.test(t.toasts()), 'wrong columns');
  t.queue.push([file('x.csv', 'text/csv', '')]);
  await t.click('Import spreadsheet');
  await until(() => /That file is empty/.test(t.toasts()), 'empty file');
});

test('members-only pages: who may see a page is set in its settings, and the words stay out of what is saved but come back on reload', async () => {
  const db = memoryDb();
  const t = await boot({ db });
  await t.create();
  await t.click('+ New page');
  const box = () => t.$$('details', t.panel()).find((d) => d.querySelector('summary').textContent === 'Page settings');
  assert.equal(t.control('Level, group or product name', box()), undefined, 'a name is only asked for when one is needed');
  await t.type('Who can see this page', 'tier', box());
  await t.type('Level, group or product name', 'Plus!', box());
  assert.deepEqual([t.app.page.access, t.app.page.accessName], ['tier', 'plus']);
  await t.type('Who can see this page', 'members', box());
  assert.equal(t.control('Level, group or product name', box()), undefined);
  t.app.update((d) => {
    d.pages[1].sections[0].heading = 'Secret plans';
  }, { rerender: true });
  await t.idle();
  assert.ok(!JSON.stringify(await db.get('project')).includes('Secret plans'), 'not saved readably');
  assert.match(JSON.stringify(await db.get('members-vault')), /Secret plans/);
  const again = await boot({ db });
  assert.equal(again.app.site.pages[1].sections[0].heading, 'Secret plans');
  assert.equal(again.app.site.pages[1].access, 'members');
  again.app.showPage(again.app.site.pages[1].id);
  await again.idle();
  await again.type('Who can see this page', '', again.$$('details', again.panel()).find((d) => d.querySelector('summary').textContent === 'Page settings'));
  await again.idle();
  assert.deepEqual(await db.get('members-vault'), {});
});

test('recipes: a new recipe page starts empty, and a pasted recipe fills the fields, can be undone and shows how it was read', async () => {
  const t = await boot();
  await t.create();
  await t.click('+ New recipe');
  assert.equal(t.app.page.title, 'New recipe');
  const section = () => t.app.page.sections.at(-1);
  assert.deepEqual([section().type, section().ingredients, section().steps.length], ['recipe', '', 0]);
  t.app.select(section().id);
  await t.idle();
  assert.ok(!t.panel().querySelector('.recipe-tools details'), 'nothing to read yet');
  await t.type('Paste a recipe', 'Some words about nothing in particular.');
  await t.click('Fill in the fields');
  assert.match(t.toasts(), /Nothing in that text looked like a recipe/);
  await t.type('Paste a recipe', 'Pea soup\nServes 4\nPrep time: 10 min\n\nIngredients\n1 1/2 cups peas\n2 eggs\n# Topping\n1 tbsp cream\n\nMethod\n1. Boil the peas.\n2. Blend.');
  await t.click('Fill in the fields');
  assert.deepEqual([section().heading, section().servings, section().prepTime, section().steps.map((x) => x.text)], ['Pea soup', '4', '10', ['Boil the peas.', 'Blend.']]);
  assert.equal(section().ingredients, '1 1/2 cups peas\n2 eggs\n# Topping\n1 tbsp cream');
  assert.match(t.toasts(), /Your text is now in the fields below/);
  const read = t.panel().querySelector('.recipe-tools details');
  assert.match(read.textContent, /1 1\/2 cups.*peas/);
  assert.match(read.textContent, /Topping/);
  await t.click('Undo', t.$$('.toast').at(-1));
  assert.deepEqual([section().heading, section().ingredients, section().steps.length], ['New recipe', '', 0], 'one step back undoes the whole fill');
});
