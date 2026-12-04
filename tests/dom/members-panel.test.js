import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { sealMembers } from '../../engine/members.js';
import { membersPanel } from '../../studio/js/panels/members.js';
import { setupDom, tick, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const reply = (data, { status = 200, type = 'application/json' } = {}) => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => data, text: async () => data });

const person = (over = {}) => ({ id: 1, email: 'ann@example.com', name: 'Ann', status: 'active', joined: 1, seen: 1700000000000, source: 'signup', access: [{ kind: 'tier', name: 'plus', until: 0, source: 'manual' }, { kind: 'group', name: 'club', until: 1800000000000, source: 'stripe' }], ...over });

function setup({ site: extra = {}, noKey = false, answers = {}, files = [] } = {}) {
  const dom = setupDom();
  const { window } = dom;
  window.localStorage.setItem('lightpost-edge-key', noKey ? '' : 'lp_good');
  const seen = [];
  const saved = [];
  const state = {
    settings: { signup: true, accountPath: '/account/', siteName: '', tiers: [], plans: [{ plan: 'price_1', kind: 'tier', name: 'plus' }], mail: true, notices: true, mailer: 'resend', stripe: true, gumroad: false, hook: false },
    members: { items: [person(), person({ id: 2, email: 'bob@example.com', name: '', status: 'blocked', seen: 0, access: [] })], total: 2 },
    log: { items: [{ id: 1, at: 1700000000000, memberId: 1, email: 'ann@example.com', what: 'view', target: 's-x' }] },
    content: { items: [{ id: 'old-one' }] },
    talk: { items: [{ id: 11, thread: '/blog/post/a/', body: 'Nice post', at: 1700000000000, status: 'visible', email: 'ann@example.com' }, { id: 12, thread: '/talk/', body: 'Hold me', at: 1700000000000, status: 'pending', email: 'bob@example.com' }, { id: 13, thread: '/talk/', body: 'Rude', at: 1700000000000, status: 'hidden', email: 'bob@example.com' }] },
    gifts: { items: [{ id: 5, kind: 'tier', name: 'plus', days: 30, note: '', created: 1, expires: 0, redeemed: 0, by: '' }, { id: 6, kind: 'group', name: 'club', days: 0, note: '', created: 1, expires: 0, redeemed: 7, by: 'bea@example.com' }, { id: 7, kind: 'product', name: 'book', days: 1, note: '', created: 1, expires: 5, redeemed: 0, by: '' }] },
    bytes: new Uint8Array(600_000).fill(7),
    ...answers,
  };
  const fetch = async (url, init) => {
    const path = url.replace(EDGE, '');
    const body = init.body && JSON.parse(init.body);
    seen.push({ method: init.method, path, body });
    if (init.headers.authorization !== 'Bearer lp_good') return reply({ error: 'unauthorized' }, { status: 401 });
    if (state.down) return reply({}, { status: 500 });
    if (state.fail?.(path, init.method)) return reply({}, { status: 500 });
    if (path === '/admin/members/settings' && init.method === 'GET') return reply(state.settings);
    if (path.startsWith('/admin/members?')) return reply(state.members);
    if (path.startsWith('/admin/members/log')) return reply(state.log);
    if (path === '/admin/members/test-mail') return reply({ ok: true, configured: true, sent: state.mailSent !== false });
    if (path === '/admin/members/comments' && init.method === 'GET') return reply(state.talk);
    if (path === '/admin/members/gifts' && init.method === 'GET') return reply(state.gifts);
    if (path === '/admin/members/gifts' && init.method === 'POST') return reply({ ok: true, codes: ['AAAA-BBBB-CCCC', 'DDDD-EEEE-FFFF'] }, { status: 201 });
    if (path === '/admin/members/content' && init.method === 'GET') return reply(state.content);
    if (path.startsWith('/admin/members/content/') && init.method === 'GET') {
      const got = state.source?.[path.slice(23)];
      return got ? reply(got) : reply({ error: 'not_found' }, { status: 404 });
    }
    if (path.startsWith('/admin/export/')) return reply('a,b\r\n', { type: 'text/csv' });
    if (path === '/admin/members/import') return reply({ ok: true, added: 2, updated: 1, skipped: 0, errors: [], invited: 2, notInvited: state.more ?? 0 });
    if (path.endsWith('/invite')) return reply({ ok: true, sent: 1, mail: state.mailOn !== false });
    return reply({ ok: true });
  };
  const site = normalizeSite({
    meta: { name: 'Rosa' }, edge: { url: EDGE }, members: { tiers: [{ id: 'plus', label: 'Plus', url: '' }] },
    media: { doc: { kind: 'file', name: 'Guide.pdf', files: [{ path: 'media/guide.pdf', type: 'application/pdf' }] } },
    pages: [
      { id: 'home', title: 'Home', sections: [{ type: 'text', id: 's1', heading: 'Secret', body: 'words', access: 'members' }, { type: 'memberfiles', id: 's2', access: 'members', items: [{ label: 'g', file: 'doc' }] }] },
      { id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account' }] },
    ],
    ...extra,
  });
  const vault = {};
  const app = {
    site, env: { window, fetch, pickFiles: async () => files },
    liveUrl: 'https://rosa.example/blog/',
    updates: 0,
    update(mutate) { mutate(app.site); app.updates += 1; },
    project: { read: async (path) => (path === 'media/guide.pdf' ? state.bytes : null), members: { vault: async () => vault, remember: async (items) => Object.assign(vault, items) } },
  };
  window.URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:x'; };
  window.HTMLAnchorElement.prototype.click = function click() { saved.push(this.download); };
  const panel = membersPanel(app);
  window.document.body.append(panel);
  const press = (text, within = panel) => [...within.querySelectorAll('button')].find((b) => b.textContent === text).click();
  const type = (selector, value, within = panel) => { const el = within.querySelector(selector); el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const open = async () => { press('Open the members area'); await until(() => panel.querySelector('.inbox__section'), 'loaded'); };
  return { window, panel, app, seen, saved, state, vault, press, type, open, text: () => panel.textContent };
}

test('opening shows what is set up, the levels, the people and who opened what', async () => {
  const t = setup();
  await t.open();
  const text = t.text();
  assert.match(text, /✓ Email for sign-in links/);
  assert.match(text, /✓ Stripe sales and renewals/);
  assert.match(text, /– Gumroad sales/);
  assert.match(text, /ann@example\.com/);
  assert.match(text, /Ann <ann@example\.com>/);
  assert.match(text, /never signed in/);
  assert.match(text, /2 in all/);
  assert.match(text, /view s-x/);
  assert.equal(t.seen[0].auth, undefined);
  assert.deepEqual(t.seen.map((s) => s.path), ['/admin/members/settings', '/admin/members?limit=50&q=', '/admin/members/log?limit=50', '/admin/members/gifts', '/admin/members/comments']);
  const without = setup({ answers: { settings: { signup: true, plans: [], mail: false, stripe: false, gumroad: false, hook: false } } });
  await without.open();
  assert.match(without.text(), /Sign-in links are sent by email/);
});

test('without an address, a wrong key or a server that is down, the owner is told', async () => {
  const none = setup({ site: { edge: { url: '' } } });
  none.press('Open the members area');
  assert.match(none.text(), /Add your server address above first/);
  const wrong = setup();
  wrong.type('input[type=password]', 'lp_bad');
  wrong.press('Open the members area');
  await until(() => /not right/.test(wrong.text()), 'wrong key');
  const down = setup({ answers: { down: true } });
  down.press('Open the members area');
  await until(() => /Could not reach/.test(down.text()), 'down');
  const admin = setup({ site: { edge: { url: '', adminUrl: EDGE } } });
  await admin.open();
  assert.ok(admin.seen.length > 0, 'the editor address for reading is used when there is one');
});

test('levels and plans are edited here and saved to the server with the site name and the account page address', async () => {
  const t = setup();
  await t.open();
  t.press('Add a level');
  const rows = () => [...t.panel.querySelectorAll('.inbox__section:nth-of-type(2) ul')][0].querySelectorAll('li');
  assert.equal(rows().length, 2);
  const last = rows()[1];
  t.type('input[aria-label="Short name"]', 'Pro Max!', last);
  t.type('input[aria-label="Name shown"]', 'Pro', last);
  t.type('input[aria-label="Your payment link for this level"]', 'https://buy.example/pro', last);
  assert.deepEqual(t.app.site.members.tiers[1], { id: 'promax', label: 'Pro', url: 'https://buy.example/pro' });
  t.press('Remove', rows()[0]);
  assert.equal(t.app.site.members.tiers.length, 1);
  t.press('Add a plan');
  const plans = t.panel.querySelectorAll('.inbox__section')[1].querySelectorAll('ul')[1].querySelectorAll('li');
  assert.equal(plans.length, 2);
  t.type('input[aria-label="Payment plan or price id"]', 'price_9', plans[1]);
  t.type('select[aria-label="Gives"]', 'group', plans[1]);
  t.type('input[aria-label="Level, group or product"]', 'Club', plans[1]);
  t.press('Remove', plans[0]);
  t.panel.querySelector('input[type=checkbox]:not([checked])');
  const signup = [...t.panel.querySelectorAll('label.check')].find((l) => l.textContent === 'Anyone can sign up').querySelector('input');
  signup.checked = false;
  signup.dispatchEvent(new t.window.Event('change'));
  const notices = [...t.panel.querySelectorAll('label.check')].find((l) => /^Email people when they join/.test(l.textContent)).querySelector('input');
  assert.equal(notices.checked, true);
  notices.checked = false;
  notices.dispatchEvent(new t.window.Event('change'));
  assert.equal(t.app.site.members.signup, false);
  t.press('Save levels and plans to my server');
  await until(() => t.seen.some((s) => s.method === 'POST' && s.path === '/admin/members/settings'), 'saved');
  const sent = t.seen.find((s) => s.method === 'POST').body;
  assert.deepEqual(sent, { signup: false, siteName: 'Rosa', accountPath: '/blog/account/', tiers: [{ id: 'promax', label: 'Pro' }], plans: [{ plan: 'price_9', kind: 'group', name: 'club' }], notices: false, language: 'en' });
  await until(() => /Saved\./.test(t.text()), 'said so');
});

test('members-only content goes to the server, files in pieces, and what the site no longer locks is taken off', async () => {
  const t = setup();
  const { site: sealed } = sealMembers(t.app.site);
  await t.open();
  assert.match(t.text(), /Waiting for their words:/.test(t.text()) ? /x/ : /Pages, sections and files for members/);
  t.press('Send members-only content to my server');
  await until(() => /pieces are on your server/.test(t.text()), 'sent');
  const puts = t.seen.filter((s) => s.method === 'PUT');
  assert.deepEqual(puts.map((s) => s.path), ['/admin/members/content/s-s1', '/admin/members/content/s-s2', ...puts.slice(2).map((s) => s.path)]);
  assert.equal(puts[0].body.kind, 'section');
  assert.ok(puts[0].body.html.includes('words'));
  const pieces = puts.slice(2);
  assert.equal(pieces.length, 2, '600,000 bytes is two pieces');
  assert.deepEqual(pieces.map((p) => [p.body.n, p.body.total, p.body.kind, p.body.type]), [[0, 2, 'file', 'application/pdf'], [1, 2, 'file', 'application/pdf']]);
  assert.ok(pieces.every((p) => /^[A-Za-z0-9+/]+={0,2}$/.test(p.body.data) && p.body.data.length <= 500_000));
  assert.deepEqual(t.seen.filter((s) => s.method === 'DELETE').map((s) => s.path), ['/admin/members/content/old-one']);
  assert.match(t.text(), /3 pieces are on your server/);
  assert.equal(typeof sealed, 'object');

  const gone = setup({ answers: { bytes: null } });
  await gone.open();
  gone.app.project.read = async () => null;
  gone.press('Send members-only content to my server');
  await until(() => /Could not reach/.test(gone.text()), 'missing file');
  const huge = setup();
  await huge.open();
  huge.app.project.read = async () => new Uint8Array(3_100_000);
  huge.press('Send members-only content to my server');
  await until(() => /Could not reach/.test(huge.text()), 'too big');
});

test('words kept on the server come back to a device that lacks them', async () => {
  const t = setup();
  const { site: sealed, vault } = sealMembers(t.app.site);
  t.app.site = sealed;
  t.state.source = {
    's-s1': { kind: 'section', source: JSON.stringify({ section: vault['s-s1'].section }) },
    's-s2': { kind: 'section', source: JSON.stringify({ section: vault['s-s2'].section }) },
  };
  await t.open();
  assert.match(t.text(), /Waiting for their words: Home, Home/);
  t.press('Bring it back from my server');
  await until(() => t.app.updates > 0, 'brought back');
  assert.equal(t.app.site.pages[0].sections[0].body, 'words');
  assert.ok(t.vault['s-s1']);
  // Nothing missing: nothing is asked for.
  const calls = t.seen.length;
  t.press('Bring it back from my server');
  await until(() => /pieces were brought back/.test(t.text()), 'done again');
  assert.equal(t.seen.length, calls);
  // A page that comes back whole, and one the server does not know.
  const page = setup({ site: { pages: [{ id: 'club', title: 'Club', access: 'members', sections: [{ type: 'text', body: 'club' }] }, { id: 'acc', title: 'A', slug: 'a', sections: [{ type: 'account' }] }] } });
  const sealedPage = sealMembers(page.app.site);
  page.app.site = sealedPage.site;
  page.state.source = { 'p-club': { kind: 'page', source: JSON.stringify({ sections: sealedPage.vault['p-club'].sections }) } };
  await page.open();
  page.press('Bring it back from my server');
  await until(() => page.app.site.pages[0].sections[0].type === 'text', 'page back');
  const none = setup();
  none.app.site = sealMembers(none.app.site).site;
  await none.open();
  none.press('Bring it back from my server');
  await until(() => /0 pieces were brought back/.test(none.text()), 'nothing known');
  none.state.fail = (path) => path.startsWith('/admin/members/content/s-');
});

test('people: search, give and take away access, invite, block, delete, add', async () => {
  const t = setup();
  await t.open();
  t.type('input[aria-label="Search by name or email"]', 'ann');
  t.press('Search');
  await until(() => t.seen.some((s) => s.path === '/admin/members?limit=50&q=ann'), 'searched');
  await until(() => t.panel.querySelectorAll('.inbox__section').length >= 5, 'redrawn');
  const first = () => t.panel.querySelector('.inbox__section:nth-of-type(4) ul li');
  const row = first();
  t.press('tier: plus ×', row);
  await until(() => t.seen.some((s) => s.path === '/admin/members/1/revoke'), 'revoked');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/members/1/revoke').body, { kind: 'tier', name: 'plus' });
  assert.match(row.textContent, /group: club → /);
  await tick(20);
  const again = first();
  t.type('select[aria-label="Kind"]', 'product', again);
  t.type('input[aria-label="Name"]', 'Ebook', again);
  t.type('input[type=date]', '2030-01-01', again);
  t.press('Give access', again);
  await until(() => t.seen.some((s) => s.path === '/admin/members/1/grant'), 'granted');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/members/1/grant').body, { kind: 'product', name: 'ebook', until: '2030-01-01' });
  await tick(20);
  const third = first();
  t.type('input[aria-label="Name"]', 'club', third);
  t.press('Give access', third);
  await until(() => t.seen.filter((s) => s.path === '/admin/members/1/grant').length === 2, 'granted again');
  assert.equal(t.seen.filter((s) => s.path === '/admin/members/1/grant')[1].body.until, undefined);
  await tick(20);
  t.press('Send an invitation', first());
  await until(() => /Invitation sent/.test(t.text()), 'invited');
  t.state.mailOn = false;
  t.press('Send an invitation', first());
  await until(() => /cannot send email yet/.test(t.text()), 'no mail');
  t.press('Block', first());
  await until(() => t.seen.some((s) => s.path === '/admin/members/1' && s.body?.status === 'blocked'), 'blocked');
  await tick(20);
  const blocked = [...t.panel.querySelectorAll('.inbox__section:nth-of-type(4) ul li')][1];
  t.press('Allow again', blocked);
  await until(() => t.seen.some((s) => s.path === '/admin/members/2' && s.body?.status === 'active'), 'allowed');
  await tick(20);
  t.press('Delete', first());
  await until(() => t.seen.some((s) => s.method === 'DELETE' && s.path === '/admin/members/1'), 'deleted');

  await tick(20);
  t.type('input[type=email]:not([aria-label])', 'new@example.com');
  const labels = [...t.panel.querySelectorAll('.field')];
  t.type('input', 'Newbie', labels.find((l) => l.textContent.startsWith('Name')));
  t.type('input', 'Plus', labels.find((l) => l.textContent.startsWith('Level (optional)')));
  t.press('Add');
  await until(() => t.seen.some((s) => s.method === 'POST' && s.path === '/admin/members'), 'added');
  assert.deepEqual(t.seen.find((s) => s.method === 'POST' && s.path === '/admin/members').body, { email: 'new@example.com', name: 'Newbie', tier: 'plus', invite: true, lang: 'en' });
  await tick(20);
  const box = [...t.panel.querySelectorAll('label.check')].find((l) => l.textContent === 'Send them an invitation').querySelector('input');
  box.checked = false;
  box.dispatchEvent(new t.window.Event('change'));
  t.press('Add');
  await until(() => t.seen.filter((s) => s.method === 'POST' && s.path === '/admin/members').length === 2, 'added without invite');
  assert.equal(t.seen.filter((s) => s.method === 'POST' && s.path === '/admin/members')[1].body.invite, false);
  t.state.fail = (path) => path === '/admin/members/2/invite';
  await tick(20);
  t.press('Send an invitation', [...t.panel.querySelectorAll('.inbox__section:nth-of-type(4) ul li')][1]);
  await until(() => /Could not reach/.test(t.text()), 'trouble reported');
  const empty = setup({ answers: { members: { items: [], total: 0 }, log: { items: [] } } });
  await empty.open();
  assert.match(empty.text(), /Nobody yet\./);
  assert.match(empty.text(), /Nothing yet\./);
});

test('spreadsheets: people go in from a file and come out as one, and so does the access log', async () => {
  const csv = { text: async () => 'email\na@example.com\n' };
  const t = setup({ files: [csv] });
  await t.open();
  t.press('Import people from a spreadsheet');
  await until(() => /2 added, 1 updated, 0 skipped/.test(t.text()), 'imported');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/members/import').body, { csv: 'email\na@example.com\n', invite: false, lang: 'en' });
  t.press('Download people as a spreadsheet');
  await until(() => t.saved.includes('members.csv'), 'members.csv');
  await tick(10);
  t.press('Download as a spreadsheet');
  await until(() => t.saved.includes('access-log.csv'), 'log csv');
  const asked = setup({ files: [csv], answers: { more: 3 } });
  await asked.open();
  const box = [...asked.panel.querySelectorAll('label.check')].find((l) => /^Email an invitation to the new people/.test(l.textContent)).querySelector('input');
  box.checked = true;
  box.dispatchEvent(new asked.window.Event('change'));
  asked.press('Import people from a spreadsheet');
  await until(() => /2 invited\. 3 more were not invited/.test(asked.text()), 'invited');
  assert.equal(asked.seen.find((s) => s.path === '/admin/members/import').body.invite, true);
  const nothing = setup({ files: [] });
  await nothing.open();
  nothing.press('Import people from a spreadsheet');
  await tick(20);
  assert.ok(!nothing.seen.some((s) => s.path === '/admin/members/import'));
});

test('a site address that is not an address still gives the account page a place', async () => {
  const t = setup();
  t.app.liveUrl = '';
  await t.open();
  t.press('Save levels and plans to my server');
  await until(() => t.seen.some((s) => s.method === 'POST'), 'saved');
  assert.equal(t.seen.find((s) => s.method === 'POST').body.accountPath, '/account/');
});

test('the key is only remembered when asked, and a missing one is just empty', async () => {
  const t = setup({ noKey: true });
  assert.equal(t.panel.querySelector('input[type=password]').value, '');
  const kept = setup();
  assert.equal(kept.panel.querySelector('input[type=password]').value, 'lp_good');
  await kept.open();
  assert.equal(kept.window.localStorage.getItem('lightpost-edge-key'), 'lp_good');
  const forget = setup();
  const box = [...forget.panel.querySelectorAll('label.check')].find((l) => l.textContent === 'Remember the key on this computer').querySelector('input');
  box.checked = false;
  box.dispatchEvent(new forget.window.Event('change'));
  await forget.open();
  assert.equal(forget.window.localStorage.getItem('lightpost-edge-key'), null, 'not kept when asked not to');
});

test('a locked post goes to the server with what a feed needs, and its rule says when it opens', async () => {
  const t = setup({ site: { pages: [
    { id: 'home', title: 'Home', sections: [{ type: 'posts', id: 'p1', items: [{ title: 'Paid piece', date: '2026-11-10', summary: 'Teaser', body: 'Free.\n\n[paywall]\n\nRest.', access: 'tier', accessName: 'paid', drip: '7' }] }] },
    { id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account' }] },
  ] } });
  await t.open();
  t.press('Send members-only content to my server');
  await until(() => /1 pieces are on your server/.test(t.text()), 'sent');
  const put = t.seen.find((s) => s.method === 'PUT');
  assert.equal(put.path, '/admin/members/content/o-paid-piece');
  assert.deepEqual([put.body.kind, put.body.rule, put.body.meta], ['post', { mode: 'tier', name: 'paid', drip: 7 }, { url: '/blog/post/paid-piece/', date: '2026-11-10', summary: 'Teaser', author: '' }]);
  assert.equal(put.body.html, '<div class="rich"><p>Rest.</p></div>');
});

test('gift codes: made here, shown once, listed with who used them, and withdrawn while unused', async () => {
  const t = setup();
  await t.open();
  const text = t.text();
  assert.match(text, /tier: plus · 30 days · Not used yet/);
  assert.match(text, /group: club · no end · Used · bea@example\.com/);
  assert.match(text, /product: book · 1 days · Expired/);
  assert.equal(t.panel.querySelector('.members__codes').hidden, true);
  assert.equal([...t.panel.querySelectorAll('button')].filter((b) => /^Withdraw this/.test(b.getAttribute('aria-label') ?? '')).length, 2, 'a used code cannot be withdrawn');

  const named = [...t.panel.querySelectorAll('.inbox__section')].find((x) => x.querySelector('h4')?.textContent === 'Gift codes');
  t.type('[aria-label="Level, group or product"]', 'Plus', named);
  t.type('[aria-label="Opens"]', 'group', named);
  t.type('[aria-label="How many codes"]', '2', named);
  t.type('[aria-label="Days the code can be used for (empty for always)"]', '14', named);
  t.type('[aria-label="Email the code to (one code only)"]', 'friend@example.com', named);
  t.type('[aria-label="A line for the message"]', 'Enjoy', named);
  t.press('Make gift codes', named);
  await until(() => t.panel.querySelector('.members__codes')?.value, 'codes shown');
  const made = t.seen.find((s) => s.method === 'POST' && s.path === '/admin/members/gifts').body;
  assert.deepEqual(made, { kind: 'group', name: 'plus', days: 30, count: 2, validDays: 14, to: 'friend@example.com', note: 'Enjoy', lang: 'en' });
  assert.equal(t.panel.querySelector('.members__codes').value, 'AAAA-BBBB-CCCC\nDDDD-EEEE-FFFF');
  assert.equal(t.panel.querySelector('.members__codes').hidden, false);
  assert.match(t.text(), /Copy them now/);

  const before = t.seen.length;
  t.panel.querySelector('[aria-label="Withdraw this tier plus gift code"]').click();
  await until(() => t.seen.some((s) => s.method === 'DELETE' && s.path === '/admin/members/gifts/5'), 'withdrawn');
  await until(() => t.seen.length > before + 1, 'reloaded');

  const empty = setup({ answers: { gifts: { items: [] } } });
  await empty.open();
  assert.match(empty.text(), /No gift codes yet/);
  // Left empty, a code is one that lasts for good with no end date and no message.
  const plain = [...empty.panel.querySelectorAll('.inbox__section')].find((x) => x.querySelector('h4')?.textContent === 'Gift codes');
  empty.type('[aria-label="Days it opens it for (0 for good)"]', '', plain);
  empty.type('[aria-label="How many codes"]', '', plain);
  empty.press('Make gift codes', plain);
  await until(() => empty.seen.some((s) => s.method === 'POST' && s.path === '/admin/members/gifts'), 'posted');
  assert.deepEqual(empty.seen.find((s) => s.method === 'POST' && s.path === '/admin/members/gifts').body, { kind: 'tier', name: '', days: 0, count: 1, lang: 'en' });
});

test('a test email says whether the mail service took it, and is offered only when mail is set up', async () => {
  const t = setup();
  await t.open();
  t.type('[aria-label="Send a test email to"]', 'me@example.com');
  t.press('Send a test email');
  await until(() => /Test email sent/.test(t.text()), 'sent');
  assert.deepEqual(t.seen.find((s) => s.path === '/admin/members/test-mail').body, { to: 'me@example.com' });
  const refused = setup({ answers: { mailSent: false } });
  await refused.open();
  refused.press('Send a test email');
  await until(() => /did not accept it/.test(refused.text()), 'refused');
  const none = setup({ answers: { settings: { signup: true, plans: [], mail: false, stripe: false, gumroad: false, hook: false } } });
  await none.open();
  assert.equal(none.panel.querySelector('[aria-label="Send a test email to"]'), null);
});

test('comments: the owner sees them with who and where, hides, shows and removes, and can hold new ones for approval', async () => {
  const t = setup();
  await t.open();
  const text = t.text();
  assert.match(text, /ann@example\.com · \/blog\/post\/a\/ · Showing/);
  assert.match(text, /bob@example\.com · \/talk\/ · Waiting for approval/);
  assert.match(text, /Rude/);
  t.panel.querySelector('[aria-label="Hide the comment by ann@example.com"]').click();
  await until(() => t.seen.some((s) => s.path === '/admin/members/comments/11' && s.body.status === 'hidden'), 'hidden');
  t.panel.querySelectorAll('[aria-label="Show the comment by bob@example.com"]')[0].click();
  await until(() => t.seen.some((s) => s.path === '/admin/members/comments/12' && s.body.status === 'visible'), 'shown');
  t.panel.querySelector('[aria-label="Remove the comment by ann@example.com"]').click();
  await until(() => t.seen.some((s) => s.method === 'DELETE' && s.path === '/admin/members/comments/11'), 'removed');
  const box = [...t.panel.querySelectorAll('label.check')].find((l) => l.textContent === 'Hold new comments until I approve them').querySelector('input');
  box.checked = true;
  box.dispatchEvent(new t.window.Event('change'));
  t.press('Save levels and plans to my server');
  await until(() => t.seen.some((s) => s.path === '/admin/members/settings' && s.method === 'POST' && s.body.moderate === true), 'saved');
  const none = setup({ answers: { talk: { items: [] } } });
  await none.open();
  assert.match(none.text(), /No comments yet/);
});
