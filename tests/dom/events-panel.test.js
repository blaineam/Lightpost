import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { eventsPanel, printHtml, thanksOf } from '../../studio/js/panels/events.js';
import { setupDom, tick, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const reply = (data, { status = 200, type = 'application/json' } = {}) => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => data, text: async () => data });

const SECTIONS = [
  { type: 'booking', id: 's_book', heading: 'Book *now*', hours: 'Mon 9-12', zone: 'UTC' },
  { type: 'rsvp', id: 's_rsvp', heading: 'Wedding' },
  { type: 'eventtickets', id: 's_tix', types: [{ name: 'General' }] },
  { type: 'registry', id: 's_gifts', items: [{ name: 'Pan' }] },
];

const WAITING = [
  { id: 9, cfg: 's_book', kind: 'booking', item: '2026-12-07|10:00', quantity: 1, name: 'Cy', email: 'c@b.co', at: 0, notified: 0 },
  { id: 10, cfg: 's_book', kind: 'rsvp', item: '', quantity: 1, name: 'Di', email: 'd@b.co', at: 0, notified: 5 },
];

function setup({ url = EDGE, sections = SECTIONS, down = false, popups = true, stored, waiting = false, address = '' } = {}) {
  const dom = setupDom();
  const { window } = dom;
  if (stored) window.localStorage.setItem('lightpost-edge-key', stored);
  const seen = [];
  const written = [];
  const printed = [];
  const data = {
    booking: { items: [{ id: 1, day: '2026-12-07', time: '09:00', resource: '', name: 'Ann', email: 'a@b.co', phone: '', note: '', status: 'booked' }, { id: 2, day: '2026-12-07', time: '10:00', resource: '', name: 'Bo', email: 'b@b.co', phone: '', note: '', status: 'cancelled' }] },
    rsvp: { attending: 3, items: [{ id: 4, name: 'Ann', email: 'a@b.co', attending: 'yes', guests: 2, party: [{ name: 'Ann', meal: 'Fish' }, { name: 'Bo', meal: '' }], note: '', seat: 'Table 2' }] },
    tickets: { items: [{ id: 5, name: 'Ann', email: 'a@b.co', type: 'general', quantity: 2, code: 'ABCD2345', status: 'unpaid', checked_in: 0 }, { id: 6, name: 'Bo', email: 'b@b.co', type: 'general', quantity: 1, code: 'ZZZZ2222', status: 'paid', checked_in: 1 }, { id: 7, name: 'Cy', email: 'c@b.co', type: 'general', quantity: 1, code: 'CCCC3333', status: 'cancelled', checked_in: 0 }] },
    registry: { items: [{ id: 8, item: 'pan', quantity: 1, kind: 'reserved', name: 'Ann', email: 'a@b.co', note: 'Surprise' }] },
  };
  let empty = false;
  let mailFails = false;
  const fetch = async (address, init) => {
    const path = address.replace(EDGE, '');
    seen.push({ method: init.method, path, auth: init.headers.authorization, body: init.body && JSON.parse(init.body) });
    if (init.headers.authorization !== 'Bearer lp_good') return reply({ error: 'unauthorized' }, { status: 401 });
    if (down) return reply({ error: 'server' }, { status: 500 });
    if (path.startsWith('/admin/export/')) return reply('a,b\r\n', { type: 'text/csv; charset=utf-8' });
    if (path === '/admin/notify') return mailFails === 'rate' ? reply({ error: 'rate_limited' }, { status: 429 }) : mailFails ? reply({ error: 'mail_not_ready' }, { status: 409 }) : reply({ ok: true, sent: 2, total: 3 });
    if (path.startsWith('/admin/checkin')) return init.body.includes('NOPE') ? reply({ error: 'not_found' }, { status: 404 }) : reply({ ok: true, checkedIn: 1, quantity: 2, name: 'Ann', already: 1 });
    if (init.method === 'GET' && path.startsWith('/admin/calendar?')) return reply({ path: `/cal/s_book/${'a'.repeat(64)}.ics` });
    if (init.method === 'GET' && path.startsWith('/admin/waitlist?')) return reply({ items: waiting ? WAITING : [] });
    for (const [kind, name] of [['booking', 'bookings'], ['rsvp', 'rsvps'], ['tickets', 'orders'], ['registry', 'claims']]) {
      if (init.method === 'GET' && path.startsWith(`/admin/${name}?`)) return reply(empty ? { items: [], attending: 0 } : data[kind]);
    }
    return reply({ ok: true }, { status: 201 });
  };
  window.URL.createObjectURL = (blob) => { written.push(blob); return 'blob:x'; };
  window.HTMLAnchorElement.prototype.click = function click() { written.push(this.download); };
  window.open = () => (popups ? { document: { write: (html) => printed.push(html), close: () => printed.push('closed') }, print: () => printed.push('printed') } : null);
  const site = normalizeSite({ meta: { name: 'Rosa', language: 'en', description: 'x', ...(address && { url: address }) }, edge: { url }, pages: [{ id: 'home', title: 'Home', sections }] });
  const panel = eventsPanel({ site, env: { window, fetch } });
  window.document.body.append(panel);
  const press = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text).click();
  const key = (value) => { const box = panel.querySelector('input[type=password]'); box.value = value; box.dispatchEvent(new window.Event('input')); };
  const choose = (value) => { const picker = panel.querySelector('select'); picker.value = value; picker.dispatchEvent(new window.Event('change')); };
  return { window, panel, seen, written, printed, press, key, choose, setEmpty: (v) => { empty = v; }, mailFails: (v) => { mailFails = v; }, text: () => panel.textContent };
}

test('the setup of every section is sent to the server with the key', async () => {
  const t = setup();
  t.key('lp_good');
  t.panel.querySelector('input[type=checkbox]').click();
  t.press('Send my setup to my server');
  await until(() => /Your server now knows 4 sections/.test(t.text()), 'sent');
  assert.equal(t.window.localStorage.getItem('lightpost-edge-key'), 'lp_good', 'remembered when asked');
  assert.deepEqual(t.seen.map((s) => s.path), ['/admin/cfg/booking/s_book', '/admin/cfg/rsvp/s_rsvp', '/admin/cfg/tickets/s_tix', '/admin/cfg/registry/s_gifts']);
  assert.equal(t.seen[0].auth, 'Bearer lp_good');
  assert.equal(t.seen[0].body.title, 'Book now');
  assert.equal(t.seen[2].body.types[0].key, 'general');
});

test('bookings: upcoming ones are listed and can be cancelled, downloaded and printed', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show guests and orders');
  await until(() => /Ann/.test(t.text()), 'list');
  assert.match(t.seen[0].path, /^\/admin\/bookings\?id=s_book&from=\d{4}-\d\d-\d\d&limit=200$/);
  assert.match(t.text(), /Home: Book now/);
  const rows = t.panel.querySelectorAll('tbody tr');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelectorAll('button').length, 1);
  assert.equal(rows[1].querySelectorAll('button').length, 0, 'a cancelled booking has no buttons');
  t.press('Cancel');
  await until(() => t.seen.some((s) => s.path === '/admin/bookings/1/cancel'), 'cancel');
  t.press('Download spreadsheet');
  await until(() => t.written.includes('bookings.csv'), 'download');
  assert.ok(t.seen.some((s) => s.path === '/admin/export/bookings?id=s_book'));
  t.press('Print the list');
  assert.deepEqual(t.printed.slice(1), ['closed', 'printed']);
  assert.match(t.printed[0], /<h1>Home: Book now<\/h1>/);
  assert.doesNotMatch(t.printed[0], /☐/, 'only the door list has tick boxes');
});

test('RSVPs show who is coming with their meals; tickets can be paid, checked in and cancelled; the door takes a code', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('rsvp/s_rsvp');
  t.press('Show guests and orders');
  await until(() => /People coming: 3/.test(t.text()), 'rsvps');
  assert.match(t.text(), /Ann \(Fish\); Bo/);
  t.press('Delete');
  await until(() => t.seen.some((s) => s.method === 'DELETE' && s.path === '/admin/rsvps/4'), 'delete');

  t.choose('tickets/s_tix');
  t.press('Show guests and orders');
  await until(() => /ABCD2345/.test(t.text()), 'orders');
  const rows = [...t.panel.querySelectorAll('tbody tr')];
  assert.deepEqual(rows.map((r) => r.querySelectorAll('button').length), [3, 3, 0]);
  assert.match(rows[1].textContent, /Mark unpaid/);
  t.press('Mark paid');
  await until(() => t.seen.some((s) => s.path === '/admin/orders/5/paid'), 'paid');
  [...t.panel.querySelectorAll('button')].find((b) => b.textContent === 'Mark unpaid').click();
  await until(() => t.seen.some((s) => s.path === '/admin/orders/6/unpaid'), 'unpaid');
  [...t.panel.querySelectorAll('button')].find((b) => b.textContent === 'Check in all').click();
  await until(() => t.seen.some((s) => s.path === '/admin/orders/5/checkin'), 'check in');
  [...t.panel.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click();
  await until(() => t.seen.some((s) => s.path === '/admin/orders/5/cancel'), 'cancel');

  await tick(40);
  const code = t.panel.querySelector('.inbox__door input');
  code.value = ' abcd-2345 ';
  t.press('Check in');
  await until(() => /Ann: 1 \/ 2 \(already checked in: 1\)/.test(t.text()), 'door');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/checkin').body, { code: 'ABCD2345', id: 's_tix' });
  t.panel.querySelector('.inbox__door input').value = 'NOPE';
  t.press('Check in');
  await until(() => /That code is not on the list/.test(t.text()), 'unknown');
  t.key('nope');
  t.press('Check in');
  await until(() => /That key is not right/.test(t.text()), 'door key');
  t.press('Print the list');
  assert.match(t.printed[0], /<td class="box">☐<\/td>/);
});

test('registry choices are listed for the owner, who can remove one', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('registry/s_gifts');
  t.press('Show guests and orders');
  await until(() => /Surprise/.test(t.text()), 'claims');
  assert.match(t.text(), /Reserved/);
  t.press('Mark as bought');
  await until(() => t.seen.some((s) => s.method === 'POST' && s.path === '/admin/claims/8/bought'), 'bought');
  t.press('Remove');
  await until(() => t.seen.some((s) => s.path === '/admin/claims/8'), 'remove');
  t.setEmpty(true);
  t.press('Show guests and orders');
  await until(() => /Nothing yet/.test(t.text()), 'empty');
  assert.equal([...t.panel.querySelectorAll('button')].some((b) => b.textContent === 'Print the list'), false);
});

test('problems are told: no address, wrong key, down server, blocked pop-ups, no sections', async () => {
  const none = setup({ url: '' });
  none.press('Show guests and orders');
  await until(() => /Add your server address above first/.test(none.text()), 'no address');
  none.press('Send my setup to my server');
  await until(() => none.panel.querySelector('.problem').textContent.includes('Add your server'), 'send without address');

  const wrong = setup();
  wrong.key('nope');
  wrong.press('Show guests and orders');
  await until(() => /That key is not right/.test(wrong.text()), 'key');

  const down = setup({ down: true });
  down.key('lp_good');
  down.press('Show guests and orders');
  await until(() => /Could not reach your server/.test(down.text()), 'down');

  const blocked = setup({ popups: false });
  blocked.key('lp_good');
  blocked.press('Show guests and orders');
  await until(() => /Ann/.test(blocked.text()));
  blocked.press('Print the list');
  assert.match(blocked.text(), /Allow pop-ups to print/);

  const bare = setup({ sections: [{ type: 'hero', id: 'h' }] });
  assert.match(bare.text(), /Add a Booking, RSVP, Event tickets or Gift registry section first/);
  bare.key('lp_good');
  bare.press('Show guests and orders');
  await until(() => bare.panel.querySelectorAll('.help').length > 1 && /first\./.test(bare.panel.lastChild.textContent), 'nothing to show');
  bare.press('Send my setup to my server');
  await until(() => /Add a Booking/.test(bare.panel.querySelector('[role=status]').textContent), 'nothing to send');
  bare.press('Refresh the list of sections');

  const kept = setup({ stored: 'lp_good' });
  assert.equal(kept.panel.querySelector('input[type=password]').value, 'lp_good');
  kept.press('Show guests and orders');
  await until(() => /Ann/.test(kept.text()));
  assert.equal(kept.window.localStorage.getItem('lightpost-edge-key'), 'lp_good');
});

test('the printed page is escaped and can have a box to tick beside each line', () => {
  const html = printHtml('Guests <b>', ['Name'], [['<script>x</script>']], { boxes: true });
  assert.match(html, /<h1>Guests &lt;b&gt;<\/h1>/);
  assert.doesNotMatch(html, /<script>x/);
  assert.match(html, /<th><\/th><th>Name<\/th>/);
  assert.doesNotMatch(printHtml('A', ['x'], [['y']]), /☐/);
});

test('a waiting list is shown with the guests, can be downloaded, and people can be taken off it', async () => {
  const t = setup({ waiting: true });
  t.key('lp_good');
  t.press('Show guests and orders');
  await until(() => /Waiting list/.test(t.text()), 'waiting list');
  assert.ok(t.seen.some((s) => s.path === '/admin/waitlist?id=s_book&limit=200'));
  assert.match(t.text(), /Cy/);
  assert.doesNotMatch(t.text(), /Di/, 'only this kind of section is listed');
  t.press('Download waiting list');
  await until(() => t.written.includes('waitlist.csv'), 'download');
  assert.ok(t.seen.some((s) => s.path === '/admin/export/waitlist?id=s_book'));
  t.press('Remove');
  await until(() => t.seen.some((s) => s.method === 'DELETE' && s.path === '/admin/waitlist/9'), 'remove');
  t.choose('rsvp/s_rsvp');
  t.press('Show guests and orders');
  await until(() => /Told/.test(t.text()), 'told');
});

test('the setup carries the address of the page, so the server can email links back', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Send my setup to my server');
  await until(() => /Your server now knows/.test(t.text()), 'sent');
  assert.equal(t.seen[0].body.page, '', 'no address is known until the site has one');
  const known = setup({ address: 'https://rosa.example/' });
  known.key('lp_good');
  known.press('Send my setup to my server');
  await until(() => /Your server now knows/.test(known.text()), 'sent with an address');
  assert.equal(known.seen[0].body.page, 'https://rosa.example/');
});

test('a booking section shows a private calendar address to subscribe to', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show guests and orders');
  await until(() => t.panel.querySelector('input[readonly]'), 'address');
  const box = t.panel.querySelector('input[readonly]');
  assert.equal(box.value, `${EDGE}/cal/s_book/${'a'.repeat(64)}.ics`);
  assert.match(t.text(), /Calendar address/);
  // One press opens the owner's calendar app on the same address.
  assert.equal(t.panel.querySelector('a[href^="webcal:"]').getAttribute('href'), `webcal://edge.example/cal/s_book/${'a'.repeat(64)}.ics`);
  box.dispatchEvent(new t.window.Event('focus'));
  t.choose('rsvp/s_rsvp');
  t.press('Show guests and orders');
  await until(() => /People coming/.test(t.text()), 'rsvp');
  assert.equal(t.panel.querySelector('input[readonly]'), null, 'only bookings have a calendar');
});

test('the calendar address can be replaced', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show guests and orders');
  await until(() => t.panel.querySelector('input[readonly]'), 'address');
  t.press('Make a new address');
  await until(() => t.seen.some((s) => s.path === '/admin/calendar/rotate?id=s_book' && s.method === 'POST'), 'rotated');
});

test('at the door the camera can read a ticket, where the browser can', async () => {
  const stopped = [];
  const t = setup();
  t.window.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped.push(1) }] }) };
  t.window.HTMLMediaElement.prototype.play = async () => {};
  let seen = 0;
  t.window.BarcodeDetector = class { async detect() { seen++; if (seen === 1) throw new Error('not ready'); return seen < 3 ? [] : [{ rawValue: 'ABCD2345' }]; } };
  // The panel decides at the moment it shows a list whether a camera is possible.
  t.key('lp_good');
  t.choose('tickets/s_tix');
  t.press('Show guests and orders');
  await until(() => /Scan with the camera/.test(t.text()), 'button');
  t.press('Scan with the camera');
  await until(() => t.seen.some((s) => s.path === '/admin/checkin'), 'checked in');
  assert.equal(t.seen.find((s) => s.path === '/admin/checkin').body.code, 'ABCD2345');
  assert.equal(stopped.length, 1, 'the camera is turned off once a code is read');
  // Stopping by hand, and a camera that will not open.
  await until(() => /Scan with the camera/.test(t.text()), 'button again');
  seen = -1000;
  t.press('Scan with the camera');
  await until(() => /Stop the camera/.test(t.text()), 'running');
  t.press('Stop the camera');
  assert.equal(stopped.length, 2);
  t.window.navigator.mediaDevices.getUserMedia = async () => { throw new Error('no'); };
  t.press('Scan with the camera');
  await until(() => /could not be opened/.test(t.text()), 'refused');
});

test('without a camera API there is no scan button', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('tickets/s_tix');
  t.press('Show guests and orders');
  await until(() => /Code at the door/.test(t.text()), 'door');
  assert.doesNotMatch(t.text(), /Scan with the camera/);
  assert.match(t.text(), /cannot read QR codes with the camera\. Type or paste the short code/);
  // The typed code works with the Enter key, with spaces and in lower case.
  const box = t.panel.querySelector('.inbox__door input');
  box.value = 'abcd 2345';
  box.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'a' }));
  box.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'Enter' }));
  await until(() => t.seen.some((s) => s.path === '/admin/checkin'), 'checked in');
  assert.equal(t.seen.find((s) => s.path === '/admin/checkin').body.code, 'ABCD2345');
});

test('the owner can write to the guests on a list, after a second press to be sure', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('rsvp/s_rsvp');
  t.press('Show guests and orders');
  await until(() => /Message your guests/.test(t.text()), 'box');
  const [subject, message] = [...t.panel.querySelectorAll('.inbox__section input:not([type=email]), .inbox__section textarea')];
  assert.equal(t.panel.querySelectorAll('.inbox__section select option').length, 2);
  // Nothing is sent without words.
  t.press('Send the message');
  await until(() => /Write a subject and a message first/.test(t.text()), 'words');
  assert.match(t.text(), /not for marketing or newsletters/i);
  subject.value = 'Parking';
  subject.dispatchEvent(new t.window.Event('input'));
  message.value = 'Use the side gate.';
  message.dispatchEvent(new t.window.Event('input'));
  // And somewhere for replies to go.
  t.press('Send the message');
  await until(() => /Add the address where replies should go/.test(t.text()), 'reply address');
  const reply = t.panel.querySelector('.inbox__section input[type=email]');
  reply.value = 'host@rosa.example';
  reply.dispatchEvent(new t.window.Event('input'));
  const audience = t.panel.querySelector('.inbox__section select');
  audience.value = 'all';
  audience.dispatchEvent(new t.window.Event('change'));
  t.press('Send the message');
  await until(() => /Press again to send it to everyone chosen/.test(t.text()), 'asks');
  assert.equal(t.seen.some((s) => s.path === '/admin/notify'), false, 'the first press only asks');
  t.press('Press again to send it to everyone chosen');
  await until(() => /Sent to 2 of 3 people/.test(t.text()), 'sent');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/notify').body, { id: 's_rsvp', kind: 'rsvp', audience: 'all', replyTo: 'host@rosa.example', subject: 'Parking', message: 'Use the side gate.' });
  // A server that cannot send email says so, and a wrong key is still a wrong key.
  t.mailFails(true);
  t.press('Send the message');
  t.press('Press again to send it to everyone chosen');
  await until(() => /cannot send email yet/.test(t.text()), 'no mail');
  t.mailFails('rate');
  t.press('Send the message');
  t.press('Press again to send it to everyone chosen');
  await until(() => /Too many messages today or this hour/.test(t.text()), 'rate');
  t.key('nope');
  t.press('Send the message');
  t.press('Press again to send it to everyone chosen');
  await until(() => /That key is not right/.test(t.text()), 'bad key');
  // The gift list has no one to write to.
  t.key('lp_good');
  t.choose('registry/s_gifts');
  t.press('Show guests and orders');
  await until(() => /Surprise/.test(t.text()), 'claims');
  assert.doesNotMatch(t.text(), /Message your guests/);
});

test('the registry gives a thank-you list to download and to print, one line for each guest', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('registry/s_gifts');
  t.press('Show guests and orders');
  await until(() => /Surprise/.test(t.text()), 'claims');
  t.press('Download thank-you list');
  await until(() => t.written.includes('thanks.csv'), 'download');
  assert.ok(t.seen.some((s) => s.path === '/admin/export/thanks?id=s_gifts'));
  t.press('Print the thank-you list');
  assert.match(t.printed[0], /<th>Name<\/th><th>Email<\/th><th>Gifts<\/th>/);
  assert.match(t.printed[0], /Ann/);
  assert.match(t.printed[0], /Pan \(Reserved\)/);
  assert.match(t.printed[0], /<td class="box">/);
});

test('the thank-you list groups each guest\'s gifts, by name, with how many and how they chose', () => {
  const section = { items: [{ name: 'Pan' }, { name: '' }, { name: 'Trip' }] };
  const claims = [
    { item: 'trip', quantity: 1, kind: 'pledged', name: 'Bo', email: 'b@b.co' },
    { item: 'pan', quantity: 2, kind: 'purchased', name: 'Ann', email: 'a@b.co' },
    { item: 'pan-2', quantity: 1, kind: 'reserved', name: 'Ann', email: 'a@b.co' },
    { item: 'gone', quantity: 1, kind: 'purchased', name: 'Bo', email: 'b@b.co' },
  ];
  assert.deepEqual(thanksOf(claims, section), [['Ann', 'a@b.co', 'Pan ×2; pan-2 (Reserved)'], ['Bo', 'b@b.co', 'Trip (Chipping in); gone']]);
});

test('a blocked pop-up is told when printing the thank-you list', async () => {
  const t = setup({ popups: false });
  t.key('lp_good');
  t.choose('registry/s_gifts');
  t.press('Show guests and orders');
  await until(() => /Surprise/.test(t.text()), 'claims');
  t.press('Print the thank-you list');
  assert.match(t.text(), /Allow pop-ups to print/);
});

test('each RSVP can be given a seat or table, which prints too', async () => {
  const t = setup();
  t.key('lp_good');
  t.choose('rsvp/s_rsvp');
  t.press('Show guests and orders');
  await until(() => /People coming: 3/.test(t.text()), 'rsvps');
  const box = t.panel.querySelector('tbody input[aria-label="Seat or table"]');
  assert.equal(box.value, 'Table 2');
  box.value = ' Table 7 ';
  t.press('Save seat');
  await until(() => t.seen.some((s) => s.path === '/admin/rsvps/4/seat'), 'saved');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/rsvps/4/seat').body, { seat: 'Table 7' });
  t.press('Print the list');
  assert.match(t.printed[0], /<th>Seat or table<\/th>/);
  assert.match(t.printed[0], /Table 2/);
});
