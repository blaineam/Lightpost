// Waiting lists, changing a booking, and email to guests (confirmations, reminders, "a place opened up"),
// against real SQLite and the real migrations.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import worker, { MAILERS, daily, handle, remind, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');

const SITE = 'https://rosa.example';
const KEY = `lp_${'k'.repeat(43)}`;
// Wednesday 2026-12-02, 12:00 UTC (04:00 in Los Angeles).
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
// Sunday 2026-12-06, 12:00 UTC: the day before Monday the 7th in Los Angeles.
const EVE = Date.UTC(2026, 11, 6, 12, 0, 0);

async function setup(extra = {}) {
  const env = { DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 's', ADMIN_KEY_HASH: await sha256(KEY), SITE_ORIGINS: SITE, WEBHOOK_URL: 'https://hook.example/x', MAIL_PROVIDER: 'webhook', MAIL_TARGET: 'https://mail.example/x', ...extra };
  const sent = [];
  const fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); };
  let ip = 1;
  const call = (method, path, { body, key, origin = SITE } = {}) => handle(
    new Request(`https://edge.example${path}`, {
      method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'cf-connecting-ip': `203.0.113.${ip++}`, 'content-type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }), env, {}, { now: NOW, fetch });
  const json = async (response) => { const body = await response.json(); return { ...body, state: body.status, status: response.status }; };
  const admin = async (method, path, body) => json(await call(method, path, { key: KEY, origin: null, body }));
  const pub = async (method, path, body) => json(await call(method, path, { body }));
  const everyMail = () => sent.filter((s) => s.body.type === 'member-mail').map((s) => s.body);
  // The confirmations that carry a personal link (an answer, a ticket) are counted apart, so the other tests count only their own mail.
  const mails = () => everyMail().filter((m) => !/#(rsvp|ticket)=/.test(m.text));
  return { env, call, admin, pub, sent, mails, everyMail, fetch };
}

const PAGE = 'https://rosa.example/book/';
const BOOKING = { title: 'Consultations', page: PAGE, zone: 'America/Los_Angeles', slot: 60, hours: { 1: [['09:00', '12:00']] }, closed: [], capacity: 1, lead: 0, ahead: 30 };
const ann = { name: 'Ann Lee', email: 'ann@example.com' };
const bo = { name: 'Bo Ray', email: 'bo@example.com' };

test('a booking is confirmed by email in the guest\'s language, and can be seen, moved and cancelled with its link', async () => {
  const { admin, pub, mails, sent } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  const made = await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00', lang: 'de' });
  assert.equal(made.status, 201);
  assert.equal(mails().length, 1);
  assert.equal(mails()[0].to, 'ann@example.com');
  assert.match(mails()[0].subject, /^Deine Buchung: Consultations$/);
  assert.ok(mails()[0].text.includes('2026-12-07 09:00'));
  assert.ok(mails()[0].text.includes(`${PAGE}#manage=${made.token}`));
  // An unknown language is English.
  const second = await pub('POST', '/b/clinic', { ...bo, day: '2026-12-07', time: '10:00', lang: 'xx' });
  assert.match(mails()[1].subject, /^Your booking: Consultations$/);

  const mine = await pub('GET', `/b/clinic/${made.token}`);
  assert.deepEqual([mine.title, mine.slot, mine.zone, mine.day, mine.time, mine.name], ['Consultations', 60, 'America/Los_Angeles', '2026-12-07', '09:00', 'Ann Lee']);
  assert.equal((await pub('GET', '/b/clinic/short')).status, 404);
  assert.equal((await pub('GET', `/b/clinic/${'a'.repeat(43)}`)).status, 404);

  // Moving: not a slot, a bad day, a taken time, a wrong token.
  assert.equal((await pub('POST', '/b/clinic/move', { token: made.token, day: '2026-12-07', time: '09:30' })).status, 409);
  assert.equal((await pub('POST', '/b/clinic/move', { token: made.token, day: 'soon', time: '09:00' })).status, 400);
  assert.equal((await pub('POST', '/b/clinic/move', { token: made.token, day: '2026-12-07', time: '10:00' })).error, 'unavailable');
  assert.equal((await pub('POST', '/b/clinic/move', { token: 'x', day: '2026-12-07', time: '11:00' })).status, 404);
  assert.equal((await pub('POST', '/b/clinic/move', { token: 'b'.repeat(43), day: '2026-12-07', time: '11:00' })).status, 404);
  const moved = await pub('POST', '/b/clinic/move', { token: made.token, day: '2026-12-07', time: '11:00' });
  assert.deepEqual([moved.status, moved.day, moved.time], [200, '2026-12-07', '11:00']);
  assert.equal((await pub('GET', `/b/clinic/${made.token}`)).time, '11:00');
  assert.ok(sent.some((s) => s.body.type === 'booking-moved' && s.body.from === '2026-12-07 09:00'));
  assert.ok(mails().at(-1).text.includes('2026-12-07 11:00'));
  // The same person may not end up twice in a time by moving into a room they already hold.
  assert.equal((await admin('GET', '/admin/bookings')).items.filter((b) => b.status === 'booked').length, 2);

  // Cancelling with the link.
  assert.equal((await pub('POST', '/b/clinic/cancel', { token: made.token })).ok, true);
  assert.equal((await pub('GET', `/b/clinic/${made.token}`)).status, 404);
  assert.equal((await pub('POST', '/b/clinic/move', { token: made.token, day: '2026-12-07', time: '09:00' })).status, 404);
  assert.equal(second.status, 201);
});

test('a booking sends no email when the setup has no page link or the server has no email service', async () => {
  const quiet = await setup({ MAIL_PROVIDER: undefined });
  await quiet.admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  assert.equal((await quiet.pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' })).status, 201);
  assert.equal(quiet.mails().length, 0);
  const noPage = await setup();
  await noPage.admin('POST', '/admin/cfg/booking/clinic', { ...BOOKING, page: '' });
  assert.equal((await noPage.pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' })).status, 201);
  assert.equal(noPage.mails().length, 0);
  assert.equal((await noPage.admin('POST', '/admin/cfg/booking/x', { ...BOOKING, page: 'http://insecure.example/' })).status, 400);
  // The title falls back to the site's name.
  await noPage.admin('POST', '/admin/cfg/booking/plain', { ...BOOKING, title: '' });
  await noPage.pub('POST', '/b/plain', { ...bo, day: '2026-12-07', time: '09:00' });
  assert.match(noPage.mails()[0].subject, /rosa\.example/);
});

test('the waiting list for a full time: join once, be told once when it frees up, and the owner sees it', async () => {
  const { admin, pub, call, mails, sent } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  const first = await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  const slot = '2026-12-07|09:00';
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, item: slot, lang: 'fr' })).status, 201);
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, item: slot })).status, 200, 'the same person twice keeps the place');
  assert.ok(sent.filter((s) => s.body.type === 'waitlist').length === 1);
  // Not a time that exists, a honeypot, a missing setup, a bad email.
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, item: '2026-12-07|09:30' })).status, 400);
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, item: '' })).status, 400);
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, email: 'x@example.com', item: slot, _hp: 'x' })).status, 200);
  assert.equal((await pub('POST', '/wait/booking/nothing', { ...bo, item: slot })).status, 404);
  assert.equal((await pub('POST', '/wait/booking/clinic', { ...bo, email: 'nope', item: slot })).status, 400);
  assert.equal((await admin('GET', '/admin/waitlist')).items.length, 1);

  // Nobody is told while the time is still full.
  const before = mails().length;
  assert.equal((await pub('POST', '/b/clinic/cancel', { token: 'z'.repeat(43) })).status, 404);
  assert.equal(mails().length, before);
  // Cancelling frees it: the first in line is told, in French, once.
  await pub('POST', '/b/clinic/cancel', { token: first.token });
  const told = mails().filter((m) => m.to === 'bo@example.com');
  assert.equal(told.length, 1);
  assert.match(told[0].subject, /^Une place s’est libérée/);
  assert.ok((told[0].text.match(/https?:\/\/\S+/g) ?? []).some((u) => { const x = new URL(u); return x.origin + x.pathname === PAGE; }));
  assert.ok(sent.some((s) => s.body.type === 'waitlist-open'));
  assert.equal((await admin('GET', '/admin/waitlist')).items[0].notified > 0, true);
  const again = await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  await pub('POST', '/b/clinic/cancel', { token: again.token });
  assert.equal(mails().filter((m) => m.to === 'bo@example.com' && /libérée/.test(m.subject)).length, 1, 'only once');

  // The owner can download the list and take someone off it.
  const csv = await (await call('GET', '/admin/export/waitlist?id=clinic', { key: KEY, origin: null })).text();
  assert.match(csv, /bo@example\.com/);
  const id = (await admin('GET', '/admin/waitlist?id=clinic')).items[0].id;
  assert.equal((await admin('DELETE', `/admin/waitlist/${id}`)).ok, true);
  assert.equal((await admin('DELETE', `/admin/waitlist/${id}`)).status, 404);
  assert.equal((await admin('GET', '/admin/waitlist')).items.length, 0);
});

test('an owner cancelling a booking, and a guest moving away, also tell the next in line', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  await pub('POST', '/wait/booking/clinic', { ...bo, item: '2026-12-07|09:00' });
  const id = (await admin('GET', '/admin/bookings')).items[0].id;
  assert.equal((await admin('POST', `/admin/bookings/${id}/cancel`)).ok, true);
  assert.equal(mails().filter((m) => m.to === 'bo@example.com').length, 1);
  // Cancelling twice, or a booking that is not there, tells no one more.
  await admin('POST', `/admin/bookings/${id}/cancel`);
  assert.equal(mails().filter((m) => m.to === 'bo@example.com').length, 1);
  assert.equal((await admin('POST', '/admin/bookings/999/cancel')).status, 404);
  // Moving away frees the old time.
  const mine = await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '10:00' });
  await pub('POST', '/wait/booking/clinic', { name: 'Cy', email: 'cy@example.com', item: '2026-12-07|10:00' });
  await pub('POST', '/b/clinic/move', { token: mine.token, day: '2026-12-07', time: '11:00' });
  assert.equal(mails().filter((m) => m.to === 'cy@example.com').length, 1);
});

test('rooms: a time is open again when any room frees up', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/booking/rooms', { ...BOOKING, resources: ['A', 'B'] });
  const a = await pub('POST', '/b/rooms', { ...ann, day: '2026-12-07', time: '09:00', resource: 'A' });
  await pub('POST', '/b/rooms', { ...bo, day: '2026-12-07', time: '09:00', resource: 'B' });
  await pub('POST', '/wait/booking/rooms', { name: 'Cy', email: 'cy@example.com', item: '2026-12-07|09:00' });
  await pub('POST', '/b/rooms/cancel', { token: a.token });
  assert.equal(mails().filter((m) => m.to === 'cy@example.com').length, 1);
});

test('the waiting list for an event that is full', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', date: '2026-12-07', capacity: 2, maxGuests: 2, meals: [], deadline: '' });
  assert.equal((await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', party: [{ name: 'Plus' }] })).status, 201);
  assert.equal((await pub('POST', '/rsvp/party', { ...bo, attending: 'yes' })).error, 'full');
  assert.equal((await pub('POST', '/wait/rsvp/party', { ...bo, item: '' })).status, 201);
  assert.equal((await pub('POST', '/wait/rsvp/party', { ...bo, item: 'x' })).status, 400, 'an event has one list');
  // Nothing opens up while the same people answer again.
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', party: [{ name: 'Plus' }] });
  assert.equal(mails().length, 0);
  // Ann brings only herself: one place opens, and Bo is told.
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  assert.equal(mails().filter((m) => m.to === 'bo@example.com').length, 1);
  assert.match(mails()[0].subject, /^A place opened up: Party$/);
  // A no from someone who had said maybe frees nothing.
  await pub('POST', '/wait/rsvp/party', { name: 'Cy', email: 'cy@example.com', item: '' });
  await pub('POST', '/rsvp/party', { name: 'Di', email: 'di@example.com', attending: 'maybe' });
  await pub('POST', '/rsvp/party', { name: 'Di', email: 'di@example.com', attending: 'no' });
  assert.equal(mails().filter((m) => m.to === 'cy@example.com').length, 0);
  // The owner removing a yes frees a place for the next in line.
  const id = (await admin('GET', '/admin/rsvps')).items.find((r) => r.email === 'ann@example.com').id;
  await admin('DELETE', `/admin/rsvps/${id}`);
  assert.equal(mails().filter((m) => m.to === 'cy@example.com').length, 1);
  assert.equal((await admin('DELETE', `/admin/rsvps/${id}`)).status, 404);
  const maybe = (await admin('GET', '/admin/rsvps')).items.find((r) => r.email === 'di@example.com').id;
  await admin('DELETE', `/admin/rsvps/${maybe}`);
});

test('the waiting list for a sold-out ticket respects how many tickets the person wants', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', page: 'https://rosa.example/gala/', date: '2026-12-07', types: [
    { key: 'general', name: 'General', free: false, limit: 3, perOrder: 5, payUrl: '' },
    { key: 'free', name: 'Free', free: true, limit: 0, perOrder: 5, payUrl: '' },
  ] });
  const one = await pub('POST', '/tix/gala', { type: 'general', quantity: 1, ...ann });
  const two = await pub('POST', '/tix/gala', { type: 'general', quantity: 2, ...bo });
  assert.equal((await pub('POST', '/tix/gala', { type: 'general', quantity: 1, name: 'Cy', email: 'cy@example.com' })).error, 'sold_out');
  assert.equal((await pub('POST', '/wait/tickets/gala', { name: 'Cy', email: 'cy@example.com', item: 'general', quantity: 2 })).status, 201);
  assert.equal((await pub('POST', '/wait/tickets/gala', { name: 'Cy', email: 'cy@example.com', item: 'nothing' })).status, 400);
  const orders = (await admin('GET', '/admin/orders?id=gala')).items;
  const first = orders.find((o) => o.quantity === 1).id;
  const second = orders.find((o) => o.quantity === 2).id;
  // One ticket back is not enough for two.
  await admin('POST', `/admin/orders/${first}/cancel`);
  assert.equal(mails().length, 0);
  await admin('POST', `/admin/orders/${first}/cancel`);
  assert.equal(mails().length, 0, 'cancelling twice changes nothing');
  // Two back is.
  await admin('POST', `/admin/orders/${second}/cancel`);
  assert.equal(mails().filter((m) => m.to === 'cy@example.com').length, 1);
  assert.ok(one.token && two.token);
  // A type with no limit never runs out, so nobody is told about it.
  await pub('POST', '/wait/tickets/gala', { name: 'Di', email: 'di@example.com', item: 'free' });
  const free = await pub('POST', '/tix/gala', { type: 'free', quantity: 1, ...ann });
  assert.equal(free.status, 201);
  const freeId = (await admin('GET', '/admin/orders?id=gala')).items.find((o) => o.type === 'free').id;
  await admin('POST', `/admin/orders/${freeId}/cancel`);
  assert.equal(mails().filter((m) => m.to === 'di@example.com').length, 0);
});

test('a waiting list whose section was removed tells no one', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { capacity: 1, maxGuests: 1, meals: [], page: 'https://rosa.example/party/' });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  await pub('POST', '/wait/rsvp/party', { ...bo, item: '' });
  const id = (await admin('GET', '/admin/rsvps')).items[0].id;
  await admin('DELETE', '/admin/cfg/rsvp/party');
  await admin('DELETE', `/admin/rsvps/${id}`);
  assert.equal(mails().length, 0);
});

test('setup: the page link must be https and the event day a real day', async () => {
  const { admin } = await setup();
  assert.equal((await admin('POST', '/admin/cfg/rsvp/p', { capacity: 0, maxGuests: 1, meals: [], page: 'http://x.example/' })).status, 400);
  assert.equal((await admin('POST', '/admin/cfg/rsvp/p', { capacity: 0, maxGuests: 1, meals: [], date: '2026-13-40' })).status, 400);
  assert.equal((await admin('POST', '/admin/cfg/tickets/p', { types: [], date: 'soon' })).status, 400);
  assert.equal((await admin('POST', '/admin/cfg/tickets/p', { types: [], date: '2026-12-07', page: 'https://rosa.example/' })).ok, true);
});

test('reminders go out the day before, once, in the guest\'s language', async () => {
  const { admin, pub, mails, env, fetch } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await admin('POST', '/admin/cfg/booking/nopage', { ...BOOKING, page: '' });
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', date: '2026-12-07', capacity: 0, maxGuests: 1, meals: [] });
  await admin('POST', '/admin/cfg/rsvp/later', { title: 'Later', page: 'https://rosa.example/later/', date: '2027-01-01', capacity: 0, maxGuests: 1, meals: [] });
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', page: 'https://rosa.example/gala/', date: '2026-12-07', types: [{ key: 'g', name: 'G', free: false, limit: 0, perOrder: 5, payUrl: '' }, { key: 'f', name: 'F', free: true, limit: 0, perOrder: 5, payUrl: '' }] });
  await admin('POST', '/admin/cfg/registry/gifts', { items: [] });
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00', lang: 'es' });
  await pub('POST', '/b/clinic', { ...bo, day: '2026-12-07', time: '10:00' });
  await pub('POST', '/b/clinic/cancel', { token: 'q'.repeat(43) });
  await pub('POST', '/b/nopage', { ...ann, day: '2026-12-07', time: '09:00' });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', lang: 'it' });
  await pub('POST', '/rsvp/party', { ...bo, attending: 'maybe' });
  await pub('POST', '/rsvp/later', { ...ann, attending: 'yes' });
  await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...ann });
  await pub('POST', '/tix/gala', { type: 'f', quantity: 1, ...bo });
  const base = mails().length;

  // Two days before: nothing yet.
  assert.equal(await remind(env, NOW, fetch), 0);
  // The day before: bookings, yeses and tickets that are free or paid; not maybes, unpaid tickets or other days.
  assert.equal(await remind(env, EVE, fetch), 4);
  const sentNow = mails().slice(base);
  assert.deepEqual(sentNow.map((m) => m.to).sort(), ['ann@example.com', 'ann@example.com', 'bo@example.com', 'bo@example.com']);
  assert.ok(sentNow.some((m) => m.to === 'ann@example.com' && /^Recordatorio: Consultations$/.test(m.subject) && m.text.includes('2026-12-07 09:00')));
  assert.ok(sentNow.some((m) => /^Promemoria: Party$/.test(m.subject)));
  assert.ok(sentNow.some((m) => /^Reminder: Gala$/.test(m.subject) && m.text.includes('2026-12-07')));
  // Once only.
  assert.equal(await remind(env, EVE, fetch), 0);
  // A paid ticket is reminded when it is paid by the next run.
  const unpaid = (await admin('GET', '/admin/orders?id=gala')).items.find((o) => o.type === 'g').id;
  await admin('POST', `/admin/orders/${unpaid}/paid`);
  assert.equal(await remind(env, EVE, fetch), 1);
});

test('reminders wait for an email service, a reachable one, and a database', async () => {
  const none = await setup({ MAIL_PROVIDER: undefined });
  assert.equal(await remind(none.env, EVE, none.fetch), 0);
  assert.equal(await remind({}, EVE), 0);
  const { admin, pub, env, fetch } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  // A mail service that is down is tried again on the next run.
  const down = async () => new Response('no', { status: 500 });
  assert.equal(await remind(env, EVE, down), 0);
  assert.equal(await remind(env, EVE, fetch), 1);
});

test('the scheduled run tidies up and sends reminders', async () => {
  const { env } = await setup({ RETENTION_DAYS: '30' });
  const work = [];
  worker.scheduled({}, env, { waitUntil: (p) => work.push(p) });
  const round = await work[0];
  assert.deepEqual(round.jobs, { cleanup: { ok: true }, remind: { ok: true, count: 0 }, expiring: { ok: true, count: 0 } });
});

test('the owner can subscribe a calendar app to the bookings, by a secret address', async () => {
  const { admin, pub, call } = await setup();
  assert.equal((await admin('GET', '/admin/calendar?id=clinic')).status, 404, 'no setup, no calendar');
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await pub('POST', '/b/clinic', { ...ann, phone: '555 0100', note: 'Bring; the, form', day: '2026-12-07', time: '09:00' });
  const gone = await pub('POST', '/b/clinic', { ...bo, day: '2026-12-07', time: '10:00' });
  await pub('POST', '/b/clinic/cancel', { token: gone.token });
  const { path } = await admin('GET', '/admin/calendar?id=clinic');
  assert.match(path, /^\/cal\/clinic\/[0-9a-f]{64}\.ics$/);
  // Opened by the address alone, with no key and no page origin, like a calendar app does.
  const feed = await call('GET', path, { origin: null });
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type'), /^text\/calendar/);
  const text = await feed.text();
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /X-WR-CALNAME:Consultations\r\nX-WR-TIMEZONE:America\/Los_Angeles/);
  assert.match(text, /DTSTART:20261207T090000\r\nDTEND:20261207T100000/);
  assert.match(text, /SUMMARY:Ann Lee/);
  assert.ok(text.includes('Bring\\; the\\, form'));
  assert.equal(text.includes('Bo Ray'), false, 'cancelled bookings are not shown');
  // Long text is folded, and a booking in a room names it.
  const rooms = await admin('POST', '/admin/cfg/booking/rooms', { ...BOOKING, resources: ['Room A'] });
  assert.equal(rooms.ok, true);
  await pub('POST', '/b/rooms', { ...ann, note: 'x'.repeat(200), day: '2026-12-07', time: '09:00', resource: 'Room A' });
  const other = await admin('GET', '/admin/calendar?id=rooms');
  const roomText = await (await call('GET', other.path, { origin: null })).text();
  assert.match(roomText, /SUMMARY:Ann Lee · Room A/);
  assert.match(roomText, /DESCRIPTION:[^\r]{0,70}\r\n [x]/);
  // Not the right secret, another section's secret, or nothing set up.
  assert.equal((await call('GET', `/cal/clinic/${'0'.repeat(64)}.ics`, { origin: null })).status, 404);
  assert.equal((await call('GET', path.replace('clinic', 'rooms'), { origin: null })).status, 404);
  assert.equal((await call('GET', `/cal/nothing/${'0'.repeat(64)}.ics`, { origin: null })).status, 404);
  assert.equal((await call('GET', '/cal/clinic/short.ics', { origin: null })).status, 404);
});

test('each RSVP gets a personal link: look at the answer, change it, and nobody else\'s', async () => {
  const { admin, pub, mails } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', capacity: 2, maxGuests: 2, meals: ['Fish', 'Beef'] });
  const first = await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', meal: 'Fish', party: [{ name: 'Plus', meal: 'Beef' }], note: 'nuts' });
  assert.equal(first.token.length, 43);
  // Answering again with the same address does not hand out another link.
  const again = await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', meal: 'Fish', party: [{ name: 'Plus', meal: 'Beef' }] });
  assert.equal(again.token, undefined);
  const mine = await pub('GET', `/rsvp/party/${first.token}`);
  assert.deepEqual([mine.name, mine.email, mine.attending, mine.party.length, mine.maxGuests, mine.meals], ['Ann Lee', 'ann@example.com', 'yes', 2, 2, ['Fish', 'Beef']]);
  assert.equal((await pub('GET', '/rsvp/party/short')).status, 404);
  assert.equal((await pub('GET', `/rsvp/party/${'z'.repeat(43)}`)).status, 404);
  // Changing it: fewer people, and the next person in line is told. Name and address stay as they were.
  await pub('POST', '/wait/rsvp/party', { ...bo, item: '' });
  const changed = await pub('POST', '/rsvp/party/change', { token: first.token, name: 'Someone Else', email: 'x@example.com', attending: 'yes', meal: 'Beef' });
  assert.equal(changed.status, 201);
  const row = (await admin('GET', '/admin/rsvps')).items[0];
  assert.deepEqual([row.name, row.email, row.guests], ['Ann Lee', 'ann@example.com', 1]);
  assert.equal(mails().filter((m) => m.to === 'bo@example.com').length, 1);
  assert.equal((await pub('POST', '/rsvp/party/change', { token: 'y'.repeat(43), attending: 'no' })).status, 404);
  assert.equal((await pub('POST', '/rsvp/party/change', { token: first.token, attending: 'perhaps' })).status, 400);
  assert.equal((await pub('POST', '/rsvp/party/change', { token: first.token, attending: 'yes', meal: 'Soup' })).status, 400);
  await admin('POST', '/admin/cfg/rsvp/shut', { title: 'Shut', capacity: 0, maxGuests: 1, meals: [], deadline: '2026-01-01' });
  assert.equal((await pub('POST', '/rsvp/shut', { ...ann, attending: 'yes' })).error, 'closed');
});

test('the calendar address can be replaced, and the old one stops working', async () => {
  const { admin, pub, call } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  const before = (await admin('GET', '/admin/calendar?id=clinic')).path;
  assert.equal((await call('GET', before, { origin: null })).status, 200);
  const after = (await admin('POST', '/admin/calendar/rotate?id=clinic', {})).path;
  assert.notEqual(after, before);
  assert.equal((await call('GET', before, { origin: null })).status, 404);
  assert.equal((await call('GET', after, { origin: null })).status, 200);
  assert.equal((await admin('GET', '/admin/calendar?id=clinic')).path, after, 'the new address is the one shown from now on');
  assert.notEqual((await admin('POST', '/admin/calendar/rotate?id=clinic', {})).path, after, 'and again');
  assert.equal((await admin('POST', '/admin/calendar/rotate?id=nothing', {})).status, 404);
  // The secret is kept only as a counter: nothing in the Worker writes addresses or secrets to a log.
  const source = await (await import('node:fs/promises')).readFile(new URL('../../edge/worker.js', import.meta.url), 'utf8');
  assert.equal(/console\./.test(source), false);
});

test('a group gift: any number chip in, the owner sees each, and one can take theirs back', async () => {
  const { admin, pub } = await setup();
  await admin('POST', '/admin/cfg/registry/gifts', { items: [{ key: 'bike', name: 'Bike', wanted: 1, group: true }, { key: 'pan', name: 'Pan', wanted: 1 }] });
  assert.equal((await pub('POST', '/gift/gifts/item/bike', { kind: 'reserved', ...ann })).status, 400, 'a group gift is only chipped in on');
  assert.equal((await pub('POST', '/gift/gifts/item/pan', { kind: 'pledged', ...ann })).status, 400, 'an ordinary gift is not');
  const one = await pub('POST', '/gift/gifts/item/bike', { kind: 'pledged', note: '$20', ...ann });
  const two = await pub('POST', '/gift/gifts/item/bike', { kind: 'pledged', quantity: 9, ...bo });
  assert.equal(one.status, 201);
  assert.equal(two.status, 201);
  const gifts = (await pub('GET', '/gift/gifts')).items;
  const bike = gifts.find((g) => g.key === 'bike');
  assert.deepEqual([bike.group, bike.pledged, bike.left], [true, 2, 1]);
  assert.equal(gifts.find((g) => g.key === 'pan').pledged, 0);
  assert.equal((await admin('GET', '/admin/claims')).items.filter((c) => c.kind === 'pledged').length, 2);
  // A pledge cannot become "bought", but can be taken back.
  assert.equal((await pub('POST', '/gift/gifts/change', { token: one.token, kind: 'purchased' })).status, 400);
  assert.equal((await pub('POST', '/gift/gifts/change', { token: one.token, kind: 'released' })).ok, true);
  assert.equal((await pub('GET', '/gift/gifts')).items.find((g) => g.key === 'bike').pledged, 1);
});

test('the owner can write to everyone on a list, one email each, in the owner\'s own words', async () => {
  const { admin, pub, mails, call } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', capacity: 0, maxGuests: 1, meals: [] });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  await pub('POST', '/rsvp/party', { ...bo, attending: 'maybe' });
  const base = mails().length;
  const note = { id: 'party', kind: 'rsvp', subject: 'Parking\r\nchanged', message: 'Use the side gate.', replyTo: 'host@rosa.example' };
  // Those who said yes, then everyone who answered.
  assert.deepEqual(await admin('POST', '/admin/notify', note).then((r) => [r.sent, r.total]), [1, 1]);
  const first = mails().slice(base)[0];
  // Every email says whose it is and why it came, and replies go to the owner.
  assert.deepEqual([first.to, first.subject, first.replyTo], ['ann@example.com', '[rosa.example] Parking changed', 'host@rosa.example']);
  assert.match(first.text, /^Use the side gate\.\n\n--\nYou are getting this email because you replied to the invitation for Party\.\nThis message is only about that event and comes from rosa\.example\. Reply to this email to reach them\.$/);
  assert.deepEqual(await admin('POST', '/admin/notify', { ...note, audience: 'all' }).then((r) => [r.sent, r.total]), [2, 2]);

  // Tickets: free and paid, not unpaid or cancelled, unless everyone is asked.
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', types: [{ key: 'g', name: 'G', free: false, limit: 0, perOrder: 5, payUrl: '' }, { key: 'f', name: 'F', free: true, limit: 0, perOrder: 5, payUrl: '' }] });
  await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...ann });
  await pub('POST', '/tix/gala', { type: 'f', quantity: 1, ...bo });
  await pub('POST', '/tix/gala', { type: 'f', quantity: 1, name: 'Cy', email: 'cy@example.com' });
  const cy = (await admin('GET', '/admin/orders?id=gala')).items.find((o) => o.email === 'cy@example.com').id;
  await admin('POST', `/admin/orders/${cy}/cancel`);
  assert.deepEqual(await admin('POST', '/admin/notify', { ...note, id: 'gala', kind: 'tickets' }).then((r) => [r.sent, r.total]), [1, 1]);
  assert.deepEqual(await admin('POST', '/admin/notify', { ...note, id: 'gala', kind: 'tickets', audience: 'all' }).then((r) => [r.sent, r.total]), [2, 2]);

  // Bookings: upcoming ones only (the same person with two bookings gets one email).
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '10:00' });
  assert.deepEqual(await admin('POST', '/admin/notify', { ...note, id: 'clinic', kind: 'booking' }).then((r) => [r.sent, r.total]), [1, 1]);

  // Not a list, no words, nothing set up, a visitor, or no email service.
  assert.equal((await admin('POST', '/admin/notify', { ...note, kind: 'registry' })).status, 400);
  assert.equal((await admin('POST', '/admin/notify', { ...note, subject: '' })).status, 400);
  assert.equal((await admin('POST', '/admin/notify', { ...note, replyTo: '' })).status, 400, 'replies need somewhere to go');
  assert.equal((await admin('POST', '/admin/notify', { ...note, replyTo: 'not an address' })).status, 400);
  assert.equal((await admin('POST', '/admin/notify', { ...note, id: 'nothing' })).status, 404);
  assert.equal((await call('POST', '/admin/notify', { body: note })).status, 401);
  const quiet = await setup({ MAIL_PROVIDER: undefined });
  await quiet.admin('POST', '/admin/cfg/rsvp/party', { capacity: 0, maxGuests: 1, meals: [] });
  const none = await quiet.admin('POST', '/admin/notify', note);
  assert.deepEqual([none.status, none.error], [409, 'mail_not_ready']);
});

test('a message that cannot be delivered is counted as not sent', async () => {
  const { admin, pub, env } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { capacity: 0, maxGuests: 1, meals: [] });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  const refuse = async () => new Response('no', { status: 500 });
  const result = await handle(new Request('https://edge.example/admin/notify', { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ id: 'party', kind: 'rsvp', subject: 'Hi', message: 'There', replyTo: 'host@rosa.example' }) }), env, {}, { now: NOW, fetch: refuse });
  assert.deepEqual(await result.json(), { ok: true, sent: 0, total: 1 });
});

test('writing to guests cannot be bent into mail to strangers, and is limited', async () => {
  const { admin, pub, mails, env } = await setup({ NOTIFY_DAILY_MAX: '3' });
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', capacity: 0, maxGuests: 1, meals: [], page: 'https://rosa.example/party/' });
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', types: [{ key: 'g', name: 'G', free: true, limit: 0, perOrder: 5, payUrl: '' }] });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', lang: 'de' });
  await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...bo, lang: 'ja' });
  const note = { id: 'party', kind: 'rsvp', subject: 'Hello', message: 'Hi', replyTo: 'host@rosa.example' };
  // Addresses named in the request are ignored: only this list's own people are written to.
  const sneaky = await admin('POST', '/admin/notify', { ...note, to: 'stranger@example.com', emails: ['x@example.com'], recipients: 'y@example.com', cc: 'z@example.com' });
  assert.deepEqual([sneaky.sent, sneaky.total], [1, 1]);
  assert.deepEqual(mails().map((m) => m.to), ['ann@example.com']);
  // The tickets list has only its own people, and the foot of the email is in each guest's language.
  await admin('POST', '/admin/notify', { ...note, id: 'gala', kind: 'tickets' });
  assert.match(mails().at(-1).text, /チケットをお持ちのため/);
  assert.match(mails()[0].text, /Du bekommst diese E-Mail/);
  // Three people a day on this server: the next one is refused, and the count is given back.
  assert.equal((await admin('POST', '/admin/notify', { ...note, audience: 'all' })).sent, 1);
  const refused = await admin('POST', '/admin/notify', { ...note, id: 'gala', kind: 'tickets', audience: 'all' });
  assert.deepEqual([refused.status, refused.error], [429, 'daily_limit']);
  const before = mails().length;
  await admin('POST', '/admin/cfg/rsvp/other', { capacity: 0, maxGuests: 1, meals: [] });
  assert.equal((await admin('POST', '/admin/notify', { ...note, id: 'other' })).total, 0, 'an empty list uses none of the day');
  assert.equal(mails().length, before);
  assert.equal(env.NOTIFY_DAILY_MAX, '3');
});

test('writing to guests is limited to ten times an hour, and the owner\'s address goes in the mail service\'s reply field', async () => {
  const { admin, pub } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { capacity: 0, maxGuests: 1, meals: [] });
  await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  const note = { id: 'party', kind: 'rsvp', subject: 'Hello', message: 'Hi', replyTo: 'host@rosa.example' };
  for (let i = 0; i < 10; i++) assert.equal((await admin('POST', '/admin/notify', note)).status, 200);
  assert.equal((await admin('POST', '/admin/notify', note)).status, 429);
  // Each email service gets the reply address in its own field.
  const mail = { to: 'a@example.com', subject: 'S', text: 'T', replyTo: 'host@rosa.example' };
  const env = { MAIL_KEY: 'k', MAIL_FROM: 'from@rosa.example', MAIL_TARGET: 'https://mail.example/x' };
  assert.equal(MAILERS.resend(mail, env).body.reply_to, 'host@rosa.example');
  assert.equal(MAILERS.postmark(mail, env).body.ReplyTo, 'host@rosa.example');
  assert.deepEqual(MAILERS.brevo(mail, env).body.replyTo, { email: 'host@rosa.example' });
  assert.equal(MAILERS.webhook(mail, env).body.replyTo, 'host@rosa.example');
  for (const name of ['resend', 'postmark', 'brevo']) assert.equal(JSON.stringify(MAILERS[name]({ ...mail, replyTo: undefined }, env).body).toLowerCase().includes('reply'), false);
});

test('a thank-you list: one line for each guest, with every gift they chose', async () => {
  const { admin, pub, call } = await setup();
  await admin('POST', '/admin/cfg/registry/gifts', { items: [{ key: 'pan', name: 'Casserole dish', wanted: 2 }, { key: 'trip', name: 'Honeymoon', wanted: 1, group: true }, { key: 'rug', name: 'Rug', wanted: 1 }] });
  await pub('POST', '/gift/gifts/item/pan', { kind: 'purchased', quantity: 2, ...bo });
  await pub('POST', '/gift/gifts/item/rug', { kind: 'reserved', ...bo });
  await pub('POST', '/gift/gifts/item/trip', { kind: 'pledged', note: '$50, with love', ...ann });
  const text = await (await call('GET', '/admin/export/thanks?id=gifts', { key: KEY, origin: null })).text();
  const lines = text.trim().split('\r\n');
  assert.equal(lines[0], 'name,email,gifts');
  assert.match(lines[1], /^Ann Lee,ann@example\.com,"?Honeymoon \(chipped in: \$50, with love\)"?$/);
  assert.match(lines[2], /^Bo Ray,bo@example\.com,"?Casserole dish ×2; Rug \(reserved\)"?$/);
  // A gift taken out of the setup is still listed, by its key.
  await admin('POST', '/admin/cfg/registry/gifts', { items: [] });
  assert.match(await (await call('GET', '/admin/export/thanks?id=gifts', { key: KEY, origin: null })).text(), /pan ×2/);
  assert.equal((await call('GET', '/admin/export/thanks?id=gifts', { origin: null })).status, 401);
});

test('an answer and a ticket are emailed back with their personal link, in the guest\'s language', async () => {
  const { admin, pub, everyMail } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', capacity: 0, maxGuests: 1, meals: [] });
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', page: 'https://rosa.example/gala/', types: [{ key: 'g', name: 'G', free: false, limit: 0, perOrder: 5, payUrl: '' }] });
  await admin('POST', '/admin/cfg/rsvp/quiet', { title: 'Quiet', capacity: 0, maxGuests: 1, meals: [] });
  const answer = await pub('POST', '/rsvp/party', { ...ann, attending: 'yes', lang: 'fr' });
  const ticket = await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...bo, lang: 'ko' });
  const [first, second] = everyMail();
  assert.deepEqual([first.to, first.subject], ['ann@example.com', 'Votre réponse : Party']);
  assert.ok(first.text.includes(`https://rosa.example/party/#rsvp=${answer.token}`));
  assert.deepEqual([second.to, second.subject], ['bo@example.com', '티켓 안내: Gala']);
  assert.ok(second.text.includes(ticket.code));
  assert.ok(second.text.includes(`https://rosa.example/gala/#ticket=${ticket.token}`));
  // Answering again does not send another; a section with no page link sends nothing.
  await pub('POST', '/rsvp/party', { ...ann, attending: 'no' });
  await pub('POST', '/rsvp/quiet', { ...ann, attending: 'yes' });
  assert.equal(everyMail().length, 2);
});

test('a guest can give a free or unpaid ticket back from their own link, and a paid one is the owner\'s to cancel', async () => {
  const { admin, pub, mails, sent } = await setup();
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', page: 'https://rosa.example/gala/', types: [{ key: 'g', name: 'G', free: false, limit: 1, perOrder: 1, payUrl: '' }] });
  const mine = await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...ann });
  assert.equal((await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...bo })).error, 'sold_out');
  await pub('POST', '/wait/tickets/gala', { ...bo, item: 'g' });
  // Wrong or unknown links find nothing.
  assert.equal((await pub('POST', '/tix/gala/cancel', { token: 'short' })).status, 404);
  assert.equal((await pub('POST', '/tix/gala/cancel', { token: 'c'.repeat(43) })).status, 404);
  // Giving it back frees the ticket and tells the next in line, once.
  assert.equal((await pub('POST', '/tix/gala/cancel', { token: mine.token })).ok, true);
  assert.ok(sent.some((s) => s.body.type === 'order-cancelled'));
  assert.equal(mails().filter((m) => m.to === 'bo@example.com').length, 1);
  assert.equal((await pub('POST', '/tix/gala/cancel', { token: mine.token })).status, 404, 'cancelled already');
  assert.equal((await pub('GET', '/tix/gala')).types[0].left, 1);
  // A paid ticket cannot be given back by the guest.
  const next = await pub('POST', '/tix/gala', { type: 'g', quantity: 1, ...bo });
  const id = (await admin('GET', '/admin/orders?id=gala')).items.find((o) => o.status === 'unpaid').id;
  await admin('POST', `/admin/orders/${id}/paid`);
  const refused = await pub('POST', '/tix/gala/cancel', { token: next.token });
  assert.deepEqual([refused.status, refused.error], [409, 'paid']);
});

test('the owner can give each guest a seat or table, which shows in the list, the spreadsheet and the guest\'s own link', async () => {
  const { admin, pub, call } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', capacity: 0, maxGuests: 1, meals: [] });
  const mine = await pub('POST', '/rsvp/party', { ...ann, attending: 'yes' });
  assert.equal((await pub('GET', `/rsvp/party/${mine.token}`)).seat, '');
  const id = (await admin('GET', '/admin/rsvps')).items[0].id;
  assert.equal((await admin('POST', `/admin/rsvps/${id}/seat`, { seat: ' Table 4 ' })).seat, 'Table 4');
  assert.equal((await admin('GET', '/admin/rsvps')).items[0].seat, 'Table 4');
  assert.equal((await pub('GET', `/rsvp/party/${mine.token}`)).seat, 'Table 4');
  const csv = await (await call('GET', '/admin/export/rsvps?id=party', { key: KEY, origin: null })).text();
  assert.match(csv.split('\r\n')[0], /seat or table/);
  assert.match(csv, /Table 4/);
  // A seat survives the guest changing their answer, can be cleared, and only an owner can set it.
  await pub('POST', '/rsvp/party/change', { token: mine.token, attending: 'yes', note: 'hi' });
  assert.equal((await admin('GET', '/admin/rsvps')).items[0].seat, 'Table 4');
  assert.equal((await admin('POST', `/admin/rsvps/${id}/seat`, { seat: '' })).seat, '');
  assert.equal((await admin('POST', '/admin/rsvps/999/seat', { seat: 'x' })).status, 404);
  assert.equal((await admin('POST', `/admin/rsvps/${id}/seat`, { seat: 'x'.repeat(61) })).status, 400);
  assert.equal((await call('POST', `/admin/rsvps/${id}/seat`, { body: { seat: 'x' } })).status, 401);
});

test('a guest can hand their ticket to someone else: new holder, new code and link, the old ones stop, and it is emailed', async () => {
  const { admin, pub, sent, everyMail } = await setup();
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', page: 'https://rosa.example/gala/', types: [{ key: 'g', name: 'G', free: false, limit: 0, perOrder: 2, payUrl: '' }] });
  const mine = await pub('POST', '/tix/gala', { type: 'g', quantity: 2, ...ann });
  // Not a real link, a bad email, and a cancelled ticket are all refused.
  assert.equal((await pub('POST', '/tix/gala/transfer', { token: 'c'.repeat(43), ...bo })).status, 404);
  assert.equal((await pub('POST', '/tix/gala/transfer', { token: mine.token, name: 'Bo', email: 'nope' })).status, 400);
  // Paid tickets move too: no money changes hands.
  const id = (await admin('GET', '/admin/orders?id=gala')).items[0].id;
  await admin('POST', `/admin/orders/${id}/paid`);
  assert.equal((await pub('POST', '/tix/gala/transfer', { token: mine.token, ...bo, lang: 'de' })).ok, true);
  const hook = sent.find((s) => s.body.type === 'order-transferred').body;
  assert.deepEqual([hook.name, hook.quantity, 'email' in hook], ['Bo Ray', 2, false]);
  const mail = everyMail().at(-1);
  assert.deepEqual([mail.to, mail.subject], ['bo@example.com', 'Dein Ticket: Gala']);
  const code = /Ticket[^]*?\b([A-Z2-9]{8})\b/.exec(mail.text)[1];
  const token = /#ticket=([\w-]+)/.exec(mail.text)[1];
  assert.notEqual(code, mine.code);
  // The old link and the old code are dead; the new ones work, and the list shows the new holder.
  assert.equal((await pub('GET', `/tix/gala/${mine.token}`)).status, 404);
  assert.equal((await admin('POST', '/admin/checkin', { code: mine.code })).status, 404);
  const now = await pub('GET', `/tix/gala/${token}`);
  assert.deepEqual([now.code, now.quantity, now.state], [code, 2, 'paid']);
  assert.equal((await admin('GET', '/admin/orders?id=gala')).items[0].name, 'Bo Ray');
  // Once it was used at the door it cannot move; once cancelled it is gone.
  await admin('POST', '/admin/checkin', { code, people: 1 });
  const used = await pub('POST', '/tix/gala/transfer', { token, ...ann });
  assert.deepEqual([used.status, used.error], [409, 'used']);
  await admin('POST', `/admin/orders/${id}/cancel`);
  assert.equal((await pub('POST', '/tix/gala/transfer', { token, ...ann })).status, 404);
});

test('a reminder held back by one round goes out the next, and one broken set-up never stops the rest', async () => {
  const { admin, pub, mails, env, fetch } = await setup();
  await admin('POST', '/admin/cfg/rsvp/party', { title: 'Party', page: 'https://rosa.example/party/', date: '2026-12-07', capacity: 0, maxGuests: 1, meals: [] });
  // Sets-up that cannot be read, or whose time zone does not exist, sit in the list ahead of the good one.
  await env.DB.prepare('INSERT INTO cfg (kind, id, data, updated) VALUES (?, ?, ?, ?)').bind('booking', 'a-broken', '{not json', 0).run();
  await env.DB.prepare('INSERT INTO cfg (kind, id, data, updated) VALUES (?, ?, ?, ?)').bind('booking', 'b-zone', JSON.stringify({ ...BOOKING, zone: 'Mars/Base' }), 0).run();
  for (const [name, email] of [['Ann', 'ann@example.com'], ['Bo', 'bo@example.com'], ['Cy', 'cy@example.com']]) await pub('POST', '/rsvp/party', { name, email, attending: 'yes' });
  const base = mails().length;
  // The first round has room for two emails; the third guest is held and counted.
  const first = await daily({ ...env, DAILY_MAIL_MAX: '2' }, EVE, fetch, { remind });
  assert.deepEqual([first.jobs.remind.count, first.held], [2, 1]);
  // On the day itself the same job finishes the list, and nobody is written to twice.
  const second = await daily(env, EVE + 24 * 60 * 60 * 1000, fetch, { remind });
  assert.deepEqual([second.jobs.remind.count, second.held], [1, undefined]);
  assert.deepEqual(mails().slice(base).map((m) => m.to).sort(), ['ann@example.com', 'bo@example.com', 'cy@example.com']);
  // After the day, nothing is sent.
  assert.equal(await remind(env, EVE + 48 * 60 * 60 * 1000, fetch), 0);
});

test('a booking made for the same day is reminded that morning, but not once its time has passed', async () => {
  const { admin, pub, mails, env, fetch } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', { ...BOOKING, lead: 0 });
  await pub('POST', '/b/clinic', { ...ann, day: '2026-12-07', time: '09:00' });
  await pub('POST', '/b/clinic', { ...bo, day: '2026-12-07', time: '11:00' });
  const base = mails().length;
  // 10:00 in Los Angeles on the 7th: the 11:00 booking is still ahead, the 09:00 one is not.
  assert.equal(await remind(env, Date.UTC(2026, 11, 7, 18, 0, 0), fetch), 1);
  assert.deepEqual(mails().slice(base).map((m) => m.to), ['bo@example.com']);
});

test('handing a ticket on is limited per ticket and per address, so it is no way to write to strangers', async () => {
  const GALA = { title: 'Gala', page: 'https://rosa.example/gala/', types: [{ key: 'f', name: 'F', free: true, limit: 0, perOrder: 5, payUrl: '' }] };
  // One ticket moves three times an hour.
  const one = await setup();
  await one.admin('POST', '/admin/cfg/tickets/gala', GALA);
  let token = (await one.pub('POST', '/tix/gala', { type: 'f', quantity: 1, ...ann })).token;
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await one.pub('POST', '/tix/gala/transfer', { token, name: 'Cy', email: `cy${i}@example.com` })).ok, true, `hand-over ${i + 1}`);
    token = /#ticket=([\w-]+)/.exec(one.everyMail().at(-1).text)[1];
  }
  const mails = one.everyMail().length;
  assert.equal((await one.pub('POST', '/tix/gala/transfer', { token, name: 'Di', email: 'di@example.com' })).status, 429);
  assert.equal(one.everyMail().length, mails, 'and nothing is sent');
  // One address is written to three times an hour, from whichever tickets, however it is spelled.
  const two = await setup();
  await two.admin('POST', '/admin/cfg/tickets/gala', GALA);
  const tickets = [];
  const clear = () => two.env.DB.prepare("DELETE FROM rate WHERE key LIKE 'order:%'").run();
  for (let i = 0; i < 4; i += 1) { tickets.push((await two.pub('POST', '/tix/gala', { type: 'f', quantity: 1, ...ann, email: `a${i}@example.com` })).token); await clear(); }
  for (const [i, t] of tickets.slice(0, 3).entries()) { assert.equal((await two.pub('POST', '/tix/gala/transfer', { token: t, name: 'Ed', email: ['ed@example.com', 'ED@example.com', 'Ed@Example.com'][i] })).ok, true); await clear(); }
  assert.equal((await two.pub('POST', '/tix/gala/transfer', { token: tickets[3], name: 'Ed', email: 'ed@example.com' })).status, 429);
});

test('the owner can mark a reserved gift as bought, but not a group-gift chip-in', async () => {
  const { admin, pub } = await setup();
  await admin('POST', '/admin/cfg/registry/gifts', { items: [{ key: 'pan', name: 'Pan', wanted: 1 }, { key: 'bike', name: 'Bike', wanted: 1, group: true }] });
  await pub('POST', '/gift/gifts/item/pan', { kind: 'reserved', ...ann });
  await pub('POST', '/gift/gifts/item/bike', { kind: 'pledged', ...bo });
  const [pan, bike] = (await admin('GET', '/admin/claims?id=gifts')).items.sort((a, b) => a.item.localeCompare(b.item)).reverse();
  assert.equal((await admin('POST', `/admin/claims/${pan.id}/bought`)).ok, true);
  assert.equal((await admin('GET', '/admin/claims?id=gifts')).items.find((c) => c.id === pan.id).kind, 'purchased');
  assert.equal((await pub('GET', '/gift/gifts')).items.find((g) => g.key === 'pan').purchased, 1);
  assert.deepEqual([(await admin('POST', `/admin/claims/${bike.id}/bought`)).error, (await admin('POST', '/admin/claims/99999/bought')).status], ['pledged', 404]);
});
