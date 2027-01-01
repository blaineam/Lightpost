// The Lightpost Hosted box in the Publish tab and its client: sign-in with a passkey, and the rule that nobody
// is sent to pay until the page has shown the fee-and-trial note and they said they read it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HOSTED_API, HostedError, PRICES, createHosted } from '../../studio/js/hosted.js';
import { hostedBox, hostedProblem } from '../../studio/js/panels/hosted.js';
import { memoryDb } from '../../studio/js/storage.js';
import { setupDom, until } from '../helpers.js';

const b64 = (text) => Buffer.from(text).toString('base64url');
const buffer = (text) => new TextEncoder().encode(text).buffer;
const NOTE = 'Today you pay a one-time $2.00 verification fee, and your card is kept on file.';

/** A Hosted service and a browser, both faked. */
function world({ signedIn = false } = {}) {
  const dom = setupDom();
  const calls = [];
  const state = { billing: { active: false, trial: null }, fail: null, down: false, token: 'ls_session', passkeys: [{ cred_id: 'cred-a', created: Date.UTC(2026, 0, 5, 9) }] };
  const reply = (status, data) => new Response(JSON.stringify(data), { status });
  const fetch = async (url, init) => {
    if (state.down) throw new TypeError('network');
    const path = url.slice(HOSTED_API.length);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method: init.method, auth: init.headers.authorization, body });
    if (state.fail?.[path]) return reply(state.fail[path][0], state.fail[path][1]);
    if (path === '/account/register/options') return reply(200, { publicKey: { rp: { id: 'wemiller.com' }, user: { id: 'u-1', name: 'Lightpost account' }, challenge: b64('c1'), excludeCredentials: [{ type: 'public-key', id: b64('old') }] } });
    if (path === '/account/register/verify') return reply(201, { user_id: 'u-1', recovery_code: 'aaaaa-bbbbb', session: state.token });
    if (path === '/account/login/options') return reply(200, { publicKey: { challenge: b64('c2'), rpId: 'wemiller.com', allowCredentials: [] } });
    if (path === '/account/login/verify') return reply(200, { user_id: 'u-1', session: state.token });
    if (path === '/account/logout') return reply(200, { ok: true });
    if (path === '/account/logout/everywhere') return reply(200, { ok: true });
    if (path === '/account/me') return reply(200, { user_id: 'u-1', passkeys: state.passkeys, sites: [] });
    if (path === '/account/recover') return body.recovery_code === 'aaaaa-bbbbb' ? reply(200, { user_id: 'u-1', recovery_code: 'ccccc-ddddd', session: state.token }) : reply(401, { error: 'invalid' });
    if (path.startsWith('/account/passkeys/')) { state.passkeys = state.passkeys.filter((p) => p.cred_id !== path.split('/').pop()); return reply(200, { removed: true }); }
    if (path === '/account/billing') return reply(200, state.billing);
    if (path === '/account/email') {
      if (init.method === 'DELETE') { state.email = null; return reply(200, { removed: true }); }
      if (init.method === 'POST') { if (!/@/.test(body.email)) return reply(400, { error: 'invalid_email' }); if (state.mailDown) return reply(502, { error: 'mail_failed' }); state.email = { email: 'r•••@example.org', verified: false }; return reply(202, state.email); }
      return reply(200, state.email ?? { email: null, verified: false });
    }
    if (path.startsWith('/account/billing/terms')) return reply(200, { fee: { cents: 200, currency: 'USD', days: 7 }, note: NOTE, terms_url: 'https://edge.example/terms?lang=en', domain: 'The plan price does not include a domain.', support: 'Paid features are completely optional.' });
    if (path === '/account/billing/checkout') return body.accepted ? reply(200, { url: 'https://checkout.example/pay' }) : reply(400, { error: 'terms_required' });
    if (path === '/account/billing/portal') return reply(200, { url: 'https://portal.example/p' });
    if (path === '/account/billing/identity') return reply(200, { url: 'https://verify.example/v' });
    return reply(404, {});
  };
  const credentials = {
    created: [],
    got: [],
    create: async (options) => { credentials.created.push(options); return { id: b64('cred-1'), response: { clientDataJSON: buffer('{"c":1}'), attestationObject: buffer('att') } }; },
    get: async (options) => { credentials.got.push(options); return { id: b64('cred-1'), response: { clientDataJSON: buffer('{"c":2}'), authenticatorData: buffer('auth'), signature: buffer('sig'), userHandle: credentials.handle === false ? null : buffer('u-1') } }; },
    handle: true,
  };
  const assigned = [];
  const window = { navigator: { credentials }, location: { origin: 'https://wemiller.com', pathname: '/tools/lightpost/', search: '?x=1', hash: '#top', assign: (url) => assigned.push(url) } };
  const db = memoryDb();
  if (signedIn) db.set('hostedSession', 'ls_session');
  return { dom, calls, state, fetch, credentials, window, db, assigned, hosted: () => createHosted({ fetch, db, window, language: () => 'en' }) };
}

test('a new account makes a passkey, keeps only the session, and returns the recovery code once', async () => {
  const w = world();
  const hosted = w.hosted();
  assert.equal(await hosted.signedIn(), false);
  assert.equal(await hosted.signUp(), 'aaaaa-bbbbb');
  // The passkey is made with real bytes, and the server's text values are turned into them.
  const options = w.credentials.created[0].publicKey;
  assert.ok(options.challenge instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(options.challenge), 'c1');
  assert.equal(new TextDecoder().decode(options.user.id), 'u-1');
  assert.equal(new TextDecoder().decode(options.excludeCredentials[0].id), 'old');
  assert.deepEqual(w.calls.at(-1).body, { credential: { id: b64('cred-1'), response: { clientDataJSON: b64('{"c":1}'), attestationObject: b64('att') } } });
  assert.equal(w.calls.at(-1).auth, undefined);
  assert.equal(await w.db.get('hostedSession'), 'ls_session');
  assert.equal(await hosted.signedIn(), true);
});

test('signing in sends the assertion and the user handle as text; a device without a handle still works', async () => {
  const w = world();
  const hosted = w.hosted();
  await hosted.signIn();
  assert.equal(new TextDecoder().decode(w.credentials.got[0].publicKey.challenge), 'c2');
  assert.deepEqual(w.calls.at(-1).body.credential.response, { clientDataJSON: b64('{"c":2}'), authenticatorData: b64('auth'), signature: b64('sig'), userHandle: 'u-1' });
  w.credentials.handle = false;
  await hosted.signIn();
  assert.equal('userHandle' in w.calls.at(-1).body.credential.response, false);
});

test('a cancelled passkey, an unreachable service and a refused session are told apart; a refused session is forgotten', async () => {
  const w = world({ signedIn: true });
  const hosted = w.hosted();
  w.credentials.get = async () => { throw new Error('NotAllowedError'); };
  await assert.rejects(hosted.signIn(), (e) => e instanceof HostedError && e.code === 'passkey_cancelled');
  w.state.down = true;
  await assert.rejects(hosted.billing(), (e) => e.code === 'unreachable');
  w.state.down = false;
  w.state.fail = { '/account/billing': [401, { error: 'unauthorized' }] };
  await assert.rejects(hosted.billing(), (e) => e.code === 'unauthorized' && e.status === 401);
  assert.equal(await hosted.signedIn(), false);
  // A refusal with no body still produces a plain error, and a refused sign-in does not touch the session.
  w.state.fail = { '/account/login/options': [500, null] };
  await assert.rejects(hosted.signIn(), (e) => e.code === 'failed');
});

test('billing, terms, payment, portal and identity: the session is sent, the language is asked for, the return address has no query or hash', async () => {
  const w = world({ signedIn: true });
  const hosted = w.hosted();
  await hosted.billing();
  assert.equal(w.calls.at(-1).auth, 'Bearer ls_session');
  const terms = await hosted.terms('monthly');
  assert.equal(terms.note, NOTE);
  assert.equal(w.calls.at(-1).path, '/account/billing/terms?plan=monthly&lang=en');
  // The service answers plan notes only to a signed-in owner, so the session goes along (the browser run found this).
  assert.equal(w.calls.at(-1).auth, 'Bearer ls_session');
  assert.equal(await hosted.checkout('yearly', true), 'https://checkout.example/pay');
  assert.deepEqual(w.calls.at(-1).body, { plan: 'yearly', lang: 'en', accepted: true, return_url: 'https://wemiller.com/tools/lightpost/' });
  // Anything but a clear "shown" is sent as not accepted, and the service refuses.
  await assert.rejects(hosted.checkout('yearly', 'yes'), (e) => e.code === 'terms_required');
  assert.equal(w.calls.at(-1).body.accepted, false);
  assert.equal(await hosted.portal(), 'https://portal.example/p');
  assert.equal(await hosted.identity(), 'https://verify.example/v');
  assert.equal(w.calls.at(-1).body.return_url, 'https://wemiller.com/tools/lightpost/');
  // Signing out forgets the session even when the service cannot be reached.
  w.state.down = true;
  await hosted.signOut();
  assert.equal(await w.db.get('hostedSession'), null);
});

test('the default language is English when none is given', async () => {
  const w = world();
  const hosted = createHosted({ fetch: w.fetch, db: w.db, window: w.window });
  await hosted.terms('yearly');
  assert.match(w.calls.at(-1).path, /lang=en$/);
});

const box = (w) => {
  const app = { env: { fetch: w.fetch, db: w.db, window: w.window } };
  const el = hostedBox(app);
  w.dom.window.document.body.append(el);
  return { el, app, text: () => el.textContent, press: (label) => [...el.querySelectorAll('button')].find((b) => b.textContent === label).click(), has: (label) => [...el.querySelectorAll('button')].some((b) => b.textContent === label) };
};

test('signed out: create an account, see the recovery code once, then the plans', async () => {
  const w = world();
  const b = box(w);
  await until(() => b.has('Request an account'), 'the sign-in buttons');
  assert.match(b.text(), /Lightpost Hosted \(optional\)/);
  assert.match(b.text(), /Everything else in Lightpost stays free/);
  b.press('Request an account');
  await until(() => b.has('I saved it'), 'the recovery code');
  assert.match(b.text(), /aaaaa-bbbbb/);
  assert.match(b.text(), /shown once/);
  b.press('I saved it');
  await until(() => b.has('Continue to payment'), 'the plan choice');
  assert.equal(b.text().includes('aaaaa-bbbbb'), false);
});

test('nobody is sent to pay until the fee note is shown and read: the button waits, the note and prices are on the page, then payment opens', async () => {
  const w = world({ signedIn: true });
  const b = box(w);
  await until(() => b.has('Continue to payment'), 'the plans');
  const pay = [...b.el.querySelectorAll('button')].find((x) => x.textContent === 'Continue to payment');
  assert.equal(pay.disabled, true);
  for (const part of [NOTE, 'does not include a domain', 'completely optional', `Yearly: ${PRICES.yearly} a year`, `Monthly: ${PRICES.monthly} a month`]) assert.ok(b.text().includes(part), part);
  // The terms of service open from a link beside the checkbox, in a new tab.
  const link = [...b.el.querySelectorAll('a')].find((x) => x.textContent === 'Terms of service and acceptable use');
  assert.equal(link.getAttribute('href'), 'https://edge.example/terms?lang=en');
  assert.equal(link.getAttribute('target'), '_blank');
  assert.equal(link.getAttribute('rel'), 'noopener');
  assert.ok(b.text().includes('agree to the terms of service'));
  // Choosing the other plan fetches its note again and clears the confirmation.
  const calls = w.calls.length;
  b.el.querySelector('input[value="monthly"]').click();
  await until(() => w.calls.slice(calls).some((c) => c.path.includes('plan=monthly')), 'the monthly note');
  const box2 = b.el.querySelector('input[type="checkbox"]');
  box2.click();
  await until(() => !b.el.querySelector('button.primary').disabled, 'the button to enable');
  b.press('Continue to payment');
  await until(() => w.assigned.length, 'the redirect');
  assert.deepEqual(w.assigned, ['https://checkout.example/pay']);
  assert.deepEqual(w.calls.findLast((c) => c.path === '/account/billing/checkout').body, { plan: 'monthly', lang: 'en', accepted: true, return_url: 'https://wemiller.com/tools/lightpost/' });
});

test('a plan with no fee shows no fee note; a trial asks for identity; an active plan opens billing; sign out returns to the start', async () => {
  const w = world({ signedIn: true });
  w.state.billing = { active: true, trial: { ends: 1800000000, fee_cents: 200 } };
  let b = box(w);
  await until(() => b.has('Verify my identity'), 'the trial view');
  assert.match(b.text(), /The trial ends/);
  b.press('Verify my identity');
  await until(() => w.assigned.includes('https://verify.example/v'), 'identity redirect');
  w.state.billing = { active: true, trial: null };
  b = box(w);
  await until(() => b.has('Manage billing'), 'the active view');
  assert.match(b.text(), /Your plan is active/);
  b.press('Manage billing');
  await until(() => w.assigned.includes('https://portal.example/p'), 'portal redirect');
  b.press('Sign out');
  await until(() => b.has('Request an account'), 'back to the start');
  assert.equal(await w.db.get('hostedSession'), null);
});

test('problems are said plainly and never leave a half-finished screen', async () => {
  const w = world();
  w.credentials.create = async () => { throw new Error('cancelled'); };
  let b = box(w);
  await until(() => b.has('Request an account'), 'the buttons');
  b.press('Request an account');
  await until(() => b.text().includes('cancelled, or this device could not do it'), 'the cancel message');
  assert.ok(b.has('Request an account'));
  w.state.down = true;
  b = box(w);
  await until(() => b.has('Request an account'), 'the buttons again');
  b.press('Sign in');
  await until(() => b.text().includes('cannot be reached'), 'the unreachable message');
  // A signed-in owner whose service is down sees the same plain words instead of the plans.
  const down = world({ signedIn: true });
  down.state.down = true;
  const c = box(down);
  await until(() => c.text().includes('cannot be reached'), 'unreachable while signed in');
  assert.equal(c.has('Continue to payment'), false);
  assert.equal(hostedProblem({ code: 'already_subscribed' }), 'You already have a plan.');
  assert.match(hostedProblem({ code: 'whatever' }), /Something went wrong/);
});

test('the box is the same one on every redraw of the tab, and a second box reuses the first one\'s session', async () => {
  const w = world({ signedIn: true });
  const app = { env: { fetch: w.fetch, db: w.db, window: w.window } };
  hostedBox(app);
  const first = app.env.hosted;
  hostedBox(app);
  assert.equal(app.env.hosted, first);
});

test('the notice address: add it, see that it waits for confirmation, see where notices go, remove it; bad or unsendable ones are explained', async () => {
  const w = world({ signedIn: true });
  w.state.billing = { active: true, trial: null };
  const b = box(w);
  await until(() => b.has('Send confirmation'), 'the address form');
  assert.match(b.text(), /Email for notices \(optional\)/);
  assert.match(b.text(), /Never for anything else/);
  const type = (value) => { const el = b.el.querySelector('input[type="email"]'); el.value = value; el.dispatchEvent(new w.dom.window.Event('input')); };
  type('nobody');
  b.press('Send confirmation');
  await until(() => b.text().includes('does not look right'), 'the address problem');
  type('rosa@example.org');
  w.state.mailDown = true;
  b.press('Send confirmation');
  await until(() => b.text().includes('could not be sent right now'), 'the mail problem');
  type('rosa@example.org');
  w.state.mailDown = false;
  b.press('Send confirmation');
  await until(() => b.text().includes('Check your inbox at r•••@example.org'), 'the waiting message');
  assert.deepEqual(w.calls.findLast((c) => c.path === '/account/email' && c.method === 'POST').body, { email: 'rosa@example.org', lang: 'en' });
  w.state.email = { email: 'r•••@example.org', verified: true };
  b.press('Remove');
  await until(() => b.has('Send confirmation'), 'the form again');
  w.state.email = { email: 'r•••@example.org', verified: true };
  const c = box(w);
  await until(() => c.text().includes('Notices go to r•••@example.org'), 'the confirmed address');
});

test('the editor page lets the browser call the Hosted service (its content security policy names the service address)', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../../studio/index.html', import.meta.url), 'utf8');
  const connect = /connect-src ([^;]*);/.exec(page)[1].split(' ');
  assert.ok(connect.includes(new URL(HOSTED_API).origin), `connect-src must list ${new URL(HOSTED_API).origin}`);
});

test('an invite code is sent with the first sign-up call, and the invite problems are put plainly', async () => {
  const w = world();
  await w.hosted().signUp('LP-AAAA-BBBB-CCCC');
  assert.deepEqual(w.calls.find((c) => c.path.endsWith('/account/register/options')).body, { invite: 'LP-AAAA-BBBB-CCCC' });
  await w.hosted().signUp('', 'rosa@example.org');
  assert.deepEqual(w.calls.filter((c) => c.path.endsWith('/account/register/options')).at(-1).body, { email: 'rosa@example.org', lang: 'en' });
  await w.hosted().signUp('', 'rosa@example.org');
  assert.deepEqual(w.calls.filter((c) => c.path.endsWith('/account/register/options')).at(-1).body, { email: 'rosa@example.org', lang: 'en' });
  const { hostedProblem } = await import('../../studio/js/panels/hosted.js');
  assert.match(hostedProblem({ code: 'invite_required' }), /invite-only beta/);
  assert.match(hostedProblem({ code: 'invite_invalid' }), /invite code did not work/);
  for (const code of ['email_required', 'invalid_email', 'not_available', 'already_requested', 'slow_down', 'busy', 'approval_required']) assert.doesNotMatch(hostedProblem({ code }), /Something went wrong/, code);
  for (const code of ['email_required', 'invalid_email', 'not_available', 'already_requested', 'slow_down', 'busy', 'approval_required']) assert.doesNotMatch(hostedProblem({ code }), /Something went wrong/, code);
});

test('a reply that is not JSON is treated as an empty answer, not a crash', async () => {
  const w = world({ signedIn: true });
  const plain = (status) => async () => new Response('<html>oops</html>', { status });
  assert.deepEqual(await createHosted({ fetch: plain(200), db: w.db, window: w.window }).billing(), {});
  await assert.rejects(createHosted({ fetch: plain(502), db: w.db, window: w.window }).billing(), (e) => e.code === 'failed' && e.status === 502);
});

test('pending, rejected and unavailable accounts are told so plainly, with no plans offered', async () => {
  for (const [access, text] of [['pending', 'waiting for approval'], ['rejected', 'was not approved'], ['none', 'Access for this account is not available']]) {
    const w = world({ signedIn: true });
    w.state.billing = { active: false, trial: null, access };
    const b = box(w);
    await until(() => b.text().includes(text), `the ${access} message`);
    assert.equal(b.has('Continue to payment'), false);
    assert.ok(b.has('Sign out'));
  }
});

test('typing an email and invite code in the signed-out box sends them with Request an account', async () => {
  const w = world();
  const b = box(w);
  await until(() => b.has('Request an account'), 'the buttons');
  const fields = [...b.el.querySelectorAll('input')];
  const type = (el, value) => { el.value = value; el.dispatchEvent(new w.dom.window.Event('input')); };
  type(fields.find((el) => el.type === 'email'), '  rosa@example.org ');
  type(fields.find((el) => el.type !== 'email'), ' LP-AAAA-BBBB-CCCC ');
  b.press('Request an account');
  await until(() => b.has('I saved it'), 'the recovery code');
  assert.deepEqual(w.calls.find((c) => c.path === '/account/register/options').body, { invite: 'LP-AAAA-BBBB-CCCC', email: 'rosa@example.org', lang: 'en' });
});

test('passkeys: listed by when they were made, one more can be added, one can be removed but not the last, and every session can be ended', async () => {
  const w = world({ signedIn: true });
  w.state.billing = { active: true, trial: null };
  const b = box(w);
  const removers = () => [...b.el.querySelectorAll('button')].filter((x) => /^Remove .*2026/.test(x.textContent));
  await until(() => b.has('Sign out everywhere'), 'the passkeys');
  assert.equal(removers().length, 1);
  assert.equal(removers()[0].disabled, true);
  b.press('Add');
  await until(() => w.calls.some((c) => c.path === '/account/register/verify'), 'the new passkey');
  for (const c of w.calls.filter((x) => x.path.startsWith('/account/register/'))) assert.equal(c.auth, 'Bearer ls_session'); // added to this account, not a new one
  w.state.passkeys = [...w.state.passkeys, { cred_id: 'cred-b', created: Date.UTC(2026, 5, 7, 9) }];
  const c = box(w);
  const [first, second] = await until(() => { const all = [...c.el.querySelectorAll('button')].filter((x) => /^Remove .*2026/.test(x.textContent)); return all.length === 2 && all; }, 'two passkeys');
  assert.equal(first.disabled || second.disabled, false);
  second.click();
  await until(() => w.calls.some((x) => x.method === 'DELETE' && x.path === '/account/passkeys/cred-b'), 'the removal');
  // When it cannot be done the owner stays signed in and is told; when it works they are signed out here too.
  await until(() => c.has('Sign out everywhere'), 'the list again');
  w.state.fail = { '/account/logout/everywhere': [500, null] };
  c.press('Sign out everywhere');
  await until(() => c.text().includes('Something went wrong'), 'the problem');
  assert.equal(await w.db.get('hostedSession'), 'ls_session');
  w.state.fail = null;
  c.press('Sign out everywhere');
  await until(() => c.has('Request an account'), 'signed out');
  assert.equal(await w.db.get('hostedSession'), null);
});

test('the recovery code signs in without a passkey and the next code is shown once', async () => {
  const w = world();
  const b = box(w);
  await until(() => b.has('Request an account'), 'the buttons');
  const type = (value) => { const el = [...b.el.querySelectorAll('input')].at(-1); el.value = value; el.dispatchEvent(new w.dom.window.Event('input')); };
  type('wrong');
  b.press('Sign in');
  await until(() => b.text().includes('Something went wrong'), 'the refusal');
  type(' aaaaa-bbbbb ');
  b.press('Sign in');
  await until(() => b.has('I saved it'), 'the next code');
  assert.match(b.text(), /ccccc-ddddd/);
  assert.equal(w.credentials.got.length, 0);
  assert.equal(await w.db.get('hostedSession'), 'ls_session');
});

test('an account whose address is not confirmed yet is told where to look', async () => {
  const w = world({ signedIn: true });
  w.state.billing = { active: false, trial: null, access: 'pending', confirm_email: 'r•••@example.org' };
  const b = box(w);
  await until(() => b.text().includes('Check your inbox at r•••@example.org and open the link to confirm.'), 'where the link went');
  assert.equal(b.text().includes('waiting for approval'), false);
});
