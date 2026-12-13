// The report form's abuse protection: each layer on its own, with the clock under the test's control.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { report } from '../../edge/moderation.js';
import { challengePassed, checkFormToken, formToken, MAX_BODY, readCapped } from '../../edge/report-guard.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const T0 = Date.UTC(2026, 11, 12, 12);
const base = async (extra = {}) => ({ CONTROL: sqliteD1(DatabaseSync, CONTROL_MIGRATIONS), PLATFORM_KEY_HASH: await sha256('k'), PLATFORM_HOST: 'edge.example', ...extra });
const post = (env, body, { now = T0 + 10000, ip = '9.9.9.1', raw, headers = {} } = {}) => report(new Request('https://edge.example/report', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...headers }, body: raw ?? JSON.stringify(body) }), env, now);
const ok = async (env, over = {}) => ({ t: await formToken(env, T0), url: 'https://shop.example.org/a.html', kind: 'abuse', details: 'Threats', ...over });
const count = async (env) => (await env.CONTROL.prepare('SELECT COUNT(*) AS n FROM reports').first()).n;

test('the form is served fresh with a token, a hidden field and security headers, and shows the challenge only when it is configured', async () => {
  const env = await base();
  const plain = await report(new Request('https://edge.example/report'), env, T0);
  const html = await plain.text();
  assert.equal(plain.headers.get('cache-control'), 'no-store');
  assert.match(plain.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(html, /name="t" value="\d{13}\.[\w-]+"/);
  assert.match(html, /name="website"[^>]*tabindex="-1"/);
  assert.doesNotMatch(html, /challenges\.cloudflare\.com|cf-turnstile/);
  assert.doesNotMatch(html, /legal questions/);
  const withContact = await (await report(new Request('https://edge.example/report'), await base({ CONTACT_EMAIL: 'policies@example.org"><b>' }), T0)).text();
  assert.match(withContact, /Copyright notices and other legal questions can also be sent to <a href="mailto:policies@example\.org&quot;&gt;&lt;b&gt;">/);
  const withChallenge = await (await report(new Request('https://edge.example/report'), await base({ TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'key"><script>1</script>' }), T0)).text();
  assert.match(withChallenge, /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/);
  assert.match(withChallenge, /data-sitekey="keyscript1script"/);
  assert.doesNotMatch(withChallenge, /<script>1/);
});

test('the form token is signed, not too fast, not too old, and not accepted from another platform key', async () => {
  const env = await base();
  const token = await formToken(env, T0);
  assert.equal(await checkFormToken(env, token, T0 + 1000), 'early');
  assert.equal(await checkFormToken(env, token, T0 + 3000), 'ok');
  assert.equal(await checkFormToken(env, token, T0 + 2 * 3600 * 1000 + 1), 'expired');
  for (const bad of [undefined, '', 'abc', `${T0}`, `${T0}.nope`, `${token}.more`, `12.${token.split('.')[1]}`, `${T0 + 1}.${token.split('.')[1]}`]) assert.equal(await checkFormToken(env, bad, T0 + 5000), 'invalid');
  assert.equal(await checkFormToken(await base({ PLATFORM_KEY_HASH: await sha256('other') }), token, T0 + 5000), 'invalid');
});

test('a report needs a fresh, honest form: no token, a too-quick one, a stale one and a filled hidden field are all turned away', async () => {
  const env = await base();
  const { t, ...rest } = await ok(env);
  assert.equal((await post(env, rest)).status, 400);
  assert.equal((await (await post(env, rest)).json()).error, 'form_expired');
  assert.equal((await (await post(env, { ...rest, t }, { now: T0 + 500 })).json()).error, 'try_again');
  assert.equal((await (await post(env, { ...rest, t }, { now: T0 + 3 * 3600 * 1000 })).json()).error, 'form_expired');
  // A bot that fills the hidden field is told it worked, and nothing is kept.
  const bot = await post(env, { ...rest, t, website: 'http://spam.example' });
  assert.equal(bot.status, 201);
  assert.match((await bot.json()).report_id, /^r-/);
  assert.equal(await count(env), 0);
  assert.equal((await post(env, { ...rest, t })).status, 201);
  assert.equal(await count(env), 1);
});

test('child-safety reports skip the token, hidden field and challenge so a real reporter always gets through', async () => {
  const env = await base({ TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k' });
  const res = await post(env, { url: 'https://shop.example.org/a.html', kind: 'csam', details: 'urgent', website: 'autofilled' });
  assert.equal(res.status, 201);
  assert.equal(await count(env), 1);
});

test('the body is size-limited whether or not a length is declared, and an address that is not an email is refused', async () => {
  const env = await base({ REPORT_RATE_PER_MINUTE: '1000' });
  assert.equal((await post(env, null, { raw: 'x'.repeat(MAX_BODY + 1) })).status, 413);
  assert.equal((await post(env, null, { raw: '{}', headers: { 'content-length': String(MAX_BODY + 1) } })).status, 413);
  const chunked = new Request('https://edge.example/report', { method: 'POST', body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('a'.repeat(MAX_BODY))); c.enqueue(new TextEncoder().encode('b')); c.close(); } }), duplex: 'half' });
  assert.equal((await report(chunked, env, T0)).status, 413);
  assert.equal(await readCapped(new Request('https://edge.example/x')), '');
  assert.equal(await readCapped(new Request('https://edge.example/x', { method: 'POST', body: 'a' }), 5), 'a');
  assert.equal((await post(env, await ok(env, { contact: 'not an email' }))).status, 400);
  assert.equal((await (await post(env, await ok(env, { contact: 'not an email' }))).json()).error, 'invalid_contact');
  assert.equal((await post(env, await ok(env, { contact: 'me@claimant.example' }))).status, 201);
  // Arrays and other JSON that is not an object are just empty reports.
  assert.equal((await post(env, [1, 2])).status, 400);
});

test('the challenge: needed when configured, checked with Cloudflare, bound to this host, and an outage does not block a report', async () => {
  const env = await base({ TURNSTILE_SECRET: 'sec', TURNSTILE_SITE_KEY: 'site' });
  const asked = [];
  const reply = (data, status = 200) => async (url, init) => { asked.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(data), { status }); };
  assert.equal(await challengePassed({}, undefined), true);
  for (const bad of [undefined, '', 5, 'x'.repeat(2049)]) assert.equal(await challengePassed(env, bad, '1.2.3.4', reply({ success: true })), false);
  assert.equal(asked.length, 0);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply({ success: true, hostname: 'edge.example' })), true);
  assert.deepEqual(asked[0], { url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify', body: { secret: 'sec', response: 'tok', remoteip: '1.2.3.4' } });
  assert.equal(await challengePassed(env, 'tok', 'unknown', reply({ success: true })), true);
  assert.equal('remoteip' in asked[1].body, false);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply({ success: true, hostname: 'example.com' })), true);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply({ success: true, hostname: 'copied.example' })), false);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply({ success: false, 'error-codes': ['invalid-input-response'] })), false);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply({}, 500)), true);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', async () => { throw new Error('network'); }), true);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', async () => new Response('not json')), true);
  assert.equal(await challengePassed(env, 'tok', '1.2.3.4', reply(null)), false);
  assert.equal(await challengePassed({ ...env, PLATFORM_HOST: '' }, 'tok', '1.2.3.4', reply({ success: true, hostname: 'anything.example' })), true);

  // Through the form: a failed check is a 400 and nothing is kept; a pass files the report.
  const real = globalThis.fetch;
  try {
    globalThis.fetch = reply({ success: false });
    assert.equal((await (await post(env, { ...(await ok(env)), 'cf-turnstile-response': 'tok' })).json()).error, 'challenge_failed');
    assert.equal(await count(env), 0);
    globalThis.fetch = reply({ success: true, hostname: 'edge.example' });
    assert.equal((await post(env, { ...(await ok(env)), 'cf-turnstile-response': 'tok' })).status, 201);
  } finally { globalThis.fetch = real; }
});

test('pacing: a daily cap per visitor (three times higher for child safety), an hourly cap for the whole form, and a daily cap per reported site that quietly absorbs the rest', async () => {
  const env = await base({ REPORT_RATE_PER_MINUTE: '1000', REPORT_RATE_PER_DAY: '3', REPORT_GLOBAL_PER_HOUR: '1000', REPORT_HOST_PER_DAY: '1000' });
  const send = async (over, ip = '8.8.8.8', now = T0 + 10000) => post(env, await ok(env, over), { ip, now });
  for (let i = 0; i < 3; i += 1) assert.equal((await send({ details: `d${i}` })).status, 201);
  assert.equal((await send({ details: 'd3' })).status, 429);
  assert.equal((await send({ details: 'd4' }, '8.8.4.4')).status, 201);
  // Child safety allows nine a day from one visitor, then slows down too.
  for (let i = 0; i < 9; i += 1) assert.equal((await send({ kind: 'csam', details: `c${i}` }, '7.7.7.7')).status, 201);
  assert.equal((await send({ kind: 'csam', details: 'c9' }, '7.7.7.7')).status, 429);
  // The next day the visitor may report again.
  assert.equal((await send({ details: 'd5' }, '8.8.8.8', T0 + 25 * 3600 * 1000 + 10000)).status, 400); // the old form is too old
  assert.equal((await post(env, { ...(await ok(env, { details: 'd5' })), t: await formToken(env, T0 + 25 * 3600 * 1000) }, { ip: '8.8.8.8', now: T0 + 25 * 3600 * 1000 + 10000 })).status, 201);

  const crowded = await base({ REPORT_RATE_PER_MINUTE: '1000', REPORT_RATE_PER_DAY: '1000', REPORT_HOST_PER_DAY: '2', REPORT_GLOBAL_PER_HOUR: '4' });
  const fromEveryone = async (over, n) => post(crowded, await ok(crowded, over), { ip: `6.6.6.${n}` });
  assert.equal((await fromEveryone({ details: 'a' }, 1)).status, 201);
  assert.equal((await fromEveryone({ details: 'b' }, 2)).status, 201);
  const absorbed = await fromEveryone({ details: 'c' }, 3);
  assert.equal(absorbed.status, 202);
  assert.deepEqual(await absorbed.json(), { received: true });
  assert.equal(await count(crowded), 2);
  // Another site is not affected by the first one's cap, but the whole form's hourly cap is.
  assert.equal((await fromEveryone({ url: 'https://other.example.net/', details: 'd' }, 4)).status, 201);
  const busy = await fromEveryone({ url: 'https://third.example.net/', details: 'e' }, 5);
  assert.equal(busy.status, 503);
  assert.equal((await busy.json()).error, 'busy');
  // Child-safety reports ignore the site and hourly caps.
  assert.equal((await fromEveryone({ kind: 'csam', details: 'urgent' }, 6)).status, 201);
  assert.equal((await fromEveryone({ kind: 'csam', details: 'urgent two' }, 7)).status, 201);
});

test('the same report again within a day is the one already filed; a day later it is new', async () => {
  const env = await base({ REPORT_RATE_PER_MINUTE: '1000' });
  const first = await (await post(env, await ok(env))).json();
  const again = await post(env, await ok(env), { ip: '5.5.5.5' });
  assert.equal(again.status, 200);
  assert.equal((await again.json()).report_id, first.report_id);
  assert.equal(await count(env), 1);
  const later = T0 + 25 * 3600 * 1000;
  const next = await post(env, { ...(await ok(env)), t: await formToken(env, later) }, { now: later + 10000, ip: '5.5.5.6' });
  assert.equal(next.status, 201);
  assert.equal(await count(env), 2);
});

test('pacing counters clear when their window is over, so the rate table does not grow', async () => {
  const env = await base({ REPORT_RATE_PER_MINUTE: '1000' });
  await post(env, await ok(env));
  const before = (await env.CONTROL.prepare('SELECT COUNT(*) AS n FROM rate').first()).n;
  assert.ok(before >= 3);
  const later = T0 + 26 * 3600 * 1000;
  await post(env, { ...(await ok(env, { details: 'later' })), t: await formToken(env, later) }, { now: later + 10000 });
  const after = (await env.CONTROL.prepare('SELECT COUNT(*) AS n FROM rate').first()).n;
  assert.equal(after, before);
});
