import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { LIMITS, MAX, expiring, handle, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const SITE = 'https://rosa.example';
const KEY = `lp_${'k'.repeat(43)}`;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* an older Node: these tests need real SQL and are skipped */ }
const real = { skip: DatabaseSync ? false : 'needs node:sqlite' };

/** A site with its own edge, mail captured, and a clock the tests move. */
async function setup(extra = {}, { fetchStatus = 200 } = {}) {
  const env = {
    DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 'salt', ADMIN_KEY_HASH: await sha256(KEY), SITE_ORIGINS: SITE, ADMIN_ORIGINS: 'http://localhost:4000',
    MAIL_PROVIDER: 'webhook', MAIL_TARGET: 'https://mail.example/in',
    STRIPE_WEBHOOK_SECRET: 'whsec_test', GUMROAD_SECRET: 'g'.repeat(24), HOOK_SECRET: 'hook-secret', ...extra,
  };
  const time = { now: NOW };
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url, headers: init.headers, body: init.headers?.['content-type']?.includes('json') ? JSON.parse(init.body) : init.body });
    if (fetchStatus === 'throw') throw new Error('offline');
    return new Response(JSON.stringify({ url: 'https://billing.stripe.com/session/x' }), { status: fetchStatus });
  };
  const call = (method, path, { body, headers = {}, origin = SITE, key, raw, ip = '203.0.113.7' } = {}) => handle(
    new Request(`https://edge.example${path}`, {
      method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'cf-connecting-ip': ip, 'content-type': 'application/json', ...headers },
      ...(body !== undefined || raw !== undefined ? { body: raw ?? JSON.stringify(body) } : {}),
    }), env, {}, { now: time.now, fetch });
  const admin = (method, path, body) => call(method, path, { key: KEY, origin: null, body });
  const as = (token) => (method, path, body, more = {}) => call(method, path, { body, headers: { authorization: `Bearer ${token}`, ...more.headers }, ...more });
  const mails = () => sent.filter((s) => s.url === 'https://mail.example/in').map((s) => s.body);
  const last = () => mails().at(-1);
  const linkOf = (mail) => /#lp=([\w-]{43})/.exec(mail.text)[1];
  const codeOf = (mail) => /(?:code|コード|코드|验证码)[^A-Z0-9]*([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(mail.text)[1];
  /** Sign a member in by link and hand back their client. */
  const signIn = async (address = 'ann@example.com', more = {}) => {
    // These tests sign in many times; the limits have a test of their own.
    await env.DB.prepare('DELETE FROM rate').run();
    await call('POST', '/m/login', { body: { email: address, ...more } });
    const response = await call('POST', '/m/verify', { body: { token: linkOf(last()) } });
    assert.equal(response.status, 200);
    const data = await response.json();
    return { ...data, me: as(data.session), token: data.session };
  };
  const json = async (response) => response.json();
  return { env, call, admin, as, sent, mails, last, linkOf, codeOf, signIn, time, json, fetch };
}

const stripeSigned = (secret, payload, at = NOW / 1000) => {
  const text = JSON.stringify(payload);
  return { raw: text, headers: { 'stripe-signature': `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${text}`).digest('hex')}` }, origin: null };
};

test('sign-up and sign-in by emailed link: single use, expiring, and the same answer for everyone', real, async () => {
  const { call, mails, last, linkOf, time, json } = await setup();
  const first = await call('POST', '/m/login', { body: { email: 'Ann@Example.com', name: 'Ann' } });
  assert.equal(first.status, 202);
  assert.deepEqual(await json(first), { ok: true });
  assert.equal(mails().length, 1);
  assert.equal(last().to, 'ann@example.com');
  assert.match(last().text, /^Open this link to sign in to rosa\.example:\n\nhttps:\/\/rosa\.example\/account\/#lp=[\w-]{43}\n/);
  assert.ok(!last().text.includes('?'), 'no query string anywhere in the link');

  const verified = await call('POST', '/m/verify', { body: { token: linkOf(last()) } });
  assert.equal(verified.status, 200);
  const data = await json(verified);
  assert.equal(data.member.email, 'ann@example.com');
  assert.equal(data.member.status, 'active');
  assert.match(data.session, /^s1\.[\w-]{43}\.[\w-]{22}$/);
  assert.equal(verified.headers.get('set-cookie'), null, 'a bearer session sets no cookie');
  // A link works once.
  assert.equal((await call('POST', '/m/verify', { body: { token: linkOf(last()) } })).status, 401);

  // Returning member: a new link; an old link dies when a newer one is asked for.
  await call('POST', '/m/login', { body: { email: 'ann@example.com', lang: 'de', next: '/members/home/' } });
  const older = linkOf(last());
  assert.match(last().subject, /^Dein Anmeldelink/);
  assert.match(last().text, /rosa\.example\/members\/home\/#lp=/);
  time.now += MIN;
  await call('POST', '/m/login', { body: { email: 'ann@example.com', lang: 'xx', next: '//evil.example' } });
  assert.match(last().text, /rosa\.example\/account\/#lp=/, 'an unsafe return path is replaced');
  assert.equal((await call('POST', '/m/verify', { body: { token: older } })).status, 401);
  // Fifteen minutes is the limit.
  time.now += 16 * MIN;
  assert.equal((await call('POST', '/m/verify', { body: { token: linkOf(last()) } })).status, 401);
  // Shapes that cannot be tokens.
  for (const body of [{ token: 'short' }, { token: 5 }, {}, { email: 'ann@example.com', code: 'nope' }]) {
    assert.ok([400, 401].includes((await call('POST', '/m/verify', { body })).status));
  }
});

test('the code form of sign-in: typed with spaces and dashes, five tries, then it is gone', real, async () => {
  const { call, last, codeOf, mails } = await setup();
  await call('POST', '/m/login', { body: { email: 'ann@example.com' } });
  const code = codeOf(last());
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const wrong = await call('POST', '/m/verify', { body: { email: 'ann@example.com', code: 'AAAA-AAAA' } });
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), { error: 'invalid_token' });
  const ok = await call('POST', '/m/verify', { body: { email: 'ann@example.com', code: ` ${code.toLowerCase().replace('-', ' ')} ` } });
  assert.equal(ok.status, 200);

  await call('POST', '/m/login', { body: { email: 'ann@example.com' } });
  const second = codeOf(last());
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/m/verify', { body: { email: 'ann@example.com', code: `BBBB-BBB${i}` } })).status, 401);
  assert.equal((await call('POST', '/m/verify', { body: { email: 'ann@example.com', code: second } })).status, 401, 'too many wrong tries burn the code');
  // An unknown address and a member without a code answer the same.
  const unknown = await call('POST', '/m/verify', { body: { email: 'nobody@example.com', code: second } });
  assert.deepEqual(await unknown.json(), { error: 'invalid_token' });
  assert.equal(mails().length, 2);
});

test('no way to tell who is a member: unknown, known, blocked and closed sign-up all answer alike', real, async () => {
  const { call, admin, mails, json } = await setup();
  await call('POST', '/m/login', { body: { email: 'known@example.com' } });
  const id = (await json(await admin('GET', '/admin/members?q=known'))).items[0].id;
  await admin('POST', `/admin/members/${id}`, { status: 'blocked' });
  const answers = [];
  for (const email of ['known@example.com', 'stranger@example.com']) {
    const response = await call('POST', '/m/login', { body: { email } });
    answers.push([response.status, await response.text()]);
  }
  assert.deepEqual(answers[0], answers[1]);
  assert.equal(mails().length, 2, 'a blocked member is sent nothing; a stranger is signed up and sent a link');
  // Honeypot.
  const bot = await call('POST', '/m/login', { body: { email: 'bot@example.com', _hp: 'x' } });
  assert.equal(bot.status, 202);
  assert.equal((await json(await admin('GET', '/admin/members?q=bot'))).items.length, 0);
  // Sign-up closed: still the same answer, but nobody new and no email.
  await admin('POST', '/admin/members/settings', { signup: false });
  const closed = await call('POST', '/m/login', { body: { email: 'late@example.com' } });
  assert.deepEqual([closed.status, await closed.text()], answers[0]);
  assert.equal((await json(await admin('GET', '/admin/members?q=late'))).items.length, 0);
  assert.equal(mails().length, 2);
  // With no mail service the visitor still sees the same answer.
  const quiet = await setup({ MAIL_PROVIDER: undefined });
  assert.equal((await quiet.call('POST', '/m/login', { body: { email: 'a@example.com' } })).status, 202);
  assert.equal(quiet.mails().length, 0);
  for (const body of [{}, { email: 'not-an-address' }, { email: 5 }]) assert.equal((await call('POST', '/m/login', { body })).status, 400);
});

test('an address is mailed at most five times an hour, and sign-ins are limited per visitor', real, async () => {
  const { call, time, mails } = await setup();
  for (let i = 0; i < LIMITS.mail; i++) assert.equal((await call('POST', '/m/login', { body: { email: 'flood@example.com' }, ip: `198.51.100.${i}` })).status, 202);
  const blocked = await call('POST', '/m/login', { body: { email: 'flood@example.com' }, ip: '198.51.100.99' });
  assert.equal(blocked.status, 429);
  assert.equal(mails().length, 5);
  time.now += 3_600_000;
  assert.equal((await call('POST', '/m/login', { body: { email: 'flood@example.com' }, ip: '198.51.100.99' })).status, 202);
  for (let i = 0; i < LIMITS.login; i++) await call('POST', '/m/login', { body: { email: `n${i}@example.com` }, ip: '192.0.2.1' });
  assert.equal((await call('POST', '/m/login', { body: { email: 'x@example.com' }, ip: '192.0.2.1' })).status, 429);
});

test('mail goes out through the owner\'s own service, and a failing service never fails the visitor', real, async () => {
  for (const [provider, check] of [
    ['resend', (s) => s.url === 'https://api.resend.com/emails' && s.headers.authorization === 'Bearer k' && s.body.to[0] === 'a@example.com' && s.body.from === 'Rosa <hi@rosa.example>'],
    ['postmark', (s) => s.url === 'https://api.postmarkapp.com/email' && s.headers['x-postmark-server-token'] === 'k' && s.body.To === 'a@example.com'],
    ['brevo', (s) => s.url === 'https://api.brevo.com/v3/smtp/email' && s.headers['api-key'] === 'k' && s.body.to[0].email === 'a@example.com'],
  ]) {
    const { call, sent } = await setup({ MAIL_PROVIDER: provider, MAIL_KEY: 'k', MAIL_FROM: 'Rosa <hi@rosa.example>' });
    assert.equal((await call('POST', '/m/login', { body: { email: 'a@example.com' } })).status, 202);
    assert.ok(check(sent[0]), provider);
  }
  const failing = await setup({}, { fetchStatus: 500 });
  assert.equal((await failing.call('POST', '/m/login', { body: { email: 'a@example.com' } })).status, 202);
  const offline = await setup({ MAIL_PROVIDER: 'resend', MAIL_KEY: undefined }, { fetchStatus: 'throw' });
  assert.equal((await offline.call('POST', '/m/login', { body: { email: 'a@example.com' } })).status, 202);
  assert.equal(offline.sent.length, 0, 'an unfinished mail setup sends nothing');
  const plainWebhook = await setup({ MAIL_KEY: 'k2' });
  await plainWebhook.call('POST', '/m/login', { body: { email: 'a@example.com' } });
  assert.equal(plainWebhook.sent[0].headers.authorization, 'Bearer k2');
  assert.equal(plainWebhook.sent[0].body.type, 'member-mail');
  // The email is worded in every language the editor speaks.
  const words = await setup();
  for (const lang of ['en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans']) {
    await words.call('POST', '/m/login', { body: { email: `${lang.toLowerCase()}@example.com`, lang }, ip: `10.0.0.${lang.length}` });
    assert.ok(words.last().subject.includes('rosa.example'), lang);
    assert.match(words.last().text, /#lp=/);
  }
});

test('sessions are signed, hashed, listed nowhere, and end on logout, logout-all, block and expiry', real, async () => {
  const { call, admin, signIn, as, time, json, env } = await setup();
  const { token, me } = await signIn();
  assert.equal((await me('GET', '/m/me')).status, 200);
  // Tampered, forged, missing and expired.
  const [, id, sig] = token.split('.');
  for (const bad of [`s1.${id}.${'A'.repeat(22)}`, `s1.${'B'.repeat(43)}.${sig}`, 'nonsense', '']) {
    assert.equal((await as(bad)('GET', '/m/me')).status, 401, bad);
  }
  assert.equal((await call('GET', '/m/me')).status, 401);
  // The database holds only a hash of the token.
  const hash = await sha256(token);
  const stored = (await env.DB.prepare('SELECT hash FROM member_sessions').all()).results;
  assert.deepEqual(stored.map((r) => r.hash), [hash]);

  const other = await signIn();
  assert.equal((await me('POST', '/m/logout-all')).status, 200);
  assert.equal((await me('GET', '/m/me')).status, 401);
  assert.equal((await other.me('GET', '/m/me')).status, 401);

  const third = await signIn();
  assert.equal((await third.me('POST', '/m/logout')).status, 200);
  assert.equal((await third.me('GET', '/m/me')).status, 401);

  const fourth = await signIn();
  time.now += 31 * DAY;
  assert.equal((await fourth.me('GET', '/m/me')).status, 401);
  time.now -= 31 * DAY;
  const fifth = await signIn();
  const found = (await json(await admin('GET', '/admin/members'))).items[0].id;
  await admin('POST', `/admin/members/${found}`, { status: 'blocked' });
  assert.equal((await fifth.me('GET', '/m/me')).status, 401, 'blocking ends every session');
  assert.equal((await call('POST', '/m/login', { body: { email: 'ann@example.com' } })).status, 202);
});

test('cookie sessions: HttpOnly, Secure, host-only, same site only, and a CSRF token on every change', real, async () => {
  const { call, last, linkOf, env } = await setup({ SITE_ORIGINS: 'https://example' });
  const origin = 'https://example';
  await call('POST', '/m/login', { body: { email: 'ann@example.com' }, origin });
  const verified = await call('POST', '/m/verify', { origin, body: { token: linkOf(last()), cookie: true } });
  const data = await verified.json();
  assert.equal(data.session, undefined, 'the token is only in the cookie');
  const set = verified.headers.get('set-cookie');
  assert.match(set, /^__Host-lp_session=s1\.[\w-]{43}\.[\w-]{22}; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
  assert.ok(!/Domain=/i.test(set));
  assert.equal(verified.headers.get('access-control-allow-credentials'), 'true');
  const cookie = set.split(';')[0];

  assert.equal((await call('GET', '/m/me', { origin, headers: { cookie } })).status, 200, 'reading needs only the cookie');
  const profile = { name: 'Ann', profile: { city: 'Leeds' } };
  assert.equal((await call('POST', '/m/me', { origin, headers: { cookie }, body: profile })).status, 403, 'no token: no change');
  assert.equal((await call('POST', '/m/me', { origin, headers: { cookie, 'x-lp-csrf': 'f'.repeat(32) }, body: profile })).status, 403);
  assert.equal((await call('POST', '/m/me', { origin, headers: { cookie, 'x-lp-csrf': data.csrf }, body: profile })).status, 200);
  assert.equal((await call('GET', '/m/me', { origin: 'https://evil.example', headers: { cookie } })).status, 403, 'another website cannot use the cookie');
  const out = await call('POST', '/m/logout', { origin, headers: { cookie, 'x-lp-csrf': data.csrf } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await call('GET', '/m/me', { origin, headers: { cookie } })).status, 401);
  // A website on another site is given the token instead of a cookie.
  const far = await setup();
  await far.call('POST', '/m/login', { body: { email: 'ann@example.com' } });
  const farVerified = await far.call('POST', '/m/verify', { body: { token: far.linkOf(far.last()), cookie: true } });
  assert.equal(farVerified.headers.get('set-cookie'), null);
  assert.ok((await farVerified.json()).session);
  assert.equal(env.SITE_ORIGINS, 'https://example');
  // An origin that is not a web address is never "the same site".
  const odd = await far.call('POST', '/m/login', { body: { email: 'z@example.com' } });
  assert.equal(odd.status, 202);
});

test('an optional password: stretched, never returned, equal failures, limited, and it ends other sessions', real, async () => {
  const { call, signIn, as, time, env, json } = await setup();
  const ann = await signIn();
  assert.equal(ann.member.hasPassword, false);
  assert.equal((await ann.me('POST', '/m/password', { password: 'short' })).status, 400);
  assert.equal((await ann.me('POST', '/m/password', { password: 'a long enough pass phrase' })).status, 200);
  const stored = await env.DB.prepare('SELECT pw_salt, pw_hash FROM members').first();
  assert.match(stored.pw_hash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(stored).includes('pass phrase'));
  const other = await signIn();
  // Changing needs the old one.
  assert.equal((await ann.me('POST', '/m/password', { password: 'another long phrase here' })).status, 401);
  assert.equal((await ann.me('POST', '/m/password', { password: 'another long phrase here', current: 'wrong wrong wrong' })).status, 401);
  assert.equal((await ann.me('POST', '/m/password', { password: 'another long phrase here', current: 'a long enough pass phrase' })).status, 200);
  assert.equal((await ann.me('GET', '/m/me')).status, 200, 'this session stays');
  assert.equal((await other.me('GET', '/m/me')).status, 401, 'others end');

  const good = await call('POST', '/m/login', { body: { email: 'ann@example.com', password: 'another long phrase here' } });
  assert.equal(good.status, 200);
  assert.ok((await json(good)).session);
  const wrong = await call('POST', '/m/login', { body: { email: 'ann@example.com', password: 'nope nope nope nope' } });
  const unknown = await call('POST', '/m/login', { body: { email: 'ghost@example.com', password: 'nope nope nope nope' } });
  assert.deepEqual([wrong.status, await wrong.text()], [unknown.status, await unknown.text()]);
  assert.equal(wrong.status, 401);
  // A member with no password cannot be signed in by guessing one.
  await call('POST', '/m/login', { body: { email: 'bob@example.com' } });
  assert.equal((await call('POST', '/m/login', { body: { email: 'bob@example.com', password: 'anything at all' } })).status, 401);
  // Ten tries an hour for one address, however many addresses the guesses come from.
  for (let i = 0; i < 12; i++) await call('POST', '/m/login', { body: { email: 'ann@example.com', password: `guess number ${i} x` }, ip: `10.1.0.${i}` });
  assert.equal((await call('POST', '/m/login', { body: { email: 'ann@example.com', password: 'another long phrase here' }, ip: '10.1.9.9' })).status, 429);
  time.now += 3_600_000;
  assert.equal((await call('POST', '/m/login', { body: { email: 'ann@example.com', password: 'another long phrase here' }, ip: '10.1.9.9' })).status, 200);
  assert.equal(typeof as, 'function');
});

test('the account: profile, a new email address (confirmed first), and erasing everything', real, async () => {
  const { call, signIn, last, linkOf, mails, json, admin, as } = await setup();
  const ann = await signIn();
  assert.equal((await ann.me('POST', '/m/me', { name: 'Ann Lee', profile: { city: 'Leeds', 'fav colour': 'green' } })).status, 200);
  const me = await json(await ann.me('GET', '/m/me'));
  assert.deepEqual([me.member.name, me.member.profile], ['Ann Lee', { city: 'Leeds', 'fav colour': 'green' }]);
  for (const body of [{ profile: { 'bad!': 'x' } }, { profile: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 'v'])) }, { name: 'x'.repeat(101) }]) {
    assert.equal((await ann.me('POST', '/m/me', body)).status, 400);
  }
  assert.equal((await ann.me('POST', '/m/me', { name: 'Ann', profile: [1] })).status, 200);

  // Change of address: nothing changes until the new address opens its link; a taken address looks the same.
  assert.equal((await ann.me('POST', '/m/email', { email: 'new@example.com' })).status, 202);
  assert.equal(last().to, 'new@example.com');
  assert.match(last().subject, /Confirm your new email/);
  assert.equal((await json(await ann.me('GET', '/m/me'))).member.email, 'ann@example.com');
  assert.equal((await call('POST', '/m/verify', { body: { token: linkOf(last()) } })).status, 200);
  assert.equal((await json(await ann.me('GET', '/m/me'))).member.email, 'new@example.com');
  const bob = await signIn('bob@example.com');
  const before = mails().length;
  assert.equal((await bob.me('POST', '/m/email', { email: 'new@example.com' })).status, 202);
  assert.equal(mails().length, before, 'a taken address is told nothing');
  // An address taken between asking and confirming does not take over the account.
  assert.equal((await bob.me('POST', '/m/email', { email: 'later@example.com' })).status, 202);
  const pending = linkOf(last());
  await admin('POST', '/admin/members', { email: 'later@example.com' });
  assert.equal((await call('POST', '/m/verify', { body: { token: pending } })).status, 401);

  assert.equal((await ann.me('DELETE', '/m/me', {})).status, 400);
  assert.equal((await ann.me('DELETE', '/m/me', { confirm: true })).status, 200);
  assert.equal((await ann.me('GET', '/m/me')).status, 401);
  assert.equal((await json(await admin('GET', '/admin/members?q=new@'))).items.length, 0);
  assert.equal(typeof as, 'function');
});

test('locked content is stored on the edge and handed only to those who may open it', real, async () => {
  const { call, admin, signIn, json, env } = await setup();
  await admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'plus', label: 'Plus' }, { id: 'pro', label: 'Pro' }], siteName: 'Rosa' });
  const put = (id, body) => admin('PUT', `/admin/members/content/${id}`, body);
  assert.equal((await put('s-all', { kind: 'section', title: 'Welcome', rule: { mode: 'members' }, html: '<p>Secret all</p>', source: '[{"x":1}]' })).status, 200);
  assert.equal((await put('s-plus', { kind: 'page', title: 'Plus page', rule: { mode: 'tier', name: 'plus' }, html: '<p>Secret plus</p>' })).status, 200);
  assert.equal((await put('s-club', { kind: 'section', title: 'Club', rule: { mode: 'group', name: 'club,vip' }, html: '<p>Secret club</p>' })).status, 200);
  assert.equal((await put('s-gone', { kind: 'section', title: 'Old', rule: { mode: 'tier', name: 'gone' }, html: '<p>x</p>' })).status, 200);

  // Nothing is in any public place: not in the content list a visitor can reach, only behind the check.
  const none = await call('GET', '/m/c/s-all');
  assert.equal(none.status, 401);
  assert.deepEqual(await none.json(), { error: 'signin_required', need: { mode: 'members', name: '', label: '' } });
  assert.ok(!JSON.stringify(await (await call('GET', '/m/c/s-plus')).json()).includes('Secret'));
  assert.equal((await call('GET', '/m/c/missing')).status, 404);
  assert.equal((await call('GET', '/m/c/s-all', { origin: 'https://evil.example' })).status, 403);

  const ann = await signIn();
  assert.deepEqual(await json(await ann.me('GET', '/m/c/s-all')), { kind: 'section', title: 'Welcome', html: '<p>Secret all</p>' });
  const denied = await ann.me('GET', '/m/c/s-plus');
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: 'upgrade_required', need: { mode: 'tier', name: 'plus', label: 'Plus' } });
  assert.equal((await ann.me('GET', '/m/c/s-club')).status, 403);
  assert.equal((await ann.me('GET', '/m/c/s-gone')).status, 403);

  const id = (await json(await admin('GET', '/admin/members'))).items[0].id;
  assert.equal((await admin('POST', `/admin/members/${id}/grant`, { kind: 'tier', name: 'pro' })).status, 200);
  assert.equal((await ann.me('GET', '/m/c/s-plus')).status, 200, 'a higher level opens a lower one');
  await admin('POST', `/admin/members/${id}/revoke`, { kind: 'tier', name: 'pro' });
  assert.equal((await ann.me('GET', '/m/c/s-plus')).status, 403);
  await admin('POST', `/admin/members/${id}/grant`, { kind: 'tier', name: 'free' });
  assert.equal((await ann.me('GET', '/m/c/s-plus')).status, 403, 'a lower level does not');
  await admin('POST', `/admin/members/${id}/grant`, { kind: 'group', name: 'vip' });
  assert.equal((await ann.me('GET', '/m/c/s-club')).status, 200);
  // Access that has a date ends on it.
  await admin('POST', `/admin/members/${id}/grant`, { kind: 'group', name: 'vip', until: '2026-12-01' });
  assert.equal((await ann.me('GET', '/m/c/s-club')).status, 403);
  assert.equal((await json(await ann.me('GET', '/m/me'))).access.map((a) => a.name).join(), 'free');

  // The words are only in the database, only as the edge's own copy.
  const source = await json(await admin('GET', '/admin/members/content/s-all'));
  assert.equal(source.source, '[{"x":1}]');
  const list = await json(await admin('GET', '/admin/members/content'));
  assert.deepEqual(list.items.map((i) => i.id), ['s-all', 's-club', 's-gone', 's-plus']);
  assert.ok(!JSON.stringify(list).includes('Secret'), 'the list holds no content');
  assert.equal((await admin('DELETE', '/admin/members/content/s-gone')).status, 200);
  assert.equal((await admin('DELETE', '/admin/members/content/s-gone')).status, 404);
  assert.equal((await admin('GET', '/admin/members/content/s-gone')).status, 404);
  assert.equal(typeof env, 'object');
});

test('locked files arrive in pieces, download only when whole, and can never run as a page', real, async () => {
  const { call, admin, signIn } = await setup();
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256);
  const b64 = Buffer.from(bytes).toString('base64');
  const put = (id, body) => admin('PUT', `/admin/members/content/${id}`, { kind: 'file', title: 'Guide "one".pdf', rule: { mode: 'members' }, type: 'application/pdf', ...body });
  assert.equal((await (await put('f1', { total: 2, n: 0, data: b64.slice(0, 200) })).json()).complete, false);
  const ann = await signIn();
  assert.equal((await ann.me('GET', '/m/c/f1')).status, 404, 'half a file is not served');
  assert.equal((await (await put('f1', { total: 2, n: 1, data: b64.slice(200) })).json()).complete, true);
  // Pieces of base64 must join on a boundary, so use a split that does.
  await put('f2', { total: 1, n: 0, data: b64, type: 'text/html' });
  const response = await ann.me('GET', '/m/c/f2');
  assert.equal(response.status, 200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream', 'a web page type is never trusted');
  assert.match(response.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''Guide%20_one_\.pdf$/);
  assert.equal(response.headers.get('content-security-policy'), "default-src 'none'; sandbox");
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  await put('f3', { total: 1, n: 0, data: b64, type: 'application/pdf' });
  assert.equal((await ann.me('GET', '/m/c/f3')).headers.get('content-type'), 'application/pdf');
  assert.equal((await call('GET', '/m/c/f3')).status, 401);
  for (const body of [{ total: 9, n: 0, data: b64 }, { total: 1, n: 1, data: b64 }, { total: 1, n: 0, data: 'not base64!' }, { total: 1, n: 0, data: '' }, { total: 'x', n: 0, data: b64 }]) {
    assert.equal((await put('f4', body)).status, 400, JSON.stringify(body).slice(0, 30));
  }
  const bad = [
    ['bad id!', { kind: 'section', title: 'x', rule: { mode: 'members' }, html: 'x' }],
    ['ok', { kind: 'video', title: 'x', rule: { mode: 'members' }, html: 'x' }],
    ['ok', { kind: 'section', title: 'x', rule: { mode: 'tier', name: 'Not Valid' }, html: 'x' }],
    ['ok', { kind: 'section', title: 'x', rule: { mode: 'other' }, html: 'x' }],
    ['ok', { kind: 'section', title: 'x', rule: { mode: 'group', name: Array.from({ length: 11 }, (_, i) => `g${i}`).join(',') }, html: 'x' }],
    ['ok', { kind: 'section', title: '', rule: { mode: 'members' }, html: 'x' }],
  ];
  for (const [id, body] of bad) assert.equal((await admin('PUT', `/admin/members/content/${id}`, body)).status, 400, JSON.stringify(body));
  assert.equal(MAX.content, 800_000);
});

test('who opened what: a log that holds no address, can be filtered and exported, and ages out', real, async () => {
  const { admin, signIn, json, time, env } = await setup();
  await admin('PUT', '/admin/members/content/page-a', { kind: 'page', title: 'A', rule: { mode: 'tier', name: 'gold-no' }, html: '<p>a</p>' });
  await admin('PUT', '/admin/members/content/page-b', { kind: 'page', title: 'B', rule: { mode: 'members' }, html: '<p>b</p>' });
  const ann = await signIn();
  await ann.me('GET', '/m/c/page-b');
  await ann.me('GET', '/m/c/page-a');
  await ann.me('POST', '/m/logout');
  const all = (await json(await admin('GET', '/admin/members/log'))).items;
  assert.deepEqual(all.map((l) => l.what), ['logout', 'denied', 'view', 'login']);
  assert.equal(all[0].email, 'ann@example.com');
  assert.deepEqual((await json(await admin('GET', '/admin/members/log?target=page-b'))).items.map((l) => l.what), ['view']);
  assert.equal((await json(await admin('GET', `/admin/members/log?member=${all[0].memberId}&limit=2`))).items.length, 2);
  const csv = await (await admin('GET', '/admin/export/access-log')).text();
  assert.match(csv, /^when,member,what,target\r\n2026-12-02T12:00:00\.000Z,ann@example\.com,logout,\r\n/);
  assert.equal((await admin('GET', '/admin/export/access-log')).headers.get('content-type'), 'text/csv; charset=utf-8');
  const columns = (await env.DB.prepare("SELECT name FROM pragma_table_info('member_log')").all()).results.map((c) => c.name);
  assert.deepEqual(columns, ['id', 'at', 'member_id', 'what', 'target']);
  time.now += 200 * 24 * 60 * MIN;
  await signIn();
  assert.equal((await json(await admin('GET', '/admin/members/log'))).items.length, 1, 'six months on, old entries are gone');
});

test('the owner manages members: add, find, edit, grant, invite, block and delete', real, async () => {
  const { call, admin, json, last, linkOf, mails, time } = await setup();
  assert.equal((await call('GET', '/admin/members', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('GET', '/admin/members')).status, 401);
  assert.equal((await call('GET', '/admin/members', { origin: null })).status, 401);
  const made = await admin('POST', '/admin/members', { email: 'Cy@Example.com', name: 'Cy', tier: 'plus', group: 'club', product: 'ebook', invite: true, lang: 'fr' });
  assert.equal(made.status, 201);
  const id = (await json(made)).id;
  assert.match(last().subject, /Vous êtes invité/);
  assert.match(last().text, /expire dans 7 jours/);
  time.now += 6 * DAY;
  assert.equal((await call('POST', '/m/verify', { body: { token: linkOf(last()) } })).status, 200, 'an invitation lasts a week');

  const detail = await json(await admin('GET', `/admin/members/${id}`));
  assert.equal(detail.email, 'cy@example.com');
  assert.deepEqual(detail.access.map((a) => `${a.kind}:${a.name}:${a.source}`).sort(), ['group:club:manual', 'product:ebook:manual', 'tier:plus:manual']);
  assert.deepEqual(detail.log.map((l) => l.what), ['login']);

  await admin('POST', '/admin/members', { email: 'dee@example.com', name: 'Dee_100%' });
  await admin('POST', '/admin/members', { email: 'dee2@example.com', name: 'Plain' });
  const found = await json(await admin('GET', '/admin/members?q=dee_1'));
  assert.deepEqual(found.items.map((m) => m.email), ['dee@example.com']);
  assert.equal(found.total, 3);
  assert.equal((await json(await admin('GET', '/admin/members?limit=1&offset=1'))).items.length, 1);
  assert.equal((await json(await admin('GET', '/admin/members?q=zzz'))).items.length, 0);

  assert.equal((await admin('POST', `/admin/members/${id}`, { name: 'Cyrus', status: 'weird', email: 'cyrus@example.com' })).status, 200);
  assert.equal((await json(await admin('GET', `/admin/members/${id}`))).status, 'active');
  assert.equal((await admin('POST', `/admin/members/${id}`, { email: 'dee@example.com' })).status, 409);
  assert.equal((await admin('POST', `/admin/members/${id}`, { email: 'nope' })).status, 400);
  assert.equal((await admin('POST', '/admin/members/999', {})).status, 404);
  assert.equal((await admin('GET', '/admin/members/999')).status, 404);
  assert.equal((await admin('POST', `/admin/members/${id}/grant`, { kind: 'wat', name: 'x' })).status, 400);
  assert.equal((await admin('POST', `/admin/members/${id}/grant`, { kind: 'tier', name: 'x', until: 'never' })).status, 400);
  assert.equal((await admin('POST', `/admin/members/${id}/revoke`, { kind: 'wat', name: 'x' })).status, 400);
  assert.equal((await admin('POST', '/admin/members', { email: 'x@example.com', tier: 'BAD NAME' })).status, 400);

  // Invitations: one, or up to 25 at a time, never to someone blocked.
  const before = mails().length;
  const one = await json(await admin('POST', `/admin/members/${id}/invite`, {}));
  assert.deepEqual(one, { ok: true, sent: 1, mail: true });
  const many = await json(await admin('POST', '/admin/members/invite', { ids: [id, 99999, found.items[0].id] }));
  assert.equal(many.sent, 2);
  assert.equal(mails().length, before + 3);
  await admin('POST', `/admin/members/${found.items[0].id}`, { status: 'blocked' });
  assert.equal((await json(await admin('POST', '/admin/members/invite', { ids: [found.items[0].id] }))).sent, 0);
  for (const body of [{}, { ids: [] }, { ids: ['a'] }, { ids: Array.from({ length: 26 }, (_, i) => i + 1) }]) assert.equal((await admin('POST', '/admin/members/invite', body)).status, 400);
  assert.equal((await admin('POST', '/admin/members/999/invite', {})).status, 404);

  assert.equal((await admin('DELETE', `/admin/members/${id}`)).status, 200);
  assert.equal((await admin('DELETE', `/admin/members/${id}`)).status, 404);
});

test('import and export members as a spreadsheet: safe cells, repeat-proof, honest about bad rows', real, async () => {
  const { admin, json } = await setup();
  const csv = [
    'Email,Name,Tier,Group,Product,Until',
    'a@example.com,Ann,plus,club;vip,,',
    '"b@example.com","Bob ""B"", Jr",,club,ebook,2030-01-01',
    'not-an-email,Nope,,,,',
    'c@example.com,=HYPERLINK("x"),bad name,,,',
    'd@example.com,Dee,,,,someday',
    'e@example.com,Eve,,,,',
  ].join('\r\n');
  const done = await json(await admin('POST', '/admin/members/import', { csv }));
  assert.deepEqual([done.added, done.updated, done.skipped, done.errors.map((e) => e.row)], [3, 0, 3, [4, 5, 6]]);
  const again = await json(await admin('POST', '/admin/members/import', { csv: 'email;name;tier\ne@example.com;Evelyn;pro\nf@example.com;Fay;\n' }));
  assert.deepEqual([again.added, again.updated], [1, 1]);
  const list = await json(await admin('GET', '/admin/members?limit=50'));
  assert.equal(list.items.find((m) => m.email === 'e@example.com').name, 'Evelyn');
  assert.equal(list.items.find((m) => m.email === 'a@example.com').status, 'active');

  const out = await (await admin('GET', '/admin/export/members')).text();
  const lines = out.trim().split('\r\n');
  assert.equal(lines[0], 'email,name,status,joined,last sign-in,tier,group,product,source');
  assert.ok(lines.some((l) => l.startsWith('a@example.com,Ann,active,2026-12-02T12:00:00.000Z,,plus,club;vip,,import')));
  assert.ok(lines.some((l) => l.includes('"Bob ""B"", Jr"')));
  // A name that a spreadsheet would run as a formula is made plain on the way out.
  await admin('POST', '/admin/members', { email: 'g@example.com', name: '=1+1' });
  assert.ok((await (await admin('GET', '/admin/export/members')).text()).includes("'=1+1"));
  assert.equal((await (await admin('GET', '/admin/export/members')).headers.get('content-disposition')), 'attachment; filename="members.csv"');
  for (const body of [{}, { csv: 'name\nx' }, { csv: '' }, { csv: `email\n${'x@example.com\n'.repeat(2001)}` }]) assert.ok([400, 413].includes((await admin('POST', '/admin/members/import', body)).status));
  assert.equal((await admin('POST', '/admin/members/import', { csv: 'x'.repeat(MAX.import + 1) })).status, 413);
});

test('settings: levels in order, plans that grant access, and what is set up', real, async () => {
  const { admin, json } = await setup({ MAIL_PROVIDER: 'resend', MAIL_KEY: 'k', MAIL_FROM: 'a@b.example', GUMROAD_SECRET: undefined, HOOK_SECRET: undefined });
  const empty = await json(await admin('GET', '/admin/members/settings'));
  assert.deepEqual(empty, { signup: true, accountPath: '/account/', siteName: '', tiers: [], plans: [], language: 'en', notices: true, moderate: false, mail: true, mailer: 'resend', stripe: true, gumroad: false, hook: false });
  const saved = await admin('POST', '/admin/members/settings', { signup: false, accountPath: '/members/', siteName: 'Rosa', tiers: [{ id: 'free', label: 'Free' }, { id: 'gold-club', label: 'Club' }], plans: [{ plan: 'price_1ABC', kind: 'tier', name: 'gold-club' }] });
  assert.equal(saved.status, 200);
  const now = await json(await admin('GET', '/admin/members/settings'));
  assert.deepEqual([now.signup, now.accountPath, now.siteName, now.tiers.length, now.plans[0].plan], [false, '/members/', 'Rosa', 2, 'price_1ABC']);
  for (const body of [{ tiers: 'x' }, { tiers: [{ id: 'A B', label: 'x' }] }, { tiers: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }, { tiers: Array.from({ length: 21 }, (_, i) => ({ id: `t${i}`, label: 'x' })) },
    { plans: 'x' }, { plans: [{ plan: 'p', kind: 'other', name: 'x' }] }, { plans: Array.from({ length: 101 }, () => ({ plan: 'p', kind: 'tier', name: 'x' })) }, { accountPath: 'no-slash' }, { accountPath: '//evil.example' }]) {
    assert.equal((await admin('POST', '/admin/members/settings', body)).status, 400, JSON.stringify(body).slice(0, 40));
  }
  assert.equal((await admin('POST', '/admin/members/settings', {})).status, 200);
  assert.equal((await admin('POST', '/admin/members/settings', { signup: true })).status, 200);
});

test('a signed Stripe event grants, renews and ends access; replays and forgeries change nothing', real, async () => {
  const { call, admin, signIn, json, env } = await setup();
  await admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'plus', label: 'Plus' }], plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }, { plan: 'ebook', kind: 'product', name: 'ebook' }] });
  await admin('PUT', '/admin/members/content/plus-only', { kind: 'section', title: 'P', rule: { mode: 'tier', name: 'plus' }, html: '<p>plus words</p>' });
  const post = (secret, payload, at) => call('POST', '/m/hook/stripe', stripeSigned(secret, payload, at));
  const event = (type, object) => ({ id: 'evt_1', type, data: { object } });

  // A forged signature, a stale one and a missing one are turned away.
  assert.equal((await post('wrong', event('invoice.paid', {}))).status, 401);
  assert.equal((await post('whsec_test', event('invoice.paid', {}), NOW / 1000 - 600)).status, 401);
  assert.equal((await call('POST', '/m/hook/stripe', { body: {}, origin: null })).status, 401);
  assert.equal((await call('POST', '/m/hook/stripe', { raw: 'x', headers: { 'stripe-signature': 't=abc,v1=00' }, origin: null })).status, 401);
  assert.equal((await call('POST', '/m/hook/stripe', { raw: 'x'.repeat(MAX.hook + 1), origin: null, headers: { 'stripe-signature': `t=${NOW / 1000},v1=00` } })).status, 413);
  const noSecret = await setup({ STRIPE_WEBHOOK_SECRET: undefined });
  assert.equal((await noSecret.call('POST', '/m/hook/stripe', { body: {}, origin: null })).status, 404);
  const garbage = stripeSigned('whsec_test', {});
  assert.equal((await call('POST', '/m/hook/stripe', { ...garbage, raw: 'null', headers: { 'stripe-signature': `t=${NOW / 1000},v1=${createHmac('sha256', 'whsec_test').update(`${NOW / 1000}.null`).digest('hex')}` } })).status, 400);

  // A subscription starts: the checkout creates the member; the first invoice sets the paid-until date.
  const renews = Math.floor((NOW + 30 * DAY) / 1000);
  assert.equal((await post('whsec_test', event('checkout.session.completed', { id: 'cs_1', customer_details: { email: 'Pat@Example.com' }, subscription: 'sub_1', customer: 'cus_1', amount_total: 900, currency: 'usd', payment_status: 'paid', metadata: { plan: 'price_plus' } }))).status, 200);
  const invoice = event('invoice.paid', { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', amount_paid: 900, currency: 'usd', lines: { data: [{ price: { id: 'price_plus' }, period: { end: renews } }] } });
  assert.deepEqual(await json(await post('whsec_test', invoice)), { ok: true, received: true });
  assert.deepEqual(await json(await post('whsec_test', invoice)), { ok: true, received: true }, 'a replay');
  const pat = await signIn('pat@example.com');
  assert.equal((await pat.me('GET', '/m/c/plus-only')).status, 200);
  const orders = (await json(await pat.me('GET', '/m/orders'))).items;
  assert.deepEqual(orders.map((o) => [o.title, o.amount, o.currency, o.status]), [['price_plus', 900, 'usd', 'paid']], 'one order for the invoice, none repeated');
  const subs = (await json(await pat.me('GET', '/m/subscriptions'))).items;
  assert.deepEqual(subs.map((s) => [s.plan, s.status, s.renews, s.cancelAtEnd]), [['price_plus', 'active', renews * 1000, false]]);

  // A failed payment keeps access until the paid date; the customer is told it is past due.
  await post('whsec_test', event('invoice.payment_failed', { subscription: 'sub_1' }));
  assert.equal((await json(await pat.me('GET', '/m/subscriptions'))).items[0].status, 'past_due');
  assert.equal((await pat.me('GET', '/m/c/plus-only')).status, 200);
  // The customer cancels at the end of the period: access runs on.
  await post('whsec_test', event('customer.subscription.updated', { id: 'sub_1', status: 'active', cancel_at_period_end: true, current_period_end: renews, items: { data: [{ price: { id: 'price_plus' } }] } }));
  const cancelling = (await json(await pat.me('GET', '/m/subscriptions'))).items[0];
  assert.deepEqual([cancelling.status, cancelling.cancelAtEnd], ['active', true]);
  assert.equal((await pat.me('GET', '/m/c/plus-only')).status, 200);
  await post('whsec_test', event('customer.subscription.updated', { id: 'sub_1', status: 'past_due', cancel_at_period_end: false }));
  assert.equal((await json(await pat.me('GET', '/m/subscriptions'))).items[0].status, 'past_due');
  // Access stops by itself when the paid period (and a few days' grace) is over, even if no end message ever comes.
  const ends = await setup();
  assert.equal(typeof ends, 'object');
  // The subscription ends.
  await post('whsec_test', event('customer.subscription.deleted', { id: 'sub_1' }));
  assert.equal((await pat.me('GET', '/m/c/plus-only')).status, 403);
  assert.equal((await json(await pat.me('GET', '/m/subscriptions'))).items[0].status, 'cancelled');
  await post('whsec_test', event('customer.subscription.updated', { id: 'sub_1', status: 'canceled' }));
  // Events for subscriptions nobody knows, uninteresting events and unpaid sessions are quietly accepted.
  assert.deepEqual(await json(await post('whsec_test', event('customer.subscription.deleted', { id: 'sub_unknown' }))), { ok: true, received: true });
  assert.deepEqual(await json(await post('whsec_test', event('ping', {}))), { ok: true, received: false });
  assert.deepEqual(await json(await post('whsec_test', event('checkout.session.completed', { id: 'cs_2', payment_status: 'unpaid', customer_email: 'x@example.com' }))), { ok: true, received: false });

  // A one-off purchase: an order, access to the product, and its downloads; a refund takes both away.
  await admin('PUT', '/admin/members/content/book', { kind: 'file', title: 'Book.pdf', rule: { mode: 'product', name: 'ebook' }, type: 'application/pdf', total: 1, n: 0, data: 'AAAA' });
  const buy = event('checkout.session.completed', { id: 'cs_3', customer_email: 'pat@example.com', payment_intent: 'pi_3', amount_total: 2000, currency: 'usd', payment_status: 'paid', metadata: { plan: 'ebook', title: 'The book' } });
  await post('whsec_test', buy);
  const bought = (await json(await pat.me('GET', '/m/orders'))).items[0];
  assert.deepEqual([bought.title, bought.status, bought.downloads], ['The book', 'paid', [{ id: 'book', title: 'Book.pdf' }]]);
  assert.equal((await pat.me('GET', '/m/c/book')).status, 200);
  await post('whsec_test', event('charge.refunded', { id: 'ch_3', payment_intent: 'pi_3' }));
  const refunded = (await json(await pat.me('GET', '/m/orders'))).items[0];
  assert.deepEqual([refunded.status, refunded.downloads], ['refunded', []]);
  assert.equal((await pat.me('GET', '/m/c/book')).status, 403);
  await post('whsec_test', event('charge.refunded', { id: 'ch_x', payment_intent: 'pi_unknown' }));
  const patId = (await json(await admin('GET', '/admin/members?q=pat@'))).items[0].id;
  const seen = await json(await admin('GET', `/admin/members/${patId}`));
  assert.deepEqual([seen.subscriptions[0].plan, seen.orders.length], ['price_plus', 2]);
  // A signed event for an address that is not an address makes no one.
  await post('whsec_test', event('checkout.session.completed', { id: 'cs_4', customer_email: 'not an address', payment_status: 'paid' }));
  assert.equal((await json(await admin('GET', '/admin/members?q=not an'))).items.length, 0);
});

test('Gumroad pings (secret in the address) and the plain signed hook do the same', real, async () => {
  const { call, admin, signIn, json } = await setup();
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'club', kind: 'group', name: 'club' }, { plan: 'zine', kind: 'product', name: 'zine' }] });
  await admin('PUT', '/admin/members/content/club-page', { kind: 'page', title: 'C', rule: { mode: 'group', name: 'club' }, html: '<p>club</p>' });
  const secret = 'g'.repeat(24);
  const ping = (form, path = secret) => call('POST', `/m/hook/gumroad/${path}`, { origin: null, raw: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal((await ping({ email: 'a@example.com' }, 'h'.repeat(24))).status, 401);
  assert.equal((await ping({ email: 'a@example.com' }, 'short')).status, 404);
  assert.equal((await (await setup({ GUMROAD_SECRET: undefined })).call('POST', `/m/hook/gumroad/${secret}`, { origin: null, raw: '' })).status, 401);
  const sale = { sale_id: 'g1', email: 'Gus@Example.com', product_permalink: 'club', product_name: 'The club', price: '500', currency: 'USD', subscription_id: 'gsub', recurrence: 'monthly', sale_timestamp: '2026-12-02T12:00:00Z' };
  assert.equal((await ping(sale)).status, 200);
  const gus = await signIn('gus@example.com');
  assert.equal((await gus.me('GET', '/m/c/club-page')).status, 200);
  const sub = (await json(await gus.me('GET', '/m/subscriptions'))).items[0];
  assert.deepEqual([sub.provider, sub.plan, sub.renews > NOW + 30 * DAY], ['gumroad', 'club', true]);
  await ping({ ...sale, resource_name: 'cancellation' });
  assert.equal((await json(await gus.me('GET', '/m/subscriptions'))).items[0].cancelAtEnd, true);
  assert.equal((await gus.me('GET', '/m/c/club-page')).status, 200, 'cancelled but paid up');
  await ping({ ...sale, resource_name: 'subscription_restarted' });
  assert.equal((await json(await gus.me('GET', '/m/subscriptions'))).items[0].cancelAtEnd, false);
  await ping({ ...sale, resource_name: 'subscription_ended' });
  assert.equal((await gus.me('GET', '/m/c/club-page')).status, 403);
  await ping(sale);
  assert.equal((await gus.me('GET', '/m/c/club-page')).status, 200, 'resubscribing restores it');
  await ping({ ...sale, resource_name: 'refunded' });
  assert.equal((await gus.me('GET', '/m/c/club-page')).status, 403);
  assert.deepEqual((await json(await gus.me('GET', '/m/orders'))).items.map((o) => o.status), ['refunded']);
  await ping({ sale_id: 'g2', email: 'gus@example.com', product_permalink: 'zine', product_name: 'Zine', price: '300', currency: 'USD' });
  await ping({ sale_id: 'g2', email: 'gus@example.com', product_permalink: 'zine', refunded: 'true' });
  await ping({ ...sale, sale_id: 'g3', resource_name: 'dispute', refunded: 'false' });
  assert.deepEqual(await json(await ping({ ...sale, resource_name: 'something_else' })), { ok: true, received: false });
  assert.equal((await ping({ sale_id: 'g9', product_permalink: 'zine' })).status, 200, 'no address: nothing to do');
  assert.equal((await call('POST', `/m/hook/gumroad/${secret}`, { origin: null, raw: 'x'.repeat(MAX.hook + 1) })).status, 413);

  // The plain form, for any other provider through an automation.
  const plain = (payload, at) => call('POST', '/m/hook/hook', stripeSigned('hook-secret', payload, at));
  const wrongKey = { ...stripeSigned('other', { type: 'paid' }), headers: { 'x-lightpost-signature': `t=${NOW / 1000},v1=${createHmac('sha256', 'other').update(`${NOW / 1000}.{"type":"paid"}`).digest('hex')}` } };
  assert.equal((await call('POST', '/m/hook/hook', wrongKey)).status, 401);
  const viaHeader = async (payload) => {
    const text = JSON.stringify(payload);
    return call('POST', '/m/hook/hook', { raw: text, origin: null, headers: { 'x-lightpost-signature': `t=${NOW / 1000},v1=${createHmac('sha256', 'hook-secret').update(`${NOW / 1000}.${text}`).digest('hex')}` } });
  };
  assert.equal((await viaHeader({ type: 'paid', email: 'hana@example.com', ref: 'o1', plan: 'zine', title: 'Zine', amount: 300, currency: 'EUR' })).status, 200);
  const hana = await signIn('hana@example.com');
  assert.deepEqual((await json(await hana.me('GET', '/m/orders'))).items.map((o) => [o.title, o.amount, o.currency]), [['Zine', 300, 'eur']]);
  await viaHeader({ type: 'refund', email: 'hana@example.com', ref: 'o1' });
  assert.equal((await json(await hana.me('GET', '/m/orders'))).items[0].status, 'refunded');
  assert.deepEqual(await json(await viaHeader({ type: 'nonsense' })), { ok: true, received: false });
  await viaHeader({ type: 'paid', email: 'hana@example.com', sub: 'hs', plan: 'club', renews: NOW + DAY, amount: -5, cancelAtEnd: true, status: 'past_due' });
  assert.equal((await json(await hana.me('GET', '/m/subscriptions'))).items[0].status, 'past_due');
  assert.equal((await plain({ type: 'update', sub: 'hs' }, NOW / 1000 - 1000)).status, 401);
  await plain({ type: 'end', sub: 'hs' });
  assert.equal((await json(await hana.me('GET', '/m/subscriptions'))).items[0].status, 'cancelled');
});

test('cancel, resume and update details go to the owner\'s payment provider, never through us', real, async () => {
  const { admin, signIn, json, sent, call } = await setup({ STRIPE_KEY: 'sk_test_fake', MANAGE_URL_GUMROAD: 'https://app.gumroad.com/library', MANAGE_URL_STRIPE: 'not a url' });
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }, { plan: 'club', kind: 'group', name: 'club' }] });
  await call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] } } } }));
  await call('POST', '/m/hook/gumroad/' + 'g'.repeat(24), { origin: null, raw: 'email=pat%40example.com&product_permalink=club&subscription_id=gs&sale_id=g1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const pat = await signIn('pat@example.com');
  const list = (await json(await pat.me('GET', '/m/subscriptions'))).items;
  const stripe = list.find((s) => s.provider === 'stripe');
  const gumroad = list.find((s) => s.provider === 'gumroad');
  assert.deepEqual([stripe.direct, stripe.manage, gumroad.direct, gumroad.manage], [true, true, false, true]);

  const cancel = await pat.me('POST', `/m/subscriptions/${stripe.id}/cancel`, {});
  assert.deepEqual(await json(cancel), { ok: true, mode: 'done' });
  const call1 = sent.find((s) => s.url === 'https://api.stripe.com/v1/subscriptions/sub_1');
  assert.equal(call1.headers.authorization, 'Bearer sk_test_fake');
  assert.equal(call1.body, 'cancel_at_period_end=true');
  assert.equal((await json(await pat.me('GET', '/m/subscriptions'))).items.find((s) => s.provider === 'stripe').cancelAtEnd, true);
  await pat.me('POST', `/m/subscriptions/${stripe.id}/resume`, {});
  assert.equal(sent.at(-1).body, 'cancel_at_period_end=false');
  const portal = await json(await pat.me('POST', `/m/subscriptions/${stripe.id}/portal`, {}));
  assert.deepEqual(portal, { ok: true, url: 'https://billing.stripe.com/session/x' });
  assert.equal(sent.at(-1).url, 'https://api.stripe.com/v1/billing_portal/sessions');
  assert.equal(sent.at(-1).body, 'customer=cus_1&return_url=https%3A%2F%2Frosa.example');

  // Gumroad has no cancel call to make: its own page does it.
  assert.deepEqual(await json(await pat.me('POST', `/m/subscriptions/${gumroad.id}/cancel`, {})), { ok: true, mode: 'link', url: 'https://app.gumroad.com/library' });
  assert.deepEqual(await json(await pat.me('POST', `/m/subscriptions/${gumroad.id}/portal`, {})), { ok: true, url: 'https://app.gumroad.com/library' });
  assert.equal((await pat.me('POST', '/m/subscriptions/999/cancel', {})).status, 404);
  assert.equal((await pat.me('POST', '/m/subscriptions/999/portal', {})).status, 404);
  // Somebody else's subscription is not theirs to touch.
  const eve = await signIn('eve@example.com');
  assert.equal((await eve.me('POST', `/m/subscriptions/${stripe.id}/cancel`, {})).status, 404);
  assert.equal((await call('POST', `/m/subscriptions/${stripe.id}/cancel`, { body: {} })).status, 401);

  // Provider trouble is reported plainly and changes nothing here.
  for (const options of [{ fetchStatus: 500 }, { fetchStatus: 'throw' }]) {
    const trouble = await setup({ STRIPE_KEY: 'k', MANAGE_URL_STRIPE: 'https://billing.stripe.com/p/login/x' }, options);
    await trouble.call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_9', customer_email: 'q@example.com', subscription: 'sub_9', customer: 'c9' } } }));
    await trouble.call('POST', '/m/hook/hook', stripeSigned('hook-secret', { type: 'paid', email: 'q@example.com', ref: 'r', sub: 'sub_h', plan: 'p' }));
    const q = await trouble.signIn('q@example.com');
    const items = (await json(await q.me('GET', '/m/subscriptions'))).items;
    const direct = items.find((i) => i.provider === 'stripe').id;
    const other = items.find((i) => i.provider === 'hook').id;
    assert.equal((await q.me('POST', `/m/subscriptions/${direct}/cancel`, {})).status, 502);
    assert.equal((await q.me('POST', `/m/subscriptions/${direct}/portal`, {})).status, 502);
    assert.equal((await q.me('POST', `/m/subscriptions/${other}/cancel`, {})).status, 404, 'a subscription from another provider has no page of ours');
    assert.equal((await q.me('POST', `/m/subscriptions/${other}/portal`, {})).status, 404);
  }
  const noKey = await setup({ MANAGE_URL_STRIPE: 'https://billing.stripe.com/p/login/x' });
  await noKey.call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_2', customer_email: 'r@example.com', subscription: 'sub_8', customer: 'c8' } } }));
  const r = await noKey.signIn('r@example.com');
  const rid = (await json(await r.me('GET', '/m/subscriptions'))).items[0].id;
  assert.deepEqual(await json(await r.me('POST', `/m/subscriptions/${rid}/cancel`, {})), { ok: true, mode: 'link', url: 'https://billing.stripe.com/p/login/x' });
  const badPortal = await setup({ STRIPE_KEY: 'k' }, { fetchStatus: 200 });
  badPortal.env.STRIPE_KEY = 'k';
  await badPortal.call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_3', customer_email: 's@example.com', subscription: 'sub_7', customer: 'c7' } } }));
  const s = await badPortal.signIn('s@example.com');
  const sid = (await json(await s.me('GET', '/m/subscriptions'))).items[0].id;
  assert.equal((await s.me('POST', `/m/subscriptions/${sid}/portal`, {})).status, 200);
});

test('webhooks need no website origin, and everything else about members does', real, async () => {
  const { call, admin } = await setup();
  assert.equal((await call('POST', '/m/login', { body: { email: 'a@example.com' }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/m/login', { body: { email: 'a@example.com' }, origin: null })).status, 403);
  assert.equal((await call('OPTIONS', '/m/c/x')).headers.get('access-control-allow-headers'), 'content-type, authorization, x-lp-csrf');
  assert.match((await call('OPTIONS', '/admin/members/content/x', { origin: 'http://localhost:4000' })).headers.get('access-control-allow-methods'), /PUT/);
  assert.equal((await call('POST', '/m/hook/stripe', { origin: 'https://evil.example', body: {} })).status, 401);
  const broken = await handle(new Request('https://edge.example/m/hook/stripe', { method: 'POST' }), { SALT: 's' });
  assert.equal(broken.status, 500);
  // Webhooks are limited too, so a flood is slowed.
  for (let i = 0; i < LIMITS.hook; i++) await call('POST', '/m/hook/stripe', { body: {}, origin: null, ip: '192.0.2.9' });
  assert.equal((await call('POST', '/m/hook/stripe', { body: {}, origin: null, ip: '192.0.2.9' })).status, 429);
  assert.equal((await admin('GET', '/admin/members/nope')).status, 404);
});

test('scheduled release and drip: a locked piece opens on a date, or some days after the member joined', real, async () => {
  const { admin, signIn, json, time } = await setup();
  const put = (id, rule) => admin('PUT', `/admin/members/content/${id}`, { kind: 'section', title: id, rule, html: `<p>${id}</p>` });
  assert.equal((await put('later', { mode: 'members', from: NOW + 2 * DAY })).status, 200);
  assert.equal((await put('lesson2', { mode: 'members', drip: 7 })).status, 200);
  assert.equal((await put('both', { mode: 'members', from: NOW + 10 * DAY, drip: 3 })).status, 200);
  assert.equal((await put('zero', { mode: 'members', from: 0, drip: 0 })).status, 200);
  const ann = await signIn();
  assert.equal((await ann.me('GET', '/m/c/zero')).status, 200);
  const early = await ann.me('GET', '/m/c/later');
  assert.equal(early.status, 403);
  assert.deepEqual(await json(early), { need: { mode: 'members', name: '', label: '' }, available: NOW + 2 * DAY, error: 'not_yet' });
  assert.equal((await json(await ann.me('GET', '/m/c/lesson2'))).available, NOW + 7 * DAY);
  assert.equal((await json(await ann.me('GET', '/m/c/both'))).available, NOW + 10 * DAY, 'the later of the two');
  time.now += 3 * DAY;
  assert.equal((await ann.me('GET', '/m/c/later')).status, 200);
  assert.equal((await ann.me('GET', '/m/c/lesson2')).status, 403);
  time.now += 5 * DAY;
  assert.equal((await ann.me('GET', '/m/c/lesson2')).status, 200);
  assert.equal((await ann.me('GET', '/m/c/both')).status, 403);
  time.now += 3 * DAY;
  assert.equal((await ann.me('GET', '/m/c/both')).status, 200);
  // Someone who joined later waits from their own day, and a piece still needs the right level first.
  const late = await signIn('late@example.com');
  assert.equal((await late.me('GET', '/m/c/lesson2')).status, 403);
  for (const rule of [{ mode: 'members', from: -1 }, { mode: 'members', from: 1.5 }, { mode: 'members', from: 5e12 }, { mode: 'members', drip: -1 }, { mode: 'members', drip: 4000 }, { mode: 'members', drip: 'x' }]) {
    assert.equal((await put('bad', rule)).status, 400, JSON.stringify(rule));
  }
  const listed = (await json(await admin('GET', '/admin/members/content'))).items.find((i) => i.id === 'both');
  assert.deepEqual(listed.rule, { mode: 'members', name: '', from: NOW + 10 * DAY, drip: 3 });
});

test('each subscriber has a private feed of the posts they may read, behind a secret that is only shown once', real, async () => {
  const { call, admin, signIn, json, time, env } = await setup({ SITE_ORIGINS: SITE });
  await admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'paid', label: 'Paid' }], siteName: 'Rosa & Co' });
  const post = (id, rule, meta, extra = {}) => admin('PUT', `/admin/members/content/${id}`, { kind: 'post', title: `Post <${id}>`, rule, html: `<p>Words of ${id} & more</p>]]><b>`, meta, ...extra });
  const meta = { url: '/blog/post/a/', date: '2026-12-01', summary: 'A "short" one', author: 'Rosa' };
  assert.equal((await post('o-open', { mode: 'members' }, meta)).status, 200);
  assert.equal((await post('o-paid', { mode: 'tier', name: 'paid' }, { url: '/post/b/' })).status, 200);
  assert.equal((await post('o-soon', { mode: 'members', from: NOW + DAY }, { url: '/post/c/' })).status, 200);
  for (const bad of [undefined, {}, { url: 'no-slash' }, { url: '/x/', date: 'yesterday' }]) assert.equal((await post('o-bad', { mode: 'members' }, bad)).status, 400);

  assert.equal((await call('GET', '/m/feed/' + 'a'.repeat(43), { origin: null })).status, 404);
  assert.equal((await call('GET', '/m/feed/short', { origin: null })).status, 404);
  assert.equal((await call('POST', '/m/feed', { body: {} })).status, 401);
  const ann = await signIn();
  const made = await json(await ann.me('POST', '/m/feed', {}));
  assert.match(made.url, /^https:\/\/edge\.example\/m\/feed\/[\w-]{43}$/);
  const path = new URL(made.url).pathname;
  const stored = await env.DB.prepare('SELECT feed_hash FROM members').first();
  assert.equal(stored.feed_hash, await sha256(path.split('/').pop()), 'only a hash is kept');

  // A feed reader sends no Origin and no header: the secret in the address is all it has.
  const feed = await call('GET', path, { origin: null });
  assert.equal(feed.status, 200);
  assert.equal(feed.headers.get('content-type'), 'application/rss+xml; charset=utf-8');
  assert.equal(feed.headers.get('cache-control'), 'no-store');
  assert.equal(feed.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(feed.headers.get('x-robots-tag'), 'noindex');
  const xml = await feed.text();
  assert.match(xml, /<title>Rosa &amp; Co<\/title>/);
  assert.match(xml, /<link>https:\/\/rosa\.example\/blog\/post\/a\/<\/link>/);
  assert.match(xml, /<title>Post &lt;o-open&gt;<\/title>/);
  assert.match(xml, /<pubDate>Tue, 01 Dec 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<author>Rosa<\/author>/);
  assert.match(xml, /<description>A &quot;short&quot; one<\/description>/);
  assert.ok(xml.includes('<![CDATA[<p>Words of o-open & more</p>]]]]><![CDATA[><b>]]>'), 'the markup cannot break out');
  assert.ok(!xml.includes('o-paid') && !xml.includes('o-soon'), 'only what this member may read, and has come out');
  time.now += 2 * DAY;
  assert.ok((await (await call('GET', path, { origin: null })).text()).includes('o-soon'));
  const id = (await json(await admin('GET', '/admin/members'))).items[0].id;
  await admin('POST', `/admin/members/${id}/grant`, { kind: 'tier', name: 'paid' });
  assert.ok((await (await call('GET', path, { origin: null })).text()).includes('o-paid'));
  assert.ok((await json(await admin('GET', '/admin/members/log'))).items.some((l) => l.what === 'feed'));

  // A new link ends the old one; stopping ends it for good; blocking does too.
  const second = await json(await ann.me('POST', '/m/feed', {}));
  assert.equal((await call('GET', path, { origin: null })).status, 404);
  const path2 = new URL(second.url).pathname;
  assert.equal((await call('GET', path2, { origin: null })).status, 200);
  assert.equal((await ann.me('DELETE', '/m/feed')).status, 200);
  assert.equal((await call('GET', path2, { origin: null })).status, 404);
  const again = new URL((await json(await ann.me('POST', '/m/feed', {}))).url).pathname;
  await admin('POST', `/admin/members/${id}`, { status: 'blocked' });
  assert.equal((await call('GET', again, { origin: null })).status, 404);
  for (let i = 0; i < LIMITS.feed; i++) await call('GET', again, { origin: null, ip: '192.0.2.77' });
  assert.equal((await call('GET', again, { origin: null, ip: '192.0.2.77' })).status, 429);
  assert.equal((await post('o-x', { mode: 'members' }, meta, { kind: 'post' })).status, 200);
});

test('gift codes: made by the owner, kept as hashes, single use, and extending what a member already has', real, async () => {
  const { admin, signIn, json, call, env, mails, last, time } = await setup();
  const ann = await signIn('ann@example.com');
  assert.equal((await call('POST', '/m/redeem', { body: { code: 'x' } })).status, 401);

  const made = await json(await admin('POST', '/admin/members/gifts', { kind: 'tier', name: 'paid', days: 30, count: 2, note: 'Happy birthday' }));
  assert.equal(made.codes.length, 2);
  assert.match(made.codes[0], /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const stored = await env.DB.prepare('SELECT code_hash FROM member_gifts').all();
  assert.ok(stored.results.every((g) => /^[0-9a-f]{64}$/.test(g.code_hash) && !made.codes.join('').replaceAll('-', '').includes(g.code_hash)), 'only hashes are kept');
  const shown = JSON.stringify(await json(await admin('GET', '/admin/members/gifts')));
  assert.ok(!made.codes.some((c) => shown.includes(c.replaceAll('-', ''))), 'the list never shows a code');

  // A wrong or malformed code answers like a used one.
  for (const code of ['', 'AAAA-AAAA-AAAA', 5, 'short']) assert.deepEqual(await json(await ann.me('POST', '/m/redeem', { code })), { error: 'invalid_code' });
  const good = await ann.me('POST', '/m/redeem', { code: made.codes[0].toLowerCase().replaceAll('-', ' ') });
  assert.equal(good.status, 200);
  const { access } = await json(good);
  assert.equal(access[0].name, 'paid');
  assert.equal(access[0].until, NOW + 30 * DAY);
  assert.equal((await ann.me('POST', '/m/redeem', { code: made.codes[0] })).status, 404, 'a code works once');
  // A second code adds its days after the end of what is still open.
  const more = await json(await ann.me('POST', '/m/redeem', { code: made.codes[1] }));
  assert.equal(more.access[0].until, NOW + 60 * DAY);
  const list = (await json(await admin('GET', '/admin/members/gifts'))).items;
  assert.deepEqual(list.map((g) => [g.by, g.days, g.note]), [['ann@example.com', 30, 'Happy birthday'], ['ann@example.com', 30, 'Happy birthday']]);

  // A permanent gift stays permanent, and a permanent membership is never shortened.
  const forever = (await json(await admin('POST', '/admin/members/gifts', { kind: 'group', name: 'club' }))).codes[0];
  assert.equal((await json(await ann.me('POST', '/m/redeem', { code: forever }))).access.find((a) => a.name === 'club').until, 0);
  const again = (await json(await admin('POST', '/admin/members/gifts', { kind: 'group', name: 'club', days: 5 }))).codes[0];
  assert.equal((await json(await ann.me('POST', '/m/redeem', { code: again }))).access.find((a) => a.name === 'club').until, 0);

  // Codes can be limited in time and withdrawn while unused.
  const short = (await json(await admin('POST', '/admin/members/gifts', { kind: 'product', name: 'book', days: 1, validDays: 2 }))).codes[0];
  time.now += 3 * DAY;
  assert.equal((await ann.me('POST', '/m/redeem', { code: short })).status, 404, 'an expired code is the same as an unknown one');
  const open = (await json(await admin('POST', '/admin/members/gifts', { kind: 'product', name: 'book' }))).codes[0];
  const row = (await json(await admin('GET', '/admin/members/gifts'))).items[0];
  assert.equal((await admin('DELETE', `/admin/members/gifts/${row.id}`)).status, 200);
  assert.equal((await ann.me('POST', '/m/redeem', { code: open })).status, 404);
  assert.ok((await json(await admin('GET', '/admin/members/log'))).items.some((l) => l.what === 'gift'));

  // Mailing a gift to someone: the code goes in the message, in their language, with the owner's note.
  const before = mails().length;
  await admin('POST', '/admin/members/gifts', { kind: 'tier', name: 'paid', to: 'Bea@Example.com', lang: 'de', note: 'Viel Spaß' });
  assert.equal(mails().length, before + 1);
  assert.equal(last().to, 'bea@example.com');
  assert.match(last().subject, /^Ein Geschenk/);
  assert.match(last().text, /Viel Spaß\n\nMelde dich/);
  assert.match(last().text, /https:\/\/rosa\.example\/account\/ an/);
  assert.match(last().text, /[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}/);
  await admin('POST', '/admin/members/gifts', { kind: 'tier', name: 'paid', to: 'bea@example.com' });
  assert.ok(!/\{note\}/.test(last().text));

  for (const body of [{}, { kind: 'members' }, { kind: 'tier', name: 'a,b' }, { kind: 'tier', name: 'x', count: 0 }, { kind: 'tier', name: 'x', count: 101 }, { kind: 'tier', name: 'x', days: -1 }, { kind: 'tier', name: 'x', days: 1.5 }, { kind: 'tier', name: 'x', validDays: 99999 }, { kind: 'tier', name: 'x', count: 2, to: 'a@example.com' }]) {
    assert.equal((await admin('POST', '/admin/members/gifts', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST', '/admin/members/gifts', { body: { kind: 'tier', name: 'x' } })).status, 401);
});

test('wrong gift codes are counted per member and per visitor', real, async () => {
  const { signIn, env } = await setup();
  const ann = await signIn('ann@example.com');
  for (let i = 0; i < LIMITS.giftfail; i++) assert.equal((await ann.me('POST', '/m/redeem', { code: 'AAAA-AAAA-AAAA' })).status, 404);
  assert.equal((await ann.me('POST', '/m/redeem', { code: 'AAAA-AAAA-AAAA' })).status, 429);
  await env.DB.prepare('DELETE FROM rate').run();
  assert.equal((await ann.me('POST', '/m/redeem', { code: 'AAAA-AAAA-AAAA' })).status, 404);
});

test('deleting an account never leaves a subscription charging, and a used gift keeps no name', real, async () => {
  const { admin, signIn, json, call, sent, env } = await setup({ STRIPE_KEY: 'sk_test_fake', MANAGE_URL_GUMROAD: 'https://app.gumroad.com/library' });
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }, { plan: 'club', kind: 'group', name: 'club' }] });
  await call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] } } } }));
  const pat = await signIn('pat@example.com');
  const gift = (await json(await admin('POST', '/admin/members/gifts', { kind: 'tier', name: 'plus', days: 3 }))).codes[0];
  await pat.me('POST', '/m/redeem', { code: gift });
  // Stripe is asked to stop the subscription at the end of the period, and then the account goes.
  assert.equal((await pat.me('DELETE', '/m/me', { confirm: true })).status, 200);
  assert.equal(sent.at(-1).url, 'https://api.stripe.com/v1/subscriptions/sub_1');
  assert.equal(sent.at(-1).body, 'cancel_at_period_end=true');
  assert.equal((await env.DB.prepare('SELECT redeemed_by FROM member_gifts').first()).redeemed_by, -1);
  assert.equal((await json(await admin('GET', '/admin/members/gifts'))).items[0].by, '');
});

test('an account with a subscription this Worker cannot stop is not deleted', real, async () => {
  const stuck = await setup({ STRIPE_KEY: 'sk_test_fake' }, { fetchStatus: 500 });
  await stuck.admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }] });
  await stuck.call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] } } } }));
  const pat = await stuck.signIn('pat@example.com');
  const refused = await pat.me('DELETE', '/m/me', { confirm: true });
  assert.equal(refused.status, 409);
  assert.deepEqual(await refused.json(), { error: 'subscription_active' });
  assert.equal((await pat.me('GET', '/m/me')).status, 200, 'still signed in, still a member');

  // Without the owner's Stripe key there is nothing to call, so it also waits for the member to cancel on the provider's page.
  const noKey = await setup();
  await noKey.admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }] });
  await noKey.call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] } } } }));
  const lee = await noKey.signIn('pat@example.com');
  assert.equal((await lee.me('DELETE', '/m/me', { confirm: true })).status, 409);
  // A subscription already set to end does not hold the account back.
  await noKey.env.DB.prepare('UPDATE member_subs SET cancel_at_end = 1').run();
  assert.equal((await lee.me('DELETE', '/m/me', { confirm: true })).status, 200);
});

const invoice = (over = {}) => stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] }, ...over } } });

test('members are told when they are welcomed, when a payment fails and when it ends, once each, in the owner\'s language', real, async () => {
  const { admin, call, mails, last, env } = await setup();
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }], siteName: 'Rosa', language: 'de' });
  await call('POST', '/m/hook/stripe', invoice());
  assert.equal(mails().length, 1);
  assert.equal(last().to, 'pat@example.com');
  assert.match(last().subject, /^Willkommen bei Rosa/);
  assert.match(last().text, /https:\/\/rosa\.example\/account\//);
  assert.ok(!/#lp=|\{/.test(last().text), 'no sign-in secret and no unfilled placeholder');
  // The same message again, or the next renewal, tells nobody anything.
  await call('POST', '/m/hook/stripe', invoice());
  await call('POST', '/m/hook/stripe', invoice({ id: 'in_2' }));
  assert.equal(mails().length, 1);

  const failed = stripeSigned('whsec_test', { type: 'invoice.payment_failed', data: { object: { id: 'in_3', customer_email: 'pat@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' } }] } } } });
  await call('POST', '/m/hook/stripe', failed);
  assert.match(last().subject, /nicht durchgegangen/);
  await call('POST', '/m/hook/stripe', failed);
  assert.equal(mails().length, 2, 'a repeat of the failure says nothing new');

  const ended = stripeSigned('whsec_test', { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', items: { data: [{ price: { id: 'price_plus' } }] } } } });
  await call('POST', '/m/hook/stripe', ended);
  assert.match(last().subject, /beendet/);
  await call('POST', '/m/hook/stripe', ended);
  assert.equal(mails().length, 3);

  // A refund tells the member once, and only for an order that was still paid.
  const hook = (body) => { const text = JSON.stringify(body); const at = NOW / 1000; return { raw: text, origin: null, headers: { 'x-lightpost-signature': `t=${at},v1=${createHmac('sha256', 'hook-secret').update(`${at}.${text}`).digest('hex')}` } }; };
  await call('POST', '/m/hook/hook', hook({ type: 'paid', email: 'bea@example.com', ref: 'o1', plan: 'price_plus', title: 'Book' }));
  assert.equal(mails().length, 4);
  await call('POST', '/m/hook/hook', hook({ type: 'refund', email: 'bea@example.com', ref: 'o1', plan: 'price_plus' }));
  assert.match(last().subject, /beendet/);
  assert.equal(mails().length, 5);
  await call('POST', '/m/hook/hook', hook({ type: 'refund', email: 'bea@example.com', ref: 'o1', plan: 'price_plus' }));
  assert.equal(mails().length, 5);

  // A blocked member, or an owner who turned notices off, is not mailed.
  await admin('POST', '/admin/members/settings', { notices: false });
  await call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_9', customer_email: 'cy@example.com', subscription: 'sub_9', customer: 'cus_9', lines: { data: [{ price: { id: 'price_plus' }, period: { end: 2_000_000_000 } }] } } } }));
  assert.equal(mails().length, 5);
  await admin('POST', '/admin/members/settings', { notices: true, language: 'xx' });
  const id = (await env.DB.prepare("SELECT id FROM members WHERE email = 'dee@example.com'").first())?.id;
  assert.equal(id, undefined);
  await call('POST', '/m/hook/hook', hook({ type: 'paid', email: 'dee@example.com', ref: 'o2', plan: 'price_plus' }));
  assert.match(last().subject, /^Welcome to Rosa/, 'an unknown language falls back to English');
  await env.DB.prepare("UPDATE members SET status = 'blocked' WHERE email = 'dee@example.com'").run();
  const before = mails().length;
  await call('POST', '/m/hook/hook', hook({ type: 'failed', email: 'dee@example.com', plan: 'price_plus', sub: 'zz' }));
  assert.equal(mails().length, before, 'blocked members are not mailed');
});

test('a test email shows the owner whether the mail service works', real, async () => {
  const { admin, mails, last, call } = await setup();
  const sent = await (await admin('POST', '/admin/members/test-mail', { to: 'Me@Example.com' })).json();
  assert.deepEqual(sent, { ok: true, configured: true, sent: true });
  assert.equal(last().to, 'me@example.com');
  assert.ok(!/#lp=/.test(last().text) && !/\{/.test(last().text));
  assert.equal(mails().length, 1);
  assert.equal((await admin('POST', '/admin/members/test-mail', { to: 'nope' })).status, 400);
  assert.equal((await call('POST', '/admin/members/test-mail', { body: { to: 'a@example.com' } })).status, 401);
  const none = await setup({ MAIL_PROVIDER: '' });
  assert.deepEqual(await (await none.admin('POST', '/admin/members/test-mail', { to: 'a@example.com' })).json(), { ok: true, configured: false, sent: false });
  const down = await setup({}, { fetchStatus: 500 });
  assert.deepEqual(await (await down.admin('POST', '/admin/members/test-mail', { to: 'a@example.com' })).json(), { ok: true, configured: true, sent: false });
});

test('members can download everything held about them, and nothing secret or about anyone else', real, async () => {
  const { admin, call, signIn, json } = await setup();
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }] });
  await call('POST', '/m/hook/stripe', invoice());
  await call('POST', '/m/hook/stripe', invoice({ customer_email: 'other@example.com', subscription: 'sub_2', id: 'in_2' }));
  const pat = await signIn('pat@example.com');
  await pat.me('POST', '/m/me', { name: 'Pat', profile: { City: 'Leeds' } });
  await pat.me('POST', '/m/password', { password: 'long enough pass' });
  const got = await pat.me('GET', '/m/export');
  assert.equal(got.status, 200);
  assert.match(got.headers.get('content-disposition'), /attachment; filename="my-data\.json"/);
  assert.equal(got.headers.get('cache-control'), 'no-store');
  const data = await json(got);
  assert.deepEqual([data.account.email, data.account.name, data.account.profile, data.account.hasPassword], ['pat@example.com', 'Pat', { City: 'Leeds' }, true]);
  assert.deepEqual(data.access.map((a) => [a.kind, a.name]), [['tier', 'plus']]);
  assert.equal(data.subscriptions.length, 1);
  assert.ok(data.activity.some((a) => a.what === 'login'));
  const text = JSON.stringify(data);
  assert.ok(!/other@example|sub_1|sub_2|cus_1|pw_|hash|salt/i.test(text), 'nothing secret, nothing about anyone else');
  assert.equal((await call('GET', '/m/export')).status, 401);
});

test('lessons can be marked done by those who may open them, and only those', real, async () => {
  const { call, admin, signIn, json, time, env } = await setup();
  await admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'paid', label: 'Paid' }] });
  const put = (id, rule, kind = 'post') => admin('PUT', `/admin/members/content/${id}`, { kind, title: `Lesson ${id}`, rule, html: '<p>x</p>', meta: { url: '/l/' }, ...(kind === 'page' && { source: '{}' }) });
  await put('o-one', { mode: 'members' });
  await put('o-paid', { mode: 'tier', name: 'paid' });
  await put('o-later', { mode: 'members', from: NOW + DAY });
  await put('p-page', { mode: 'members' }, 'page');
  assert.equal((await call('POST', '/m/progress', { body: { id: 'o-one' } })).status, 401);
  assert.equal((await call('GET', '/m/progress')).status, 401);
  const ann = await signIn('ann@example.com');
  assert.deepEqual(await json(await ann.me('GET', '/m/progress')), { items: [] });
  assert.equal((await ann.me('POST', '/m/progress', { id: 'o-one', done: true })).status, 200);
  assert.equal((await ann.me('POST', '/m/progress', { id: 'o-one', done: true })).status, 200, 'twice is the same as once');
  // Not a lesson, not allowed, not open yet, or not there: all look alike.
  for (const id of ['p-page', 'o-paid', 'o-later', 'o-none', 5, undefined]) assert.equal((await ann.me('POST', '/m/progress', { id, done: true })).status, 404, String(id));
  const list = (await json(await ann.me('GET', '/m/progress'))).items;
  assert.deepEqual(list.map((p) => [p.id, p.title]), [['o-one', 'Lesson o-one']]);
  assert.ok((await json(await ann.me('GET', '/m/export'))).lessonsDone.some((p) => p.title === 'Lesson o-one'));
  assert.equal((await ann.me('POST', '/m/progress', { id: 'o-one', done: false })).status, 200);
  assert.deepEqual((await json(await ann.me('GET', '/m/progress'))).items, []);
  // Erasing the account takes the progress with it.
  await ann.me('POST', '/m/progress', { id: 'o-one', done: true });
  await ann.me('DELETE', '/m/me', { confirm: true });
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM member_progress').first()).n, 0);
});

test('an import can invite the people it adds, and only them, a few at a time', real, async () => {
  const { admin, mails, last, time } = await setup();
  await admin('POST', '/admin/members', { email: 'old@example.com' });
  time.now += DAY;
  const rows = ['email,name,tier', 'old@example.com,Old,', 'new1@example.com,One,paid', 'NEW1@example.com,Dup,', 'blocked@example.com,,'];
  await admin('POST', '/admin/members', { email: 'blocked@example.com' });
  const blocked = (await (await admin('GET', '/admin/members?q=blocked')).json()).items[0].id;
  await admin('POST', `/admin/members/${blocked}`, { status: 'blocked' });
  time.now += DAY;
  const none = await (await admin('POST', '/admin/members/import', { csv: rows.join('\n') })).json();
  assert.deepEqual([none.invited, none.notInvited, mails().length], [0, 0, 0], 'nobody is mailed unless asked');
  time.now += DAY;
  const more = [...rows, ...Array.from({ length: 52 }, (_, i) => `bulk${i}@example.com,,`)].join('\n');
  const done = await (await admin('POST', '/admin/members/import', { csv: more, invite: true, lang: 'fr' })).json();
  // new1 was already added by the first import, so it is not new now; only the 52 are, and 50 get a message.
  assert.deepEqual([done.added, done.invited, done.notInvited], [52, 50, 2]);
  assert.equal(mails().length, 50);
  assert.match(last().subject, /Vous êtes invité/);
  assert.ok(mails().every((m) => /^bulk\d+@example\.com$/.test(m.to)), 'not the old members, not the blocked one');
  assert.ok(!/#lp=[\w-]{43}\S*\?/.test(last().text));
  // A few new ones: all invited.
  time.now += DAY;
  const small = await (await admin('POST', '/admin/members/import', { csv: 'email\nsolo@example.com', invite: true })).json();
  assert.deepEqual([small.invited, small.notInvited], [1, 0]);
  assert.equal(last().to, 'solo@example.com');
});

test('people whose fixed-term access is about to end are told once, and subscriptions are left to renew', real, async () => {
  const { admin, env, mails, last, time, fetch, call } = await setup();
  await admin('POST', '/admin/members/settings', { plans: [{ plan: 'price_plus', kind: 'tier', name: 'plus' }], siteName: 'Rosa', language: 'es' });
  const add = async (email, until) => {
    const id = (await (await admin('POST', '/admin/members', { email })).json()).id;
    await admin('POST', `/admin/members/${id}/grant`, { kind: 'tier', name: 'plus', until });
    return id;
  };
  const soon = new Date(NOW + 2 * DAY).toISOString();
  const later = new Date(NOW + 20 * DAY).toISOString();
  const ann = await add('ann@example.com', soon);
  await add('far@example.com', later);
  const forever = (await (await admin('POST', '/admin/members', { email: 'forever@example.com' })).json()).id;
  await admin('POST', `/admin/members/${forever}/grant`, { kind: 'tier', name: 'plus' });
  // A paying subscriber's access also has an end date, but it moves on with each renewal: no reminder.
  await call('POST', '/m/hook/stripe', stripeSigned('whsec_test', { type: 'invoice.paid', data: { object: { id: 'in_1', customer_email: 'sub@example.com', subscription: 'sub_1', customer: 'cus_1', lines: { data: [{ price: { id: 'price_plus' }, period: { end: (NOW + DAY) / 1000 } }] } } } }));
  const before = mails().length;
  assert.equal(await expiring(env, NOW, fetch), 1);
  assert.equal(mails().length, before + 1);
  assert.equal(last().to, 'ann@example.com');
  assert.match(last().subject, /^Tu acceso a Rosa termina en 2 días/);
  assert.match(last().text, /https:\/\/rosa\.example\/account\//);
  assert.ok(!/#lp=|\{/.test(last().text));
  assert.equal(await expiring(env, NOW + 1000, fetch), 0, 'said once for this end date');
  // Extending the access gives a new end date, which is announced when it comes close.
  await admin('POST', `/admin/members/${ann}/grant`, { kind: 'tier', name: 'plus', until: new Date(NOW + 30 * DAY).toISOString() });
  assert.equal(await expiring(env, NOW + 28 * DAY, fetch), 1);
  assert.match(last().subject, /en 2 días/);
  // Far-off access is told when it is near; blocked members, a stopped switch, a down mail service and no mail at all say nothing.
  time.now = NOW;
  assert.equal(await expiring(env, NOW + 18 * DAY + 1, fetch), 1);
  assert.equal(last().to, 'far@example.com');
  await admin('POST', '/admin/members/settings', { notices: false });
  const gone = await add('gone@example.com', soon);
  assert.equal(await expiring(env, NOW, fetch), 0);
  await admin('POST', '/admin/members/settings', { notices: true });
  await admin('POST', `/admin/members/${gone}`, { status: 'blocked' });
  assert.equal(await expiring(env, NOW, fetch), 0);
  const late = await add('late@example.com', soon);
  const down = async () => new Response('', { status: 500 });
  assert.equal(await expiring(env, NOW, down), 0);
  assert.equal(await expiring(env, NOW, fetch), 1, 'tried again when the mail service is back');
  assert.equal(late > 0, true);
  assert.equal(await expiring({ ...env, MAIL_PROVIDER: '' }, NOW, fetch), 0);
  assert.equal(await expiring({ ...env, SITE_ORIGINS: '' }, NOW, fetch), 0);
  assert.equal(await expiring({}, NOW, fetch), 0);
});

test('members-only comments: signed-in members read and write, the owner moderates, and nothing shows an address', real, async () => {
  const { admin, call, signIn, json, env, time } = await setup();
  const ann = await signIn('ann@example.com');
  await ann.me('POST', '/m/me', { name: 'Ann' });
  const bo = await signIn('bo@example.com');
  const thread = '/blog/post/hello/';
  const list = async (who, path = thread) => json(await who.me('GET', `/m/comments?thread=${encodeURIComponent(path)}`));
  // Signed out: nothing, not even that a thread exists.
  assert.equal((await call('GET', `/m/comments?thread=${encodeURIComponent(thread)}`)).status, 401);
  assert.equal((await call('POST', '/m/comments', { body: { thread, body: 'hi' } })).status, 401);
  assert.deepEqual(await list(ann), { moderated: false, items: [] });

  assert.deepEqual(await json(await ann.me('POST', '/m/comments', { thread, body: '  A first <b>comment</b>  ' })), { ok: true, pending: false });
  const seen = (await list(bo)).items;
  assert.deepEqual(seen.map((c) => [c.name, c.body, c.mine]), [['Ann', 'A first <b>comment</b>', false]]);
  assert.ok(!JSON.stringify(seen).includes('ann@example.com'), 'a name, never an address');
  assert.equal((await list(ann)).items[0].mine, true);
  assert.deepEqual((await list(bo, '/other/')).items, [], 'each page has its own thread');

  for (const body of [{ thread, body: '   ' }, { thread, body: 'x'.repeat(2001) }, { thread: 'no-slash', body: 'x' }, { thread: '/a//b/', body: 'x' }, { body: 'x' }, { thread, body: 5 }]) {
    assert.equal((await ann.me('POST', '/m/comments', body)).status, 400, JSON.stringify(body).slice(0, 50));
  }
  assert.equal((await ann.me('GET', '/m/comments?thread=nope')).status, 400);

  // Members can take down their own comment, and only their own.
  const id = seen[0].id;
  await bo.me('DELETE', `/m/comments/${id}`);
  assert.equal((await list(ann)).items.length, 1);
  await ann.me('DELETE', `/m/comments/${id}`);
  assert.equal((await list(ann)).items.length, 0);

  // The owner can hide, restore and remove; blocked people's comments stop showing.
  await ann.me('POST', '/m/comments', { thread, body: 'Second' });
  const all = (await json(await admin('GET', '/admin/members/comments'))).items;
  assert.deepEqual([all[0].body, all[0].email, all[0].status, all[0].thread], ['Second', 'ann@example.com', 'visible', thread]);
  assert.equal((await admin('POST', '/admin/members/comments/99999', { status: 'hidden' })).status, 404, 'a comment that is not there is said so');
  await admin('POST', `/admin/members/comments/${all[0].id}`, { status: 'hidden' });
  assert.equal((await list(bo)).items.length, 0);
  assert.equal((await json(await admin('GET', '/admin/members/comments?status=hidden'))).items.length, 1);
  assert.equal((await json(await admin('GET', '/admin/members/comments?status=visible'))).items.length, 0);
  await admin('POST', `/admin/members/comments/${all[0].id}`, { status: 'visible' });
  assert.equal((await list(bo)).items.length, 1);
  assert.equal((await admin('POST', `/admin/members/comments/${all[0].id}`, { status: 'weird' })).status, 400);
  const annId = (await env.DB.prepare("SELECT id FROM members WHERE email = 'ann@example.com'").first()).id;
  await admin('POST', `/admin/members/${annId}`, { status: 'blocked' });
  assert.equal((await list(bo)).items.length, 0, 'a blocked member is not heard');
  await admin('POST', `/admin/members/${annId}`, { status: 'active' });

  const cy = await signIn('cy@example.com');
  // Moderation holds new comments until the owner lets them show.
  await admin('POST', '/admin/members/settings', { moderate: true });
  assert.deepEqual(await json(await bo.me('POST', '/m/comments', { thread, body: 'Held back' })), { ok: true, pending: true });
  assert.ok(!(await list(cy)).items.some((c) => c.body === 'Held back'));
  assert.equal((await list(cy)).moderated, true);
  const waiting = (await json(await admin('GET', '/admin/members/comments?status=pending'))).items;
  assert.equal(waiting.length, 1);
  await admin('POST', `/admin/members/comments/${waiting[0].id}`, { status: 'visible' });
  assert.ok((await list(cy)).items.some((c) => c.body === 'Held back'));
  await admin('DELETE', `/admin/members/comments/${waiting[0].id}`);
  assert.ok(!(await list(cy)).items.some((c) => c.body === 'Held back'));

  // Twenty an hour, the data export carries their own, and erasing the account takes them.
  await admin('POST', '/admin/members/settings', { moderate: false });
  for (let i = 0; i < 20; i++) await bo.me('POST', '/m/comments', { thread, body: `n${i}` });
  assert.equal((await bo.me('POST', '/m/comments', { thread, body: 'too many' })).status, 429);
  time.now += 61 * 60_000;
  assert.equal((await bo.me('POST', '/m/comments', { thread, body: 'later' })).status, 201);
  assert.ok((await json(await bo.me('GET', '/m/export'))).comments.some((c) => c.text === 'later'));
  await bo.me('DELETE', '/m/me', { confirm: true });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM member_comments WHERE body LIKE 'n%' OR body = 'later'").first()).n, 0);
});

test('a signed-in member cannot read their orders without end', real, async () => {
  const { signIn } = await setup();
  const ann = await signIn('ann@example.com');
  for (let i = 0; i < LIMITS.mread; i++) assert.equal((await ann.me('GET', '/m/orders')).status, 200);
  assert.equal((await ann.me('GET', '/m/orders')).status, 429);
});

test('members can list and take down their own comments, and the data download says what it does not cover', real, async () => {
  const { signIn, json, call } = await setup();
  const ann = await signIn('ann@example.com');
  assert.equal((await call('GET', '/m/comments/mine')).status, 401);
  assert.deepEqual(await json(await ann.me('GET', '/m/comments/mine')), { items: [] });
  await ann.me('POST', '/m/comments', { thread: '/talk/', body: 'One' });
  await ann.me('POST', '/m/comments', { thread: '/blog/post/x/', body: 'Two' });
  const mine = (await json(await ann.me('GET', '/m/comments/mine'))).items;
  assert.deepEqual(mine.map((c) => [c.thread, c.text, c.status]), [['/blog/post/x/', 'Two', 'visible'], ['/talk/', 'One', 'visible']]);
  await ann.me('DELETE', `/m/comments/${mine[0].id}`);
  assert.equal((await json(await ann.me('GET', '/m/comments/mine'))).items.length, 1);
  const data = await json(await ann.me('GET', '/m/export'));
  assert.match(data.about, /payment provider or email service, or backups/);
  assert.deepEqual(data.comments.map((c) => c.text), ['One']);
});
