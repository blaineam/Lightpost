// The visitor script's richer behaviours, the formatting box, undo patches and
// the print files.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CARD_PRESETS, SHEETS, cardDetails, cardLink, cardPalette, cardSvg, fitSize, sheetPlaces } from '../../engine/cards.js';
import { unlocker } from '../../engine/lock.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { createPdf } from '../../engine/pdf.js';
import { enhance, initLocks } from '../../engine/runtime.js';
import { createStarter } from '../../engine/starters.js';
import { setLanguage, raw, tr, uiLanguage } from '../../studio/js/i18n.js';
import { lockDownload } from '../../studio/js/media.js';
import { accentText, createFormatter, headlineEditor, richEditor, toMarkdown } from '../../studio/js/richtext.js';
import { createFormatBar } from '../../studio/js/formatbar.js';
import { createStore, diff, patch } from '../../studio/js/store.js';
import { fitThumbnail, thumbnail, thumbnailHtml } from '../../studio/js/thumbnail.js';
import { MEDIA } from '../fixtures.js';
import { file, setupDom, tick, until } from '../helpers.js';

const click = (window, el, init = {}) => {
  const event = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
};
const fire = (window, el, type, props = {}) => {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, props);
  el.dispatchEvent(event);
  return event;
};
const key = (window, el, k, init = {}) => {
  const event = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
};

/** A window with controllable timers, frames and media preference. */
function visitor(body, { calm = false, url = 'https://s.example.net/' } = {}) {
  const dom = setupDom(`<!doctype html><body>${body}</body>`, url);
  const { window } = dom;
  const timers = [];
  const frames = [];
  window.matchMedia = () => ({ matches: calm });
  window.setInterval = (fn) => timers.push(fn);
  window.clearInterval = (id) => {
    timers[id - 1] = null;
  };
  window.requestAnimationFrame = (fn) => frames.push(fn);
  const run = () => enhance(window, window.document);
  return { window, document: window.document, timers, frames, run, tick: () => timers.forEach((fn) => fn?.()) };
}

test('parallax and word bands follow the scroll, unless motion is unwelcome', () => {
  const body = ['parallax', 'deep', 'zoom'].map((k) => `<section><div class="bg" data-parallax="${k}"><img></div></section>`).join('') + '<div data-drift><div></div></div><div data-drift><div></div></div>';
  const t = visitor(body);
  let top = 800;
  t.window.HTMLElement.prototype.getBoundingClientRect = () => ({ top, height: 400 });
  Object.defineProperty(t.window, 'innerHeight', { value: 800, configurable: true });
  t.run();
  const styles = () => [...t.document.querySelectorAll('img')].map((i) => i.style.transform);
  assert.match(styles()[0], /translate3d\(0(px)?, -8(\.000)?%/);
  assert.match(styles()[1], /-16(\.000)?%/);
  assert.match(styles()[2], /scale\(1(\.0000)?\)/);
  assert.ok(t.document.body.classList.contains('parallax-ready'));
  top = -400;
  fire(t.window, t.window, 'scroll');
  fire(t.window, t.window, 'scroll');
  assert.equal(t.frames.length, 1, 'one repaint per frame');
  t.frames.shift()();
  assert.match(styles()[0], /translate3d\(0(px)?, 8(\.000)?%/);
  assert.match(styles()[2], /scale\(1\.18(00)?\)/);
  const bands = [...t.document.querySelectorAll('[data-drift] > div')].map((d) => d.style.transform);
  assert.notEqual(bands[0], bands[1], 'alternate bands glide opposite ways');
  fire(t.window, t.window, 'resize');
  assert.equal(t.frames.length, 1);

  const still = visitor(body, { calm: true });
  still.run();
  assert.equal(still.document.querySelector('img').style.transform, '');
  assert.ok(!still.document.body.classList.contains('parallax-ready'));
});

const slider = (attrs = '', play = false, count = 3) => `<div class="slider" data-slider ${attrs}><div class="slider__track" tabindex="0">${'<div class="slide"></div>'.repeat(count)}</div><div class="slider__controls">${play ? '<button class="slider__play"></button>' : ''}<button class="slider__prev"></button><div class="slider__dots"></div><button class="slider__next"></button></div></div>`;

test('sliding slideshows step, wrap and follow swipes', () => {
  const t = visitor(slider('data-transition="slide"') + slider('data-transition="slide"', false, 1));
  const track = t.document.querySelector('.slider__track');
  const moves = [];
  let width = 100;
  track.scrollTo = (o) => moves.push(o.left);
  Object.defineProperty(track, 'clientWidth', { get: () => width });
  [...track.children].forEach((slide, i) => Object.defineProperty(slide, 'offsetLeft', { get: () => i * 100 }));
  t.run();
  const box = t.document.querySelector('.slider');
  const dots = () => [...box.querySelectorAll('.slider__dots button')];
  const current = () => dots().findIndex((d) => d.getAttribute('aria-current') === 'true');
  assert.ok(box.classList.contains('is-ready'));
  assert.equal(dots().length, 3);
  assert.equal(t.document.querySelectorAll('.is-ready').length, 1, 'a single slide needs no controls');
  click(t.window, box.querySelector('.slider__next'));
  assert.deepEqual([current(), moves.at(-1)], [1, 100]);
  click(t.window, dots()[2]);
  click(t.window, box.querySelector('.slider__next'));
  assert.equal(current(), 0);
  click(t.window, box.querySelector('.slider__prev'));
  assert.equal(current(), 2);
  assert.ok(key(t.window, track, 'ArrowRight').defaultPrevented);
  key(t.window, track, 'ArrowLeft');
  assert.ok(!key(t.window, track, 'a').defaultPrevented);
  track.scrollLeft = 100;
  fire(t.window, track, 'scroll');
  assert.equal(current(), 1);
  // Two slides in view leaves two places to stop.
  width = 200;
  fire(t.window, t.window, 'resize');
  assert.equal(dots().length, 2);
  fire(t.window, t.window, 'resize');
  assert.equal(dots().length, 2);
});

test('hidden slideshows do not divide by zero', () => {
  const t = visitor(slider('data-transition="slide"'));
  t.run();
  fire(t.window, t.document.querySelector('.slider__track'), 'scroll');
  assert.equal(t.document.querySelectorAll('.slider__dots button').length, 3);
});

test('fading slideshows autoplay politely and can be paused', () => {
  const t = visitor(slider('data-transition="fade" data-autoplay="4"', true));
  t.run();
  const box = t.document.querySelector('.slider');
  const track = box.querySelector('.slider__track');
  const play = box.querySelector('.slider__play');
  const now = () => [...track.children].findIndex((s) => s.classList.contains('is-current'));
  assert.equal(now(), 0);
  assert.equal(track.children[1].inert, true);
  assert.equal(play.getAttribute('aria-label'), 'Pause slideshow');
  t.tick();
  assert.equal(now(), 1);
  fire(t.window, track, 'mouseenter');
  t.tick();
  assert.equal(now(), 1, 'waits while pointed at');
  fire(t.window, track, 'mouseleave');
  fire(t.window, track, 'focusin');
  fire(t.window, track, 'focusout');
  click(t.window, play);
  t.tick();
  assert.equal(now(), 1);
  assert.ok(play.hasAttribute('data-paused'));
  click(t.window, play);
  Object.defineProperty(t.document, 'hidden', { value: true, configurable: true });
  t.tick();
  assert.equal(now(), 1, 'waits while the tab is hidden');
  const swipe = (from, to) => {
    fire(t.window, track, 'pointerdown', { clientX: from });
    fire(t.window, track, 'pointerup', { clientX: to });
  };
  swipe(200, 100);
  assert.equal(now(), 2);
  swipe(100, 200);
  assert.equal(now(), 1);
  swipe(100, 110);
  fire(t.window, track, 'pointerup', { clientX: 999 });
  assert.equal(now(), 1);

  const calm = visitor(slider('data-transition="fade" data-autoplay="4"', true), { calm: true });
  calm.run();
  assert.equal(calm.document.querySelector('.slider__play').getAttribute('aria-label'), 'Play slideshow');
  const manual = visitor(slider('data-transition="slide"', true));
  manual.run();
  assert.equal(manual.timers.length, 0);
});

test('comparison handle, countdown and save-as-PDF', () => {
  const soon = new Date(Date.now() + 90_061_000).toISOString();
  const t = visitor(`<div data-compare><input type="range" value="50"></div>
    <div data-countdown="${soon}"><ul><li><span data-unit="d"></span></li><li><span data-unit="h"></span></li><li><span data-unit="m"></span></li><li><span data-unit="s"></span></li></ul><div class="count__units"></div><p class="count__done" hidden></p></div>
    <div data-countdown="2000-01-01T00:00:00Z"><div class="count__units"><span data-unit="d">9</span><span data-unit="h"></span><span data-unit="m"></span><span data-unit="s"></span></div><p class="count__done" hidden></p></div>
    <p data-print hidden><button></button></p>`);
  let printed = 0;
  t.window.print = () => printed++;
  const units = t.document.querySelector('[data-countdown] .count__units');
  units.append(...t.document.querySelector('[data-countdown] ul').querySelectorAll('span'));
  t.run();
  const compare = t.document.querySelector('[data-compare]');
  assert.equal(compare.style.getPropertyValue('--pos'), '50%');
  compare.querySelector('input').value = '20';
  fire(t.window, compare.querySelector('input'), 'input');
  assert.equal(compare.style.getPropertyValue('--pos'), '20%');
  const [future, past] = t.document.querySelectorAll('[data-countdown]');
  assert.equal(future.querySelector('[data-unit="d"]').textContent, '1');
  assert.ok(future.classList.contains('is-ready'));
  assert.ok(!past.classList.contains('is-ready'));
  assert.equal(past.querySelector('.count__done').hidden, false, 'a passed deadline says so');
  t.tick();
  click(t.window, t.document.querySelector('[data-print] button'));
  assert.equal(printed, 1);
  assert.equal(t.document.querySelector('[data-print]').hidden, false);
});

test('catalog search, category buttons and campaign tags', () => {
  const t = visitor(`<section><div data-catalog hidden><input type="search"><button data-filter=""></button><button data-filter="Cups"></button><p role="status"></p></div>
    <div data-item data-category="Cups" data-search="blue mug cups"></div><div data-item data-category="Tees" data-search="red tee"></div></section>
    <form data-utm></form>`, { url: 'https://s.example.net/?utm_source=qr&utm_campaign=x&other=1&utm_BAD=2' });
  t.run();
  const tools = t.document.querySelector('[data-catalog]');
  const status = tools.querySelector('[role=status]');
  const items = [...t.document.querySelectorAll('[data-item]')];
  const shown = () => items.map((i) => !i.hidden);
  assert.equal(tools.hidden, false);
  const search = tools.querySelector('input');
  const type = (v) => {
    search.value = v;
    fire(t.window, search, 'input');
  };
  type('BLUE mug');
  assert.deepEqual(shown(), [true, false]);
  assert.equal(status.textContent, 'Showing 1 of 2');
  type('zzz');
  assert.match(status.textContent, /Nothing matches/);
  type('');
  assert.equal(status.textContent, '');
  click(t.window, tools.querySelector('[data-filter="Cups"]'));
  assert.deepEqual(shown(), [true, false]);
  assert.equal(tools.querySelector('[data-filter="Cups"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual([...t.document.querySelectorAll('form input')].map((i) => `${i.name}=${i.value}`), ['utm_source=qr', 'utm_campaign=x']);
});

test('the visitor script speaks the site’s language', () => {
  const t = visitor(slider('data-transition="slide"', true));
  t.window.lightpostText = { 'Show slide {0}': 'Folie {0}', 'Play slideshow': 'Abspielen' };
  t.run();
  assert.equal(t.document.querySelector('.slider__dots button').getAttribute('aria-label'), 'Folie 1');
  assert.equal(t.document.querySelector('.slider__play').getAttribute('aria-label'), 'Abspielen');
});

/* ---------- password pages and downloads, as a visitor ---------- */

function lockWindow(body, url) {
  const t = visitor(body, { url });
  Object.defineProperty(t.window, 'crypto', { value: globalThis.crypto, configurable: true });
  t.window.URL.createObjectURL = (blob) => `blob:${blob.size}`;
  t.window.Blob = Blob;
  return t;
}

test('a password page opens only with its password', async () => {
  const salt = unlocker.createSalt();
  const secret = await unlocker.passwordKey('quiet river lantern', salt);
  const sealed = await unlocker.sealText('<h1>Inside</h1><p data-reveal>words</p>', secret, 'page:p1');
  const t = lockWindow(`<main tabindex="-1"><section data-gate="${sealed}" data-salt="${salt}" data-page="p1"><form><input type="password"></form><p class="gate__status"></p></section></main>`);
  const enhanced = [];
  initLocks(t.window, unlocker, (_w, scope) => enhanced.push(scope.tagName));
  const submit = async (value) => {
    t.document.querySelector('input').value = value;
    fire(t.window, t.document.querySelector('form'), 'submit');
  };
  await submit('wrong password!');
  await until(() => /not right/.test(t.document.querySelector('.gate__status').textContent), 'refusal', 20000);
  assert.doesNotMatch(t.document.body.textContent, /Inside/);
  await submit('quiet river lantern');
  await until(() => t.document.querySelector('main h1'), 'unlocked', 20000);
  assert.equal(t.document.querySelector('main h1').textContent, 'Inside');
  assert.deepEqual(enhanced, ['MAIN'], 'new content gets its behaviours');
});

test('a download unlocks from a link, or a code with its email', async () => {
  const productKey = new Uint8Array(32).fill(3);
  const sealed = await unlocker.lock(new TextEncoder().encode('book'), { name: 'book.pdf', type: 'application/pdf' }, productKey, 'good1');
  const code = await unlocker.personalCode(productKey, 'a@b.example', 'good1');
  const box = (id) => `<div data-unlock="media/${id}.lock" data-product="${id}"><details><form><input name="email"><textarea name="code"></textarea></form><p class="unlock__status"></p><p class="unlock__result" hidden><a></a></p></details></div>`;
  let served = new Response(sealed);
  const start = (url) => {
    const t = lockWindow(box('good1') + box('other'), url);
    t.window.fetch = async () => served.clone();
    initLocks(t.window, unlocker);
    return t;
  };
  const done = (t) => until(() => !t.document.querySelector('.unlock__result').hidden, 'unlock', 20000);

  const linked = start(`https://s.example.net/get/?a=1#key=good1.${unlocker.toText(productKey)}`);
  assert.equal(linked.window.location.hash, '', 'the secret leaves the address bar');
  assert.equal(linked.window.location.search, '?a=1');
  await done(linked);
  const link = linked.document.querySelector('.unlock__result a');
  assert.deepEqual([link.download, link.textContent, link.href], ['book.pdf', 'Save book.pdf', 'blob:4']);
  assert.ok(linked.document.querySelector('details').open);
  assert.ok(linked.document.querySelectorAll('.unlock__result')[1].hidden);

  const coded = start(`https://s.example.net/#code=${code}`);
  const status = coded.document.querySelector('.unlock__status');
  assert.match(status.textContent, /enter the email/);
  coded.document.querySelector('[name=email]').value = 'a@b.example';
  fire(coded.window, coded.document.querySelector('form'), 'submit');
  await done(coded);

  served = new Response('', { status: 404 });
  const missing = start(`https://s.example.net/#key=good1.${unlocker.toText(productKey)}`);
  await until(() => /could not be downloaded/.test(missing.document.querySelector('.unlock__status').textContent), 'error', 20000);

  const insecure = lockWindow(box('good1'), 'http://s.example.net/');
  Object.defineProperty(insecure.window, 'crypto', { value: {}, configurable: true });
  initLocks(insecure.window, unlocker);
  insecure.window.fetch = async () => {
    throw new Error('x');
  };
  fire(insecure.window, insecure.document.querySelector('form'), 'submit');
  await until(() => /secure/.test(insecure.document.querySelector('.unlock__status').textContent), 'insecure', 20000);
});

test('locking a file keeps only the ciphertext', async () => {
  const seller = unlocker.createSellerKey();
  const result = await lockDownload(file('guide.pdf', '', 'top secret'), 'The Guide', seller);
  assert.equal(result.entry.kind, 'locked');
  assert.equal(result.entry.name, 'The Guide');
  const [[path, bytes]] = result.files;
  assert.match(path, /^media\/download-[0-9a-f]{12}\.lock$/);
  assert.ok(!Buffer.from(bytes).toString().includes('top secret'));
  const again = await unlocker.productKey(seller, result.entry.salt, result.id);
  assert.equal(new TextDecoder().decode((await unlocker.open(bytes, again, result.id)).bytes), 'top secret');
  assert.equal((await unlocker.open(bytes, result.key, result.id)).type, 'application/octet-stream');
  await assert.rejects(lockDownload({ size: 26 * 1024 * 1024, name: 'x' }, 'x', seller), /up to 25 MB/);
});

/* ---------- the formatting box ---------- */

test('formatted text converts back to the same safe Markdown', () => {
  const { window } = setupDom();
  const box = window.document.createElement('div');
  box.innerHTML = '<p class="t-center">Hello <strong>bold </strong><em>it</em> <u>un</u> <s>st</s> <mark>hi</mark><br>next</p>'
    + '<h3>Head</h3><h4>Small</h4><ul><li>a</li><li>b</li></ul><ol class="t-large"><li>c</li></ol><blockquote><p>q</p></blockquote>'
    + '<div><div><p>nested</p></div></div>loose <b>text</b><!-- c --><p><a href="https://a.example.net/x(1)">l</a> <a href="javascript:x">bad</a> <strong> </strong><span>s p</span></p><ul></ul><blockquote></blockquote><h3></h3><p></p>';
  assert.equal(toMarkdown(box), '{center}Hello **bold** *it* ++un++ ~~st~~ ==hi==\nnext\n\n## Head\n\n### Small\n\n- a\n- b\n\n{large}1. c\n\n> q\n\nnested\n\nloose **text**\n\n[l](https://a.example.net/x(1%29) bad  s p');
});

test('the toolbar formats the selection', async () => {
  const { window } = setupDom();
  const { document } = window;
  const out = [];
  let url = 'example.com';
  const el = richEditor({ value: 'Hello world', label: 'Text', onChange: (v) => out.push(v), ask: async () => url });
  document.body.append(el);
  const area = el.querySelector('.rich__area');
  const tool = (name) => el.querySelector(`[aria-label="${name}"]`);
  const select = (text, node = area) => {
    const walker = document.createTreeWalker(node, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.nodeValue.indexOf(text);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + text.length);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      return;
    }
    throw new Error(`no ${text}`);
  };
  const press = async (name) => {
    click(window, tool(name));
    await tick();
    return out.at(-1);
  };
  // Nothing selected: nothing happens.
  for (const name of ['Bold', 'Heading', 'Centre', 'Link']) await press(name);
  assert.equal(out.length, 0);
  assert.ok(fire(window, tool('Bold'), 'mousedown').defaultPrevented, 'the selection is not lost');

  select('world');
  assert.equal(await press('Bold'), 'Hello **world**');
  select('world');
  assert.equal(await press('Bold'), 'Hello world');
  for (const [name, mark] of [['Italic', '*'], ['Underline', '++'], ['Strikethrough', '~~'], ['Highlight', '==']]) {
    select('world');
    assert.equal(await press(name), `Hello ${mark}world${mark}`);
    select('world');
    await press(name);
  }
  select('world');
  assert.equal(await press('Link'), 'Hello [world](example.com)');
  select('world');
  assert.equal(await press('Link'), 'Hello world', 'pressing again removes the link');
  url = 'not a link';
  select('world');
  const before = out.length;
  await press('Link');
  assert.equal(out.length, before);

  select('Hello');
  assert.equal(await press('Heading'), '## Hello world');
  select('Hello');
  assert.equal(await press('Heading'), 'Hello world');
  select('Hello');
  assert.equal(await press('Bulleted list'), '- Hello world');
  select('Hello');
  assert.equal(await press('Numbered list'), '1. Hello world');
  select('Hello');
  assert.equal(await press('Quote'), '> Hello world');
  select('Hello');
  await press('Quote');
  select('Hello');
  assert.equal(await press('Centre'), '{center}Hello world');
  select('Hello');
  assert.equal(await press('Align right'), '{right}Hello world');
  select('Hello');
  assert.equal(await press('Align left'), 'Hello world');
  select('Hello');
  assert.equal(await press('Bigger text'), '{large}Hello world');
  select('Hello');
  assert.equal(await press('Smaller text'), '{small}Hello world');
  select('Hello');
  assert.equal(await press('Smaller text'), 'Hello world');
  select('Hello');
  assert.equal(await press('Accent colour'), '{accent}Hello world');

  // A list turned back into text keeps each line.
  area.innerHTML = '<ul><li>one</li><li>two</li></ul>';
  select('one');
  assert.equal(await press('Heading'), '## one two');

  // Loose text is wrapped in a paragraph before styling it.
  area.innerHTML = '';
  area.append(document.createTextNode('loose'));
  const range = document.createRange();
  range.setStart(area, 0);
  range.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  assert.equal(await press('Centre'), '{center}loose');
  area.innerHTML = '';
  range.setStart(area, 0);
  range.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  const count = out.length;
  await press('Centre');
  assert.equal(out.length, count);

  // Shortcuts, paste, link clicks and plain-text editing.
  area.innerHTML = '<p>keys <a href="https://a.example.net">go</a></p>';
  select('keys');
  assert.ok(key(window, area, 'b', { metaKey: true }).defaultPrevented);
  assert.match(out.at(-1), /\*\*keys\*\*/);
  assert.ok(!key(window, area, 'x', { ctrlKey: true }).defaultPrevented);
  key(window, area, 'b');
  assert.ok(click(window, area.querySelector('a')).defaultPrevented);
  click(window, area);
  select('go');
  const paste = fire(window, area, 'paste', { clipboardData: { getData: () => 'PASTED' } });
  assert.ok(paste.defaultPrevented);
  assert.match(out.at(-1), /PASTED/);
  window.getSelection().removeAllRanges();
  const quiet = out.length;
  fire(window, area, 'paste', {});
  assert.equal(out.length, quiet);
  area.append(document.createTextNode(' typed'));
  fire(window, area, 'input');
  const swap = el.querySelector('.rich__switch');
  click(window, swap);
  const source = el.querySelector('.rich__source');
  assert.ok(!source.hidden && area.hidden);
  source.value = '**new** [x](page:p1)';
  fire(window, source, 'input');
  assert.equal(out.at(-1), '**new** [x](page:p1)');
  click(window, swap);
  assert.equal(area.querySelector('strong').textContent, 'new');
  assert.equal(toMarkdown(area).startsWith('**new**'), true);
  const empty = richEditor({ value: '', label: 'E', onChange() {}, ask: async () => '' });
  assert.equal(empty.querySelector('.rich__area').innerHTML, '<p><br></p>');
});

/* ---------- undo patches ---------- */

test('undo patches describe only what changed and reverse exactly', () => {
  const a = { list: [{ id: 1 }, { id: 2 }, { id: 3 }], name: 'a', gone: 1, nested: { x: 1 } };
  const b = { list: [{ id: 1 }, { id: 9 }, { id: 8 }, { id: 3 }], name: 'b', nested: { x: 1, y: [1] }, added: true };
  const ops = diff(a, b);
  assert.deepEqual(patch(a, ops), b);
  assert.deepEqual(patch(b, ops, true), a);
  assert.equal(ops.find((o) => 'at' in o).added.length, 2);
  assert.deepEqual(diff(a, structuredClone(a)), []);
  assert.deepEqual(diff([1, 2], [1, 3]), [{ path: [1], from: 2, to: 3 }]);
  assert.deepEqual(patch([1, 2, 2], diff([1, 2, 2], [1, 2])), [1, 2]);
  assert.deepEqual(patch({ v: [1] }, diff({ v: [1] }, { v: { a: 1 } })), { v: { a: 1 } });
});

test('history survives a restart, and unusable history is dropped', () => {
  const first = createStore({ n: 0 });
  first.update((d) => {
    d.n = 1;
  });
  first.update(() => {});
  assert.equal(first.steps, 1, 'no-op edits add no step');
  const saved = JSON.parse(JSON.stringify(first.history()));
  const second = createStore(first.site, { history: saved });
  second.undo();
  assert.equal(second.site.n, 0);
  second.reset({ n: 5 }, saved);
  assert.ok(second.canUndo || second.canRedo);
  second.amend((d) => {
    d.n = 7;
  });
  assert.deepEqual([second.site.n, second.canUndo], [7, false]);
  const stale = createStore({ other: true }, { history: { past: [[{ path: ['a', 'b', 'c'], from: 1, to: 2 }]], future: [] } });
  stale.undo();
  assert.deepEqual([stale.site, stale.canUndo], [{ other: true }, false]);
});

/* ---------- languages and miniatures ---------- */

test('the editor language loads its dictionary, or stays English', async () => {
  setupDom();
  assert.equal(await setLanguage('de-DE', async () => ({ Save: 'Speichern' })), 'de');
  assert.equal(tr('Save'), 'Speichern');
  assert.equal(uiLanguage(), 'de');
  assert.equal(raw('Save').textContent, 'Save', 'owner text is never translated');
  assert.equal(raw(null).textContent, '');
  assert.equal(await setLanguage('fr', async () => null), 'en');
  assert.equal(await setLanguage('en', async () => {
    throw new Error('not needed');
  }), 'en');
  assert.equal(tr('Save'), 'Save');
});

test('miniatures are real renderings of the first screen', () => {
  const dom = setupDom();
  const site = normalizeSite({ ...createStarter('business', 'Mini'), media: MEDIA });
  site.pages[0].sections[0].image = 'photo';
  const html = thumbnailHtml(site, { asset: (p) => `blob:${p}` });
  assert.match(html, /blob:media\/photo/);
  assert.match(html, /engine\/fonts\//);
  assert.equal((html.match(/<section class="section/g) ?? []).length, 3);
  assert.match(thumbnailHtml(site), /Mini/);
  const el = thumbnail(site);
  const frame = el.querySelector('iframe');
  assert.deepEqual([frame.getAttribute('sandbox'), frame.style.width, frame.getAttribute('aria-hidden')], ['allow-same-origin', '1280px', 'true']);
  const watched = [];
  const window = {
    ResizeObserver: class {
      constructor(fn) {
        this.fn = fn;
      }
      observe(target) {
        watched.push(target);
        this.fn();
      }
    },
  };
  const holder = { clientWidth: 320 };
  const inner = { style: {} };
  fitThumbnail(window, holder, inner);
  assert.deepEqual([inner.style.transform, watched.length], ['scale(0.25)', 1]);
  assert.ok(dom);
});

/* ---------- business cards and PDF ---------- */

test('business cards come from the website and fit the printer’s size', () => {
  const resume = normalizeSite({ meta: { name: 'Site', description: 'x'.repeat(90), url: 'https://site.example.net/' }, pages: [{ sections: [createSection('resume', { name: 'Dana', headline: 'Baker', phone: '555', email: 'd@a.example' })] }] });
  assert.deepEqual(cardDetails(resume), { name: 'Dana', title: 'Baker', phone: '555', email: 'd@a.example', web: 'site.example.net', address: '', tagline: '' });
  const shop = normalizeSite({ meta: { name: 'Shop', description: 'Nice things' }, publish: { domain: 'shop.example.net' }, pages: [{ sections: [createSection('contact', { phone: '1', email: 'a@b.example', address: '1 St\nTown' })] }] });
  assert.deepEqual([cardDetails(shop).web, cardDetails(shop).address, cardDetails(shop).tagline, cardDetails(shop).title], ['shop.example.net', '1 St, Town', 'Nice things', '']);
  assert.equal(cardLink({ web: 'shop.example.net' }), 'https://shop.example.net');

  const size = CARD_PRESETS.vistaprint;
  const front = cardSvg(resume, { size, guides: true, dpi: 300 });
  assert.match(front, /width="1083" height="633"/, 'VistaPrint full-bleed size at 300 dpi');
  assert.match(front, /stroke="#e5007a"/);
  assert.match(front, /Dana/);
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  for (const layout of ['split', 'classic', 'centered', 'band']) {
    for (const withLogo of ['', logo]) {
      const svg = cardSvg(shop, { layout, tone: 'brand', logo: withLogo, details: { ...cardDetails(shop), title: 'Owner <&>' }, fontCss: '@font-face{}' });
      assert.doesNotMatch(svg, /NaN|undefined|<&>/);
      assert.equal(svg.includes('<image'), Boolean(withLogo));
      assert.match(svg, /<style>@font-face/);
    }
  }
  const back = cardSvg(shop, { side: 'back', qr: 'https://shop.example.net', details: cardDetails(shop) });
  assert.match(back, /<svg x="[\d.]+" y="[\d.]+" width="1040/);
  assert.match(cardSvg(shop, { side: 'back' }), /id="card-back|<svg x="0"/);
  assert.doesNotMatch(cardSvg(shop, { side: 'back', logo, details: { name: 'n', tagline: '' } }), /undefined/);
  const plain = normalizeSite({ design: { theme: 'marquee', art: 'off' } });
  assert.doesNotMatch(cardSvg(plain, { layout: 'split' }), /aria-hidden/);
  assert.doesNotMatch(cardSvg(shop, { logo: 'javascript:alert(1)' }), /<image/);
  const system = normalizeSite({ design: { fonts: 'system' } });
  assert.match(cardSvg(system, {}), /Georgia|Helvetica|system-ui/);
  assert.equal(cardPalette(shop, 'nonsense').bg, cardPalette(shop, 'plain').bg);
  assert.ok(cardPalette(normalizeSite({ design: { theme: 'midnight' } }), 'plain').bg);
  assert.equal(fitSize('abc', 100, 1000), 100);
  assert.ok(fitSize('a very long business name indeed', 100, 500) < 40);
  assert.ok(fitSize('日本語の名前', 100, 300, true) < fitSize('abcdef', 100, 300, true));
  assert.equal(fitSize('', 10, 100), 10);
});

test('print sheets stay on the page', () => {
  for (const sheet of Object.values(SHEETS)) {
    const places = sheetPlaces(sheet);
    assert.equal(places.length, 10);
    for (const p of places) assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.width <= sheet.page[0] + 1e-6 && p.y + p.height <= sheet.page[1] + 1e-6, sheet.label);
  }
  assert.deepEqual(sheetPlaces(SHEETS['avery-letter']).at(-1), { x: 4.25, y: 8.5, width: 3.5, height: 2 });
});

test('the PDF writer records exact sizes, trim and a valid index', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = createPdf({ images: [{ jpeg, width: 10, height: 5 }], pages: [
    { width: 259.92, height: 151.92, bleed: 3.96, place: [{ image: 0, x: 0, y: 0, width: 259.92, height: 151.92 }] },
    { width: 612, height: 792, place: [{ image: 0, x: 54, y: 36, width: 252, height: 144 }], marks: [[0, 0, 10, 0]] },
  ] });
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4') && text.endsWith('%%EOF\n'));
  assert.match(text, /\/TrimBox \[3\.96 3\.96 255\.96 147\.96\]/);
  assert.match(text, /q 252 0 0 144 54 612 cm \/I0 Do Q/);
  assert.match(text, /0 792 m 10 792 l S/);
  assert.equal(text.match(/\/Type \/Page /g).length, 2);
  const start = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(start, start + 4), 'xref');
  const offsets = [...text.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((at, i) => assert.equal(text.slice(at, at + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
});

test('a headline box shows highlights and answers like a text box', () => {
  const dom = setupDom();
  const out = [];
  const { area, element } = headlineEditor({ value: 'Honest *work*', label: 'Heading', onChange: (v) => out.push(v) });
  dom.window.document.body.append(element);
  assert.equal(area.querySelector('em.hl').textContent, 'work');
  assert.equal(area.value, 'Honest *work*');
  area.innerHTML = 'a<br><div><em class="hl"> b </em></div><!--x--><em> </em>*';
  assert.equal(accentText(area), 'a\n *b*  ');
  area.value = 'Plain words';
  const select = () => {
    const range = dom.window.document.createRange();
    range.setStart(area.firstChild, 0);
    range.setEnd(area.firstChild, 5);
    const selection = dom.window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };
  select();
  element.querySelector('[aria-label="Highlight"]').click();
  const fire = (type, init = {}) => {
    const event = new (type === 'keydown' ? dom.window.KeyboardEvent : dom.window.Event)(type, { bubbles: true, cancelable: true, ...init });
    area.dispatchEvent(event);
    return event;
  };
  assert.equal(area.value, '*Plain* words');
  // The shortcut for italics toggles the highlight off again.
  assert.ok(fire('keydown', { key: 'i', metaKey: true }).defaultPrevented);
  assert.equal(area.value, 'Plain words');
  assert.ok(fire('keydown', { key: 'Enter' }).defaultPrevented);
  assert.equal(fire('keydown', { key: 'x' }).defaultPrevented, false);
  area.textContent = 'x\n';
  fire('input');
  fire('keyup');
  fire('mouseup');
  area.textContent = '';
  fire('paste', { });
  fire('input');
  assert.equal(out.at(-1), '');
});

test('the panel’s formatting box keeps its buttons up to date', () => {
  const dom = setupDom();
  const el = richEditor({ value: 'Words', label: 'Text', onChange() {}, ask: async () => '' });
  dom.window.document.body.append(el);
  for (const type of ['keyup', 'mouseup']) el.querySelector('.rich__area').dispatchEvent(new dom.window.Event(type));
  assert.equal(el.querySelector('[aria-label="Bold"]').getAttribute('aria-pressed'), 'false');
});

test('the toolbar shows what is in use where the caret is', () => {
  const dom = setupDom('<!doctype html><body><div id="a"><ul class="t-center"><li><strong>bold</strong></li></ul></div></body>');
  const area = dom.window.document.getElementById('a');
  const formatter = createFormatter(area, { changed() {}, ask: async () => '' });
  assert.equal(formatter.active().size, 0, 'nothing selected');
  const range = dom.window.document.createRange();
  range.selectNodeContents(area.querySelector('strong'));
  dom.window.getSelection().addRange(range);
  assert.deepEqual([...formatter.active()].sort(), ['bold', 'bullets', 'center']);
  assert.equal(formatter.busy, false);
  assert.equal(formatter.shortcut({ metaKey: true, key: 'q', preventDefault() {} }), false);
});

test('the floating bar sits beside the words and hides when they scroll away', () => {
  const dom = setupDom('<!doctype html><body><iframe></iframe></body>');
  const frame = dom.window.document.querySelector('iframe');
  const bar = createFormatBar({ frame });
  dom.window.document.body.append(bar.el);
  const box = (top, bottom, left = 100, right = 900) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
  frame.getBoundingClientRect = () => box(100, 700);
  Object.defineProperty(frame, 'offsetWidth', { value: 400 });
  Object.defineProperty(bar.el, 'offsetHeight', { value: 40 });
  Object.defineProperty(bar.el, 'offsetWidth', { value: 300 });
  const at = (rect) => ({ getBoundingClientRect: () => rect });
  bar.place();
  bar.sync();
  const toolbar = dom.window.document.createElement('div');
  let synced = 0;
  toolbar.sync = () => synced++;
  // Scaled to twice its size: 100px inside the frame is 200px on screen.
  bar.show(at(box(100, 130, 10, 50)), toolbar);
  assert.deepEqual([bar.el.hidden, bar.el.style.top, bar.el.style.left], [false, '250px', '120px']);
  bar.sync();
  assert.equal(synced, 1);
  bar.show(at(box(2, 20, 400, 450)), toolbar);
  assert.equal(bar.el.style.top, '150px', 'no room above, so below');
  assert.equal(bar.el.style.left, '590px', 'kept inside the preview');
  bar.show(at(box(900, 950)), toolbar);
  assert.equal(bar.el.style.visibility, 'hidden');
  bar.hide();
  assert.ok(bar.el.hidden && !bar.el.children.length);
});
