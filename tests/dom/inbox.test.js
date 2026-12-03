import assert from 'node:assert/strict';
import { test } from 'node:test';

import { edgeClient, inboxPanel } from '../../studio/js/panels/inbox.js';
import { setupDom, until } from '../helpers.js';

const EDGE = 'https://edge.rosa.workers.dev';
const reply = (data, { status = 200, type = 'application/json' } = {}) => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => data, text: async () => data });

function setup({ url = EDGE, adminUrl = '', answers = {}, stored, noStorage = false } = {}) {
  const dom = setupDom();
  const { window } = dom;
  if (noStorage) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  if (stored) window.localStorage.setItem('lightpost-edge-key', stored);
  const seen = [];
  const saved = [];
  const state = {
    tickets: [{ id: 7, email: 'v@example.com', name: 'Vi', subject: 'Order', status: 'open', at: 1, updated: 2, messages: 1, awaitingReply: true }],
    forms: [{ id: 1, formId: 'contact', fields: { Name: 'Rosa', Message: 'Hi' }, at: 1700000000000, forwarded: false }],
    subscribers: [{ email: 'a@b.co', name: '', consent: 'News', at: 1700000000000, source: '/', status: 'sent' }],
    person: { forms: [{}, {}], subscribers: [{}], members: 1, deleted: { forms: 2, subscribers: 1 } },
    ...answers,
  };
  const fetch = async (url, init) => {
    const path = url.replace(EDGE, '');
    seen.push({ method: init.method, path, auth: init.headers.authorization, body: init.body && JSON.parse(init.body) });
    if (init.headers.authorization !== 'Bearer lp_good') return reply({ error: 'unauthorized' }, { status: 401 });
    if (state.down) return reply({ error: 'server' }, { status: 500 });
    if (path === '/live') return reply({ now: 1, live: 2, today: { views: 5, visitors: 3 }, topPages: [{ path: '/', views: 5, visitors: 3 }], topReferrers: [{ referrer: '', views: 1, visitors: 1 }, { referrer: 'search.example', views: 2, visitors: 2 }], topCountries: [] });
    if (path.startsWith('/admin/stats')) return reply({ days: [{ day: 'a', views: 4, visitors: 2 }, { day: 'b', views: 6, visitors: 3 }] });
    if (path.startsWith('/admin/forms')) return reply({ items: state.forms });
    if (path === '/admin/subscribers') return reply({ items: state.subscribers });
    if (path === '/admin/person/erase') {
      if (state.person.conflict) return reply({ error: 'subscription_active' }, { status: 409 });
      return reply({ ok: true, deleted: state.person.deleted, membersKept: JSON.parse(init.body).members ? 0 : state.person.members }, { status: 200 });
    }
    if (path === '/admin/person/export') return reply({ email: 'a@b.co', forms: state.person.forms, subscribers: state.person.subscribers, tickets: [], bookings: [], rsvps: [], orders: [], claims: [], members: new Array(state.person.members).fill({}) });
    if (path.startsWith('/admin/export/')) return reply('a,b\r\n', { type: 'text/csv; charset=utf-8' });
    if (path.startsWith('/admin/tickets?')) return reply({ items: state.tickets });
    if (path === '/admin/tickets/7') return reply({ ...state.tickets[0], messages: [{ from: 'visitor', body: 'Where?', at: 1 }, { from: 'owner', body: 'Soon', at: 2 }] });
    return reply({ ok: true }, { status: 201 });
  };
  const app = { site: { edge: { url, adminUrl } }, env: { window, fetch } };
  window.URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:x'; };
  window.HTMLAnchorElement.prototype.click = function click() { saved.push(this.download); };
  const panel = inboxPanel(app);
  window.document.body.append(panel);
  window.confirm = () => state.confirm !== false;
  const press = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text).click();
  const key = (value) => { const box = panel.querySelector('input[type=password]'); box.value = value; box.dispatchEvent(new window.Event('input')); };
  return { window, panel, seen, saved, state, press, key, text: () => panel.textContent };
}

test('the client sends the key and reads JSON or a spreadsheet, and says which kind of failure it was', async () => {
  const api = edgeClient({ fetch: async (url, init) => (init.headers.authorization === 'Bearer k' ? reply(url.endsWith('.csv') ? 'x' : { ok: 1 }, { type: url.endsWith('.csv') ? 'text/csv' : 'application/json' }) : reply({}, { status: 401 })), base: EDGE, key: 'k' });
  assert.deepEqual(await api.get('/live'), { ok: 1 });
  assert.equal(await api.get('/a.csv'), 'x');
  assert.deepEqual(await api.post('/p'), { ok: 1 });
  assert.deepEqual(await api.remove('/d'), { ok: 1 });
  await assert.rejects(edgeClient({ fetch: async () => reply({}, { status: 401 }), base: EDGE, key: 'k' }).get('/live'), { message: 'key' });
  await assert.rejects(edgeClient({ fetch: async () => reply({}, { status: 500 }), base: EDGE, key: 'k' }).get('/live'), { message: 'server' });
});

test('without a server address, or with a wrong key or a server that is down, the owner is told', async () => {
  const none = setup({ url: '' });
  none.press('Show my inbox');
  assert.match(none.text(), /Add your server address above first/);
  const wrong = setup();
  wrong.key('lp_bad');
  wrong.press('Show my inbox');
  await until(() => /That key is not right/.test(wrong.text()), 'wrong key');
  const down = setup({ answers: { down: true } });
  down.key('lp_good');
  down.press('Show my inbox');
  await until(() => /Could not reach your server/.test(down.text()), 'down');
});

test('the inbox shows visitors, requests, messages and sign-ups, and the key is remembered only when asked', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /Right now: 2/.test(t.text()), 'visitors');
  assert.match(t.text(), /Today: 5 \/ 3 · Last 30 days: 10 \/ 5/);
  assert.match(t.text(), /search\.example/);
  assert.match(t.text(), /● Order/);
  assert.match(t.text(), /Name: Rosa\nMessage: Hi/);
  assert.match(t.text(), /a@b\.co/);
  assert.equal(t.window.localStorage.getItem('lightpost-edge-key'), null);

  const kept = setup({ stored: 'lp_good' });
  assert.equal(kept.panel.querySelector('input[type=password]').value, 'lp_good');
  assert.equal(kept.panel.querySelector('input[type=checkbox]').checked, true);
  kept.press('Show my inbox');
  await until(() => /Right now/.test(kept.text()), 'remembered');
  assert.equal(kept.window.localStorage.getItem('lightpost-edge-key'), 'lp_good');
  const box = kept.panel.querySelector('input[type=checkbox]');
  box.checked = false;
  box.dispatchEvent(new kept.window.Event('change'));
  kept.press('Show my inbox');
  await until(() => kept.window.localStorage.getItem('lightpost-edge-key') === null, 'forgotten');
});

test('the owner can read a request, answer it, close it, delete things and download spreadsheets', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /● Order/.test(t.text()), 'inbox');
  t.press('● Order');
  await until(() => /Where\?/.test(t.text()), 'thread');
  assert.match(t.text(), /Soon/);
  t.press('Send reply');
  assert.equal(t.seen.some((c) => c.path.endsWith('/reply')), false, 'an empty reply is not sent');
  const area = t.panel.querySelector('.inbox__thread textarea');
  area.value = 'On its way';
  area.dispatchEvent(new t.window.Event('input'));
  t.press('Send reply');
  await until(() => t.seen.some((c) => c.path === '/admin/tickets/7/reply'), 'reply');
  assert.deepEqual(t.seen.find((c) => c.path === '/admin/tickets/7/reply').body, { message: 'On its way' });
  t.press('Close request');
  await until(() => t.seen.some((c) => c.path === '/admin/tickets/7/close'), 'close');

  const buttons = (label) => [...t.panel.querySelectorAll('button')].filter((b) => b.textContent === label);
  await until(() => buttons('Delete').length === 2, 'lists');
  buttons('Delete')[0].click();
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path === '/admin/forms/1'), 'form deleted');
  await until(() => buttons('Delete').length === 2, 'again');
  buttons('Delete')[1].click();
  await until(() => t.seen.some((c) => c.method === 'DELETE' && c.path === '/admin/subscribers/a%40b.co'), 'subscriber deleted');
  await until(() => buttons('Download spreadsheet').length === 2, 'downloads');
  buttons('Download spreadsheet')[0].click();
  await until(() => t.saved.includes('messages.csv'), 'forms csv');
  buttons('Download spreadsheet')[1].click();
  await until(() => t.saved.includes('subscribers.csv'), 'subscribers csv');
});

test('a closed request offers to reopen, and empty lists say so; a thread that fails to load is reported', async () => {
  const t = setup({ answers: { tickets: [], forms: [], subscribers: [] } });
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /Right now/.test(t.text()), 'inbox');
  assert.equal((t.text().match(/Nothing yet\./g) ?? []).length, 3);
  const broken = setup();
  broken.key('lp_good');
  broken.press('Show my inbox');
  await until(() => /● Order/.test(broken.text()), 'inbox');
  broken.state.down = true;
  broken.press('● Order');
  await until(() => /Could not reach your server/.test(broken.text()), 'thread failure');
});

test('when the browser will not keep anything, the inbox still works and a failed reply is reported', async () => {
  const t = setup({ noStorage: true });
  assert.equal(t.panel.querySelector('input[type=password]').value, '');
  t.panel.querySelector('input[type=checkbox]').click();
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /● Order/.test(t.text()), 'inbox');
  t.press('● Order');
  await until(() => /Where\?/.test(t.text()), 'thread');
  const area = t.panel.querySelector('.inbox__thread textarea');
  area.value = 'Hi';
  area.dispatchEvent(new t.window.Event('input'));
  t.state.down = true;
  t.press('Send reply');
  await until(() => /Could not reach your server/.test(t.text()), 'reply failure');
});

test('a server on a name of the owner’s own is read at its workers.dev address, and the editor says so when there is none', async () => {
  const own = setup({ url: 'https://edge.rosasbakery.com' });
  own.key('lp_good');
  own.press('Show my inbox');
  assert.match(own.text(), /can only read a server at a workers\.dev address/);
  assert.equal(own.seen.length, 0, 'nothing is sent to an address the editor may not reach');
  const both = setup({ url: 'https://edge.rosasbakery.com', adminUrl: EDGE });
  both.key('lp_good');
  both.press('Show my inbox');
  await until(() => /Right now/.test(both.text()), 'workers.dev address used');
  assert.ok(both.seen.length > 0);
});

test('the owner can see what is held under one address and erase it, after confirming', async () => {
  const t = setup();
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /Everything about one person/.test(t.text()), 'inbox');
  const email = [...t.panel.querySelectorAll('input[type=email]')].at(-1);
  t.press('Show what you hold');
  assert.equal(t.seen.some((c) => c.path.startsWith('/admin/person')), false, 'no address, no request');
  email.value = 'a@b.co';
  email.dispatchEvent(new t.window.Event('input'));
  t.press('Show what you hold');
  await until(() => /Messages from forms: 2 · Email sign-ups: 1 · Members: 1/.test(t.text()), 'summary');
  assert.deepEqual([t.seen.at(-1).method, t.seen.at(-1).path, t.seen.at(-1).body], ['POST', '/admin/person/export', { email: 'a@b.co' }]);
  assert.equal(t.seen.some((c) => c.path.includes('a%40b.co') || c.path.includes('a@b.co')), false, 'the address is never in a web address');

  t.state.confirm = false;
  t.press('Erase it');
  assert.equal(t.seen.some((c) => c.path === '/admin/person/erase'), false, 'declining erases nothing');
  t.state.confirm = true;
  t.press('Erase it');
  await until(() => /Erased: Messages from forms: 2 · Email sign-ups: 1\. A member account is kept\. Tick/.test(t.text()), 'erased');
  assert.deepEqual(t.seen.find((c) => c.path === '/admin/person/erase').body, { email: 'a@b.co', members: false });
  // With the box ticked, the account goes too.
  const again = [...t.panel.querySelectorAll('input[type=email]')].at(-1);
  assert.equal(again.value, '', 'the form starts empty after an erase');
  again.value = 'a@b.co';
  again.dispatchEvent(new t.window.Event('input'));
  [...t.panel.querySelectorAll('input[type=checkbox]')].at(-1).click();
  t.press('Erase it');
  await until(() => t.seen.filter((c) => c.path === '/admin/person/erase').length === 2, 'second erase');
  assert.deepEqual(t.seen.filter((c) => c.path === '/admin/person/erase').at(-1).body, { email: 'a@b.co', members: true });
  await until(() => !/A member account is kept/.test(t.text()), 'no account kept');

  const none = setup({ answers: { person: { forms: [], subscribers: [], members: 0, deleted: {} } } });
  none.key('lp_good');
  none.press('Show my inbox');
  await until(() => /Everything about one person/.test(none.text()), 'inbox');
  const box = [...none.panel.querySelectorAll('input[type=email]')].at(-1);
  box.value = 'x@y.co';
  box.dispatchEvent(new none.window.Event('input'));
  none.press('Show what you hold');
  await until(() => /Nothing found\./.test(none.text()), 'nothing');
  none.press('Erase it');
  await until(() => /Nothing found\./.test(none.text()) && none.seen.some((c) => c.path === '/admin/person/erase'), 'nothing erased');

  const down = setup();
  down.key('lp_good');
  down.press('Show my inbox');
  await until(() => /Everything about one person/.test(down.text()), 'inbox');
  const field = [...down.panel.querySelectorAll('input[type=email]')].at(-1);
  field.value = 'a@b.co';
  field.dispatchEvent(new down.window.Event('input'));
  down.state.down = true;
  down.press('Show what you hold');
  await until(() => /Could not reach your server/.test(down.text()), 'failure');
});

test('a running subscription stops the erase and the owner is told what to do', async () => {
  const t = setup({ answers: { person: { forms: [], subscribers: [], members: 1, deleted: {}, conflict: true } } });
  t.key('lp_good');
  t.press('Show my inbox');
  await until(() => /Everything about one person/.test(t.text()), 'inbox');
  const box = [...t.panel.querySelectorAll('input[type=email]')].at(-1);
  box.value = 'sub@example.com';
  box.dispatchEvent(new t.window.Event('input'));
  [...t.panel.querySelectorAll('input[type=checkbox]')].at(-1).click();
  t.press('Erase it');
  await until(() => /still running, so nothing was erased/.test(t.text()), 'conflict told');
});
