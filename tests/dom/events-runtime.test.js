import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initEvents } from '../../engine/runtime-events.js';
import { setupDom, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const T = 'T'.repeat(43);

function setup(sections, answer, { hash = '', noStorage = false } = {}) {
  const site = normalizeSite({ meta: { name: 'Rosa', language: 'en', description: 'x' }, edge: { url: EDGE }, pages: [{ id: 'home', title: 'Home', sections }] });
  const html = renderPage(site, site.pages[0], { asset: (p) => p, page: () => '', today: '2026-12-02' });
  const dom = setupDom(html, `https://rosa.example/book/${hash}`);
  const { window } = dom;
  const { document } = window;
  if (noStorage) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  const calls = [];
  window.fetch = async (url, init = {}) => {
    calls.push({ url: url.replace(EDGE, ''), method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    const [status, data] = await answer(url.replace(EDGE, ''), init.method, init.body ? JSON.parse(init.body) : undefined);
    return { ok: status < 400, status, json: async () => (data === 'bad' ? Promise.reject(new Error('x')) : data) };
  };
  initEvents(window);
  const q = (selector) => document.querySelector(selector);
  const type = (selector, value) => { const el = q(selector); el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const submit = (form) => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  return { window, document, calls, q, type, submit, text: () => document.body.textContent };
}

const AVAILABILITY = { title: 'x', days: [
  { day: '2026-12-07', slots: [{ time: '09:00', left: 1 }, { time: '10:00', left: 0 }] },
  { day: '2026-12-08', slots: [] },
  { day: '2026-12-09', slots: [{ time: '13:30', left: 3, rooms: [{ name: 'Room A', left: 0 }, { name: 'Room B', left: 3 }] }] },
] };
const BOOKING = [{ type: 'booking', id: 's_book', hours: 'Mon 9-10', zone: 'UTC' }];

test('booking: pick a day and a time, fill in the form, and get a link to cancel', async () => {
  const t = setup(BOOKING, (url, method) => (method === 'GET' ? [200, AVAILABILITY] : [201, { ok: true, token: T }]));
  await until(() => t.q('.book__days button'), 'days');
  assert.equal(t.calls[0].url, '/b/s_book?days=28');
  const buttons = [...t.document.querySelectorAll('.book__days button')];
  assert.equal(buttons.length, 2, 'a day with nothing free is not offered');
  buttons[0].click();
  assert.deepEqual([...t.document.querySelectorAll('.book__times button')].map((b) => b.textContent), ['9:00 AM'], 'full times are not offered');
  assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
  t.q('.book__times button').click();
  assert.match(t.q('.book__chosen').textContent, /Monday, December 7, 2026, 9:00 AM/);
  assert.equal(t.q('select[name=resource]'), null);
  // Choosing another time replaces the form, it does not add a second.
  t.q('.book__times button').click();
  assert.equal(t.document.querySelectorAll('.book__form').length, 1);
  t.type('input[name=name]', ' Ann ');
  t.type('input[name=email]', 'ann@example.com');
  t.type('textarea[name=note]', 'hi');
  t.submit(t.q('.book__form'));
  await until(() => t.q('.help__link'), 'confirmation');
  assert.equal(t.calls.at(-1).method, 'POST');
  assert.deepEqual(t.calls.at(-1).body, { day: '2026-12-07', time: '09:00', resource: '', name: 'Ann', email: 'ann@example.com', phone: '', note: 'hi', _hp: '' });
  assert.match(t.text(), /Thank you\. Your booking is confirmed\./);
  assert.equal(t.q('.help__link').value, `https://rosa.example/book/#cancel=${T}`);
  t.q('.help__link').dispatchEvent(new t.window.Event('focus'));
});

test('booking: rooms are chosen from the ones still free, and a slot taken meanwhile is explained', async () => {
  const t = setup(BOOKING, (url, method) => (method === 'GET' ? [200, AVAILABILITY] : [409, { error: 'unavailable' }]));
  await until(() => t.q('.book__days button'));
  [...t.document.querySelectorAll('.book__days button')][1].click();
  t.q('.book__times button').click();
  assert.deepEqual([...t.document.querySelectorAll('select[name=resource] option')].map((o) => o.value), ['Room B']);
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('.book__form'));
  await until(() => /just taken/.test(t.text()), 'the message');
  assert.equal(t.calls.at(-1).body.resource, 'Room B');
  assert.equal(t.q('.book__form button[type=submit]').disabled, false, 'the visitor may try again');
});

test('booking: no free times, or a server that is down, is said plainly', async () => {
  const none = setup(BOOKING, () => [200, { days: [{ day: '2026-12-07', slots: [] }] }]);
  await until(() => /no free times/.test(none.text()), 'empty');
  const down = setup(BOOKING, () => [500, 'bad']);
  await until(() => /Something went wrong/.test(down.text()), 'error');
});

test('booking: a cancel link asks, then cancels', async () => {
  const ok = setup(BOOKING, () => [200, { ok: true }], { hash: `#cancel=${T}` });
  assert.equal(ok.calls.length, 0, 'nothing is loaded for a cancel link');
  ok.q('.book button').click();
  await until(() => /was cancelled/.test(ok.text()), 'cancelled');
  assert.deepEqual(ok.calls[0], { url: '/b/s_book/cancel', method: 'POST', body: { token: T } });
  const missing = setup(BOOKING, () => [404, { error: 'not_found' }], { hash: `#cancel=${T}` });
  missing.q('.book button').click();
  await until(() => /could not find that booking/.test(missing.text()), 'not found');
  assert.equal(missing.q('.book button').disabled, false);
});

const RSVP = [{ type: 'rsvp', id: 's_rsvp', maxGuests: '3', meals: 'Beef\nFish' }];

test('RSVP: plus-ones appear as the count grows, and the answer is sent with their meals', async () => {
  const t = setup(RSVP, () => [201, { ok: true }]);
  const persons = [...t.document.querySelectorAll('[data-person]')];
  assert.equal(persons.every((p) => p.hidden), true);
  t.type('select[name=guests]', '3');
  assert.equal(persons.every((p) => !p.hidden), true);
  t.type('select[name=guests]', '2');
  assert.deepEqual(persons.map((p) => p.hidden), [false, true]);
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.type('select[name=meal]', 'Fish');
  t.type('input[name=guest0]', ' Bo ');
  t.type('select[name=meal0]', 'Beef');
  t.type('textarea[name=note]', 'nuts');
  t.submit(t.q('form'));
  await until(() => /We have your answer/.test(t.text()), 'thanks');
  assert.deepEqual(t.calls[0].body, { name: 'Ann', email: 'ann@example.com', attending: 'yes', meal: 'Fish', party: [{ name: 'Bo', meal: 'Beef' }], note: 'nuts', _hp: '' });
  // Saying no hides the questions and sends nobody else.
  const radio = t.q('input[value=no]');
  radio.checked = true;
  radio.dispatchEvent(new t.window.Event('change', { bubbles: true }));
  assert.equal(t.q('[data-yes]').hidden, true);
  t.submit(t.q('form'));
  await until(() => t.calls.length === 2, 'second answer');
  assert.deepEqual([t.calls[1].body.attending, t.calls[1].body.party, t.calls[1].body.meal], ['no', [], '']);
});

test('RSVP: a full or closed list is explained; a guest alone has no extras', async () => {
  let error = 'full';
  const t = setup(RSVP, () => [409, { error }]);
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('form'));
  await until(() => /no more room/.test(t.text()), 'full');
  error = 'closed';
  t.submit(t.q('form'));
  await until(() => /answers are closed/.test(t.text()), 'closed');
  error = 'odd';
  t.submit(t.q('form'));
  await until(() => /Something went wrong/.test(t.text()), 'other');

  const solo = setup([{ type: 'rsvp', id: 'r', maxGuests: '1', meals: '' }], () => [201, { ok: true }]);
  solo.type('input[name=name]', 'Ann');
  solo.type('input[name=email]', 'ann@example.com');
  solo.submit(solo.q('form'));
  await until(() => /We have your answer/.test(solo.text()), 'thanks');
  assert.deepEqual(solo.calls[0].body.party, []);
  assert.equal(solo.calls[0].body.meal, '');
});

const TICKETS = [{ type: 'eventtickets', id: 's_tix', types: [{ name: 'Early', price: '$10', limit: '2', perOrder: '5' }, { name: 'General', price: '$20' }, { name: 'Kids', free: true }] }];
const TYPES = { types: [
  { key: 'early', name: 'Early', price: '$10', free: false, left: 0, perOrder: 5 },
  { key: 'general', name: 'General', price: '$20', free: false, left: 3, perOrder: 5, payUrl: 'https://pay.example/x' },
  { key: 'kids', name: 'Kids', price: '', free: true, left: null, perOrder: 2 },
] };

test('tickets: sold-out types are greyed, quantities follow what is left, and the code is shown with a payment link', async () => {
  const t = setup(TICKETS, (url, method) => (method === 'GET' ? [200, TYPES] : [201, { ok: true, token: T, code: 'ABCD2345', status: 'unpaid', payUrl: 'https://pay.example/x' }]));
  await until(() => t.q('select[name=type]'), 'form');
  const options = [...t.document.querySelectorAll('select[name=type] option')];
  assert.deepEqual(options.map((o) => [o.textContent, o.disabled]), [['Early · $10 · Sold out', true], ['General · $20 · 3 left', false], ['Kids · Free', false]]);
  assert.equal(t.q('select[name=type]').value, 'general');
  assert.equal(t.document.querySelectorAll('select[name=quantity] option').length, 3);
  t.type('select[name=type]', 'kids');
  assert.equal(t.document.querySelectorAll('select[name=quantity] option').length, 2);
  t.type('select[name=type]', 'general');
  t.type('select[name=quantity]', '2');
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('form'));
  await until(() => t.q('.tix__code'), 'receipt');
  assert.deepEqual(t.calls.at(-1).body, { type: 'general', quantity: 2, name: 'Ann', email: 'ann@example.com', _hp: '' });
  assert.match(t.q('.tix__code').textContent, /ABCD2345/);
  assert.match(t.text(), /General × 2/);
  assert.equal(t.q('a.btn').href, 'https://pay.example/x');
  assert.equal(t.q('.help__link').value, `https://rosa.example/book/#ticket=${T}`);
});

test('tickets: sold out, refused, a free ticket and a ticket link', async () => {
  const gone = setup(TICKETS, () => [200, { types: [{ key: 'a', name: 'A', left: 0, perOrder: 1 }] }]);
  await until(() => /Sold out/.test(gone.text()), 'sold out');
  assert.equal(gone.q('form'), null);

  let order = [409, { error: 'sold_out' }];
  const t = setup(TICKETS, (url, method) => (method === 'GET' ? [200, TYPES] : order));
  await until(() => t.q('form'));
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('form'));
  await until(() => /not enough tickets/.test(t.text()), 'refused');
  order = [201, { ok: true, token: T, code: 'ZZZZ2222', status: 'confirmed', payUrl: '' }];
  t.submit(t.q('form'));
  await until(() => t.q('.tix__code'), 'receipt');
  assert.equal(t.q('a.btn'), null, 'no payment link for a free ticket');

  const link = setup(TICKETS, () => [200, { ticket: 'General', quantity: 2, code: 'QQQQ3333', status: 'unpaid', payUrl: 'http://insecure.example' }], { hash: `#ticket=${T}` });
  await until(() => link.q('.tix__code'), 'ticket');
  assert.equal(link.calls[0].url, `/tix/s_tix/${T}`);
  assert.equal(link.q('a.btn'), null, 'only https payment links are offered');
  const lost = setup(TICKETS, () => [404, { error: 'not_found' }], { hash: `#ticket=${T}` });
  await until(() => /could not find that ticket/.test(lost.text()), 'lost');
  const down = setup(TICKETS, () => [500, 'bad']);
  await until(() => /Something went wrong/.test(down.text()), 'down');
});

const REGISTRY = [{ type: 'registry', id: 's_gifts', items: [{ name: 'Pan', url: 'https://shop.example/pan', wanted: '1' }, { name: 'Towels', wanted: '3' }, { name: 'Rug', wanted: '1' }, { name: 'Lamp', wanted: '1' }, { name: 'Vase', wanted: '1' }] }];
const GIFTS = (over = {}) => ({ items: [
  { key: 'pan', wanted: 1, reserved: 0, purchased: 0, left: 1 },
  { key: 'towels', wanted: 4, reserved: 1, purchased: 1, left: 2 },
  { key: 'rug', wanted: 1, reserved: 1, purchased: 0, left: 0 },
  { key: 'lamp', wanted: 1, reserved: 0, purchased: 1, left: 0 },
  { key: 'other', wanted: 1, reserved: 0, purchased: 0, left: 1 },
], ...over });

test('registry: each gift says what is left, and a guest reserves one with their name', async () => {
  let gifts = GIFTS();
  const t = setup(REGISTRY, (url, method) => (method === 'GET' ? [200, gifts] : [201, { ok: true, token: T }]));
  await until(() => t.q('.gift__status'), 'gifts');
  const states = [...t.document.querySelectorAll('.gift__status')].map((p) => p.textContent);
  assert.deepEqual(states, ['Available', '2 of 4 chosen', 'Reserved', 'Bought'], 'a gift the server has not heard of is left as it is');
  const pan = t.q('[data-gift=pan]');
  [...pan.querySelectorAll('button')].find((b) => b.textContent === 'Reserve this gift').click();
  assert.equal(pan.querySelector('select[name=quantity]'), null, 'one gift needs no number');
  pan.querySelector('input[name=name]').value = 'Ann';
  pan.querySelector('input[name=email]').value = 'ann@example.com';
  gifts = GIFTS({ items: [{ key: 'pan', wanted: 1, reserved: 1, purchased: 0, left: 0 }] });
  t.submit(pan.querySelector('form'));
  await until(() => t.calls.some((c) => c.method === 'POST'), 'claim');
  assert.deepEqual(t.calls.find((c) => c.method === 'POST'), { url: '/gift/s_gifts/item/pan', method: 'POST', body: { kind: 'reserved', quantity: 1, name: 'Ann', email: 'ann@example.com', _hp: '' } });
  // The choice is remembered on this device, so it can be changed.
  await until(() => [...pan.querySelectorAll('button')].some((b) => b.textContent === 'Give it back'), 'change buttons');
  assert.deepEqual([...pan.querySelectorAll('button')].map((b) => b.textContent), ['Mark as bought', 'Give it back']);
  const towels = t.q('[data-gift=towels]');
  [...towels.querySelectorAll('button')].find((b) => b.textContent === 'I bought this gift').click();
  t.window.document.querySelector('[data-gift=towels] input[name=name]').value = 'Bo';
  assert.equal(towels.querySelectorAll('select[name=quantity] option').length, 2);
});

test('registry: reserved becomes bought, can be given back, and a gift taken meanwhile is explained', async () => {
  let gifts = GIFTS();
  let answer = [201, { ok: true, token: T }];
  const t = setup(REGISTRY, (url, method) => (method === 'GET' ? [200, gifts] : answer));
  await until(() => t.q('.gift__status'));
  const pan = () => t.q('[data-gift=pan]');
  const press = (text) => [...pan().querySelectorAll('button')].find((b) => b.textContent === text).click();
  const confirm = () => {
    pan().querySelector('input[name=name]').value = 'Ann';
    pan().querySelector('input[name=email]').value = 'ann@example.com';
    t.submit(pan().querySelector('form'));
  };
  answer = [409, { error: 'taken' }];
  press('Reserve this gift');
  confirm();
  await until(() => /someone just chose/.test(t.text()), 'taken');
  answer = [201, { ok: true, token: T }];
  gifts = GIFTS({ items: [{ key: 'pan', wanted: 1, reserved: 1, purchased: 0, left: 0 }] });
  confirm();
  await until(() => [...pan().querySelectorAll('button')].some((b) => b.textContent === 'Mark as bought'), 'reserved');
  press('Mark as bought');
  await until(() => t.calls.some((c) => c.url.endsWith('/change') && c.body.kind === 'purchased'), 'purchased');
  gifts = GIFTS({ items: [{ key: 'pan', wanted: 1, reserved: 0, purchased: 1, left: 0 }] });
  await until(() => [...pan().querySelectorAll('button')].map((b) => b.textContent).join() === 'Give it back', 'only give back');
  gifts = GIFTS();
  press('Give it back');
  await until(() => [...pan().querySelectorAll('button')].some((b) => b.textContent === 'Reserve this gift'), 'released');
  // A server that cannot be reached leaves the page as it was.
  answer = [500, { error: 'server' }];
  press('Reserve this gift');
  confirm();
  await until(() => /Something went wrong/.test(t.text()), 'failure');
});

test('registry: without browser storage the choice is simply not remembered, and a down server is quiet', async () => {
  const t = setup(REGISTRY, (url, method) => (method === 'GET' ? [200, GIFTS()] : [201, { ok: true, token: T }]), { noStorage: true });
  await until(() => t.q('.gift__status'));
  const pan = t.q('[data-gift=pan]');
  [...pan.querySelectorAll('button')][0].click();
  pan.querySelector('input[name=name]').value = 'Ann';
  pan.querySelector('input[name=email]').value = 'ann@example.com';
  t.submit(pan.querySelector('form'));
  await until(() => t.calls.filter((c) => c.method === 'GET').length === 2, 'reload');
  const down = setup(REGISTRY, () => [500, 'bad']);
  await until(() => down.calls.length === 1, 'asked');
  assert.equal(down.document.querySelector('.gift__status'), null);
});

test('registry: a change that cannot be saved says so and keeps the buttons', async () => {
  let change = [200, { ok: true }];
  const t = setup(REGISTRY, (url, method) => (method === 'GET' ? [200, GIFTS()] : url.endsWith('/change') ? change : [201, { ok: true, token: T }]));
  await until(() => t.q('.gift__status'));
  const pan = () => t.q('[data-gift=pan]');
  [...pan().querySelectorAll('button')][0].click();
  pan().querySelector('input[name=name]').value = 'Ann';
  pan().querySelector('input[name=email]').value = 'ann@example.com';
  t.submit(pan().querySelector('form'));
  await until(() => [...pan().querySelectorAll('button')].some((b) => b.textContent === 'Give it back'), 'change buttons');
  change = [500, { error: 'server' }];
  [...pan().querySelectorAll('button')].find((b) => b.textContent === 'Give it back').click();
  await until(() => /Something went wrong/.test(pan().textContent), 'message');
  assert.equal([...pan().querySelectorAll('button')].find((b) => b.textContent === 'Give it back').disabled, false);
});
