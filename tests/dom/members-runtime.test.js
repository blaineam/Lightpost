import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { enhance, initMembers } from '../../engine/runtime.js';
import { setupDom, tick, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const TOKEN = 'T'.repeat(43);
const ASSET = 'a0123456789ab';

const site = normalizeSite({
  edge: { url: EDGE },
  members: { tiers: [{ id: 'plus', label: 'Plus', url: 'https://buy.example/plus' }] },
  pages: [{
    id: 'home', title: 'Home',
    sections: [
      { type: 'account', id: 'acc', heading: 'Account', profile: 'City', feed: true },
      { type: 'memberlock', id: 'one', scope: 'section', access: 'tier', accessName: 'plus' },
      { type: 'memberlock', id: 'two', scope: 'section', access: 'members' },
    ],
  }],
});
const HTML = renderPage(site, site.pages[0], { asset: (p) => p, page: () => '/account/' });

const member = { email: 'ann@example.com', name: 'Ann', hasPassword: true, profile: { City: 'Leeds' } };

/** The owner's server, as far as these pages can tell. */
function setup({ url = 'https://rosa.example/account/', html = HTML, session, rawSession, server = {}, noStorage = false, back } = {}) {
  const dom = setupDom(html, url);
  const { window } = dom;
  if (noStorage) {
    for (const area of ['localStorage', 'sessionStorage']) Object.defineProperty(window, area, { get() { throw new Error('blocked'); } });
  }
  if (session) window.localStorage.setItem('lightpost-member', JSON.stringify(session));
  if (rawSession) window.localStorage.setItem('lightpost-member', rawSession);
  if (back) window.sessionStorage.setItem('lightpost-return', back);
  const calls = [];
  const state = {
    signedIn: true, down: false, orders: [{ id: 1, title: 'Book', amount: 1250, currency: 'usd', status: 'paid', at: 1700000000000, downloads: [{ id: ASSET, title: 'Book.pdf' }] }, { id: 2, title: 'Old', amount: 500, currency: 'zz!', status: 'refunded', at: 1700000000000, downloads: [] }],
    subs: [{ id: 5, plan: 'plus', status: 'active', renews: 1800000000000, cancelAtEnd: false, manage: true }, { id: 6, plan: 'ended', status: 'cancelled', renews: 1, cancelAtEnd: false, manage: false }, { id: 7, plan: 'late', status: 'past_due', renews: 1, cancelAtEnd: false }, { id: 8, plan: 'leaving', status: 'active', renews: 1800000000000, cancelAtEnd: true }],
    access: [{ kind: 'tier', name: 'plus', label: 'Plus', until: 1800000000000 }, { kind: 'group', name: 'club', label: 'club', until: 0 }],
    me: member, ...server,
  };
  window.fetch = async (url2, init = {}) => {
    const path = url2.replace(EDGE, '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, path, body, headers: init.headers, credentials: init.credentials });
    const reply = (status, data, blob) => ({ ok: status < 400, status, json: async () => { if (data === undefined) throw new Error('not json'); return data; }, blob: async () => blob });
    if (state.reply) {
      const answer = state.reply(path, init.method, body);
      if (answer) return reply(...answer);
    }
    if (state.down) throw new Error('offline');
    const authed = Boolean(init.headers.authorization || init.credentials === 'include');
    if (path === '/m/login') return body.password === 'right pass phrase' ? reply(200, { ok: true, session: 's1.token', csrf: 'csrf1' }) : body.password ? reply(401, { error: 'invalid_login' }) : reply(202, { ok: true });
    if (path === '/m/verify') return body.token === TOKEN || body.code === 'ABCD-EFGH' ? reply(200, { ok: true, session: 's1.token', csrf: 'csrf1', member }) : reply(401, { error: 'invalid_token' });
    if (!authed) return reply(401, { error: 'signin_required' });
    if (path === '/m/me' && init.method === 'GET') return state.signedIn ? reply(200, { member: state.me, access: state.access, csrf: 'c' }) : reply(401, { error: 'signin_required' });
    if (path === '/m/orders') return reply(200, { items: state.orders });
    if (path === '/m/progress' && init.method === 'GET') return reply(200, { items: [] });
    if (path === '/m/subscriptions') return reply(200, { items: state.subs });
    if (path.startsWith('/m/c/')) {
      const id = path.slice(5);
      if (state.content?.[id]) return reply(...state.content[id]);
      return reply(404, { error: 'not_found' });
    }
    if (path.endsWith('/portal')) return reply(200, { ok: true, url: 'https://billing.example/p' });
    if (path === '/m/subscriptions/5/cancel') return reply(200, { ok: true, mode: 'done' });
    if (path === '/m/password' && body.current === 'wrong') return reply(401, { error: 'invalid_login' });
    return reply(200, { ok: true });
  };
  const enhanced = [];
  window.URL.createObjectURL = (blob) => `blob:${blob.label ?? 'x'}`;
  window.URL.revokeObjectURL = () => {};
  const clicked = [];
  window.HTMLAnchorElement.prototype.click = function click() { clicked.push([this.download, this.href]); };
  const opened = [];
  window.open = (...args) => { opened.push(args); };
  window.confirm = () => state.confirm ?? true;
  initMembers(window, (w, scope) => enhanced.push(scope));
  const doc = window.document;
  const q = (selector) => doc.querySelector(selector);
  const submit = (selector) => q(selector).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const set = (selector, value) => { q(selector).value = value; };
  const press = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const click = (selector) => press(q(selector));
  return { window, doc, calls, state, enhanced, clicked, opened, q, submit, set, click, press };
}

const SIGNED_IN = { token: 's1.token', csrf: 'csrf1' };

test('a visitor who is not signed in sees the sign-in form and the gates stay closed, with no request made', async () => {
  const t = setup();
  await tick(10);
  assert.equal(t.q('[data-lp-pane=in]').hidden, false);
  assert.equal(t.q('[data-lp-pane=out]').hidden, true);
  assert.deepEqual(t.calls, []);
  t.click('[data-lp-lock] [data-lp-signin]');
  assert.equal(t.window.sessionStorage.getItem('lightpost-return'), '/account/');
});

test('the emailed link signs them in, leaves the address bar clean and shows their account', async () => {
  const t = setup({ url: `https://rosa.example/account/#lp=${TOKEN}` });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'signed in');
  assert.equal(t.window.location.hash, '');
  assert.deepEqual(t.calls[0], { method: 'POST', path: '/m/verify', body: { token: TOKEN, cookie: false }, headers: { 'content-type': 'application/json' }, credentials: undefined });
  const stored = JSON.parse(t.window.localStorage.getItem('lightpost-member'));
  assert.deepEqual(stored, { edge: EDGE, csrf: 'csrf1', token: 's1.token' });
  assert.equal(t.calls.find((c) => c.path === '/m/me').headers.authorization, 'Bearer s1.token');
  assert.equal(t.q('[data-lp-who]').textContent, 'Signed in as ann@example.com');
  assert.equal(t.q('[data-lp-profile] [name=name]').value, 'Ann');
  assert.equal(t.q('[data-lp-profile] [name="p:City"]').value, 'Leeds');
  assert.deepEqual([...t.doc.querySelectorAll('[data-lp-access] li')].map((li) => li.textContent.replace(/\s·\s.*/, '')), ['Plus', 'club']);
  await until(() => t.doc.querySelectorAll('[data-lp-subs] li').length === 4, 'subs');
  const orders = [...t.doc.querySelectorAll('[data-lp-orders] li')].map((li) => li.textContent);
  assert.match(orders[0], /^Book · \$12\.50 · .* · Paid Download Book\.pdf$/);
  assert.match(orders[1], /^Old · 5 zz! · .* · Refunded$/);
  assert.equal(t.q('[data-lp-current]').hidden, false, 'a member with a password is asked for it to change it');
});

test('a link or code that does not work is said plainly, and trouble reaching the server too', async () => {
  const bad = setup({ url: `https://rosa.example/account/#lp=${'B'.repeat(43)}` });
  await until(() => /did not work/.test(bad.q('[data-lp-pane=in] [data-lp-note]').textContent), 'rejected');
  assert.equal(bad.q('[data-lp-pane=out]').hidden, true);
  assert.match(bad.q('[data-lp-pane=in] [data-lp-note]').textContent, /Enter your email above to get a new one/);
  assert.equal(bad.doc.activeElement, bad.q('[data-lp-login] [name=email]'), 'the visitor is put where they can ask for another');
  const down = setup({ url: `https://rosa.example/account/#lp=${TOKEN}`, server: { down: true } });
  await until(() => /Something went wrong/.test(down.q('[data-lp-pane=in] [data-lp-note]').textContent), 'down');
  const other = setup({ url: `https://rosa.example/account/#lp=${TOKEN}`, server: { reply: (path) => (path === '/m/verify' ? [500, {}] : null) } });
  await until(() => /Something went wrong/.test(other.q('[data-lp-pane=in] [data-lp-note]').textContent), '500');
});

test('asking for a link, then typing the code, signs them in', async () => {
  const t = setup();
  t.set('[data-lp-login] [name=email]', ' ann@example.com ');
  t.set('[data-lp-login] [name=name]', 'Ann');
  t.submit('[data-lp-login]');
  await until(() => !t.q('[data-lp-code]').hidden, 'code form');
  assert.deepEqual(t.calls[0].body, { email: 'ann@example.com', name: 'Ann', next: '/account/', lang: 'en', _hp: '' });
  assert.match(t.q('[data-lp-login] [data-lp-note]').textContent, /Check your email/);
  t.set('[data-lp-code] [name=code]', 'abcd-wrong');
  t.submit('[data-lp-code]');
  await until(() => /did not work/.test(t.q('[data-lp-code] [data-lp-note]').textContent), 'wrong');
  t.set('[data-lp-code] [name=code]', 'ABCD-EFGH');
  t.submit('[data-lp-code]');
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'signed in');
  assert.equal(t.q('[data-lp-who]').ownerDocument.activeElement, t.q('[data-lp-who]'), 'the sign-in form is gone, so focus is on the account');
  assert.deepEqual(t.calls.filter((c) => c.path === '/m/verify').map((c) => c.body), [{ email: 'ann@example.com', code: 'abcd-wrong', cookie: false }, { email: 'ann@example.com', code: 'ABCD-EFGH', cookie: false }]);
  // Too many requests, and a server that is down.
  const busy = setup({ server: { reply: () => [429, { error: 'rate_limited' }] } });
  busy.submit('[data-lp-login]');
  await until(() => /Too many tries/.test(busy.q('[data-lp-login] [data-lp-note]').textContent), '429');
  const off = setup({ server: { down: true } });
  off.submit('[data-lp-login]');
  await until(() => /Something went wrong/.test(off.q('[data-lp-login] [data-lp-note]').textContent), 'offline');
});

test('a password sign-in works, or says the pair is not right, or that the server failed', async () => {
  const t = setup();
  t.set('[data-lp-password-login] [name=email]', 'ann@example.com');
  t.set('[data-lp-password-login] [name=password]', 'nope nope nope');
  t.submit('[data-lp-password-login]');
  await until(() => /not right/.test(t.q('[data-lp-password-login] [data-lp-note]').textContent), 'wrong');
  t.set('[data-lp-password-login] [name=password]', 'right pass phrase');
  t.submit('[data-lp-password-login]');
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  const broken = setup({ server: { down: true } });
  broken.submit('[data-lp-password-login]');
  await until(() => /Something went wrong/.test(broken.q('[data-lp-password-login] [data-lp-note]').textContent), 'down');
});

test('where server and website are one site, a cookie is used and the token proves each change', async () => {
  const near = setup({ url: 'https://example/account/#lp=' + TOKEN, server: { reply: (path) => (path === '/m/verify' ? [200, { ok: true, csrf: 'csrf9', member }] : null) } });
  // The edge is edge.example, which belongs to the site "example".
  await until(() => near.q('[data-lp-pane=out]').hidden === false, 'signed in');
  assert.equal(near.calls[0].body.cookie, true);
  assert.deepEqual(JSON.parse(near.window.localStorage.getItem('lightpost-member')), { edge: EDGE, csrf: 'csrf9', cookie: true });
  const read = near.calls.find((c) => c.path === '/m/me');
  assert.equal(read.credentials, 'include');
  assert.equal(read.headers.authorization, undefined);
  assert.equal(read.headers['x-lp-csrf'], undefined, 'reading needs no token');
  near.submit('[data-lp-profile]');
  await until(() => near.calls.some((c) => c.path === '/m/me' && c.method === 'POST'), 'saved');
  assert.equal(near.calls.find((c) => c.path === '/m/me' && c.method === 'POST').headers['x-lp-csrf'], 'csrf9');
});

test('details, password, email, signing out everywhere and deleting the account', async () => {
  const t = setup({ session: SIGNED_IN });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  t.set('[data-lp-profile] [name=name]', 'Annie');
  t.set('[data-lp-profile] [name="p:City"]', 'York');
  t.submit('[data-lp-profile]');
  await until(() => t.q('[data-lp-profile] [data-lp-note]').textContent === 'Saved.', 'saved');
  assert.deepEqual(t.calls.find((c) => c.path === '/m/me' && c.method === 'POST').body, { name: 'Annie', profile: { City: 'York' } });

  t.set('[data-lp-newpassword] [name=password]', 'a long new phrase');
  t.set('[data-lp-newpassword] [name=current]', 'wrong');
  t.submit('[data-lp-newpassword]');
  await until(() => /not right/.test(t.q('[data-lp-newpassword] [data-lp-note]').textContent), 'wrong current');
  t.set('[data-lp-newpassword] [name=current]', 'old');
  t.submit('[data-lp-newpassword]');
  await until(() => t.q('[data-lp-newpassword] [data-lp-note]').textContent === 'Saved.', 'password saved');
  assert.equal(t.q('[data-lp-newpassword] [name=password]').value, '', 'the form is cleared');
  const down = setup({ session: SIGNED_IN });
  await until(() => down.q('[data-lp-pane=out]').hidden === false, 'in');
  down.state.reply = () => [500, {}];
  down.submit('[data-lp-newpassword]');
  await until(() => /Something went wrong/.test(down.q('[data-lp-newpassword] [data-lp-note]').textContent), 'password failed');
  down.submit('[data-lp-profile]');
  await until(() => /Something went wrong/.test(down.q('[data-lp-profile] [data-lp-note]').textContent), 'profile failed');
  down.submit('[data-lp-newemail]');
  await until(() => /Something went wrong/.test(down.q('[data-lp-newemail] [data-lp-note]').textContent), 'email failed');

  t.set('[data-lp-newemail] [name=email]', 'new@example.com');
  t.submit('[data-lp-newemail]');
  await until(() => /confirmation link/.test(t.q('[data-lp-newemail] [data-lp-note]').textContent), 'email asked');
  assert.deepEqual(t.calls.find((c) => c.path === '/m/email').body, { email: 'new@example.com', next: '/account/', lang: 'en' });

  t.click('[data-lp-logout-all]');
  await until(() => t.q('[data-lp-pane=in]').hidden === false, 'signed out');
  assert.equal(t.calls.at(-1).path, '/m/logout-all');
  assert.equal(t.window.localStorage.getItem('lightpost-member'), null);

  const out = setup({ session: SIGNED_IN });
  await until(() => out.q('[data-lp-pane=out]').hidden === false, 'in');
  out.click('[data-lp-logout]');
  await until(() => out.q('[data-lp-pane=in]').hidden === false, 'out');
  assert.equal(out.calls.at(-1).path, '/m/logout');
});

test('deleting an account asks first, and says what happened', async () => {
  const t = setup({ session: SIGNED_IN, server: { confirm: false } });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  t.click('[data-lp-delete]');
  await tick(10);
  assert.ok(!t.calls.some((c) => c.method === 'DELETE'));
  t.state.confirm = true;
  t.click('[data-lp-delete]');
  await until(() => t.q('[data-lp-pane=in]').hidden === false, 'deleted');
  assert.deepEqual(t.calls.find((c) => c.method === 'DELETE').body, { confirm: true });
  assert.match(t.q('[data-lp-pane=in] [data-lp-note]').textContent, /account was deleted/);
  const bad = setup({ session: SIGNED_IN });
  await until(() => bad.q('[data-lp-pane=out]').hidden === false, 'in');
  bad.state.reply = (path, method) => (method === 'DELETE' ? [500, {}] : null);
  bad.click('[data-lp-delete]');
  await until(() => /Something went wrong/.test(bad.q('[data-lp-note]').textContent), 'delete failed');
  assert.equal(bad.q('[data-lp-pane=out]').hidden, false);
});

test('subscriptions: cancel, resume, update details, and the words for each state', async () => {
  const t = setup({ session: SIGNED_IN });
  await until(() => t.doc.querySelectorAll('[data-lp-subs] li').length === 4, 'subs');
  const rows = [...t.doc.querySelectorAll('[data-lp-subs] li')];
  assert.match(rows[0].textContent, /^plus · Renews on .* Cancel subscription Update payment details$/);
  assert.match(rows[1].textContent, /^ended · Cancelled$/);
  assert.match(rows[2].textContent, /^late · Payment overdue/);
  assert.match(rows[3].textContent, /^leaving · Ends on .*Resume subscription$/);
  const press = (row, label) => t.press([...row.querySelectorAll('button')].find((b) => b.textContent === label));
  press(rows[0], 'Update payment details');
  await until(() => t.opened.length === 1, 'portal');
  assert.deepEqual(t.opened[0], ['https://billing.example/p', '_blank', 'noopener']);
  press(rows[0], 'Cancel subscription');
  await until(() => t.calls.some((c) => c.path === '/m/subscriptions/5/cancel'), 'cancel');
  await until(() => t.calls.filter((c) => c.path === '/m/subscriptions').length === 2, 'reloaded');
  t.state.reply = (path) => (path === '/m/subscriptions/8/resume' ? [500, {}] : null);
  press([...t.doc.querySelectorAll('[data-lp-subs] li')][3], 'Resume subscription');
  await until(() => /Something went wrong/.test(t.q('[data-lp-note]').textContent), 'failed');
  t.state.subs = [];
  t.state.orders = [];
  t.click('[data-lp-logout]');
  const empty = setup({ session: SIGNED_IN, server: { subs: [], orders: [], access: [] } });
  await until(() => empty.q('[data-lp-subs] li'), 'empty subs');
  assert.equal(empty.q('[data-lp-subs] li').textContent, 'No subscriptions.');
  assert.equal(empty.q('[data-lp-orders] li').textContent, 'No orders yet.');
  assert.equal(empty.q('[data-lp-access] li').textContent, 'No memberships yet.');
});

test('a download from the account is fetched with the session and saved', async () => {
  const t = setup({ session: SIGNED_IN, server: { content: { [ASSET]: [200, {}, { label: 'file' }] } } });
  await until(() => t.q('[data-lp-orders] button'), 'orders');
  t.click('[data-lp-orders] button');
  await until(() => t.clicked.length === 1, 'saved');
  assert.deepEqual(t.clicked[0], ['Book.pdf', 'blob:file']);
  assert.equal(t.q('[data-lp-orders] button').disabled, false);
  t.state.content = {};
  t.click('[data-lp-orders] button');
  await tick(30);
  assert.equal(t.clicked.length, 1, 'a file the server refuses is not saved');
});

test('a members-only section opens in place for someone who may see it, with its photos brought in and its files saved on request', async () => {
  const locked = `<section class="section"><div class="wrap" data-lp-lock="s-one" data-lp-edge="${EDGE}" data-lp-page="0"><p data-lp-note></p><p class="gate__actions"></p></div></section>`;
  const html = `<!doctype html><html lang="en"><body><main tabindex="-1">${locked}</main></body></html>`;
  const unlocked = '<section class="section"><h2>Secret</h2><img src="lpk-a111111111111-end" alt=""><img srcset="lpk-a111111111111-end 1x, lpk-a222222222222-end 2x" src="lpk-a999999999999-end"><a href="lpk-a333333333333-end" download="Guide.pdf">Guide</a><a href="lpk-bad-end">no</a></section><section class="section"><h2>More</h2></section>';
  const t = setup({ html, session: SIGNED_IN, server: { content: {
    's-one': [200, { kind: 'section', html: unlocked }], a111111111111: [200, {}, { label: 'one' }], a222222222222: [200, {}, { label: 'two' }], a333333333333: [200, {}, { label: 'pdf' }],
  } } });
  await until(() => t.doc.querySelector('h2')?.textContent === 'Secret', 'opened');
  assert.equal(t.doc.querySelectorAll('section').length, 2);
  assert.equal(t.doc.querySelector('[data-lp-lock]'), null);
  const [one, two] = t.doc.querySelectorAll('img');
  assert.equal(one.getAttribute('src'), 'blob:one');
  assert.equal(two.getAttribute('srcset'), 'blob:one 1x, blob:two 2x');
  assert.equal(two.getAttribute('src'), '', 'a photo the server did not give is left blank');
  assert.equal(t.enhanced.length, 1);
  const link = t.doc.querySelector('a[data-lp-file]');
  assert.equal(link.dataset.lpFile, 'a333333333333');
  assert.equal(link.getAttribute('href'), '#');
  t.press(link);
  await until(() => t.clicked.length === 1, 'download');
  assert.deepEqual(t.clicked[0], ['Guide.pdf', 'blob:pdf']);
  assert.equal(t.doc.querySelectorAll('a[data-lp-file]')[1].dataset.lpFile, '', 'an odd placeholder stays inert');
});

test('a members-only page replaces its gate, and gates explain why they stay shut', async () => {
  const gate = (id, page = 0) => `<section class="section"><div class="wrap" data-lp-lock="${id}" data-lp-edge="${EDGE}" data-lp-buy="https://buy.example/plus" data-lp-page="${page}"><p data-lp-note></p><p class="gate__actions"></p></div></section>`;
  const html = `<!doctype html><html lang="en"><body><main tabindex="-1">${gate('p-home', 1)}${gate('s-up')}${gate('s-401')}${gate('s-500')}</main></body></html>`;
  const t = setup({ html, session: SIGNED_IN, server: { content: {
    'p-home': [200, { kind: 'page', html: '<section><h1>The club</h1></section>' }],
    's-up': [403, { error: 'upgrade_required', need: { mode: 'tier', name: 'plus', label: 'Plus' } }],
    's-401': [401, { error: 'signin_required' }],
    's-500': [500, {}],
  } } });
  await until(() => t.doc.querySelector('h1')?.textContent === 'The club', 'page opened');
  await until(() => t.doc.querySelector('[data-lp-lock="s-up"] [data-lp-note]').textContent !== '', 'upgrade');
  const up = t.doc.querySelector('[data-lp-lock="s-up"]');
  assert.equal(up.querySelector('[data-lp-note]').textContent, 'This is for Plus members.');
  const buy = up.querySelector('.gate__actions a');
  assert.deepEqual([buy.textContent, buy.getAttribute('href')], ['Get access', 'https://buy.example/plus']);
  await until(() => t.window.localStorage.getItem('lightpost-member') === null, 'a refused session is forgotten');
  await until(() => /Something went wrong/.test(t.doc.querySelector('[data-lp-lock="s-500"] [data-lp-note]').textContent), 'trouble');
  // A gate with no payment link offers none, and one whose answer names nobody still reads.
  const bare = setup({ html: `<!doctype html><html lang="en"><body>${gate('s-up').replace('data-lp-buy="https://buy.example/plus"', 'data-lp-buy=""').replace('<p class="gate__actions"></p>', '')}</body></html>`, session: SIGNED_IN, server: { content: { 's-up': [403, {}] } } });
  await until(() => bare.doc.querySelector('[data-lp-note]').textContent === 'This is for  members.', 'bare');
});

test('after signing in they go back to the page that sent them, and a blocked browser store just means signing in each visit', async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const t = setup({ url: `https://rosa.example/account/#lp=${TOKEN}`, back: '/club/' });
    await until(() => t.window.sessionStorage.getItem('lightpost-return') === null, 'return used');
    const same = setup({ url: `https://rosa.example/account/#lp=${TOKEN}`, back: '/account/' });
    await until(() => same.q('[data-lp-pane=out]').hidden === false, 'stayed');
  } finally {
    console.error = quiet;
  }
  const blocked = setup({ url: `https://rosa.example/account/#lp=${TOKEN}`, noStorage: true });
  await until(() => blocked.calls.some((c) => c.path === '/m/verify'), 'verified');
  await tick(20);
  assert.equal(blocked.q('[data-lp-pane=out]').hidden, true, 'nothing remembered, so the account stays closed');
  const garbled = setup({ rawSession: '{not json' });
  await tick(5);
  assert.equal(garbled.q('[data-lp-pane=in]').hidden, false);
  // A session the server no longer knows is dropped and the sign-in form comes back.
  const stale = setup({ session: SIGNED_IN, server: { signedIn: false } });
  await until(() => stale.window.localStorage.getItem('lightpost-member') === null, 'forgotten');
  assert.equal(stale.q('[data-lp-pane=in]').hidden, false);
});

test('a page without an account section or gates does nothing, and a signed-out file click does not fetch', async () => {
  const t = setup({ html: '<!doctype html><html lang="en"><body><main><a href="#" data-lp-file="a1" data-lp-edge="https://edge.example">x</a></main></body></html>' });
  t.click('[data-lp-file]');
  await tick(20);
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].headers.authorization, undefined);
  const plain = setup({ html: '<!doctype html><html lang="en"><body><main>Hello</main></body></html>' });
  plain.press(plain.window.document.body);
  assert.deepEqual(plain.calls, []);
  assert.equal(typeof enhance, 'function');
});

test('a piece that opens later says when, and a post says what to do next without offering the same link twice', async () => {
  const gate = (id, extra = '') => `<section class="section"><div class="wrap paywall" data-lp-lock="${id}" data-lp-edge="${EDGE}" data-lp-buy="https://buy.example/paid" data-lp-page="0"><p data-lp-note></p><p class="gate__actions">${extra}</p></div></section>`;
  const html = `<!doctype html><html lang="en"><body><main>${gate('o-soon')}${gate('o-need', '<a class="btn" href="https://buy.example/paid">Subscribe</a>')}</main></body></html>`;
  const t = setup({ html, session: SIGNED_IN, server: { content: {
    'o-soon': [403, { error: 'not_yet', available: 1800000000000, need: { mode: 'members', name: '', label: '' } }],
    'o-need': [403, { error: 'upgrade_required', need: { mode: 'tier', name: 'paid', label: 'Paid' } }],
  } } });
  await until(() => /^This opens on /.test(t.doc.querySelector('[data-lp-lock="o-soon"] [data-lp-note]').textContent), 'not yet');
  assert.equal(t.doc.querySelectorAll('[data-lp-lock="o-soon"] a').length, 0, 'nothing to buy: they are already in');
  await until(() => t.doc.querySelector('[data-lp-lock="o-need"] [data-lp-note]').textContent === 'This is for Paid members.', 'needs the level');
  assert.equal(t.doc.querySelectorAll('[data-lp-lock="o-need"] a').length, 1);
  assert.equal(t.window.localStorage.getItem('lightpost-member') !== null, true, 'a refusal for level or date does not end the session');
});

test('a private feed is made, shown once and stopped from the account page', async () => {
  const t = setup({ session: SIGNED_IN, server: { reply: (path, method) => (path === '/m/feed' && method === 'POST' ? [200, { ok: true, url: `${EDGE}/m/feed/${'F'.repeat(43)}` }] : null) } });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  assert.equal(t.q('[data-lp-feed-link]').hidden, true);
  t.click('[data-lp-feed-make]');
  await until(() => !t.q('[data-lp-feed-link]').hidden, 'link');
  assert.equal(t.q('[data-lp-feed-link]').value, `${EDGE}/m/feed/${'F'.repeat(43)}`);
  t.click('[data-lp-feed-stop]');
  await until(() => /switched off/.test(t.q('[data-lp-feed-link]').parentElement.textContent), 'stopped');
  assert.equal(t.q('[data-lp-feed-link]').hidden, true);
  assert.equal(t.q('[data-lp-feed-link]').value, '');
  assert.equal(t.calls.at(-1).method, 'DELETE');
  // Trouble is reported where the link would be.
  const bad = setup({ session: SIGNED_IN, server: { reply: (path) => (path === '/m/feed' ? [500, {}] : null) } });
  await until(() => bad.q('[data-lp-pane=out]').hidden === false, 'in');
  bad.click('[data-lp-feed-make]');
  await until(() => /Something went wrong/.test(bad.q('[data-lp-feed-link]').parentElement.textContent), 'make failed');
  bad.click('[data-lp-feed-stop]');
  await until(() => bad.calls.some((c) => c.method === 'DELETE' && c.path === '/m/feed'), 'stop asked');
  await until(() => bad.q('[data-lp-feed-link]').parentElement.querySelector('.is-bad'), 'stop failed');
});

test('an answer that is not JSON is treated as trouble, not a crash', async () => {
  const t = setup({ server: { reply: () => [502, undefined] } });
  t.submit('[data-lp-login]');
  await until(() => /Something went wrong/.test(t.q('[data-lp-login] [data-lp-note]').textContent), 'trouble');
});

test('a gift code is redeemed from the account page, and each way it can fail is said plainly', async () => {
  const t = setup({ session: SIGNED_IN, server: { reply: (path, method, body) => (path === '/m/redeem' ? (body.code === 'GOOD' ? [200, { ok: true }] : body.code === 'MANY' ? [429, {}] : body.code === 'DOWN' ? [500, {}] : [404, { error: 'invalid_code' }]) : null) } });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  const redeem = async (code, pattern) => {
    t.set('[data-lp-redeem] [name=code]', code);
    t.submit('[data-lp-redeem]');
    await until(() => pattern.test(t.q('[data-lp-redeem] [data-lp-note]').textContent), code);
  };
  await redeem('BAD', /did not work/);
  assert.ok(t.q('[data-lp-redeem] [data-lp-note]').classList.contains('is-bad'));
  await redeem('MANY', /Too many tries/);
  await redeem('DOWN', /Something went wrong/);
  const before = t.calls.filter((c) => c.path === '/m/me' && c.method === 'GET').length;
  await redeem('GOOD', /gift was added/);
  assert.equal(t.q('[data-lp-redeem] [name=code]').value, '', 'the field is cleared');
  await until(() => t.calls.filter((c) => c.path === '/m/me' && c.method === 'GET').length > before, 'account refreshed');
  assert.equal(t.calls.find((c) => c.path === '/m/redeem').headers.authorization, 'Bearer s1.token');
});

test('deleting an account with a subscription still running says to cancel it first', async () => {
  const t = setup({ session: SIGNED_IN, server: { reply: (path, method) => (method === 'DELETE' && path === '/m/me' ? [409, { error: 'subscription_active' }] : null) } });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  t.click('[data-lp-delete]');
  await until(() => /Cancel it first/.test(t.q('[data-lp-note]').textContent), 'said');
  assert.equal(t.q('[data-lp-pane=out]').hidden, false, 'still signed in');
});

test('an account page without gift codes offers none', async () => {
  const bare = normalizeSite({ edge: { url: EDGE }, pages: [{ id: 'home', title: 'Home', sections: [{ type: 'account', id: 'acc', gifts: false }] }] });
  const t = setup({ session: SIGNED_IN, html: renderPage(bare, bare.pages[0], { asset: (p) => p, page: () => '/account/' }) });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  assert.equal(t.q('[data-lp-redeem]'), null);
});

test('the account page downloads the member\'s own data as a file, and says when it could not', async () => {
  const t = setup({ session: SIGNED_IN, server: { reply: (path) => (path === '/m/export' ? [200, { account: { email: 'ann@example.com' } }] : null) } });
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'in');
  t.click('[data-lp-export]');
  await until(() => t.clicked.some(([name]) => name === 'my-data.json'), 'saved');
  assert.match(t.q('[data-lp-export]').closest('section').querySelector('[data-lp-note]').textContent, /downloaded/);
  const bad = setup({ session: SIGNED_IN, server: { reply: (path) => (path === '/m/export' ? [500, {}] : null) } });
  await until(() => bad.q('[data-lp-pane=out]').hidden === false, 'in');
  bad.click('[data-lp-export]');
  await until(() => /Something went wrong/.test(bad.q('[data-lp-export]').closest('section').querySelector('[data-lp-note]').textContent), 'failed');
});

test('a lesson opens with a button to mark it done, which keeps its state, and the account lists what is done', async () => {
  const gate = `<section class="section"><div class="wrap paywall" data-lp-lock="o-lesson" data-lp-edge="${EDGE}" data-lp-page="0"><p data-lp-note></p></div></section>`;
  const html = `<!doctype html><html lang="en"><body><main>${gate}</main></body></html>`;
  let done = [{ id: 'o-lesson', title: 'Lesson one', at: 1700000000000 }];
  let fail = false;
  const server = { content: { 'o-lesson': [200, { kind: 'post', title: 'x', html: '<p id="body">Words</p>' }] }, reply: (path, method, body) => {
    if (path === '/m/progress' && method === 'GET') return [200, { items: done }];
    if (path === '/m/progress' && method === 'POST') { if (fail) return [500, {}]; done = body.done ? [{ id: body.id, title: 'L', at: 1 }] : []; return [200, { ok: true }]; }
    return null;
  } };
  const t = setup({ html, session: SIGNED_IN, server });
  await until(() => t.q('.progress button'), 'button');
  const button = t.q('.progress button');
  assert.equal(button.textContent, 'Done. Mark as not done');
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  button.click();
  await until(() => button.textContent === 'Mark as done', 'unmarked');
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(t.calls.find((c) => c.method === 'POST' && c.path === '/m/progress').body, { id: 'o-lesson', done: false });
  fail = true;
  button.click();
  await until(() => /Something went wrong/.test(t.q('.progress [role=status]').textContent), 'failed');
  assert.equal(button.textContent, 'Mark as done', 'the state does not change when saving failed');
  // The next visit starts from what the server says; a failed read counts as not done.
  const again = setup({ html, session: SIGNED_IN, server: { content: server.content, reply: (path) => (path === '/m/progress' ? [500, {}] : null) } });
  await until(() => again.q('.progress button'), 'button again');
  assert.equal(again.q('.progress button').textContent, 'Mark as done');

  const acc = setup({ session: SIGNED_IN, server: { reply: (path) => (path === '/m/progress' ? [200, { items: [{ id: 'o-1', title: 'Lesson one', at: 1700000000000 }] }] : null) } });
  await until(() => acc.q('[data-lp-progress] li'), 'listed');
  assert.match(acc.q('[data-lp-progress] li').textContent, /^Lesson one · /);
  assert.equal(acc.q('[data-lp-progress]').closest('section').hidden, false);
  const none = setup({ session: SIGNED_IN });
  await until(() => none.q('[data-lp-pane=out]').hidden === false, 'in');
  await tick(20);
  assert.equal(none.q('[data-lp-progress]').closest('section').hidden, true, 'nothing done: nothing to show');
});

const COMMENTS_SITE = normalizeSite({ edge: { url: EDGE }, pages: [{ id: 'talk', title: 'Talk', slug: 'talk', sections: [{ type: 'comments', id: 'c1', heading: 'Talk' }] }, { id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 'a1' }] }] });
const COMMENTS_HTML = renderPage(COMMENTS_SITE, COMMENTS_SITE.pages[0], { asset: (p) => p, page: () => '/talk/' });

test('comments: signed-out visitors are asked to sign in, members read and write, and words are only ever text', async () => {
  const out = setup({ html: COMMENTS_HTML });
  await tick(20);
  assert.equal(out.q('[data-lp-comments-gate]').hidden, false);
  assert.equal(out.q('[data-lp-comments-box]').hidden, true);
  assert.equal(out.calls.filter((c) => c.path.startsWith('/m/comments')).length, 0, 'nothing is asked of the server');
  assert.equal(out.q('[data-lp-comments-gate] a').getAttribute('href') !== null, true);

  let items = [{ id: 1, name: 'Bea', body: '<img src=x onerror=alert(1)>', at: 1700000000000, mine: false }, { id: 2, name: '', body: 'Mine', at: 1700000000000, mine: true }];
  let moderated = false;
  const posted = [];
  const server = { reply: (path, method, body) => {
    if (path.startsWith('/m/comments') && method === 'GET') return [200, { items, moderated }];
    if (path === '/m/comments' && method === 'POST') { posted.push(body); return body.body === 'slow down' ? [429, {}] : body.body === 'broken' ? [500, {}] : [201, { ok: true, pending: moderated }]; }
    if (path === '/m/comments/2' && method === 'DELETE') { items = items.filter((c) => c.id !== 2); return [200, { ok: true }]; }
    return null;
  } };
  const t = setup({ html: COMMENTS_HTML, session: SIGNED_IN, server });
  await until(() => t.q('[data-lp-comments-list] li'), 'listed');
  assert.equal(t.q('[data-lp-comments-box]').hidden, false);
  assert.equal(t.q('[data-lp-comments-gate]').hidden, true);
  assert.ok(t.calls.some((c) => c.path === '/m/comments?thread=%2Ftalk%2F'), 'its own page is the thread');
  assert.equal(t.doc.querySelectorAll('[data-lp-comments-list] img').length, 0, 'markup in a comment stays text');
  assert.match(t.q('[data-lp-comments-list]').textContent, /<img src=x onerror=alert\(1\)>/);
  assert.match(t.q('[data-lp-comments-list]').textContent, /A member/, 'a nameless member is just a member');
  assert.equal(t.doc.querySelectorAll('[data-lp-comments-list] button').length, 1, 'only their own can be deleted');

  t.set('[data-lp-comment-form] [name=body]', 'Hello there');
  t.submit('[data-lp-comment-form]');
  await until(() => posted.length === 1, 'posted');
  assert.deepEqual(posted[0], { thread: '/talk/', body: 'Hello there' });
  await until(() => t.q('[data-lp-comment-form] [name=body]').value === '', 'the box is cleared');
  moderated = true;
  t.set('[data-lp-comment-form] [name=body]', 'Needs approval');
  t.submit('[data-lp-comment-form]');
  await until(() => /approved/.test(t.q('[data-lp-comment-form] [data-lp-note]').textContent), 'held for approval');
  t.set('[data-lp-comment-form] [name=body]', 'slow down');
  t.submit('[data-lp-comment-form]');
  await until(() => /Too many tries/.test(t.q('[data-lp-comment-form] [data-lp-note]').textContent), 'limited');
  t.set('[data-lp-comment-form] [name=body]', 'broken');
  t.submit('[data-lp-comment-form]');
  await until(() => /Something went wrong/.test(t.q('[data-lp-comment-form] [data-lp-note]').textContent), 'failed');
  t.click('[data-lp-comments-list] button');
  await until(() => t.calls.some((c) => c.method === 'DELETE' && c.path === '/m/comments/2'), 'deleted');
  await until(() => t.doc.querySelectorAll('[data-lp-comments-list] button').length === 0, 'gone from the list');

  const empty = setup({ html: COMMENTS_HTML, session: SIGNED_IN, server: { reply: (path) => (path.startsWith('/m/comments') ? [200, { items: [] }] : null) } });
  await until(() => /No comments yet/.test(empty.q('[data-lp-comments-list]').textContent), 'empty');
  // A session that has ended is dropped, and the visitor is asked to sign in again.
  const ended = setup({ html: COMMENTS_HTML, session: SIGNED_IN, server: { reply: (path) => (path.startsWith('/m/comments') ? [401, {}] : null) } });
  await until(() => ended.q('[data-lp-comments-gate]').hidden === false, 'asked to sign in');
  assert.equal(ended.window.localStorage.getItem('lightpost-member'), null);
  const down = setup({ html: COMMENTS_HTML, session: SIGNED_IN, server: { reply: (path) => (path.startsWith('/m/comments') ? [500, {}] : null) } });
  await until(() => /Something went wrong/.test(down.q('[data-lp-comments] [data-lp-note]')?.textContent ?? ''), 'trouble said');
});

test('the account lists the member\'s own comments, with a way to delete each, and says what a download or deletion does not reach', async () => {
  const site2 = normalizeSite({ edge: { url: EDGE }, pages: [{ id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 'a1' }, { type: 'comments', id: 'c1' }] }] });
  const html = renderPage(site2, site2.pages[0], { asset: (p) => p, page: () => '/account/' });
  assert.match(html, /cannot reach your payment provider, your email service or backups/);
  let items = [{ id: 7, thread: '/talk/', text: 'Visible one', at: 1700000000000, status: 'visible' }, { id: 8, thread: '/talk/', text: 'Held', at: 1700000000000, status: 'pending' }];
  const t = setup({ html, session: SIGNED_IN, server: { reply: (path, method) => {
    if (path === '/m/comments/mine') return [200, { items }];
    if (path === '/m/comments/7' && method === 'DELETE') { items = items.filter((c) => c.id !== 7); return [200, { ok: true }]; }
    return path.startsWith('/m/comments') ? [200, { items: [] }] : null;
  } } });
  await until(() => t.q('[data-lp-mycomments] li'), 'listed');
  assert.equal(t.q('[data-lp-mycomments]').closest('section').hidden, false);
  assert.match(t.q('[data-lp-mycomments]').textContent, /Visible one/);
  assert.match(t.q('[data-lp-mycomments]').textContent, /Held/);
  assert.match(t.q('[data-lp-mycomments]').textContent, /Not showing/);
  t.q('[data-lp-mycomments] button').click();
  await until(() => t.doc.querySelectorAll('[data-lp-mycomments] li').length === 1, 'removed');
  // A site without comments has no such block, and asks the server nothing about them.
  const plain = setup({ session: SIGNED_IN });
  await until(() => plain.q('[data-lp-pane=out]').hidden === false, 'in');
  assert.equal(plain.q('[data-lp-mycomments]'), null);
  assert.ok(!plain.calls.some((c) => c.path === '/m/comments/mine'));
});

test('comments on the same page as the account open when the visitor signs in there, and close when they sign out', async () => {
  const site2 = normalizeSite({ edge: { url: EDGE }, pages: [{ id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 'a1' }, { type: 'comments', id: 'c1' }] }] });
  const html = renderPage(site2, site2.pages[0], { asset: (p) => p, page: () => '/account/' });
  const t = setup({ html, url: `https://rosa.example/account/#lp=${TOKEN}`, server: { reply: (path) => (path.startsWith('/m/comments') ? [200, { items: [] }] : null) } });
  assert.equal(t.q('[data-lp-comments-gate]').hidden, false, 'closed until they are in');
  await until(() => t.q('[data-lp-comments-box]').hidden === false, 'opened by the sign-in');
  assert.equal(t.q('[data-lp-comments-gate]').hidden, true);
  await until(() => t.q('[data-lp-pane=out]').hidden === false, 'account shown');
  t.click('[data-lp-logout]');
  await until(() => t.q('[data-lp-comments-box]').hidden === true, 'closed by the sign-out');
  assert.equal(t.q('[data-lp-comments-gate]').hidden, false);
  // Deleting the account closes them too.
  const t2 = setup({ html, session: SIGNED_IN, server: { reply: (path) => (path.startsWith('/m/comments') ? [200, { items: [] }] : null) } });
  await until(() => t2.q('[data-lp-comments-box]').hidden === false, 'open for a member');
  await until(() => t2.q('[data-lp-pane=out]').hidden === false, 'account shown');
  t2.click('[data-lp-delete]');
  await until(() => t2.q('[data-lp-comments-gate]').hidden === false, 'closed by the deletion');
});
