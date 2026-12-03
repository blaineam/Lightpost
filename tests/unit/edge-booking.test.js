// Booking, RSVPs, tickets and the gift registry on the edge Worker, against real SQLite and the real migrations.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { LIMITS, MAX, handle, sha256, wall } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');

const SITE = 'https://rosa.example';
const KEY = `lp_${'k'.repeat(43)}`;
// Wednesday 2026-12-02, 12:00 UTC (04:00 in Los Angeles).
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const HOUR = 3_600_000;

async function setup(extra = {}) {
  const env = { DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 's', ADMIN_KEY_HASH: await sha256(KEY), SITE_ORIGINS: SITE, ...extra };
  const time = { now: NOW };
  const sent = [];
  const fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); };
  let ip = 1;
  const call = (method, path, { body, key, origin = SITE, raw, same = false } = {}) => handle(
    new Request(`https://edge.example${path}`, {
      method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'cf-connecting-ip': `203.0.113.${same ? 1 : ip++}`, 'content-type': 'application/json' },
      ...(body !== undefined || raw !== undefined ? { body: raw ?? JSON.stringify(body) } : {}),
    }), env, {}, { now: time.now, fetch });
  const json = async (response) => { const body = await response.json(); return { ...body, state: body.status, status: response.status }; };
  const admin = async (method, path, body) => json(await call(method, path, { key: KEY, origin: null, body }));
  const pub = async (method, path, body) => json(await call(method, path, { body }));
  return { env, call, admin, pub, time, sent };
}

const HOURS = { 1: [['09:00', '12:00'], ['13:00', '15:00']], 3: [['09:00', '11:00']], 5: [['10:00', '12:00']] };
const BOOKING = { title: 'Consultations', zone: 'America/Los_Angeles', slot: 60, hours: HOURS, closed: ['2026-12-09'], capacity: 1, lead: 2, ahead: 30 };
const person = { name: 'Ann Lee', email: 'ann@example.com', phone: '555 0100', note: 'Hello' };

test('wall clocks follow the owner\'s place', () => {
  assert.deepEqual(wall(NOW, 'America/Los_Angeles'), { day: '2026-12-02', minutes: 240 });
  assert.deepEqual(wall(NOW, 'Asia/Tokyo'), { day: '2026-12-02', minutes: 21 * 60 });
});

test('the setup is checked, kept and listed', async () => {
  const { admin, pub, call } = await setup();
  assert.equal((await admin('POST', '/admin/cfg/booking/clinic', BOOKING)).ok, true);
  // Everything is sent again as one: a second send replaces the first.
  assert.equal((await admin('POST', '/admin/cfg/booking/clinic', { ...BOOKING, title: 'New' })).ok, true);
  const listed = await admin('GET', '/admin/cfg');
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].config.title, 'New');
  assert.equal((await admin('GET', '/admin/cfg?kind=rsvp')).items.length, 0);
  assert.equal((await admin('POST', '/admin/cfg/dinner/x', {})).status, 404);
  assert.equal((await admin('DELETE', '/admin/cfg/dinner/x')).status, 404);
  assert.equal((await admin('DELETE', '/admin/cfg/booking/nothing')).status, 404);
  assert.equal((await admin('DELETE', '/admin/cfg/booking/clinic')).ok, true);
  assert.equal((await pub('GET', '/b/clinic')).status, 404);
  // Visitors cannot change the setup.
  assert.equal((await call('POST', '/admin/cfg/booking/clinic', { body: BOOKING })).status, 401);

  const bad = (config, kind = 'booking') => admin('POST', `/admin/cfg/${kind}/x`, config).then((r) => r.status);
  for (const config of [
    { ...BOOKING, zone: 'Mars/Base' }, { ...BOOKING, hours: { 9: [['09:00', '10:00']] } }, { ...BOOKING, hours: { 1: [['10:00', '09:00']] } },
    { ...BOOKING, hours: { 1: [['9am', '10:00']] } }, { ...BOOKING, hours: { 1: 'x' } }, { ...BOOKING, hours: { 1: [['09:00', '10:00'], ['10:00', '11:00'], ['11:00', '12:00'], ['12:00', '13:00']] } },
    { ...BOOKING, closed: ['2026-02-30'] }, { ...BOOKING, closed: 'x' }, { ...BOOKING, slot: 3 }, { ...BOOKING, slot: 1.5 }, { ...BOOKING, resources: ['A', 'A'] }, { ...BOOKING, resources: [3] },
    { ...BOOKING, title: 4 },
  ]) assert.equal(await bad(config), 400);
  assert.equal(await bad({ ...BOOKING, resources: ['Room A', 'Room B'], slot: undefined, capacity: undefined, lead: undefined, ahead: undefined }), 200);
  assert.equal(await bad({ title: 'x', capacity: 2, maxGuests: 3, meals: ['Beef', 'Fish'], deadline: '2026-12-20' }, 'rsvp'), 200);
  assert.equal(await bad({ meals: ['A', 'A'] }, 'rsvp'), 400);
  assert.equal(await bad({ deadline: '2026-13-01' }, 'rsvp'), 400);
  assert.equal(await bad({ types: [{ key: 'ga', name: 'General', price: '$10', limit: 5, payUrl: 'https://pay.example/x' }] }, 'tickets'), 200);
  assert.equal(await bad({ types: [{ key: 'ga', name: 'General', payUrl: 'http://pay.example' }] }, 'tickets'), 400);
  assert.equal(await bad({ types: [{ key: 'a b', name: 'General' }] }, 'tickets'), 400);
  assert.equal(await bad({ types: [{ key: 7, name: 'General' }] }, 'tickets'), 400);
  assert.equal(await bad({ types: [{ key: 'a', name: 'A' }, { key: 'a', name: 'B' }] }, 'tickets'), 400);
  assert.equal(await bad({ types: [{ key: 'a', name: 'A', perOrder: 99 }] }, 'tickets'), 400);
  assert.equal(await bad({ types: 'x' }, 'tickets'), 400);
  assert.equal(await bad({ items: [{ key: 'pan', name: 'Pan', url: 'https://shop.example/pan', wanted: 2 }] }, 'registry'), 200);
  assert.equal(await bad({ items: [{ key: 'pan', name: 'Pan', wanted: 0 }] }, 'registry'), 400);
  assert.equal((await admin('POST', '/admin/cfg/booking/x', null)).status, 400);
});

test('appointments: availability, booking, no double booking, cancel', async () => {
  const { admin, pub, call, sent, env } = await setup({ WEBHOOK_URL: 'https://hook.example/x' });
  await admin('POST', '/admin/cfg/booking/clinic', BOOKING);
  const open = await pub('GET', '/b/clinic?days=14');
  assert.equal(open.title, 'Consultations');
  assert.equal(open.days.length, 14);
  const today = open.days[0];
  assert.equal(today.day, '2026-12-02');
  // Wednesday 04:00 in Los Angeles with a two hour lead: 09:00 and 10:00 are open, the day ends at 11:00.
  assert.deepEqual(today.slots.map((s) => [s.time, s.left]), [['09:00', 1], ['10:00', 1]]);
  assert.equal(open.days[1].slots.length, 0);
  const monday = open.days.find((d) => d.day === '2026-12-07');
  assert.deepEqual(monday.slots.map((s) => s.time), ['09:00', '10:00', '11:00', '13:00', '14:00']);
  assert.equal(open.days.find((d) => d.day === '2026-12-09').slots.length, 0, 'closed day');
  assert.equal((await pub('GET', '/b/clinic?from=2026-12-07&days=1')).days[0].day, '2026-12-07');
  assert.equal((await pub('GET', '/b/clinic?from=2020-01-01&days=1')).days[0].day, '2026-12-02', 'the past is not offered');
  assert.equal((await pub('GET', '/b/clinic?days=99')).days.length, 31);
  assert.equal((await pub('GET', '/b/clinic?days=0')).days.length, 14);
  assert.equal((await pub('GET', '/b/clinic?from=2027-03-01&days=3')).days.length, 0, 'beyond how far ahead');

  const made = await pub('POST', '/b/clinic', { ...person, day: '2026-12-07', time: '09:00', _hp: '' });
  assert.equal(made.status, 201);
  assert.equal(made.token.length, 43);
  assert.equal(sent[0].body.type, 'booking');
  // The slot is full for the next person, and the same person cannot book it twice.
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'bo@example.com', day: '2026-12-07', time: '09:00' })).error, 'unavailable');
  assert.equal((await pub('POST', '/b/clinic', { ...person, day: '2026-12-07', time: '09:00' })).error, 'unavailable');
  assert.equal((await pub('GET', '/b/clinic?from=2026-12-07&days=1')).days[0].slots[0].left, 0);
  // Not a slot, in the past, closed, too far ahead, a room that does not exist.
  for (const [day, time] of [['2026-12-07', '09:30'], ['2026-11-30', '09:00'], ['2026-12-02', '04:00'], ['2026-12-09', '09:00'], ['2027-06-07', '09:00']]) {
    assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'x@example.com', day, time })).status, 409, `${day} ${time}`);
  }
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'x@example.com', day: '2026-12-07', time: '10:00', resource: 'Room' })).status, 400);
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'x@example.com', day: 'tomorrow', time: '10:00' })).status, 400);
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'nope', day: '2026-12-07', time: '10:00' })).status, 400);
  assert.equal((await pub('POST', '/b/nothing', { ...person, day: '2026-12-07', time: '10:00' })).status, 404);
  // A honeypot keeps nothing.
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'bot@example.com', day: '2026-12-07', time: '10:00', _hp: 'x' })).status, 200);
  assert.equal((await admin('GET', '/admin/bookings')).items.length, 1);

  // One person may hold only five upcoming bookings.
  for (const [day, time] of [['2026-12-07', '10:00'], ['2026-12-07', '11:00'], ['2026-12-07', '13:00'], ['2026-12-07', '14:00']]) assert.equal((await pub('POST', '/b/clinic', { ...person, day, time })).status, 201);
  assert.equal((await pub('POST', '/b/clinic', { ...person, day: '2026-12-11', time: '10:00' })).error, 'unavailable');

  // Cancelling frees the slot; a wrong or used token is a 404.
  assert.equal((await pub('POST', '/b/clinic/cancel', { token: 'short' })).status, 404);
  assert.equal((await pub('POST', '/b/clinic/cancel', { token: made.token })).ok, true);
  assert.equal((await pub('POST', '/b/clinic/cancel', { token: made.token })).status, 404);
  assert.equal((await pub('POST', '/b/clinic', { ...person, email: 'bo@example.com', day: '2026-12-07', time: '09:00' })).status, 201);

  const listed = await admin('GET', '/admin/bookings?id=clinic&from=2026-12-07&limit=3');
  assert.equal(listed.items.length, 3);
  assert.equal((await admin('GET', '/admin/bookings?from=nonsense')).items.length, 6);
  const first = listed.items[0];
  assert.equal((await admin('POST', `/admin/bookings/${first.id}/cancel`)).ok, true);
  assert.equal((await admin('POST', '/admin/bookings/9999/cancel')).status, 404);
  const csv = await (await call('GET', '/admin/export/bookings?id=clinic', { key: KEY, origin: null })).text();
  assert.match(csv, /^id,page,day,time,room,name,email,phone,note,status,booked\r\n/);
  assert.match(csv, /Ann Lee,ann@example\.com/);
  assert.ok(env);
});

test('rooms are booked one at a time and show what is left', async () => {
  const { admin, pub } = await setup();
  await admin('POST', '/admin/cfg/booking/rooms', { ...BOOKING, resources: ['Room A', 'Room B'], capacity: 1, lead: 0 });
  const slot = (await pub('GET', '/b/rooms?from=2026-12-07&days=1')).days[0].slots[0];
  assert.deepEqual(slot.rooms, [{ name: 'Room A', left: 1 }, { name: 'Room B', left: 1 }]);
  assert.equal(slot.left, 2);
  assert.equal((await pub('POST', '/b/rooms', { ...person, day: '2026-12-07', time: '09:00', resource: 'Room A' })).status, 201);
  assert.equal((await pub('POST', '/b/rooms', { ...person, email: 'b@example.com', day: '2026-12-07', time: '09:00', resource: 'Room A' })).status, 409);
  assert.equal((await pub('POST', '/b/rooms', { ...person, email: 'b@example.com', day: '2026-12-07', time: '09:00', resource: 'Room B' })).status, 201);
  assert.equal((await pub('POST', '/b/rooms', { ...person, email: 'b@example.com', day: '2026-12-07', time: '09:00' })).status, 400, 'a room must be named');
  assert.equal((await pub('GET', '/b/rooms?from=2026-12-07&days=1')).days[0].slots[0].left, 0);
});

test('RSVPs: guests, meals, plus-ones, capacity and deadline', async () => {
  const { admin, pub, call, sent } = await setup({ WEBHOOK_URL: 'https://hook.example/x' });
  await admin('POST', '/admin/cfg/rsvp/wedding', { title: 'Wedding', capacity: 4, maxGuests: 3, meals: ['Beef', 'Fish'], deadline: '2026-12-20' });
  const info = await pub('GET', '/rsvp/wedding');
  assert.deepEqual([info.attending, info.full, info.meals], [0, false, ['Beef', 'Fish']]);
  const rsvp = { name: 'Ann Lee', email: 'ann@example.com', attending: 'yes', meal: 'Fish', party: [{ name: 'Bo Lee', meal: 'Beef' }], note: 'Thanks' };
  assert.equal((await pub('POST', '/rsvp/wedding', rsvp)).status, 201);
  assert.equal(sent[0].body.guests, 2);
  assert.equal((await pub('GET', '/rsvp/wedding')).attending, 2);
  // Answering again changes the answer instead of adding another.
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, party: [] })).status, 201);
  assert.equal((await pub('GET', '/rsvp/wedding')).attending, 1);
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, party: [{ name: 'Bo' }, { name: 'Cy' }] })).status, 201);
  // Three guests are in; a party of two more would pass the capacity of four.
  assert.equal((await pub('POST', '/rsvp/wedding', { name: 'Di', email: 'di@example.com', attending: 'yes', party: [{ name: 'Ed' }] })).error, 'full');
  assert.equal((await pub('POST', '/rsvp/wedding', { name: 'Di', email: 'di@example.com', attending: 'yes' })).status, 201);
  assert.equal((await pub('GET', '/rsvp/wedding')).full, true);
  assert.equal((await pub('POST', '/rsvp/wedding', { name: 'Fay', email: 'fay@example.com', attending: 'no' })).status, 201, 'a no always fits');
  assert.equal((await pub('POST', '/rsvp/wedding', { name: 'Gus', email: 'gus@example.com', attending: 'maybe' })).status, 201);
  // Too many people, an unknown meal, a bad answer.
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, email: 'z@example.com', party: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] })).status, 400);
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, email: 'z@example.com', meal: 'Soup', party: [] })).status, 400);
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, email: 'z@example.com', attending: 'sure' })).status, 400);
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, party: 'x' })).status, 400);
  assert.equal((await pub('POST', '/rsvp/wedding', { ...rsvp, _hp: 'bot' })).status, 200);
  assert.equal((await pub('POST', '/rsvp/nothing', rsvp)).status, 404);

  const listed = await admin('GET', '/admin/rsvps?id=wedding');
  assert.equal(listed.items.length, 4);
  assert.equal(listed.attending, 4);
  assert.deepEqual(listed.items.find((r) => r.name === 'Ann Lee').party.map((p) => p.name), ['Ann Lee', 'Bo', 'Cy']);
  const csv = await (await call('GET', '/admin/export/rsvps?id=wedding', { key: KEY, origin: null })).text();
  assert.match(csv, /Ann Lee \(Fish\); Bo; Cy/);
  assert.equal((await admin('DELETE', `/admin/rsvps/${listed.items[0].id}`)).ok, true);
  assert.equal((await admin('DELETE', '/admin/rsvps/9999')).status, 404);

  // After the deadline the answers are closed.
  const late = await setup();
  await late.admin('POST', '/admin/cfg/rsvp/party', { deadline: '2026-12-01' });
  assert.equal((await late.pub('POST', '/rsvp/party', { ...rsvp, party: [] })).error, 'closed');
  await late.admin('POST', '/admin/cfg/rsvp/open', {});
  assert.equal((await late.pub('POST', '/rsvp/open', { name: 'Ann', email: 'a@example.com', attending: 'yes', party: [{ name: 'x' }] })).status, 400, 'no plus-ones unless allowed');
  assert.equal((await late.pub('POST', '/rsvp/open', { name: 'Ann', email: 'a@example.com', attending: 'yes', meal: 'Beef' })).status, 400, 'no meals were offered');
});

test('tickets: limits, free and paid, check-in, spreadsheets', async () => {
  const { admin, pub, call, sent } = await setup({ WEBHOOK_URL: 'https://hook.example/x' });
  await admin('POST', '/admin/cfg/tickets/gala', { title: 'Gala', types: [
    { key: 'ga', name: 'General', price: '$20', limit: 3, perOrder: 2, payUrl: 'https://pay.example/ga' },
    { key: 'kid', name: 'Child', free: true },
  ] });
  const types = (await pub('GET', '/tix/gala')).types;
  assert.deepEqual(types.map((t) => t.left), [3, null]);
  const order = { type: 'ga', quantity: 2, name: 'Ann Lee', email: 'ann@example.com' };
  const first = await pub('POST', '/tix/gala', order);
  assert.equal(first.status, 201);
  assert.equal(first.status, 201);
  assert.equal(first.payUrl, 'https://pay.example/ga');
  assert.equal(first.code.length, 8);
  assert.equal(sent[0].body.ticket, 'General');
  assert.equal((await pub('GET', '/tix/gala')).types[0].left, 1);
  // Only one left: two tickets are refused, one is fine, then it is sold out.
  assert.equal((await pub('POST', '/tix/gala', order)).error, 'sold_out');
  assert.equal((await pub('POST', '/tix/gala', { ...order, quantity: 1 })).status, 201);
  assert.equal((await pub('POST', '/tix/gala', { ...order, quantity: 1 })).error, 'sold_out');
  assert.equal((await pub('GET', '/tix/gala')).types[0].left, 0);
  // Over the per-order limit, an unknown type, a bad count.
  assert.equal((await pub('POST', '/tix/gala', { ...order, quantity: 3 })).status, 400);
  assert.equal((await pub('POST', '/tix/gala', { ...order, type: 'vip' })).status, 400);
  assert.equal((await pub('POST', '/tix/gala', { ...order, quantity: 0 })).status, 400);
  const kid = await pub('POST', '/tix/gala', { ...order, type: 'kid', quantity: 1 });
  assert.equal(kid.status, 201);
  assert.equal(kid.payUrl, '');
  assert.equal((await pub('POST', '/tix/gala', { ...order, _hp: 'x' })).status, 200);

  // The visitor sees their own ticket by its secret.
  const seen = await pub('GET', `/tix/gala/${first.token}`);
  assert.deepEqual([seen.ticket, seen.quantity, seen.code, seen.state], ['General', 2, first.code, 'unpaid']);
  assert.equal((await pub('GET', `/tix/gala/${'a'.repeat(43)}`)).status, 404);
  assert.equal((await pub('GET', '/tix/gala/short')).status, 404);
  assert.equal((await pub('GET', `/tix/gala/${kid.token}`)).payUrl, '');

  // The owner marks it paid, checks people in at the door by code, and cancels one.
  const all = (await admin('GET', '/admin/orders?id=gala')).items;
  assert.equal(all.length, 3);
  const id = all.find((o) => o.code === first.code).id;
  assert.equal((await admin('POST', `/admin/orders/${id}/paid`)).ok, true);
  assert.equal((await pub('GET', `/tix/gala/${first.token}`)).payUrl, '');
  assert.equal((await admin('POST', `/admin/orders/${id}/unpaid`)).ok, true);
  assert.equal((await admin('POST', `/admin/orders/${id}/paid`)).ok, true);
  const door = await admin('POST', '/admin/checkin', { code: first.code.toLowerCase(), id: 'gala', people: 1 });
  assert.deepEqual([door.checkedIn, door.quantity, door.name, door.already], [1, 2, 'Ann Lee', 0]);
  // A code typed with a space or a dash still finds the order.
  assert.equal((await admin('POST', '/admin/checkin', { code: `${first.code.slice(0, 4)}-${first.code.slice(4)}` })).checkedIn, 2);
  assert.equal((await admin('POST', '/admin/checkin', { code: first.code })).already, 2);
  assert.equal((await admin('POST', '/admin/checkin', { code: first.code, people: 9 })).status, 400);
  assert.equal((await admin('POST', '/admin/checkin', { code: first.code, id: 'other' })).status, 404);
  assert.equal((await admin('POST', '/admin/checkin', { code: 'ZZZZZZZZ' })).status, 404);
  assert.equal((await admin('POST', `/admin/orders/${id}/checkin`, { people: 0 })).checkedIn, 0);
  assert.equal((await admin('POST', `/admin/orders/${id}/checkin`, {})).checkedIn, 2);
  assert.equal((await admin('POST', '/admin/orders/9999/checkin', {})).status, 404);
  assert.equal((await admin('POST', '/admin/orders/9999/paid')).status, 404);
  assert.equal((await admin('POST', `/admin/orders/${id}/cancel`)).ok, true);
  assert.equal((await admin('POST', `/admin/orders/${id}/checkin`, {})).status, 400, 'a cancelled order cannot get in');
  assert.equal((await pub('GET', '/tix/gala')).types[0].left, 2, 'cancelling gives the tickets back');
  assert.equal((await admin('GET', '/admin/orders?id=gala')).items.find((o) => o.id === id).checked_in, 0);
  const csv = await (await call('GET', '/admin/export/orders', { key: KEY, origin: null })).text();
  assert.match(csv, /^page,code,name,email,ticket,people,status,checked in,ordered\r\n/);
  assert.match(csv, /cancelled,0/);
});

test('gift registry: reserve, purchase, release, nothing bought twice', async () => {
  const { admin, pub, call, sent } = await setup({ WEBHOOK_URL: 'https://hook.example/x' });
  await admin('POST', '/admin/cfg/registry/gifts', { title: 'Our list', items: [
    { key: 'pan', name: 'Pan', url: 'https://shop.example/pan', price: '$40', wanted: 1 },
    { key: 'towels', name: 'Towels', wanted: 3 },
  ] });
  const list = await pub('GET', '/gift/gifts');
  assert.deepEqual(list.items.map((i) => [i.key, i.left]), [['pan', 1], ['towels', 3]]);
  const guest = { name: 'Ann Lee', email: 'ann@example.com', kind: 'reserved', note: 'Surprise' };
  const taken = await pub('POST', '/gift/gifts/item/pan', guest);
  assert.equal(taken.status, 201);
  assert.equal(sent[0].body.item, 'Pan');
  // Nobody else can take the one pan; nothing says who has it.
  assert.equal((await pub('POST', '/gift/gifts/item/pan', { ...guest, email: 'bo@example.com' })).error, 'taken');
  const after = await pub('GET', '/gift/gifts');
  assert.deepEqual([after.items[0].reserved, after.items[0].left], [1, 0]);
  assert.equal(JSON.stringify(after).includes('Ann'), false);
  // Towels: three wanted, two then two more is too many.
  assert.equal((await pub('POST', '/gift/gifts/item/towels', { ...guest, kind: 'purchased', quantity: 2 })).status, 201);
  assert.equal((await pub('POST', '/gift/gifts/item/towels', { ...guest, quantity: 2 })).error, 'taken');
  assert.equal((await pub('POST', '/gift/gifts/item/towels', { ...guest, quantity: 1 })).status, 201);
  const towels = (await pub('GET', '/gift/gifts')).items[1];
  assert.deepEqual([towels.reserved, towels.purchased, towels.left], [1, 2, 0]);
  // Bad kinds, unknown gifts, honeypot.
  assert.equal((await pub('POST', '/gift/gifts/item/pan', { ...guest, kind: 'stolen' })).status, 400);
  assert.equal((await pub('POST', '/gift/gifts/item/rug', guest)).status, 404);
  assert.equal((await pub('POST', '/gift/gifts/item/pan', { ...guest, _hp: 'x' })).status, 200);
  // Reserved becomes purchased with the secret; releasing gives the gift back.
  assert.equal((await pub('POST', '/gift/gifts/change', { token: taken.token, kind: 'purchased' })).ok, true);
  assert.equal((await pub('GET', '/gift/gifts')).items[0].purchased, 1);
  assert.equal((await pub('POST', '/gift/gifts/change', { token: taken.token, kind: 'nonsense' })).status, 400);
  assert.equal((await pub('POST', '/gift/gifts/change', { token: 'x' })).status, 404);
  assert.equal((await pub('POST', '/gift/gifts/change', { token: 'a'.repeat(43), kind: 'released' })).status, 404);
  assert.equal((await pub('POST', '/gift/gifts/change', { token: taken.token, kind: 'released' })).ok, true);
  assert.equal((await pub('GET', '/gift/gifts')).items[0].left, 1);

  const claims = (await admin('GET', '/admin/claims?id=gifts')).items;
  assert.equal(claims.length, 2);
  assert.equal(claims[0].name, 'Ann Lee');
  const csv = await (await call('GET', '/admin/export/registry?id=gifts', { key: KEY, origin: null })).text();
  assert.match(csv, /^page,gift,how many,status,name,email,note,chosen\r\n/);
  assert.equal((await admin('DELETE', `/admin/claims/${claims[0].id}`)).ok, true);
  assert.equal((await admin('DELETE', '/admin/claims/9999')).status, 404);
});

test('limits, origins and size apply to the new endpoints', async () => {
  const { admin, pub, call } = await setup();
  await admin('POST', '/admin/cfg/booking/clinic', { ...BOOKING, lead: 0 });
  assert.equal((await call('GET', '/b/clinic', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('GET', '/b/clinic', { origin: null })).status, 403);
  assert.equal((await call('POST', '/b/clinic', { raw: 'x'.repeat(MAX.book + 1) })).status, 413);
  assert.equal((await call('POST', '/b/clinic', { raw: '[1]' })).status, 400);
  for (let i = 0; i < LIMITS.book; i++) assert.equal((await call('POST', '/b/clinic', { same: true, body: { ...person, email: `p${i}@example.com`, day: '2026-12-07', time: '09:00' } })).status, i ? 409 : 201);
  const limited = await call('POST', '/b/clinic', { same: true, body: { ...person, day: '2026-12-07', time: '10:00' } });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  for (let i = 0; i < LIMITS.read; i++) await call('GET', '/b/clinic', { same: true });
  assert.equal((await call('GET', '/b/clinic', { same: true })).status, 429);
  assert.ok(NOW > 0 && HOUR > 0 && pub);
});
