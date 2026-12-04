import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { qrLite } from '../../engine/qr-lite.js';
import { initEvents } from '../../engine/runtime-events.js';
import { setupDom, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const T = 'T'.repeat(43);

function setup(sections, answer, { hash = '', noStorage = false, language = 'en', noQr = false } = {}) {
  const site = normalizeSite({ meta: { name: 'Rosa', language, description: 'x' }, edge: { url: EDGE }, pages: [{ id: 'home', title: 'Home', sections }] });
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
  if (noQr) initEvents(window);
  else initEvents(window, qrLite);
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
  assert.deepEqual([...t.document.querySelectorAll('.book__times button')].map((b) => b.textContent), ['9:00 AM', '10:00 AM · Full'], 'full times are shown as full');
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
  assert.deepEqual(t.calls.at(-1).body, { lang: 'en', day: '2026-12-07', time: '09:00', resource: '', name: 'Ann', email: 'ann@example.com', phone: '', note: 'hi', _hp: '' });
  assert.match(t.text(), /Thank you\. Your booking is confirmed\./);
  assert.equal(t.q('.help__link').value, `https://rosa.example/book/#manage=${T}`);
  assert.match(t.document.getElementById(t.q('.help__link').getAttribute('aria-labelledby')).textContent, /open this link/, 'the link box is named by the sentence above it');
  assert.match(t.q('a[download]').href, /^data:text\/calendar/);
  assert.equal(t.document.activeElement.textContent, 'Thank you. Your booking is confirmed.', 'focus moves to the confirmation');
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

const MINE = { title: 'Consultations', slot: 60, zone: 'UTC', resources: [], day: '2026-12-07', time: '09:00', resource: '', name: 'Ann' };

test('booking: the link a guest keeps shows the booking, with a calendar file, and cancels it', async () => {
  const ok = setup(BOOKING, (url, method) => (method === 'GET' ? [200, MINE] : [200, { ok: true }]), { hash: `#manage=${T}` });
  await until(() => ok.q('.book__chosen'), 'the booking');
  assert.equal(ok.calls[0].url, `/b/s_book/${T}`);
  assert.match(ok.q('.book__chosen').textContent, /Monday, December 7, 2026, 9:00 AM/);
  const ics = decodeURIComponent(ok.q('a[download]').href.split(',')[1]);
  assert.match(ics, /DTSTART:20261207T090000\r\nDTEND:20261207T100000\r\nSUMMARY:Consultations/);
  [...ok.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Cancel this booking').click();
  await until(() => /was cancelled/.test(ok.text()), 'cancelled');
  assert.deepEqual(ok.calls.at(-1), { url: '/b/s_book/cancel', method: 'POST', body: { lang: 'en', token: T } });
  // Links from before the manage page was added still work.
  const old = setup(BOOKING, () => [200, MINE], { hash: `#cancel=${T}` });
  await until(() => old.q('.book__chosen'), 'old link');
  const missing = setup(BOOKING, (url, method) => (method === 'GET' ? [404, { error: 'not_found' }] : [404, { error: 'not_found' }]), { hash: `#manage=${T}` });
  await until(() => /could not find that booking/.test(missing.text()), 'not found');
  // A booking that cannot be cancelled says so and keeps the button.
  const stuck = setup(BOOKING, (url, method) => (method === 'GET' ? [200, { ...MINE, resource: 'Room B', title: '' }] : [404, { error: 'not_found' }]), { hash: `#manage=${T}` });
  await until(() => stuck.q('.book__chosen'));
  assert.match(stuck.q('.book__chosen').textContent, /Room B/);
  const cancel = [...stuck.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Cancel this booking');
  cancel.click();
  await until(() => /could not find that booking/.test(stuck.text()), 'cancel refused');
  assert.equal(cancel.disabled, false);
});

test('booking: a guest changes the time of the booking they hold', async () => {
  let move = [200, { ok: true, day: '2026-12-09', time: '13:30', resource: 'Room B' }];
  const t = setup(BOOKING, (url, method) => (method === 'GET' ? [200, url.includes('?') ? AVAILABILITY : MINE] : move), { hash: `#manage=${T}` });
  await until(() => t.q('.book__chosen'));
  const change = [...t.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Change the time');
  change.click();
  await until(() => t.q('.book__days button'), 'times');
  // A full time cannot be moved to, and no waiting list is offered while changing.
  [...t.document.querySelectorAll('.book__days button')][0].click();
  [...t.document.querySelectorAll('.book__times button')][1].click();
  assert.match(t.text(), /just taken/);
  assert.equal(t.q('.wait'), null);
  [...t.document.querySelectorAll('.book__days button')][1].click();
  t.q('.book__times button').click();
  assert.equal(t.q('input[name=name]'), null, 'no details are asked again');
  t.submit(t.q('.book__form'));
  await until(() => /was moved/.test(t.text()), 'moved');
  assert.deepEqual(t.calls.at(-1), { url: '/b/s_book/move', method: 'POST', body: { lang: 'en', token: T, day: '2026-12-09', time: '13:30', resource: 'Room B' } });
  assert.match(t.q('.book__chosen').textContent, /Wednesday, December 9, 2026, 1:30 PM · Room B/);
});

test('booking: a time that cannot be moved to is explained, and the list may not load', async () => {
  let move = [409, { error: 'unavailable' }];
  const t = setup(BOOKING, (url, method) => (method === 'GET' ? [200, url.includes('?') ? AVAILABILITY : MINE] : move), { hash: `#manage=${T}` });
  await until(() => t.q('.book__chosen'));
  [...t.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Change the time').click();
  await until(() => t.q('.book__days button'));
  [...t.document.querySelectorAll('.book__days button')][0].click();
  t.q('.book__times button').click();
  t.submit(t.q('.book__form'));
  await until(() => /just taken/.test(t.q('.book__form .form__status').textContent), 'refused');
  assert.equal(t.q('.book__form .form__status').getAttribute('aria-live'), 'assertive');
  const down = setup(BOOKING, (url, method) => (url.includes('?') ? [500, 'bad'] : [200, MINE]), { hash: `#manage=${T}` });
  await until(() => down.q('.book__chosen'));
  [...down.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Change the time').click();
  await until(() => /Something went wrong/.test(down.text()), 'no list');
  assert.equal(move[0], 409);
  move = null;
});

test('booking: a full time offers a waiting list, and a slow server or too many tries is told kindly', async () => {
  let wait = [201, { ok: true }];
  const t = setup(BOOKING, (url, method) => (method === 'GET' ? [200, AVAILABILITY] : wait));
  await until(() => t.q('.book__days button'));
  [...t.document.querySelectorAll('.book__days button')][0].click();
  const full = [...t.document.querySelectorAll('.book__times button')][1];
  assert.equal(full.className.includes('is-full'), true);
  full.click();
  assert.equal(t.q('.book__chosen'), null);
  assert.match(t.q('.wait__title').textContent, /Join the waiting list/);
  t.type('.wait input[name=name]', 'Bo');
  t.type('.wait input[name=email]', 'bo@example.com');
  wait = [429, { error: 'rate_limited' }];
  t.submit(t.q('.wait'));
  await until(() => /Too many tries/.test(t.text()), 'rate limited');
  wait = [201, { ok: true }];
  t.submit(t.q('.wait'));
  await until(() => /We will email you if a place opens up/.test(t.text()), 'listed');
  assert.deepEqual(t.calls.at(-1), { url: '/wait/booking/s_book', method: 'POST', body: { lang: 'en', item: '2026-12-07|10:00', quantity: 1, name: 'Bo', email: 'bo@example.com', _hp: '' } });
});

test('booking: a list that does not load can be tried again', async () => {
  let up = false;
  const t = setup(BOOKING, () => (up ? [200, AVAILABILITY] : [500, 'bad']));
  await until(() => /Something went wrong/.test(t.text()), 'error');
  assert.equal(t.q('[role=alert]') !== null, true);
  up = true;
  [...t.document.querySelectorAll('.book button')].find((b) => b.textContent === 'Try again').click();
  await until(() => t.q('.book__days button'), 'days after retry');
});

test('the guest\'s language travels with what they send, so email comes in it', async () => {
  for (const [language, expected] of [['pt-BR', 'pt-BR'], ['zh-Hans', 'zh-Hans'], ['de', 'de']]) {
    const t = setup(RSVP, () => [201, { ok: true }], { language });
    t.type('input[name=name]', 'Ann');
    t.type('input[name=email]', 'ann@example.com');
    t.submit(t.q('form'));
    await until(() => t.calls.length === 1);
    assert.equal(t.calls[0].body.lang, expected);
  }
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
  assert.deepEqual(t.calls[0].body, { lang: 'en', name: 'Ann', email: 'ann@example.com', attending: 'yes', meal: 'Fish', party: [{ name: 'Bo', meal: 'Beef' }], note: 'nuts', _hp: '' });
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
  assert.deepEqual(t.calls.at(-1).body, { lang: 'en', type: 'general', quantity: 2, name: 'Ann', email: 'ann@example.com', _hp: '' });
  assert.match(t.q('.tix__code').textContent, /ABCD2345/);
  assert.match(t.text(), /General × 2/);
  assert.equal(t.q('a.btn').href, 'https://pay.example/x');
  assert.equal(t.q('.help__link').value, `https://rosa.example/book/#ticket=${T}`);
});

test('tickets: sold out, refused, a free ticket and a ticket link', async () => {
  const gone = setup(TICKETS, () => [200, { types: [{ key: 'a', name: 'A', left: 0, perOrder: 1 }] }]);
  await until(() => /Sold out/.test(gone.text()), 'sold out');
  assert.equal(gone.q('form.wait') !== null, true, 'a sold-out event still offers a waiting list');
  assert.equal(gone.q('select[name=type]'), null);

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
  assert.equal(t.document.activeElement, pan.querySelector('input[name=name]'), 'the form that replaced the button starts with focus');
  pan.querySelector('input[name=name]').value = 'Ann';
  pan.querySelector('input[name=email]').value = 'ann@example.com';
  gifts = GIFTS({ items: [{ key: 'pan', wanted: 1, reserved: 1, purchased: 0, left: 0 }] });
  t.submit(pan.querySelector('form'));
  await until(() => t.calls.some((c) => c.method === 'POST'), 'claim');
  assert.deepEqual(t.calls.find((c) => c.method === 'POST'), { url: '/gift/s_gifts/item/pan', method: 'POST', body: { lang: 'en', kind: 'reserved', quantity: 1, name: 'Ann', email: 'ann@example.com', _hp: '' } });
  // The choice is remembered on this device, so it can be changed.
  await until(() => [...pan.querySelectorAll('button')].some((b) => b.textContent === 'Give it back'), 'change buttons');
  assert.deepEqual([...pan.querySelectorAll('button')].map((b) => b.textContent), ['Mark as bought', 'Give it back']);
  assert.equal(t.document.activeElement, pan.querySelector('.gift__status'), 'after the list is drawn again, focus is on the gift acted on');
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

test('RSVP: a full event keeps a waiting list, with the name and email already filled in', async () => {
  let answer = [409, { error: 'full' }];
  const t = setup(RSVP, (url) => (url.startsWith('/wait') ? [201, { ok: true }] : answer));
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('form'));
  await until(() => t.q('form.wait'), 'waiting list');
  t.submit(t.q('form[data-lp-rsvp]'));
  await until(() => /no more room/.test(t.text()) && t.calls.length === 2, 'again');
  assert.equal(t.document.querySelectorAll('form.wait').length, 1, 'offered once');
  assert.equal(t.q('.wait input[name=email]').value, 'ann@example.com');
  t.submit(t.q('form.wait'));
  await until(() => /We will email you/.test(t.text()), 'listed');
  assert.deepEqual(t.calls.at(-1), { url: '/wait/rsvp/s_rsvp', method: 'POST', body: { lang: 'en', item: '', quantity: 1, name: 'Ann', email: 'ann@example.com', _hp: '' } });
  assert.match(t.text(), /Answered before\?/);
  answer = null;
});

test('tickets: a sold-out type can still be waited for, and a waiting list that fails says so', async () => {
  let wait = [500, { error: 'server' }];
  const t = setup(TICKETS, (url, method) => (method === 'GET' ? [200, TYPES] : url.startsWith('/wait') ? wait : [201, {}]));
  await until(() => t.q('form.wait'), 'waiting list');
  assert.deepEqual([...t.document.querySelectorAll('.wait select[name=which] option')].map((o) => o.value), ['early']);
  t.type('.wait input[name=name]', 'Bo');
  t.type('.wait input[name=email]', 'bo@example.com');
  t.submit(t.q('form.wait'));
  await until(() => /Something went wrong/.test(t.q('.wait .form__status').textContent), 'failed');
  wait = [201, { ok: true }];
  t.submit(t.q('form.wait'));
  await until(() => /We will email you/.test(t.text()), 'listed');
  assert.equal(t.calls.at(-1).url, '/wait/tickets/s_tix');
  assert.equal(t.calls.at(-1).body.item, 'early');
});

test('registry: a list that does not load says so and can be tried again', async () => {
  let up = false;
  const t = setup(REGISTRY, () => (up ? [200, GIFTS()] : [500, 'bad']));
  await until(() => t.q('.empty[role=alert]'), 'alert');
  // Trying again while the server is still down leaves the message in place.
  t.q('.empty[role=alert] button').click();
  await until(() => t.calls.length === 2, 'second try');
  assert.equal(t.document.querySelectorAll('.empty[role=alert]').length, 1);
  up = true;
  t.q('.empty[role=alert] button').click();
  await until(() => t.q('.gift__status'), 'gifts');
  assert.equal(t.q('.empty[role=alert]'), null);
  const pan = t.q('[data-gift=pan]');
  assert.match([...pan.querySelectorAll('button')][0].getAttribute('aria-label'), /^Reserve this gift: Pan$/, 'each button says which gift it is for');
});

test('RSVP: the first answer brings a personal link, and the link opens the answer to change', async () => {
  const t = setup(RSVP, () => [201, { ok: true, token: T }]);
  t.type('input[name=name]', 'Ann');
  t.type('input[name=email]', 'ann@example.com');
  t.submit(t.q('form'));
  await until(() => t.q('.help__link'), 'link');
  assert.equal(t.q('.help__link').value, `https://rosa.example/book/#rsvp=${T}`);
  t.submit(t.q('form'));
  await until(() => t.calls.length === 2);
  assert.equal(t.document.querySelectorAll('.help__link').length, 1, 'one link, not two');

  const was = { name: 'Ann', email: 'ann@example.com', attending: 'yes', party: [{ name: 'Ann', meal: 'Fish' }, { name: 'Bo', meal: 'Beef' }], note: 'nuts', seat: 'Table 4' };
  const back = setup(RSVP, (url, method) => (method === 'GET' ? [200, was] : [201, { ok: true }]), { hash: `#rsvp=${T}` });
  await until(() => back.q('input[name=name]').value === 'Ann', 'filled in');
  assert.equal(back.calls[0].url, `/rsvp/s_rsvp/${T}`);
  assert.match(back.text(), /Your seat or table: Table 4/);
  assert.equal(back.q('input[name=email]').readOnly, true);
  assert.deepEqual(['guests', 'meal', 'guest0', 'meal0', 'note'].map((n) => back.q(`[name=${n}]`).value), ['2', 'Fish', 'Bo', 'Beef', 'nuts']);
  assert.equal(back.q('[data-person]').hidden, false);
  back.type('select[name=guests]', '1');
  back.submit(back.q('form'));
  await until(() => back.calls.length === 2, 'sent');
  assert.equal(back.calls[1].url, '/rsvp/s_rsvp/change');
  assert.equal(back.calls[1].body.token, T);
  assert.equal(back.q('.help__link'), null, 'a changed answer needs no new link');
  // An answer that answered "no" has nobody with it, and an unknown link says so.
  const no = setup(RSVP, () => [200, { ...was, attending: 'no', party: [], seat: '' }], { hash: `#rsvp=${T}` });
  await until(() => no.q('input[value=no]').checked, 'no');
  assert.doesNotMatch(no.text(), /Your seat or table/);
  const lost = setup(RSVP, () => [404, { error: 'not_found' }], { hash: `#rsvp=${T}` });
  await until(() => /could not find that answer/.test(lost.text()), 'lost');
});

test('the ticket shows its code as a picture the door can scan', async () => {
  const t = setup(TICKETS, () => [200, { ticket: 'General', quantity: 2, code: 'QQQQ3333', status: 'paid', payUrl: '' }], { hash: `#ticket=${T}` });
  await until(() => t.q('.tix__qr svg'), 'picture');
  assert.match(t.q('.tix__qr svg').getAttribute('aria-label'), /QQQQ3333/);
  // Without the encoder (or when the code is too long for it) there is just the words.
  const plain = setup(TICKETS, () => [200, { ticket: 'General', quantity: 2, code: 'x'.repeat(200), status: 'paid', payUrl: '' }], { hash: `#ticket=${T}` });
  await until(() => plain.q('.tix__code'), 'words');
  assert.equal(plain.q('.tix__qr'), null);
  const bare = setup(TICKETS, () => [200, { ticket: 'General', quantity: 1, code: 'ABCD2345', status: 'paid', payUrl: '' }], { hash: `#ticket=${T}`, noQr: true });
  await until(() => bare.q('.tix__code'), 'words only');
  assert.equal(bare.q('.tix__qr'), null);
});

test('registry: a group gift shows how many are chipping in, and a guest says what they will give', async () => {
  let gifts = { items: [{ key: 'pan', group: true, wanted: 1, reserved: 0, purchased: 0, pledged: 0, left: 1 }] };
  const t = setup(REGISTRY, (url, method) => (method === 'GET' ? [200, gifts] : [201, { ok: true, token: T }]));
  await until(() => t.q('.gift__status'), 'gifts');
  assert.equal(t.q('[data-gift=pan] .gift__status').textContent, 'Available');
  const pan = t.q('[data-gift=pan]');
  assert.deepEqual([...pan.querySelectorAll('button')].map((b) => b.textContent), ['I will chip in']);
  pan.querySelector('button').click();
  pan.querySelector('input[name=name]').value = 'Ann';
  pan.querySelector('input[name=email]').value = 'ann@example.com';
  pan.querySelector('input[name=amount]').value = ' $20 ';
  gifts = { items: [{ key: 'pan', group: true, wanted: 1, reserved: 0, purchased: 0, pledged: 3, left: 1 }] };
  t.submit(pan.querySelector('form'));
  await until(() => t.calls.some((c) => c.method === 'POST'), 'pledge');
  assert.deepEqual(t.calls.find((c) => c.method === 'POST').body, { lang: 'en', kind: 'pledged', quantity: 1, name: 'Ann', email: 'ann@example.com', note: '$20', _hp: '' });
  await until(() => /3 chipping in/.test(t.text()), 'count');
  assert.deepEqual([...pan.querySelectorAll('button')].map((b) => b.textContent), ['Give it back']);
});

test('tickets: an unpaid or free ticket can be given back (after a second press), a paid one cannot', async () => {
  let cancel = [200, { ok: true }];
  const ticket = (status) => [200, { ticket: 'General', quantity: 1, code: 'ABCD2345', status, payUrl: '' }];
  const t = setup(TICKETS, (url, method) => (method === 'GET' ? ticket('unpaid') : cancel), { hash: `#ticket=${T}` });
  await until(() => [...t.document.querySelectorAll('.tix button')].some((b) => b.textContent === 'Cancel this ticket'), 'button');
  const press = () => t.q('.tix .actions button').click();
  press();
  assert.equal(t.calls.filter((c) => c.method === 'POST').length, 0, 'the first press only asks');
  assert.equal(t.q('.tix .actions button').textContent, 'Press again to cancel this ticket.');
  // A paid ticket is refused with the reason, and the button comes back.
  cancel = [409, { error: 'paid' }];
  press();
  await until(() => /already paid for/.test(t.text()), 'paid');
  assert.equal(t.q('.tix .actions button').textContent, 'Cancel this ticket');
  assert.equal(t.q('.tix .actions button').disabled, false);
  cancel = [200, { ok: true }];
  press();
  press();
  await until(() => /Your ticket was cancelled/.test(t.text()), 'cancelled');
  assert.deepEqual(t.calls.at(-1), { url: '/tix/s_tix/cancel', method: 'POST', body: { lang: 'en', token: T } });
  // A ticket that is already paid has no cancel button, only the one to hand it on.
  const paid = setup(TICKETS, () => ticket('paid'), { hash: `#ticket=${T}` });
  await until(() => paid.q('.tix__code'), 'receipt');
  assert.deepEqual([...paid.document.querySelectorAll('.tix .actions button')].map((b) => b.textContent), ['Give this ticket to someone else']);
});

test('tickets: a guest can give their ticket to someone else, and is told if it was already used', async () => {
  let reply = [409, { error: 'used' }];
  const ticket = [200, { ticket: 'General', quantity: 1, code: 'ABCD2345', status: 'paid', payUrl: '' }];
  const t = setup(TICKETS, (url, method) => (method === 'GET' ? ticket : reply), { hash: `#ticket=${T}` });
  await until(() => [...t.document.querySelectorAll('.tix button')].some((b) => b.textContent === 'Give this ticket to someone else'), 'button');
  const hand = [...t.document.querySelectorAll('.tix button')].find((b) => b.textContent === 'Give this ticket to someone else');
  const form = t.q('.tix form');
  assert.equal(form.hidden, true);
  hand.click();
  assert.deepEqual([form.hidden, hand.hidden], [false, true]);
  form.elements.name.value = ' Bo Ray ';
  form.elements.email.value = 'bo@example.com';
  t.submit(form);
  await until(() => /already used at the door/.test(t.text()), 'used');
  reply = [200, { ok: true }];
  t.submit(form);
  await until(() => /given to Bo Ray/.test(t.text()), 'given');
  assert.deepEqual(t.calls.at(-1), { url: '/tix/s_tix/transfer', method: 'POST', body: { lang: 'en', token: T, name: 'Bo Ray', email: 'bo@example.com', _hp: '' } });
});
