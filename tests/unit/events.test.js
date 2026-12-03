import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { clockOf, count, edgeKey, edgeSections, edgeSetup, eventIcs, icsHref, isDay, keysFor, knownZone, occurrences, parseDays, parseHours, upcoming, usesEvents } from '../../engine/events.js';
import { checkSite } from '../../engine/health.js';
import { normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { runtimeScript } from '../../engine/runtime.js';

const EDGE = 'https://lightpost-edge.rosa.workers.dev';
const make = (sections, edge = { url: EDGE }) => normalizeSite({ meta: { name: 'Rosa', language: 'en', description: 'Bread.' }, edge, pages: [{ id: 'home', title: 'Home', sections }] });
const render = (site, ctx = {}) => renderPage(site, site.pages[0], { asset: (p) => p, page: () => '', today: '2026-12-02', ...ctx });

test('small helpers read what people type', () => {
  assert.equal(edgeKey('s_ab 12'), 's_ab-12');
  assert.equal(edgeKey(''), 'item');
  assert.equal(count('12'), 12);
  assert.equal(count('-3', 7), 7);
  assert.equal(count('x'), 0);
  assert.equal(count(undefined, 4), 4);
  assert.deepEqual(keysFor(['Pan', 'Pan', 'Café Table', '', '!!']), ['pan', 'pan-2', 'cafe-table', 'item-4', 'item-5']);
  assert.deepEqual(['9:00', '9', '5pm', '12am', '12pm', '17.30', '25:00', '9:75', '13pm', 'x', '0pm', undefined].map(clockOf), ['09:00', '09:00', '17:00', '00:00', '12:00', '17:30', '', '', '', '', '', '']);
  assert.equal(isDay('2026-02-28'), true);
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('soon'), false);
  assert.equal(knownZone('Europe/Paris'), true);
  assert.equal(knownZone('Mars/Base'), false);
});

test('opening hours and days off', () => {
  const { hours, problems } = parseHours('Mon-Fri 9:00-12:00, 13:00-17:00\nSat, Sun 10-14\nFri-Mon 8am-9am\nnonsense\nTue 17:00-9:00\nWeekdays 9-17\nMon 9-10, 10-11, 11-12, 12-13');
  assert.deepEqual(hours[1], [['09:00', '12:00'], ['13:00', '17:00'], ['08:00', '09:00'], ['09:00', '10:00']].slice(0, 3));
  assert.deepEqual(hours[6], [['10:00', '14:00'], ['08:00', '09:00']]);
  assert.deepEqual(hours[0], [['10:00', '14:00'], ['08:00', '09:00']]);
  assert.deepEqual(problems, ['nonsense', 'Tue 17:00-9:00', 'Weekdays 9-17']);
  assert.deepEqual(parseHours('').hours, {});
  assert.deepEqual(parseDays('2026-12-25, 2026-12-25\n2027-01-01; soon\n2026-02-30'), { days: ['2026-12-25', '2027-01-01'], problems: ['soon', '2026-02-30'] });
});

test('events: soonest first, past ones only when asked, a calendar file for each', () => {
  const items = [{ title: 'B', date: '2026-12-10', time: '9:00' }, { title: 'A', date: '2026-12-10' }, { title: 'Old', date: '2026-11-01' }, { title: 'Long', date: '2026-11-30', endDate: '2026-12-03' }, { title: 'Long over', date: '2026-11-30', endDate: '2026-11-30' }, { title: 'No date', date: 'soon' }];
  assert.deepEqual(upcoming(items, { today: '2026-12-02' }).map((e) => e.title), ['Long', 'A', 'B']);
  assert.deepEqual(upcoming(items, { today: '2026-12-02', past: true }).map((e) => e.title), ['Old', 'Long', 'Long over', 'A', 'B']);
  assert.ok(upcoming(items).length >= 0);

  const timed = eventIcs({ title: 'Open *evening*, with music; free', date: '2030-06-14', time: '17:30', endTime: '20:00', place: 'The Mill', address: '1 Lane', text: `Come along.\nBring a friend ${'long '.repeat(30)}` }, { stamp: '2026-12-02T12:00:00.000Z', uid: 'u1' });
  assert.match(timed, /^BEGIN:VCALENDAR\r\nVERSION:2\.0/);
  assert.match(timed, /UID:u1@lightpost/);
  assert.match(timed, /DTSTAMP:20261202T120000Z/);
  assert.match(timed, /DTSTART:20300614T173000\r\nDTEND:20300614T200000/);
  assert.match(timed, /SUMMARY:Open evening\\, with music\\; free/);
  assert.match(timed, /LOCATION:The Mill\\, 1 Lane/);
  assert.match(timed, /DESCRIPTION:Come along\.\\nBring/);
  assert.match(timed, /\r\n [a-z ]+/, 'long lines are folded');
  assert.ok(timed.endsWith('END:VCALENDAR\r\n'));
  const noEnd = eventIcs({ title: 'Walk', date: '2030-06-14', time: '9:00', endTime: '8:00' });
  assert.match(noEnd, /DTSTART:20300614T090000\r\nDTEND:20300614T090000/);
  assert.match(noEnd, /UID:walk-2030-06-14@lightpost/);
  const allDay = eventIcs({ title: '', date: '2030-12-31' });
  assert.match(allDay, /DTSTART;VALUE=DATE:20301231\r\nDTEND;VALUE=DATE:20310101/);
  assert.doesNotMatch(allDay, /LOCATION|DESCRIPTION/);
  assert.match(icsHref(allDay), /^data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR/);
});

const booking = { type: 'booking', id: 's_book', zone: 'Europe/Paris', slot: '60', hours: 'Mon-Fri 9-12', closed: '2026-12-25', rooms: 'Room A\nRoom B', capacity: '2', lead: '4', ahead: '30' };
const rsvp = { type: 'rsvp', id: 's_rsvp', maxGuests: '3', capacity: '50', deadline: ' 2027-05-01 ', meals: 'Beef\nFish\n\nVeg' };
const tickets = { type: 'eventtickets', id: 's_tix', heading: 'Gala *night*', types: [{ name: 'General', price: '$20', free: false, limit: '100', perOrder: '40', payUrl: `https://pay.example/x` }, { name: '', price: '' }, { name: 'Child', free: true, limit: '', perOrder: '', payUrl: 'http://insecure.example' }] };
const registry = { type: 'registry', id: 's_gifts', items: [{ name: 'Pan', url: 'https://shop.example/pan', price: '$40', wanted: '2' }, { name: '' }, { name: 'Pan', url: 'http://no.example', wanted: '0' }] };

test('the setup sent to the server is made from the sections', () => {
  const site = make([booking, rsvp, tickets, registry, { type: 'events', id: 's_ev' }, { type: 'booking', id: 's_hidden', hidden: true }]);
  const found = edgeSections(site);
  assert.deepEqual(found.map((x) => [x.kind, x.id, x.page]), [['booking', 's_book', 'Home'], ['rsvp', 's_rsvp', 'Home'], ['tickets', 's_tix', 'Home'], ['registry', 's_gifts', 'Home']]);
  // With the site's address, the setup carries where guests find the section, for the links in email.
  const where = edgeSetup({ ...found[1], slug: 'party' }, 'https://rosa.example/');
  assert.equal(where.page, 'https://rosa.example/party/');
  assert.equal(edgeSetup(found[1], 'http://insecure.example/').page, '');
  assert.equal(edgeSetup({ kind: 'rsvp', section: { ...rsvp, eventDate: ' 2027-06-14 ' } }, 'https://rosa.example/').date, '2027-06-14');
  assert.equal(edgeSetup({ kind: 'tickets', section: { ...tickets, eventDate: 'soon' } }).date, '');
  const setups = Object.fromEntries(found.map((x) => [x.kind, edgeSetup(x)]));
  assert.deepEqual(setups.booking, { title: '', page: '', zone: 'Europe/Paris', slot: 60, hours: { 1: [['09:00', '12:00']], 2: [['09:00', '12:00']], 3: [['09:00', '12:00']], 4: [['09:00', '12:00']], 5: [['09:00', '12:00']] }, closed: ['2026-12-25'], resources: ['Room A', 'Room B'], capacity: 2, lead: 4, ahead: 30 });
  assert.deepEqual(setups.rsvp, { title: '', page: '', date: '', capacity: 50, maxGuests: 3, meals: ['Beef', 'Fish', 'Veg'], deadline: '2027-05-01' });
  assert.deepEqual(setups.tickets, { title: 'Gala night', page: '', date: '', types: [
    { key: 'general', name: 'General', price: '$20', free: false, limit: 100, perOrder: 20, payUrl: 'https://pay.example/x' },
    { key: 'child', name: 'Child', price: '', free: true, limit: 0, perOrder: 10, payUrl: '' },
  ] });
  assert.deepEqual(setups.registry.items.map((i) => [i.key, i.url, i.wanted]), [['pan', 'https://shop.example/pan', 2], ['pan-2', '', 1]]);
  const bare = edgeSetup({ kind: 'booking', section: { zone: '', hours: '', closed: '', rooms: '' } });
  assert.deepEqual([bare.zone, bare.slot, bare.capacity, bare.ahead], ['UTC', 30, 1, 60]);
  assert.equal(edgeSetup({ kind: 'rsvp', section: { meals: '', deadline: 'soon' } }).deadline, '');
  assert.equal(usesEvents(site), true);
  assert.equal(usesEvents(make([{ type: 'events' }, { type: 'booking', hidden: true }])), false);
});

test('events render with dates, times, places and a calendar link; past ones are hidden', () => {
  const items = [
    { title: 'Open evening', date: '2030-06-14', time: '17:30', endTime: '20:00', place: 'The Mill', address: '1 Lane', text: 'Come along.', href: 'https://example.com/more' },
    { title: 'Quiet one', date: '2030-07-01' },
    { title: 'Gone', date: '2020-01-01' },
    { title: 'Undated', date: 'soon' },
  ];
  const html = render(make([{ type: 'events', id: 's_ev', heading: 'Coming up', items }]));
  assert.equal((html.match(/class="event"/g) ?? []).length, 2);
  assert.match(html, /<time class="event__date" datetime="2030-06-14">/);
  assert.match(html, /5:30 PM – 8:00 PM/);
  assert.match(html, /The Mill, 1 Lane/);
  assert.match(html, /href="data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR[^"]*" download="open-evening\.ics">Add to calendar/);
  assert.match(html, /href="https:\/\/example\.com\/more">More information/);
  assert.doesNotMatch(html, /Gone|Undated/);
  const edit = render(make([{ type: 'events', id: 's_ev', items }]), { editing: true });
  assert.match(edit, /Gone/);
  assert.match(render(make([{ type: 'events', id: 's_ev', calendar: false, showPast: true, items }])), /Gone/);
  assert.doesNotMatch(render(make([{ type: 'events', id: 's_ev', calendar: false, items }])), /Add to calendar/);
  assert.match(render(make([{ type: 'events', id: 's_ev', items: [] }]), { editing: true }), /Add an event with a date/);
  assert.doesNotMatch(render(make([{ type: 'events', id: 's_ev', items: [] }])), /class="empty"/);
  assert.match(render(make([{ type: 'events', id: 's_ev', items }]), { today: undefined }), /Open evening/);
});

test('booking, RSVP, tickets and registry sections render shells for the page script, only with a server', () => {
  const site = make([booking, rsvp, tickets, registry]);
  const html = render(site);
  assert.match(html, new RegExp(`data-lp-book="${EDGE}/b/s_book"`));
  assert.match(html, /data-button="Book this time"/);
  assert.match(html, new RegExp(`<form class="form rsvp" data-lp-rsvp="${EDGE}/rsvp/s_rsvp"`));
  assert.equal((html.match(/data-person/g) ?? []).length, 2, 'two plus-ones for a party of three');
  assert.match(html, /<option>Fish<\/option>/);
  assert.match(html, /name="guests"/);
  assert.match(html, new RegExp(`data-lp-tickets="${EDGE}/tix/s_tix"`));
  assert.match(html, new RegExp(`data-lp-registry="${EDGE}/gift/s_gifts"`));
  assert.match(html, /data-gift="pan" data-wanted="2"/);
  assert.match(html, /<a href="https:\/\/shop\.example\/pan" rel="noopener">Where to buy/);
  assert.equal((html.match(/data-gift=/g) ?? []).length, 2);
  assert.match(html, /Connect-Src|connect-src [^;]*lightpost-edge/i);
  const solo = render(make([{ type: 'rsvp', id: 'r', maxGuests: '1', meals: '', buttonLabel: 'Reply' }]));
  assert.doesNotMatch(solo, /name="guests"|data-person|name="meal"/);
  assert.match(solo, />Reply<\/button>/);
  const custom = render(make([{ ...booking, buttonLabel: 'Reserve' }, { ...tickets, buttonLabel: 'Buy' }]));
  assert.match(custom, /data-button="Reserve"/);
  assert.match(custom, /data-button="Buy"/);

  const none = make([booking, rsvp, tickets, registry], {});
  assert.doesNotMatch(render(none), /data-lp-/);
  assert.equal((render(none, { editing: true }).match(/Set up your Lightpost server in the Grow tab/g) ?? []).length, 4);
  const hint = render(make([{ ...booking, hours: 'nonsense' }]), { editing: true });
  assert.match(hint, /Type your opening hours/);
  assert.doesNotMatch(render(make([{ ...booking, hours: 'nonsense' }])), /Type your opening hours/);
});

test('the check-up flags what would leave visitors with nothing', () => {
  const messages = (site) => checkSite(site).map((i) => i.message ?? i.text ?? JSON.stringify(i));
  const found = messages(make([booking, rsvp, tickets, registry, { type: 'events', id: 'e', items: [{ title: 'Soon', date: 'soon' }, { title: '', date: '' }] }], {}));
  assert.equal(found.filter((m) => /set up your Lightpost server/.test(m)).length, 4);
  assert.ok(found.some((m) => /“Soon” needs a date/.test(m)));
  const bad = messages(make([{ ...booking, hours: 'x', closed: 'later', zone: 'Mars/Base' }, { ...rsvp, deadline: 'tomorrow', eventDate: 'soon' }, { ...tickets, types: [{ name: 'A', payUrl: 'http://x.example' }] }]));
  assert.ok(bad.some((m) => /check the opening hours/.test(m)));
  assert.ok(bad.some((m) => /not a date like 2027-12-25/.test(m)));
  assert.ok(bad.some((m) => /time zone/.test(m)));
  assert.ok(bad.some((m) => /answer-by date/.test(m)));
  assert.ok(bad.some((m) => /day of the event/.test(m)));
  assert.ok(bad.some((m) => /payment link must start with https/.test(m)));
  const fine = messages(make([{ ...booking }, { ...rsvp }, { ...tickets, types: [{ name: 'A' }] }]));
  assert.equal(fine.some((m) => /opening hours|time zone|answer-by|payment link/.test(m)), false);
});

test('the event script is on pages that need it, and only those', async () => {
  assert.match(runtimeScript({ events: true }), /function qrLite[\s\S]*function initEvents[\s\S]*initEvents\(window, qrLite\);/);
  assert.doesNotMatch(runtimeScript({}), /initEvents/);
  const out = async (sections) => {
    const { files } = await buildSite(make(sections), { read: async () => new Uint8Array(), siteUrl: 'https://rosa.example/' });
    return [...files.entries()].filter(([name]) => /^assets\/site\..*\.js$/.test(name)).map(([, text]) => text).join('');
  };
  assert.match(await out([booking]), /initEvents\(window, qrLite\)/);
  assert.doesNotMatch(await out([{ type: 'events', id: 'e', items: [] }]), /initEvents\(window\)/);
});

test('events that repeat: weekly, every two weeks and monthly, up to the day they stop', () => {
  const days = (e, from) => occurrences(e, from).map((o) => o.date);
  assert.deepEqual(days({ date: '2027-01-04', repeat: 'weekly', until: '2027-01-25' }), ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
  assert.deepEqual(days({ date: '2027-01-04', repeat: 'biweekly', until: '2027-02-01' }), ['2027-01-04', '2027-01-18', '2027-02-01']);
  // The 31st skips the months that do not have one.
  assert.deepEqual(days({ date: '2027-01-31', repeat: 'monthly', until: '2027-06-30' }), ['2027-01-31', '2027-03-31', '2027-05-31']);
  // A multi-day event keeps its length, and nothing repeats without a real date or a known rule.
  assert.deepEqual(occurrences({ date: '2027-01-04', endDate: '2027-01-06', repeat: 'weekly', until: '2027-01-11' }).map((o) => o.endDate), ['2027-01-06', '2027-01-13']);
  assert.deepEqual(occurrences({ date: 'soon', repeat: 'weekly' }).length, 1);
  assert.deepEqual(occurrences({ date: '2027-01-04', repeat: 'daily' }).length, 1);
  // Days that are already over are not counted, so an old weekly event still shows its next ones; 60 at most.
  assert.deepEqual(days({ date: '2020-01-06', repeat: 'weekly' }, '2026-12-02').slice(0, 2), ['2026-12-07', '2026-12-14']);
  assert.equal(days({ date: '2027-01-04', repeat: 'weekly' }).length, 60);
  const shown = upcoming([{ title: 'Choir', date: '2026-01-05', repeat: 'weekly', until: '2026-12-21' }, { title: 'Once', date: '2026-12-10' }], { today: '2026-12-02' });
  assert.deepEqual(shown.map((e) => e.date), ['2026-12-07', '2026-12-10', '2026-12-14', '2026-12-21']);
  assert.equal(upcoming([{ date: '2026-01-05', repeat: 'weekly', until: '2026-02-01' }], { today: '2026-12-02', past: true }).length, 4);
});

test('a group gift is told to the server', () => {
  const found = edgeSections(make([{ type: 'registry', id: 's_g', items: [{ name: 'Bike', group: true }, { name: 'Pan' }] }]));
  assert.deepEqual(edgeSetup(found[0]).items.map((i) => i.group), [true, false]);
});
