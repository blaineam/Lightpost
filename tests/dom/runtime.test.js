import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initSite, runtimeScript } from '../../engine/runtime.js';
import { setupDom } from '../helpers.js';

const PAGE = `<!doctype html><body>
<details class="menu-toggle"><summary>Menu</summary><a href="#x">x</a></details>
<div data-reveal id="a"></div><div data-reveal id="b"></div>
<div data-embed="https://www.youtube-nocookie.com/embed/abc" data-title="Film"><a class="embed__play" href="https://youtu.be/abc"><span id="play">Play</span></a></div>
<a data-lightbox="g1" href="https://s/one.jpg" data-caption="First"><img alt="One"></a>
<a data-lightbox="g1" href="https://s/two.jpg"><img alt="Two"></a>
<a data-lightbox="g2" href="https://s/other.jpg"><img alt="Other"></a>
</body>`;

function setup({ observe = true, dialogs = true, page = PAGE } = {}) {
  const dom = setupDom(page);
  const { window } = dom;
  const observed = [];
  let notify;
  if (observe) {
    window.IntersectionObserver = class {
      constructor(callback) {
        notify = callback;
      }
      observe(el) {
        observed.push(el);
      }
      unobserve(el) {
        observed.splice(observed.indexOf(el), 1);
      }
    };
  }
  if (dialogs) {
    window.HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    window.HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  } else {
    delete window.HTMLDialogElement.prototype.showModal;
  }
  initSite(window);
  const click = (el, init = {}) => {
    const event = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    return event;
  };
  const key = (el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  return { window, document: window.document, observed, notify: (e) => notify(e), click, key };
}

test('content reveals as it scrolls into view', () => {
  const { document, observed, notify } = setup();
  assert.ok(document.body.classList.contains('reveal-ready'));
  assert.equal(observed.length, 2);
  const [a, b] = [document.getElementById('a'), document.getElementById('b')];
  notify([{ isIntersecting: true, target: a }, { isIntersecting: false, target: b }]);
  assert.ok(a.classList.contains('is-in') && !b.classList.contains('is-in'));
  assert.equal(observed.length, 1);
});

test('a sortable table sorts by a column, both ways, and back to the written order', () => {
  const rows = [['Pear', '$10.00'], ['apple', '$9.50'], ['Fig', '(3)'], ['Plum', '2 days']];
  const page = `<table data-sort><thead><tr><th>Fruit</th><th>Price</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table>`;
  const { document, click } = setup({ page });
  const order = () => [...document.querySelectorAll('tbody tr')].map((tr) => tr.cells[0].textContent).join(',');
  const [fruit, price] = [...document.querySelectorAll('th')];
  assert.equal(fruit.getAttribute('aria-sort'), 'none');
  click(fruit.querySelector('button'));
  assert.equal(order(), 'apple,Fig,Pear,Plum');
  assert.equal(fruit.getAttribute('aria-sort'), 'ascending');
  click(fruit.querySelector('button'));
  assert.equal(order(), 'Plum,Pear,Fig,apple');
  assert.equal(fruit.getAttribute('aria-sort'), 'descending');
  click(price.querySelector('button'));
  assert.equal(fruit.getAttribute('aria-sort'), 'none', 'only one column is sorted at a time');
  assert.equal(order(), 'Fig,apple,Pear,Plum'.replace('Plum', 'Plum'), 'numbers sort as numbers, words after');
  click(price.querySelector('button'));
  click(price.querySelector('button'));
  assert.equal(order(), 'Pear,apple,Fig,Plum', 'the third tap restores the written order');
});

test('a searchable table hides rows that do not match, and says so', () => {
  const page = '<div data-filter hidden><input type="search"><p class="table-filter__none" hidden>none</p><p data-count="{n} shown"></p></div><div><table><tbody><tr><td>Red apple</td></tr><tr><td>Green pear</td></tr></tbody></table></div>';
  const { document } = setup({ page });
  const input = document.querySelector('input');
  const rows = [...document.querySelectorAll('tr')];
  assert.equal(document.querySelector('[data-filter]').hidden, false);
  const type = (v) => { input.value = v; input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true })); };
  type('GREEN pe');
  assert.deepEqual(rows.map((r) => r.hidden), [true, false]);
  assert.equal(document.querySelector('[data-count]').textContent, '1 shown');
  type('zzz');
  assert.equal(document.querySelector('.table-filter__none').hidden, false);
  type('');
  assert.deepEqual(rows.map((r) => r.hidden), [false, false]);
  assert.equal(document.querySelector('[data-count]').textContent, '');
});

test('a table filter with no table beside it is left alone', () => {
  const { document } = setup({ page: '<div data-filter hidden><input></div>' });
  assert.equal(document.querySelector('[data-filter]').hidden, true);
});

test('dates sort by the day they name, whatever way they are written', () => {
  const rows = ['5 March 2026', '2026-01-09', 'Feb 3, 2026', 'Soon', 'Smarch 3, 2026'];
  const page = `<table data-sort><thead><tr><th>When</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r}</td></tr>`).join('')}</tbody></table>`;
  const { document, click } = setup({ page });
  click(document.querySelector('th button'));
  assert.deepEqual([...document.querySelectorAll('tbody td')].map((td) => td.textContent), ['2026-01-09', 'Feb 3, 2026', '5 March 2026', 'Smarch 3, 2026', 'Soon']);
});

test('a table without a sort switch is left alone', () => {
  const { document } = setup({ page: '<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>' });
  assert.equal(document.querySelector('button'), null);
});

test('without IntersectionObserver nothing is ever hidden', () => {
  const { document } = setup({ observe: false });
  assert.ok(!document.body.classList.contains('reveal-ready'));
});

test('video players load only when asked', () => {
  const { document, click } = setup();
  assert.equal(document.querySelector('iframe'), null);
  assert.equal(click(document.getElementById('play'), { metaKey: true }).defaultPrevented, false);
  assert.equal(document.querySelector('iframe'), null);
  assert.ok(click(document.getElementById('play')).defaultPrevented);
  const frame = document.querySelector('iframe');
  assert.equal(frame.src, 'https://www.youtube-nocookie.com/embed/abc');
  assert.equal(frame.title, 'Film');
  assert.equal(frame.referrerPolicy, 'strict-origin-when-cross-origin');
});

test('the phone menu closes with Escape, outside taps and link taps', () => {
  const { document, click, key } = setup();
  const menu = document.querySelector('.menu-toggle');
  key(document.body, 'Escape');
  menu.open = true;
  key(document.body, 'a');
  assert.ok(menu.open);
  key(document.body, 'Escape');
  assert.ok(!menu.open);
  menu.open = true;
  click(menu);
  assert.ok(menu.open);
  click(document.body);
  assert.ok(!menu.open);
  menu.open = true;
  click(menu.querySelector('a'));
  assert.ok(!menu.open);
});

test('photo viewer: open, step through its own gallery, swipe and close', () => {
  const { window, document, click, key } = setup();
  const [one] = document.querySelectorAll('[data-lightbox="g1"]');
  assert.equal(click(one, { ctrlKey: true }).defaultPrevented, false);
  assert.ok(click(one.querySelector('img')).defaultPrevented);
  const dialog = document.querySelector('dialog.lightbox');
  const img = dialog.querySelector('img');
  const state = () => [img.src, img.alt, dialog.querySelector('.lightbox__caption').textContent, dialog.querySelector('.lightbox__count').textContent];
  assert.deepEqual(state(), ['https://s/one.jpg', 'One', 'First', '1 / 2']);
  click(dialog.querySelector('[data-act=next]'));
  assert.deepEqual(state(), ['https://s/two.jpg', 'Two', '', '2 / 2']);
  click(dialog.querySelector('[data-act=next]'));
  assert.equal(state()[3], '1 / 2', 'wraps around');
  click(dialog.querySelector('[data-act=prev]'));
  assert.equal(state()[3], '2 / 2');
  key(dialog, 'ArrowLeft');
  assert.equal(state()[3], '1 / 2');
  key(dialog, 'ArrowRight');
  assert.equal(state()[3], '2 / 2');
  const pointer = (type, x) => {
    const event = new window.Event(type, { bubbles: true });
    event.clientX = x;
    dialog.dispatchEvent(event);
  };
  pointer('pointerdown', 200);
  pointer('pointerup', 80);
  assert.equal(state()[3], '1 / 2', 'swipe left goes forward');
  pointer('pointerdown', 80);
  pointer('pointerup', 200);
  assert.equal(state()[3], '2 / 2');
  pointer('pointerdown', 80);
  pointer('pointerup', 90);
  pointer('pointerup', 900);
  assert.equal(state()[3], '2 / 2', 'taps and stray releases do nothing');
  click(dialog.querySelector('[data-act=close]'));
  assert.ok(!dialog.open);
  click(one);
  assert.equal(document.querySelectorAll('dialog').length, 1, 'viewer is reused');
});

test('without dialog support photo links behave like ordinary links', () => {
  const { document, click } = setup({ dialogs: false });
  assert.equal(click(document.querySelector('[data-lightbox]')).defaultPrevented, false);
});

test('the shipped script is self-contained', () => {
  const dom = setupDom(PAGE);
  // Runs with nothing but `window`, exactly as on a published site.
  new Function('window', runtimeScript())(dom.window);
  assert.match(runtimeScript(), /^\(function \(\) \{\nfunction enhance\(window, scope\)/);
  assert.doesNotMatch(runtimeScript(), /createUnlocker/, 'unlock code ships only when a site needs it');
  const withLocks = setupDom(PAGE);
  new Function('window', runtimeScript({ locks: true }))(withLocks.window);
});

test('mega menus open one at a time and close with Escape, outside taps and link taps', () => {
  const panel = (name) => `<li><details class="mega"><summary>${name}</summary><div class="mega__panel"><a href="#${name}">Go</a></div></details></li>`;
  const { document, click, key } = setup({ page: `<!doctype html><body><nav class="nav"><ul>${panel('a')}${panel('b')}</ul></nav><p id="out">x</p></body>` });
  const [a, b] = document.querySelectorAll('.mega');
  key(document.body, 'Escape');
  a.open = true;
  a.dispatchEvent(new document.defaultView.Event('toggle'));
  b.open = true;
  b.dispatchEvent(new document.defaultView.Event('toggle'));
  assert.ok(!a.open && b.open, 'opening one closes the other');
  b.dispatchEvent(new document.defaultView.Event('toggle'));
  click(b.querySelector('.mega__panel'));
  assert.ok(b.open, 'a tap inside keeps it open');
  key(document.body, 'x');
  assert.ok(b.open);
  key(document.body, 'Escape');
  assert.ok(!b.open);
  a.open = true;
  click(document.getElementById('out'));
  assert.ok(!a.open);
  a.open = true;
  click(a.querySelector('a'));
  assert.ok(!a.open);
});
