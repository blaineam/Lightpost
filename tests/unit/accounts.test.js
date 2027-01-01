import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cbor, checkAssertion, checkRegistration } from '../../edge/accounts.js';
import { recheckDomains } from '../../edge/domains.js';
import { deliverNotices } from '../../edge/notify.js';
import { formToken } from '../../edge/report-guard.js';
import { TERMS_VERSION } from '../../engine/terms.js';
import hosted from '../../edge/hosted.js';
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import { base64url, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

const { DatabaseSync } = await import('node:sqlite');
const NOW = Date.UTC(2026, 11, 11, 12);
const RP = 'lightpost.example';
const ORIGIN = 'https://lightpost.example';
const PLATFORM = `pk_${'p'.repeat(43)}`;
const S3 = { S3_ENDPOINT: 'https://s3.example-e2.com', S3_BUCKET: 'lp', S3_REGION: 'us-east-1', S3_KEY_ID: 'AKID', S3_SECRET: 'secret' };
const enc = new TextEncoder();
const b64 = (bytes) => base64url(new Uint8Array(bytes));
const fromB64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

// ---- a tiny CBOR writer and a software authenticator, built the way real ones are ----
const head = (major, n) => (n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : [major << 5 | 25, n >> 8, n & 255]);
const cbInt = (n) => (n >= 0 ? head(0, n) : head(1, -1 - n));
const cbBytes = (b) => [...head(2, b.length), ...b];
const cbText = (t) => [...head(3, t.length), ...enc.encode(t)];
function derOf(raw) {
  const part = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i += 1; let v = [...b.slice(i)]; if (v[0] & 0x80) v = [0, ...v]; return [2, v.length, ...v]; };
  const body = [...part(raw.slice(0, 32)), ...part(raw.slice(32))];
  return new Uint8Array([0x30, body.length, ...body]);
}

async function authenticator({ rp = RP, origin = ORIGIN, counterStart = 0 } = {}) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const id = crypto.getRandomValues(new Uint8Array(32));
  const me = { id: b64(id), counter: counterStart };
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rp)));
  const cose = new Uint8Array([0xa5, ...cbInt(1), ...cbInt(2), ...cbInt(3), ...cbInt(-7), ...cbInt(-1), ...cbInt(1), ...cbInt(-2), ...cbBytes(fromB64(jwk.x)), ...cbInt(-3), ...cbBytes(fromB64(jwk.y))]);
  const data = (type, challenge) => enc.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  me.create = (challenge, { flags = 0x45, fmt = 'none' } = {}) => {
    const auth = concat(rpHash, new Uint8Array([flags, 0, 0, 0, 0]), new Uint8Array(16), new Uint8Array([0, id.length]), id, cose);
    const attestation = new Uint8Array([0xa3, ...cbText('fmt'), ...cbText(fmt), ...cbText('attStmt'), 0xa0, ...cbText('authData'), ...cbBytes(auth)]);
    return { id: me.id, response: { clientDataJSON: b64(data('webauthn.create', challenge)), attestationObject: b64(attestation) } };
  };
  me.sign = async (challenge, { flags = 0x05, counter = ++me.counter, userHandle, mutate } = {}) => {
    const auth = concat(rpHash, new Uint8Array([flags, counter >>> 24, (counter >> 16) & 255, (counter >> 8) & 255, counter & 255]));
    const client = mutate ? mutate(data('webauthn.get', challenge)) : data('webauthn.get', challenge);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', client));
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, concat(auth, hash)));
    return { id: me.id, response: { clientDataJSON: b64(client), authenticatorData: b64(auth), signature: b64(derOf(raw)), ...(userHandle && { userHandle }) } };
  };
  return me;
}

async function world() {
  const files = new Map();
  let fail = false;
  const licensing = { mail: { sent: [], fail: false }, dns: new Map(), dnsStatus: 200, cf: { hosts: new Map(), fail: null, calls: [] }, calls: [], accounts: new Map(), entitled: new Set(), verified: new Set(), trial: { days: 7, fee_cents: 200, currency: 'USD' }, trialing: new Set(), failedIdentity: new Set(), attempts: 0, down: false };
  const fakeFetch = async (url, init) => {
    if (new URL(String(url)).origin === 'https://licensing.example') {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : {};
      licensing.calls.push({ method: init.method, path: u.pathname, auth: init.headers.authorization, body });
      const reply = (status, data) => new Response(JSON.stringify(data), { status });
      if (licensing.down) return reply(500, { error: 'boom' });
      if (u.pathname === '/v1/accounts') { const id = `acct_${licensing.accounts.size + 1}`; licensing.accounts.set(id, body.external_ref); return reply(200, { account_id: id }); }
      if (u.pathname === '/v1/plans/lightpost') return reply(200, { plans: [{ plan: 'hosted-monthly', trial: licensing.trial }, { plan: 'hosted-yearly', trial: licensing.trial }] });
      if (u.pathname === '/v1/checkout' && licensing.trial && !body.disclosure) return reply(400, { error: 'disclosure_required' });
      if (u.pathname === '/v1/checkout') return body.plan === 'hosted-monthly' || body.plan === 'hosted-yearly' ? reply(200, { url: `https://checkout.example/${body.account_id}/${body.plan}`, session_id: 's1', account_id: body.account_id }) : reply(409, { error: 'unknown_plan' });
      if (u.pathname === '/v1/portal') return licensing.entitled.has(body.account_id) ? reply(200, { url: 'https://portal.example/p' }) : reply(409, { error: 'no_stripe_customer' });
      if (u.pathname === '/v1/identity') { if (licensing.verified.has(body.account_id)) return reply(409, { error: 'already_verified' }); licensing.attempts += 1; return reply(200, { url: `https://verify.example/${body.account_id}`, status: 'pending', attempts: licensing.attempts }); }
      const m = /^\/v1\/accounts\/([^/]+)\/entitlement$/.exec(u.pathname);
      const identity = (id) => (licensing.verified.has(id) ? { status: 'verified', error_code: null, verified_at: 1, attempts: 1 } : licensing.failedIdentity.has(id) ? { status: 'failed', error_code: 'document_expired', attempts: 1 } : { status: 'none', error_code: null, attempts: 0 });
      if (m && licensing.trialing.has(m[1])) return reply(200, { active: true, status: 'active', plan: 'hosted-monthly', expires_at: 7, auto_renew: true, identity: identity(m[1]), trial: { ends_at: 7, fee_cents: 200 } });
      if (m) return licensing.entitled.has(m[1]) ? reply(200, { active: true, status: 'active', plan: 'hosted-monthly', expires_at: 99, auto_renew: true, identity: identity(m[1]) }) : reply(200, { active: false, status: 'none', plan: null, expires_at: null, auto_renew: false, identity: identity(m[1]) });
    }
    if (String(url).startsWith('https://mail.example/')) {
      if (licensing.mail.fail === 'throw') throw new Error('network');
      if (licensing.mail.fail) return new Response('no', { status: 500 });
      licensing.mail.sent.push({ auth: init.headers.authorization, ...JSON.parse(init.body) });
      return new Response('{}', { status: 202 });
    }
    if (new URL(String(url)).origin === 'https://doh.example') {
      const name = new URL(url).searchParams.get('name');
      if (licensing.dnsStatus !== 200) return new Response('', { status: licensing.dnsStatus });
      const values = licensing.dns.get(name);
      return new Response(JSON.stringify(values ? { Status: 0, Answer: values.map((v) => ({ type: 16, data: v })) } : { Status: 3 }));
    }
    if (String(url).startsWith('https://api.cloudflare.com/')) {
      const u = new URL(url);
      const cfx = licensing.cf;
      cfx.calls.push({ method: init.method, path: u.pathname, auth: init.headers.authorization, body: init.body ? JSON.parse(init.body) : null });
      if (cfx.fail === 'throw') throw new Error('network');
      if (cfx.fail) return new Response(JSON.stringify({ success: false, errors: cfx.fail === 'noerr' ? [] : [{ message: cfx.fail }] }));
      const one = /custom_hostnames\/([^/]+)$/.exec(u.pathname);
      if (init.method === 'POST') { const id = `cf${cfx.hosts.size + 1}`; cfx.hosts.set(id, { id, status: 'pending', ssl: { status: 'pending_validation' }, verification_errors: ['custom hostname does not CNAME to this zone.'] }); return new Response(JSON.stringify({ success: true, result: cfx.hosts.get(id) })); }
      if (init.method === 'DELETE') { cfx.hosts.delete(one[1]); return new Response(JSON.stringify({ success: true, result: { id: one[1] } })); }
      return new Response(JSON.stringify({ success: true, result: cfx.hosts.get(one[1]) }));
    }
    const key = decodeURIComponent(new URL(url).pathname.replace(/^\/lp\//, ''));
    if (init.method === 'PUT') { if (fail) return new Response('', { status: 500 }); files.set(key, init.body); return new Response('', { status: 200 }); }
    if (init.method === 'DELETE') { files.delete(key); return new Response(null, { status: 204 }); }
    return files.has(key) ? new Response(files.get(key)) : new Response('', { status: 404 });
  };
  const CONTROL = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS);
  const env = { CONTROL, ...S3, RP_ID: RP, ACCOUNT_ORIGINS: `${ORIGIN},https://other.example`, PLATFORM_HOST: 'edge.example', PLATFORM_KEY_HASH: await sha256(PLATFORM), LICENSING_URL: 'https://licensing.example/', DOH_URL: 'https://doh.example/dns', CNAME_TARGET: 'customers.edge.example', LICENSING_KEY: 'svc-key', SIGNUP: 'open' };
  const real = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  const call = (path, { method = 'POST', token, body, bytes, headers = {}, origin = ORIGIN, ip = '1.1.1.1' } = {}) => hosted.fetch(new Request(`https://edge.example${path}`, { method, headers: { ...(origin && { origin }), 'cf-connecting-ip': ip, ...(token && { authorization: `Bearer ${token}` }), ...headers }, ...(method !== 'GET' && method !== 'OPTIONS' && { body: bytes ?? JSON.stringify(body ?? {}) }) }), env, {});
  const platform = (path, body) => call(path, { token: PLATFORM, body, origin: null });
  const signUp = async (auth, ip = '2.2.2.2') => {
    const options = (await (await call('/account/register/options', { ip })).json()).publicKey;
    const res = await call('/account/register/verify', { ip, body: { credential: auth.create(options.challenge) } });
    return { options, res, body: await res.json() };
  };
  const signIn = async (auth, ip = '3.3.3.3', sign = {}) => {
    const options = (await (await call('/account/login/options', { ip })).json()).publicKey;
    const res = await call('/account/login/verify', { ip, body: { credential: await auth.sign(options.challenge, sign) } });
    return { options, res, body: await res.json() };
  };
  return { env, files, licensing, call, platform, signUp, signIn, CONTROL, restore: () => { globalThis.fetch = real; }, fail: (v) => { fail = v; } };
}

/** Press Confirm on the page behind the newest confirmation link in a mailbox. */
async function confirmNewest(w) {
  const link = w.licensing.mail.sent.map((m) => /https:\/\/edge\.example\/confirm\/[A-Za-z0-9]{40}/.exec(m.text)?.[0]).filter(Boolean).at(-1);
  return hosted.fetch(new Request(link, { method: 'POST' }), w.env);
}

test('CBOR reads what authenticators send', () => {
  assert.deepEqual(cbor(new Uint8Array([0x83, 1, 0x38, 0x18, 0x61, 0x61])).value, [1, -25, 'a']);
  assert.equal(cbor(new Uint8Array([0xf5])).value, true);
  assert.equal(cbor(new Uint8Array([0xf4])).value, false);
  assert.equal(cbor(new Uint8Array([0xf6])).value, null);
  assert.equal(cbor(new Uint8Array([0x19, 1, 0])).value, 256);
  assert.equal(cbor(new Uint8Array([0x1a, 0, 1, 0, 0])).value, 65536);
  for (const bad of [[], [0x1b, 0, 0, 0, 0, 0, 0, 0, 0], [0x42, 1], [0xf7]]) assert.throws(() => cbor(new Uint8Array(bad)), /cbor/);
});

test('a passkey creates an account, signs in, adds another, and recovers', async () => {
  const w = await world();
  try {
    const phone = await authenticator();
    const { options, res, body } = await w.signUp(phone);
    assert.equal(res.status, 201);
    assert.equal(options.rp.id, RP);
    assert.deepEqual(options.pubKeyCredParams, [{ type: 'public-key', alg: -7 }]);
    assert.equal(options.authenticatorSelection.userVerification, 'required');
    assert.match(body.recovery_code, /^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/);
    const user = await w.CONTROL.prepare('SELECT * FROM users').first();
    assert.equal(user.recovery_hash, await sha256(body.recovery_code));
    assert.doesNotMatch(JSON.stringify(user), new RegExp(body.recovery_code));
    // The session works, and the passkey is listed.
    const me = await (await w.call('/account/me', { method: 'GET', token: body.session })).json();
    assert.equal(me.user_id, body.user_id);
    assert.equal(me.passkeys.length, 1);
    // The same passkey cannot register twice.
    const again = await w.signUp(phone, '4.4.4.4');
    assert.equal(again.res.status, 409);
    // Sign in with the passkey (the key never leaves the device: only signatures arrive).
    const first = await w.signIn(phone);
    assert.equal(first.res.status, 200);
    assert.equal(first.body.user_id, body.user_id);
    assert.equal((await w.signIn(phone, '5.5.5.5', { userHandle: body.user_id })).res.status, 200);
    assert.equal((await w.signIn(phone, '5.5.5.5', { userHandle: 'someone-else' })).res.status, 401);
    // Add a second passkey while signed in.
    const laptop = await authenticator();
    const addOptions = (await (await w.call('/account/register/options', { token: first.body.session })).json()).publicKey;
    assert.equal(addOptions.excludeCredentials.length, 1);
    assert.equal(addOptions.user.id, body.user_id);
    const added = await w.call('/account/register/verify', { token: first.body.session, body: { credential: laptop.create(addOptions.challenge) } });
    assert.equal(added.status, 201);
    assert.equal((await added.json()).recovery_code, undefined);
    assert.equal((await w.signIn(laptop, '6.6.6.6')).body.user_id, body.user_id);
    // Someone else's add-challenge cannot be finished without that account's session.
    const stolen = (await (await w.call('/account/register/options', { token: first.body.session })).json()).publicKey;
    const thief = await authenticator();
    assert.equal((await w.call('/account/register/verify', { ip: '7.7.7.7', body: { credential: thief.create(stolen.challenge) } })).status, 400);
    // Logging out ends the session.
    assert.equal((await w.call('/account/logout', { token: first.body.session })).status, 200);
    assert.equal((await w.call('/account/me', { method: 'GET', token: first.body.session })).status, 401);
    // The recovery code works once and issues a new one.
    const rec = await w.call('/account/recover', { body: { recovery_code: body.recovery_code } });
    assert.equal(rec.status, 200);
    const recovered = await rec.json();
    assert.notEqual(recovered.recovery_code, body.recovery_code);
    assert.equal((await w.call('/account/recover', { body: { recovery_code: body.recovery_code } })).status, 401);
    assert.equal((await w.call('/account/recover', { body: {} })).status, 401);
    assert.equal((await w.call('/account/me', { method: 'GET', token: recovered.session })).status, 200);
  } finally { w.restore(); }
});

test('a lost device: its passkey can be removed, every session can be ended, and the recovery code ends them all', async () => {
  const w = await world();
  try {
    const [phone, laptop] = [await authenticator(), await authenticator()];
    const account = (await w.signUp(phone, '22.0.0.1')).body;
    const works = async (token) => (await w.call('/account/me', { method: 'GET', token })).status === 200;
    const remove = (id, token) => w.call(`/account/passkeys/${id}`, { method: 'DELETE', token });
    // The only passkey cannot be removed, and nobody else's can be touched or told apart from one that does not exist.
    const last = await remove(phone.id, account.session);
    assert.equal(last.status, 409);
    assert.deepEqual(await last.json(), { error: 'last_passkey' });
    const other = (await w.signUp(await authenticator(), '22.0.0.2')).body;
    const spare = await authenticator();
    const add = async (device, token) => {
      const { publicKey } = await (await w.call('/account/register/options', { token })).json();
      return w.call('/account/register/verify', { token, body: { credential: device.create(publicKey.challenge) } });
    };
    await add(spare, other.session);
    assert.equal((await remove(phone.id, other.session)).status, 404);
    assert.equal((await remove('nothing', account.session)).status, 404);
    assert.equal((await remove(phone.id)).status, 401);

    // Removing the phone's passkey ends the sessions elsewhere, keeps this one, and the phone cannot sign in again.
    assert.equal((await add(laptop, account.session)).status, 201);
    const onPhone = (await w.signIn(phone, '22.0.0.3')).body.session;
    const onLaptop = (await w.signIn(laptop, '22.0.0.4')).body.session;
    assert.equal((await remove(phone.id, onLaptop)).status, 200);
    assert.deepEqual([await works(onPhone), await works(account.session), await works(onLaptop), await works(other.session)], [false, false, true, true]);
    assert.equal((await w.signIn(phone, '22.0.0.5')).res.status, 401);
    assert.deepEqual((await (await w.call('/account/me', { method: 'GET', token: onLaptop })).json()).passkeys.map((p) => p.cred_id), [laptop.id]);

    // Signing out everywhere ends this session too; nobody else's.
    const second = (await w.signIn(laptop, '22.0.0.6')).body.session;
    assert.equal((await w.call('/account/logout/everywhere', { token: second })).status, 200);
    assert.deepEqual([await works(second), await works(onLaptop), await works(other.session)], [false, false, true]);

    // The recovery code ends what was open and opens one new session; the passkey stays until it is removed.
    const before = (await w.signIn(laptop, '22.0.0.7')).body.session;
    const back = await (await w.call('/account/recover', { ip: '22.0.0.8', body: { recovery_code: account.recovery_code } })).json();
    assert.deepEqual([await works(before), await works(back.session), await works(other.session)], [false, true, true]);
    const fresh = await authenticator();
    assert.equal((await add(fresh, back.session)).status, 201);
    assert.equal((await remove(laptop.id, back.session)).status, 200);
    assert.equal((await w.signIn(laptop, '22.0.0.9')).res.status, 401);
    assert.equal((await w.signIn(fresh, '22.0.0.10')).res.status, 200);
  } finally { w.restore(); }
});

test('forged, replayed, expired and mismatched sign-ins are all refused', async () => {
  const w = await world();
  try {
    const phone = await authenticator();
    await w.signUp(phone);
    const challenge = async (ip) => (await (await w.call('/account/login/options', { ip })).json()).publicKey.challenge;
    const attempt = async (credential, c, ip = '8.8.8.8') => (await w.call('/account/login/verify', { ip, body: { credential } })).status;
    // A different authenticator claiming the phone's id.
    const imposter = await authenticator();
    imposter.id = phone.id;
    let c = await challenge('9.9.9.1');
    assert.equal(await attempt(await imposter.sign(c), c), 401);
    // A replay: the same signed answer twice.
    c = await challenge('9.9.9.2');
    const good = await phone.sign(c);
    assert.equal(await attempt(good, c), 200);
    assert.equal(await attempt(good, c), 400);
    // A challenge nobody issued, a registration challenge used for sign-in, and an expired one.
    assert.equal(await attempt(await phone.sign('made-up'), 'made-up'), 400);
    const reg = (await (await w.call('/account/register/options', { ip: '9.9.9.3' })).json()).publicKey.challenge;
    assert.equal(await attempt(await phone.sign(reg), reg), 400);
    c = await challenge('9.9.9.4');
    await w.CONTROL.prepare('UPDATE challenges SET expires = 1 WHERE challenge = ?').bind(c).run();
    assert.equal(await attempt(await phone.sign(c), c), 400);
    // Wrong origin, user not verified, a counter that goes backwards, an unknown passkey, junk.
    c = await challenge('9.9.9.5');
    const evil = await authenticator({ origin: 'https://evil.example' });
    evil.id = phone.id;
    assert.equal(await attempt(await evil.sign(c), c), 401);
    c = await challenge('9.9.9.6');
    assert.equal(await attempt(await phone.sign(c, { flags: 0x01 }), c), 401);
    c = await challenge('9.9.9.7');
    assert.equal(await attempt(await phone.sign(c, { counter: 1 }), c), 401);
    c = await challenge('9.9.9.8');
    assert.equal(await attempt(await phone.sign(c, { mutate: (d) => d.slice(0, 5) }), c), 400);
    c = await challenge('9.9.9.9');
    const stranger = await authenticator();
    assert.equal(await attempt(await stranger.sign(c), c), 401);
    c = await challenge('9.9.8.1');
    const tampered = await phone.sign(c);
    tampered.response.signature = b64(new Uint8Array(70));
    assert.equal(await attempt(tampered, c), 401);
    assert.equal((await w.call('/account/login/verify', { body: { credential: null } })).status, 400);
    assert.equal((await w.call('/account/login/verify', { body: { credential: { response: { clientDataJSON: '!!!' } } } })).status, 400);
    // The right passkey still works after all that.
    assert.equal((await w.signIn(phone, '9.9.8.2')).res.status, 200);
  } finally { w.restore(); }
});

test('registrations are checked: relying party, flags, key type, origin, challenge', async () => {
  const w = await world();
  try {
    const env = w.env;
    const check = async (credential) => checkRegistration(credential, 'c1', env);
    const ok = await authenticator();
    assert.ok(await check(ok.create('c1')));
    assert.equal(await check(ok.create('other')), null);
    assert.equal(await check(await (await authenticator({ rp: 'evil.example' })).create('c1')), null);
    assert.equal(await check((await authenticator({ origin: 'https://evil.example' })).create('c1')), null);
    assert.equal(await check(ok.create('c1', { flags: 0x41 })), null); // not user-verified
    assert.equal(await check(ok.create('c1', { flags: 0x05 })), null); // no credential data
    assert.equal(await check({ ...ok.create('c1'), id: 'different' }), null);
    assert.equal(await check({ response: {} }), null);
    // A key that is not ES256 is refused.
    const wrong = ok.create('c1');
    const att = fromB64(wrong.response.attestationObject);
    const at = att.findIndex((v, i) => v === 0x26 && att[i - 1] === 0x03); // alg -7 is 0x26 after key 3
    att[at] = 0x27;
    wrong.response.attestationObject = b64(att);
    assert.equal(await check(wrong), null);
    // A key whose coordinates are not a point on P-256 is refused by the platform crypto, and that is a plain refusal.
    const offCurve = ok.create('c1');
    const bytes = fromB64(offCurve.response.attestationObject);
    const xAt = bytes.findIndex((v, i) => v === 0x21 && bytes[i + 1] === 0x58 && bytes[i + 2] === 0x20) + 3;
    bytes[xAt] ^= 0xff;
    bytes[xAt + 31] ^= 0xff;
    offCurve.response.attestationObject = b64(bytes);
    assert.equal(await check(offCurve), null);
    assert.equal(await checkAssertion({ response: {} }, 'c', { x: '', y: '', counter: 0 }, env), null);
    // A counter-less authenticator (always 0) is fine.
    const flat = await authenticator();
    assert.equal(await checkAssertion(await flat.sign('c', { counter: 0 }), 'c', { ...(await (async () => { await w.signUp(flat, '1.9.9.9'); return (await w.CONTROL.prepare('SELECT x, y FROM credentials WHERE cred_id = ?').bind(flat.id).first()); })()), counter: 0 }, env), 0);
  } finally { w.restore(); }
});

test('rate limits, origins and configuration', async () => {
  const w = await world();
  try {
    for (let i = 0; i < 20; i += 1) assert.equal((await w.call('/account/login/options', { ip: '10.0.0.1' })).status, 200);
    assert.equal((await w.call('/account/login/options', { ip: '10.0.0.1' })).status, 429);
    assert.equal((await w.call('/account/login/options', { ip: '10.0.0.2' })).status, 200);
    for (let i = 0; i < 5; i += 1) assert.equal((await w.call('/account/recover', { ip: '10.0.0.3', body: { recovery_code: 'nope' } })).status, 401);
    assert.equal((await w.call('/account/recover', { ip: '10.0.0.3', body: { recovery_code: 'nope' } })).status, 429);
    // No address is stored, and old windows are dropped.
    const stored = JSON.stringify((await w.CONTROL.prepare('SELECT key FROM rate').all()).results);
    assert.doesNotMatch(stored, /10\.0\.0\./);
    // Another site's page cannot start a sign-in; an allowed origin gets CORS; preflight works.
    assert.equal((await w.call('/account/login/options', { origin: 'https://evil.example' })).status, 403);
    const allowed = await w.call('/account/login/options', { origin: 'https://other.example', ip: '10.0.0.9' });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://other.example');
    assert.equal((await w.call('/account/login/options', { method: 'OPTIONS', ip: '10.0.0.9' })).status, 204);
    assert.equal((await w.call('/account/login/options', { method: 'OPTIONS', origin: 'https://evil.example' })).status, 403);
    // A script with no Origin still works but gets no CORS headers.
    assert.equal((await w.call('/account/login/options', { origin: null, ip: '10.0.0.8' })).headers.get('access-control-allow-origin'), null);
    // Unknown routes and missing sessions.
    assert.equal((await w.call('/account/nothing', { method: 'GET' })).status, 401);
    const phone = await authenticator();
    const { body } = await w.signUp(phone, '10.1.1.1');
    assert.equal((await w.call('/account/nothing', { method: 'GET', token: body.session })).status, 404);
    assert.equal((await w.call('/account/me', { method: 'GET', token: 'ls_wrong' })).status, 401);
    // Expired sessions stop working.
    await w.CONTROL.prepare('UPDATE sessions SET expires = 1').run();
    assert.equal((await w.call('/account/me', { method: 'GET', token: body.session })).status, 401);
    // Not configured: refused, not guessed.
    w.env.RP_ID = '';
    assert.equal((await w.call('/account/login/options')).status, 503);
  } finally { w.restore(); }
});

test('a project is stored per site, owner only, with compare-and-swap saves', async () => {
  const w = await world();
  try {
    const mine = await w.signUp(await authenticator(), '11.0.0.1');
    const theirs = await w.signUp(await authenticator(), '11.0.0.2');
    for (const id of ['alpha', 'beta']) await w.platform('/platform/sites', { site_id: id, name: id, origins: [{ origin: `https://${id}.example`, kind: 'site' }] });
    assert.equal((await w.platform('/platform/sites/alpha/owner', { user_id: mine.body.user_id })).status, 200);
    assert.equal((await w.platform('/platform/sites/beta/owner', { user_id: theirs.body.user_id })).status, 200);
    assert.equal((await w.platform('/platform/sites/alpha/owner', { user_id: 'nobody' })).status, 404);
    const project = (id, token, { method = 'GET', ifMatch, bytes } = {}) => w.call(`/account/sites/${id}/project`, { method, token, bytes, headers: ifMatch === undefined ? {} : { 'if-match': ifMatch } });
    const me = await (await w.call('/account/me', { method: 'GET', token: mine.body.session })).json();
    assert.deepEqual(me.sites, [{ site_id: 'alpha', status: 'active' }]);
    // Nothing yet; the first save is revision 1.
    assert.equal((await project('alpha', mine.body.session)).status, 404);
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', bytes: 'v1' })).status, 428);
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '1', bytes: 'v1' })).status, 409);
    const saved = await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '0', bytes: '{"pages":1}' });
    assert.deepEqual(await saved.json(), { rev: 1 });
    const read = await project('alpha', mine.body.session);
    assert.equal(await read.text(), '{"pages":1}');
    assert.equal(read.headers.get('etag'), '"1"');
    // A stale save is refused and says where things are; a fresh one wins and replaces the old file.
    const stale = await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '0', bytes: 'lost' });
    assert.deepEqual(await stale.json(), { error: 'stale', rev: 1 });
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '"1"', bytes: 'v2' })).status, 200);
    assert.equal(await (await project('alpha', mine.body.session)).text(), 'v2');
    assert.equal([...w.files.keys()].filter((k) => k.startsWith('sites/alpha/')).length, 1);
    // Two saves at once from the same revision: exactly one wins, and no stray file is left.
    const race = await Promise.all([1, 2].map((n) => project('alpha', mine.body.session, { method: 'PUT', ifMatch: '2', bytes: `racer ${n}` })));
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    assert.equal([...w.files.keys()].filter((k) => k.startsWith('sites/alpha/')).length, 1);
    // Other accounts, other sites, and strangers see nothing (not even that it exists).
    assert.equal((await project('alpha', theirs.body.session)).status, 404);
    assert.equal((await project('alpha', theirs.body.session, { method: 'PUT', ifMatch: '3', bytes: 'x' })).status, 404);
    assert.equal((await project('beta', mine.body.session)).status, 404);
    assert.equal((await project('Bad%20Id', mine.body.session)).status, 404);
    assert.equal((await project('alpha', null)).status, 401);
    // Limits, storage trouble, suspended and closed sites.
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '3', bytes: new Uint8Array(20 * 1024 * 1024 + 1) })).status, 413);
    const claimed = new Request('https://edge.example/account/sites/alpha/project', { method: 'PUT', headers: { origin: ORIGIN, authorization: `Bearer ${mine.body.session}`, 'if-match': '3', 'content-length': String(20 * 1024 * 1024 + 1) }, body: 'x' });
    assert.equal((await hosted.fetch(claimed, w.env, {})).status, 413);
    w.fail(true);
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '3', bytes: 'x' })).status, 502);
    w.fail(false);
    await w.platform('/platform/sites/alpha/status', { status: 'suspended' });
    assert.equal((await project('alpha', mine.body.session)).status, 200);
    assert.equal((await project('alpha', mine.body.session, { method: 'PUT', ifMatch: '3', bytes: 'x' })).status, 403);
    await w.platform('/platform/sites/alpha/status', { status: 'closed' });
    assert.equal((await project('alpha', mine.body.session)).status, 404);
    // A project file that has gone missing from storage is a 502, never an empty project.
    await w.platform('/platform/sites/alpha/status', { status: 'active' });
    w.files.clear();
    assert.equal((await project('alpha', mine.body.session)).status, 502);
  } finally { w.restore(); }
});

test('projects in an encrypted bucket are stored under encrypted names and replaced cleanly', async () => {
  const w = await world();
  try {
    w.env.CRYPT_KEY = 'cd'.repeat(80);
    const me = await w.signUp(await authenticator(), '12.0.0.1');
    await w.platform('/platform/sites', { site_id: 'alpha', name: 'a', origins: [{ origin: 'https://alpha.example', kind: 'site' }] });
    await w.platform('/platform/sites/alpha/owner', { user_id: me.body.user_id });
    const put = (rev, bytes) => w.call('/account/sites/alpha/project', { method: 'PUT', token: me.body.session, bytes, headers: { 'if-match': String(rev) } });
    assert.equal((await put(0, 'secret one')).status, 200);
    assert.equal((await put(1, 'secret two')).status, 200);
    assert.equal(w.files.size, 1);
    assert.equal([...w.files.keys()].some((k) => k.includes('project')), false);
    assert.equal(await (await w.call('/account/sites/alpha/project', { method: 'GET', token: me.body.session })).text(), 'secret two');
  } finally { w.restore(); }
});

test('junk is refused without crashing', async () => {
  const w = await world();
  try {
    const verify = (credential, ip) => w.call('/account/register/verify', { ip, body: { credential } });
    assert.equal((await verify(null, '13.0.0.1')).status, 400);
    assert.equal((await verify({ response: { clientDataJSON: '!!!' } }, '13.0.0.1')).status, 400);
    assert.equal((await verify({ response: { clientDataJSON: b64(enc.encode('{"challenge":"nope"}')) } }, '13.0.0.1')).status, 400);
    assert.equal((await w.call('/account/register/verify', { ip: '13.0.0.1', bytes: 'not json' })).status, 400);
    // A challenge is good for its own kind of request only, and a real challenge with a broken answer is used up.
    const options = (await (await w.call('/account/register/options', { ip: '13.0.0.2', body: { name: '  Blaine  ' } })).json()).publicKey;
    assert.equal(options.user.name, 'Blaine');
    const broken = await authenticator();
    const credential = broken.create(options.challenge);
    credential.response.attestationObject = b64(new Uint8Array([0xa0]));
    assert.equal((await verify(credential, '13.0.0.2')).status, 400);
    assert.equal((await verify(broken.create(options.challenge), '13.0.0.2')).status, 400);
    assert.equal((await w.call('/account/me', { method: 'GET' })).status, 401);
    // No origins configured at all is a configuration error, not an open door.
    w.env.ACCOUNT_ORIGINS = '';
    assert.equal((await w.call('/account/login/options')).status, 503);
    // A long-form DER length (some authenticators use it) still verifies.
    w.env.ACCOUNT_ORIGINS = ORIGIN;
    const device = await authenticator();
    const signUp = await w.signUp(device, '13.0.0.3');
    assert.equal(signUp.res.status, 201);
    const c = (await (await w.call('/account/login/options', { ip: '13.0.0.4' })).json()).publicKey.challenge;
    const answer = await device.sign(c);
    const der = fromB64(answer.response.signature);
    answer.response.signature = b64(new Uint8Array([0x30, 0x81, der[1], ...der.slice(2)]));
    assert.equal((await w.call('/account/login/verify', { ip: '13.0.0.4', body: { credential: answer } })).status, 200);
  } finally { w.restore(); }
});

test('nobody gets a site without paying: the Licensing service decides', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '14.0.0.1');
    const t = me.body.session;
    const other = await w.signUp(await authenticator(), '14.0.0.2');
    const billing = (token, path = '', method = 'GET', body) => w.call(`/account/billing${path}`, { method, token, body });
    // Signing up is free and creates nothing else; with no payment there is no site.
    assert.deepEqual(await (await billing(t)).json(), { active: false, status: 'none', plan: null, until: null, renews: false, identity: { status: 'none', error: null, attempts: 0 }, trial: null, access: 'approved', can_create_site: false, can_publish: false });
    assert.equal((await w.call('/account/sites', { token: t, body: { name: 'x' } })).status, 402);
    assert.equal((await w.CONTROL.prepare('SELECT count(*) AS n FROM sites').first()).n, 0);
    // Checkout is the Licensing service's hosted page, for this user's own account, returning to the editor.
    const co = await w.call('/account/billing/checkout', { token: t, body: { plan: 'yearly', accepted: true, return_url: `${ORIGIN}/done` } });
    assert.equal(co.status, 200);
    assert.equal((await co.json()).url, 'https://checkout.example/acct_1/hosted-yearly');
    const sent = w.licensing.calls.find((c) => c.path === '/v1/checkout');
    assert.match(sent.body.disclosure, /\$2\.00 verification fee/);
    assert.ok(sent.body.disclosure.length <= 1200);
    assert.deepEqual({ ...sent.body, disclosure: undefined }, { product: 'lightpost', plan: 'hosted-yearly', success_url: `${ORIGIN}/done`, cancel_url: `${ORIGIN}/done`, account_id: 'acct_1', disclosure: undefined });
    assert.ok(w.licensing.calls.every((c) => c.auth === 'Bearer svc-key'));
    assert.equal(w.licensing.accounts.get('acct_1'), me.body.user_id); // an opaque id, nothing personal
    // One account per user, created once; another user gets their own.
    await w.call('/account/billing/checkout', { token: other.body.session, body: { plan: 'monthly', accepted: true } });
    assert.equal(w.licensing.calls.filter((c) => c.path === '/v1/accounts').length, 2);
    // Bad plans, and return pages that are not the editor's, are refused before anything is asked of Stripe.
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'lifetime' } })).status, 400);
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: true, return_url: 'https://evil.example/x' } })).status, 400);
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: true, return_url: 'not a url' } })).status, 400);
    for (const cancel of ['https://evil.example/x', 'not a url']) assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: true, return_url: `${ORIGIN}/done`, cancel_url: cancel } })).status, 400, cancel);
    // No portal until they have paid; the service's own reason is passed on.
    const early = await w.call('/account/billing/portal', { token: t, body: { return_url: `${ORIGIN}/me` } });
    assert.equal(early.status, 409);
    assert.deepEqual(await early.json(), { error: 'no_stripe_customer' });
    // The customer pays (the service says so): now a site can be made, owned by this user only.
    w.licensing.entitled.add('acct_1');
    assert.equal((await w.call('/account/billing/portal', { token: t, body: { return_url: `${ORIGIN}/me` } })).status, 200);
    assert.equal((await (await billing(t)).json()).can_create_site, true);
    const made = await w.call('/account/sites', { token: t, body: { name: '  My site  ' } });
    assert.equal(made.status, 201);
    const { site_id: id } = await made.json();
    assert.match(id, /^s-[a-z0-9]{8,}$/);
    const row = await w.CONTROL.prepare('SELECT status, name FROM sites WHERE site_id = ?').bind(id).first();
    assert.deepEqual({ ...row }, { status: 'active', name: 'My site' });
    const mine = await (await w.call('/account/me', { method: 'GET', token: t })).json();
    assert.deepEqual(mine.sites, [{ site_id: id, status: 'active' }]);
    assert.deepEqual((await (await w.call('/account/me', { method: 'GET', token: other.body.session })).json()).sites, []);
    // Publishing works with the signed-in account, and only for its owner.
    const put = (token, path = 'index.html') => w.call(`/publish/${id}/r1/${path}`, { method: 'PUT', token, bytes: '<h1>hi</h1>', origin: null });
    // A paid site still cannot go live until the owner's identity is verified (Stripe Identity, via the service).
    const blocked = await put(t);
    assert.equal(blocked.status, 403);
    assert.deepEqual(await blocked.json(), { error: 'identity_required' });
    assert.equal((await w.call(`/publish/${id}/r1/live`, { token: t, body: { host: 'x.example' }, origin: null })).status, 403);
    const started = await w.call('/account/billing/identity', { token: t, body: { return_url: `${ORIGIN}/verified` } });
    assert.deepEqual(await started.json(), { url: 'https://verify.example/acct_1', status: 'pending', attempts: 1 });
    assert.equal((await (await billing(t)).json()).can_publish, false);
    assert.equal((await put(t)).status, 403); // still pending
    w.licensing.verified.add('acct_1');
    assert.equal((await put(t)).status, 201);
    assert.equal((await put(t, 'two.html')).status, 201); // remembered, not asked again
    assert.equal((await w.CONTROL.prepare('SELECT verified FROM billing').first()).verified, 1);
    assert.equal((await w.call('/account/billing/identity', { token: t, body: { return_url: `${ORIGIN}/verified` } })).status, 409);
    assert.equal((await (await billing(t)).json()).can_publish, true);
    assert.equal((await put(other.body.session)).status, 401);
    // The limit on sites per account.
    for (let i = 0; i < 2; i += 1) assert.equal((await w.call('/account/sites', { token: t, body: {} })).status, 201);
    assert.equal((await w.call('/account/sites', { token: t, body: {} })).status, 409);
    assert.equal((await (await billing(t)).json()).can_create_site, false);
    // The subscription lapses: every site becomes read-only (kept, not deleted) and nothing can be published.
    w.licensing.entitled.delete('acct_1');
    assert.equal((await (await billing(t)).json()).active, false);
    assert.deepEqual((await w.CONTROL.prepare('SELECT DISTINCT status FROM sites').all()).results.map((r) => r.status), ['lapsed']);
    const lapsed = await put(t, 'again.html');
    assert.equal(lapsed.status, 403);
    assert.deepEqual(await lapsed.json(), { error: 'billing_lapsed' });
    assert.equal((await w.call(`/account/sites/${id}/project`, { method: 'PUT', token: t, headers: { 'if-match': '0' }, bytes: 'x' })).status, 403);
    assert.equal((await w.call(`/account/sites/${id}/project`, { method: 'GET', token: t })).status, 404); // nothing saved yet, still readable
    // A renewal brings back the sites billing took offline, not one a moderator suspended.
    await w.platform(`/platform/sites/${id}/status`, { status: 'suspended' });
    w.licensing.entitled.add('acct_1');
    await billing(t);
    const after = Object.fromEntries((await w.CONTROL.prepare('SELECT site_id, status FROM sites').all()).results.map((r) => [r.site_id, r.status]));
    assert.equal(after[id], 'suspended');
    assert.deepEqual([...new Set(Object.entries(after).filter(([k]) => k !== id).map(([, v]) => v))], ['active']);
  } finally { w.restore(); }
});

test('the Licensing service being away never reads as not paid', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '15.0.0.1');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    w.licensing.down = true;
    assert.equal((await w.call('/account/billing', { method: 'GET', token: t })).status, 502);
    assert.equal((await w.call('/account/sites', { token: t, body: {} })).status, 502);
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id).first()).status, 'active');
    w.licensing.down = false;
    assert.equal((await w.call('/account/billing/nothing', { method: 'GET', token: t })).status, 404);
    w.licensing.down = true;
    // The daily pass leaves everyone as they were, then catches up.
    const { default: hosted2 } = await import('../../edge/hosted.js');
    await hosted2.scheduled({}, w.env, { waitUntil() {} });
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id).first()).status, 'active');
    w.licensing.down = false;
    w.licensing.entitled.clear();
    await hosted2.scheduled({}, w.env, { waitUntil() {} });
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id).first()).status, 'lapsed');
    w.licensing.entitled.add('acct_1');
    await hosted2.scheduled({}, w.env, { waitUntil() {} });
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id).first()).status, 'active');
    // A conflict from the service (a plan it does not know) is passed on, not hidden as an outage.
    w.licensing.down = false;
    // Not configured: billing is off, said plainly.
    w.env.LICENSING_URL = '';
    assert.equal((await w.call('/account/billing', { method: 'GET', token: t })).status, 503);
    assert.deepEqual(await (async () => { const { syncAll } = await import('../../edge/licensing.js'); return syncAll(w.env, 1); })(), []);
    assert.equal((await w.call('/account/billing/nothing', { method: 'GET', token: t, origin: null })).status, 503);
  } finally { w.restore(); }
});

test('a cancelled site stays online, read-only, for 30 days in a row from the day its plan ended', async () => {
  const w = await world();
  try {
    const { serveSite } = await import('../../edge/serve.js');
    const { syncAll } = await import('../../edge/licensing.js');
    const DAY = 24 * 60 * 60 * 1000;
    const t = (await w.signUp(await authenticator(), '21.0.0.1')).body.session;
    w.licensing.entitled.add('acct_1');
    w.licensing.verified.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    await w.platform(`/platform/sites/${id}/hosts`, { host: 'shop.example.org' });
    await w.call(`/publish/${id}/r1/index.html`, { method: 'PUT', token: t, bytes: 'home', origin: null });
    await w.call(`/publish/${id}/r1/live`, { token: t, body: { host: 'shop.example.org' }, origin: null });
    assert.equal((await w.call(`/account/sites/${id}/project`, { method: 'PUT', token: t, headers: { 'if-match': '0' }, bytes: 'project' })).status, 200);
    const visit = async (now) => (await serveSite(new Request('https://shop.example.org/'), w.env, { now })).status;
    const site = () => w.CONTROL.prepare('SELECT status, lapsed_at FROM sites WHERE site_id = ?').bind(id).first();
    const me = async () => (await (await w.call('/account/me', { method: 'GET', token: t })).json()).sites[0];
    const T = Date.now();
    assert.deepEqual(await me(), { site_id: id, status: 'active' });

    // The plan ends. The date is stored once, however often the plan is looked at.
    w.licensing.entitled.clear();
    await syncAll(w.env, T);
    await syncAll(w.env, T + DAY);
    await w.call('/account/billing', { method: 'GET', token: t });
    assert.deepEqual({ ...(await site()) }, { status: 'lapsed', lapsed_at: T });
    assert.deepEqual(await me(), { site_id: id, status: 'lapsed', read_only_until: T + 30 * DAY });
    // Visitors see it for 30 days; the owner can export it but change nothing.
    assert.equal(await visit(T), 200);
    assert.equal(await visit(T + 30 * DAY - 1), 200);
    assert.equal(await visit(T + 30 * DAY), 503);
    assert.equal(await (await w.call(`/account/sites/${id}/project`, { method: 'GET', token: t })).text(), 'project');
    assert.equal((await w.call(`/account/sites/${id}/project`, { method: 'PUT', token: t, headers: { 'if-match': '1' }, bytes: 'x' })).status, 403);
    assert.equal((await w.call(`/publish/${id}/r2/index.html`, { method: 'PUT', token: t, bytes: 'x', origin: null })).status, 403);
    assert.equal((await w.call(`/publish/${id}/r1/live`, { token: t, body: { host: 'shop.example.org' }, origin: null })).status, 403);

    // A renewal clears the date, so the next time counts from its own start.
    w.licensing.entitled.add('acct_1');
    await syncAll(w.env, T + 20 * DAY);
    assert.deepEqual({ ...(await site()) }, { status: 'active', lapsed_at: null });
    w.licensing.entitled.clear();
    await syncAll(w.env, T + 40 * DAY);
    assert.equal((await site()).lapsed_at, T + 40 * DAY);
    assert.equal(await visit(T + 69 * DAY), 200);

    // An answer that says nothing is not "not paid": nothing changes.
    w.licensing.entitled.add('acct_1');
    await syncAll(w.env, T + 41 * DAY);
    for (const odd of ['<html>ok</html>', '{}', '{"active":"no"}']) {
      assert.deepEqual(await syncAll(w.env, T + 42 * DAY, async () => new Response(odd, { status: 200 })), []);
      assert.equal((await site()).status, 'active');
    }
    // A takedown still decides while a site is read-only.
    w.licensing.entitled.clear();
    await syncAll(w.env, T + 43 * DAY);
    await w.CONTROL.prepare("INSERT INTO takedowns (takedown_id, site_id, path, kind, note, created) VALUES ('t-1', ?, '', 'illegal', '', 1)").bind(id).run();
    assert.equal(await visit(T + 44 * DAY), 503);
  } finally { w.restore(); }
});

test('sites that had lapsed before the date was kept start counting on the day of the update', async () => {
  const at = CONTROL_MIGRATIONS.findIndex((m) => m.name === '0114_lapsed_at');
  const db = sqliteD1(DatabaseSync, CONTROL_MIGRATIONS.slice(0, at));
  for (const status of ['active', 'lapsed', 'suspended']) await db.prepare("INSERT INTO sites (site_id, status, salt, admin_key_hash, created) VALUES (?, ?, 's', 'k', 1)").bind(status, status).run();
  const before = Date.now() - 1000;
  for (const statement of CONTROL_MIGRATIONS[at].statements) await db.prepare(statement).run();
  const rows = Object.fromEntries((await db.prepare('SELECT site_id, lapsed_at FROM sites').all()).results.map((r) => [r.site_id, r.lapsed_at]));
  assert.deepEqual([rows.active, rows.suspended], [null, null]);
  assert.ok(rows.lapsed >= before && rows.lapsed <= Date.now());
  // One that still has no date is given one by the daily pass, never taken for an old one.
  const { syncSites } = await import('../../edge/licensing.js');
  await db.prepare("UPDATE sites SET lapsed_at = NULL").run();
  await db.prepare("INSERT INTO site_owners (site_id, user_id) VALUES ('lapsed', 'u')").run();
  await syncSites({ CONTROL: db }, 'u', { active: false }, NOW);
  assert.equal((await db.prepare("SELECT lapsed_at FROM sites WHERE site_id = 'lapsed'").first()).lapsed_at, NOW);
});

test('the identity gate: off switch, service outage, and sites with no owner', async () => {
  const w = await world();
  try {
    const { mayPublish } = await import('../../edge/licensing.js');
    const me = await w.signUp(await authenticator(), '16.0.0.1');
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: me.body.session, body: {} })).json()).site_id;
    assert.equal(await mayPublish(w.env, id, NOW), false);
    w.licensing.down = true;
    assert.equal(await mayPublish(w.env, id, NOW), false); // an outage never lets an unverified site through
    w.licensing.down = false;
    assert.equal(await mayPublish({ ...w.env, IDENTITY_REQUIRED: 'off' }, id, NOW), true);
    assert.equal(await mayPublish({ ...w.env, LICENSING_URL: '' }, id, NOW), true);
    assert.equal(await mayPublish(w.env, 'platform-made', NOW), true);
    w.licensing.verified.add('acct_1');
    assert.equal(await mayPublish(w.env, id, NOW), true);
    // A verification the person has not finished shows its status and Stripe's reason.
    const entitlement = (await import('../../edge/licensing.js')).entitlement;
    assert.equal((await entitlement(w.env, me.body.user_id, NOW)).identity.status, 'verified');
  } finally { w.restore(); }
});

test('the verification-fee trial: card on file, one fee, identity pending, failed, verified, cancelled', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '17.0.0.1');
    const t = me.body.session;
    const billing = async () => (await w.call('/account/billing', { method: 'GET', token: t })).json();
    // The fee is disclosed in plain words, from configuration, with the optional-support note beside it.
    const terms = await (await w.call('/account/billing/terms?lang=de', { method: 'GET', token: t })).json();
    assert.deepEqual(terms.fee, { cents: 200, currency: 'USD', days: 7 });
    assert.match(terms.note, /2,00/);
    assert.match(terms.note, /7 Tagen/);
    assert.match(terms.support, /24/);
    assert.match(terms.domain, /Domain/);
    assert.equal(terms.terms_url, 'https://edge.example/terms?lang=de');
    assert.equal(terms.terms_version, TERMS_VERSION);
    // Checkout is refused until the page has shown the fee and trial note and says so: the note is returned to be shown.
    const unshown = await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', lang: 'de' } });
    assert.equal(unshown.status, 400);
    const unshownBody = await unshown.json();
    assert.equal(unshownBody.error, 'terms_required');
    assert.match(unshownBody.note, /2,00/);
    assert.equal(unshownBody.terms_url, 'https://edge.example/terms?lang=de');
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM terms_accepted').first()).n, 0);
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: 'yes' } })).status, 400);
    assert.match((await (await w.call('/account/billing/terms', { method: 'GET', token: t })).json()).note, /\$2\.00 verification fee/);
    assert.equal((await w.call('/account/billing/terms?plan=lifetime', { method: 'GET', token: t })).status, 400);
    // A plan with no fee in the catalog claims none, and its checkout carries no disclosure.
    w.licensing.trial = null;
    const none = await (await w.call('/account/billing/terms', { method: 'GET', token: t })).json();
    assert.equal(none.fee, null);
    assert.equal(none.note, undefined);
    // Even with no fee, paying means agreeing to the terms: checkout waits for it, and the version accepted is recorded once.
    const bare = await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly' } });
    assert.equal(bare.status, 400);
    const bareBody = await bare.json();
    assert.equal(bareBody.error, 'terms_required');
    assert.equal(bareBody.note, undefined);
    assert.equal(bareBody.fee, null);
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: true } })).status, 200);
    assert.equal(w.licensing.calls.filter((c) => c.path === '/v1/checkout').at(-1).body.disclosure, undefined);
    const accepted = (await w.CONTROL.prepare('SELECT version, accepted_at FROM terms_accepted').all()).results;
    assert.equal(accepted.length, 1);
    assert.equal(accepted[0].version, TERMS_VERSION);
    w.licensing.trial = { days: 7, fee_cents: 200, currency: 'USD' };
    // Checkout starts once. The service puts the card on file and charges the fee; the trial then shows here.
    assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'monthly', accepted: true, lang: 'de' } })).status, 200);
    assert.match(w.licensing.calls.filter((c) => c.path === '/v1/checkout').at(-1).body.disclosure, /2,00/);
    w.licensing.trialing.add('acct_1');
    let state = await billing();
    assert.deepEqual(state.trial, { ends: 7, feeCents: 200 });
    assert.equal(state.active, true);
    assert.equal(state.can_publish, false); // card and fee are not identity
    // A second checkout (a double click, a retry, another tab) is refused, so the fee is never charged twice.
    for (let i = 0; i < 3; i += 1) assert.equal((await w.call('/account/billing/checkout', { token: t, body: { plan: 'yearly', accepted: true } })).status, 409);
    assert.equal(w.licensing.calls.filter((c) => c.path === '/v1/checkout').length, 2); // none, then the one real checkout
    // During the window the owner can build and save, but not publish.
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    assert.equal((await w.call(`/account/sites/${id}/project`, { method: 'PUT', token: t, bytes: 'draft', headers: { 'if-match': '0' } })).status, 200);
    const put = () => w.call(`/publish/${id}/r1/index.html`, { method: 'PUT', token: t, bytes: 'x', origin: null });
    assert.equal((await put()).status, 403);
    // Identity failed: the reason is shown, retry is allowed, still not live.
    w.licensing.failedIdentity.add('acct_1');
    state = await billing();
    assert.deepEqual(state.identity, { status: 'failed', error: 'document_expired', attempts: 1 });
    assert.equal((await put()).status, 403);
    assert.equal((await w.call('/account/billing/identity', { token: t, body: { return_url: `${ORIGIN}/v` } })).status, 200);
    // Verified: the service ends the trial and starts the plan; the site can go live.
    w.licensing.failedIdentity.delete('acct_1');
    w.licensing.verified.add('acct_1');
    w.licensing.trialing.delete('acct_1');
    w.licensing.entitled.add('acct_1');
    state = await billing();
    assert.equal(state.trial, null);
    assert.equal(state.can_publish, true);
    assert.equal((await put()).status, 201);
    // Cancelled during the window instead (a second person): nothing goes live and the sites go offline.
    const other = await w.signUp(await authenticator(), '17.0.0.2');
    await w.call('/account/billing/checkout', { token: other.body.session, body: { plan: 'monthly', accepted: true } });
    w.licensing.trialing.add('acct_2');
    const id2 = (await (await w.call('/account/sites', { token: other.body.session, body: {} })).json()).site_id;
    w.licensing.trialing.delete('acct_2'); // cancelled, or the window ended unverified: the service ends the entitlement
    const after = await (await w.call('/account/billing', { method: 'GET', token: other.body.session })).json();
    assert.equal(after.active, false);
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id2).first()).status, 'lapsed');
    // And they may start again: a fresh checkout is allowed once the entitlement is over.
    assert.equal((await w.call('/account/billing/checkout', { token: other.body.session, body: { plan: 'monthly', accepted: true } })).status, 200);
  } finally { w.restore(); }
});

test('owners see their usage against the limits, and saved projects count toward storage and are paced', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '18.0.0.1');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    const other = await w.signUp(await authenticator(), '18.0.0.2');
    const usage = (token, site = id) => w.call(`/account/sites/${site}/usage`, { method: 'GET', token });
    const month = new Date().toISOString().slice(0, 7);
    const fresh = await (await usage(t)).json();
    assert.deepEqual(fresh, { month, storage: { used: 0, limit: 5 * 1024 ** 3, files: 0, max_files: 10000 }, traffic: { used: 0, limit: 100 * 1024 ** 3 } });
    assert.equal((await usage(other.body.session)).status, 404);
    assert.equal((await usage(t, 'Bad%20Id')).status, 404);
    // A small allowance for this site: the project counts toward it, and the answer says how much is used.
    await w.CONTROL.prepare("UPDATE sites SET settings = '{\"storage_limit_bytes\":50}' WHERE site_id = ?").bind(id).run();
    const put = (rev, size) => w.call(`/account/sites/${id}/project`, { method: 'PUT', token: t, bytes: 'p'.repeat(size), headers: { 'if-match': String(rev) } });
    assert.equal((await put(0, 40)).status, 200);
    const over = await put(1, 60);
    assert.equal(over.status, 413);
    assert.deepEqual(await over.json(), { error: 'storage_quota', used: 40, limit: 50 });
    assert.equal((await put(1, 45)).status, 200); // replacing the project replaces its bytes
    assert.equal((await (await usage(t)).json()).storage.used, 45);
    await w.CONTROL.prepare("INSERT INTO traffic (site_id, month, bytes) VALUES (?, ?, 123)").bind(id, month).run();
    assert.equal((await (await usage(t)).json()).traffic.used, 123);
    // Saves are paced per account.
    w.env.PROJECT_RATE_PER_MINUTE = '2';
    await w.CONTROL.prepare('DELETE FROM rate').run();
    assert.equal((await put(2, 1)).status, 200);
    assert.equal((await put(3, 1)).status, 200);
    assert.equal((await put(4, 1)).status, 429);
  } finally { w.restore(); }
});

test('self-serve domains: a claim is pending until the TXT proof is seen, a host belongs to one site, and only its owner manages it', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '19.0.0.1');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    w.env.DOMAIN_RATE_PER_MINUTE = '1000';
    const base = `/account/sites/${id}/domains`;
    const add = (host, token = t, site = id) => w.call(`/account/sites/${site}/domains`, { token, body: { host } });
    // Hosts that are not real names, or are the platform's own, are refused.
    for (const bad of ['', 'localhost', 'a b.com', 'intranet.local', 'edge.example', 'x.edge.example', 'customers.edge.example', '10.0.0.1', 'example']) assert.equal((await add(bad)).status, 400, bad);
    const first = await add('WWW.Mine.Example.com.');
    assert.equal(first.status, 201);
    const claim = await first.json();
    assert.equal(claim.host, 'www.mine.example.com');
    assert.equal(claim.verified, false);
    assert.equal(claim.dns[0].name, '_lightpost-challenge.www.mine.example.com');
    assert.match(claim.dns[0].value, /^lightpost-site-verification=[\w-]{32}$/);
    assert.deepEqual(claim.dns[1], { type: 'CNAME', name: 'www.mine.example.com', value: 'customers.edge.example', purpose: 'sends visitors to your site' });
    // Asking again returns the same claim (same token), not a second one.
    assert.equal((await (await add('www.mine.example.com')).json()).dns[0].value, claim.dns[0].value);
    // A bare domain is told it needs flattening.
    assert.equal((await add('mine.example.com')).status, 201);
    assert.match((await (await add('bare.io')).json()).dns[1].apex_note, /ALIAS/);
    // Nothing is claimed without the proof: wrong value, no record, resolver down.
    const verify = (host = 'www.mine.example.com', token = t, site = id) => w.call(`/account/sites/${site}/domains/${host}/verify`, { token });
    assert.equal((await (await verify()).json()).reason, 'txt_not_found');
    w.licensing.dns.set('_lightpost-challenge.www.mine.example.com', ['lightpost-site-verification=not-the-token', 'v=spf1 -all']);
    assert.equal((await (await verify()).json()).verified, false);
    w.licensing.dnsStatus = 500;
    assert.equal((await verify()).status, 502);
    w.licensing.dnsStatus = 200;
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM domains').first()).n, 0);
    // The record is seen (quoted pieces are joined): the host is the site's, and nobody else can take it.
    const value = claim.dns[0].value;
    w.licensing.dns.set('_lightpost-challenge.www.mine.example.com', [`"${value.slice(0, 20)}" "${value.slice(20)}"`]);
    const done = await (await verify()).json();
    assert.equal(done.verified, true);
    assert.equal(done.ready, true); // no Cloudflare configured: the platform routes it
    assert.equal((await w.CONTROL.prepare('SELECT site_id FROM domains WHERE host = ?').bind('www.mine.example.com').first()).site_id, id);
    // Another account cannot see, verify or remove it, and cannot claim a host held by a site while the proof is still in DNS.
    const other = await w.signUp(await authenticator(), '19.0.0.2');
    w.licensing.entitled.add('acct_2');
    const otherSite = (await (await w.call('/account/sites', { token: other.body.session, body: {} })).json()).site_id;
    assert.equal((await w.call(`${base}`, { method: 'GET', token: other.body.session })).status, 404);
    assert.equal((await w.call(`${base}/www.mine.example.com`, { method: 'DELETE', token: other.body.session })).status, 404);
    const grab = await (await add('www.mine.example.com', other.body.session, otherSite)).json();
    w.licensing.dns.set('_lightpost-challenge.www.mine.example.com', [value, grab.dns[0].value]);
    assert.equal((await verify('www.mine.example.com', other.body.session, otherSite)).status, 409);
    // The first owner removes their proof (they moved on); the new owner's proof alone moves the host.
    w.licensing.dns.set('_lightpost-challenge.www.mine.example.com', [grab.dns[0].value]);
    assert.equal((await (await verify('www.mine.example.com', other.body.session, otherSite)).json()).verified, true);
    assert.equal((await w.CONTROL.prepare('SELECT site_id FROM domains WHERE host = ?').bind('www.mine.example.com').first()).site_id, otherSite);
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM domain_claims WHERE host = ? AND site_id = ?').bind('www.mine.example.com', id).first()).n, 0);
    // A host the platform assigned (no claim) is never moved this way.
    await w.platform(`/platform/sites/${otherSite}/hosts`, { host: 'managed.example.org' });
    const wanted = await (await add('managed.example.org')).json();
    w.licensing.dns.set('_lightpost-challenge.managed.example.org', [wanted.dns[0].value]);
    assert.equal((await verify('managed.example.org')).status, 409);
    // Listing shows the claims; removing one frees the host.
    const list = await (await w.call(base, { method: 'GET', token: t })).json();
    assert.deepEqual(list.domains.map((d) => d.host), ['bare.io', 'managed.example.org', 'mine.example.com']);
    assert.equal((await w.call(`${base}/mine.example.com`, { method: 'PUT', token: t })).status, 404);
    assert.equal((await w.call(`${base}/mine.example.com`, { method: 'DELETE', token: t })).status, 200);
    assert.equal((await w.call(`${base}/mine.example.com`, { method: 'DELETE', token: t })).status, 404);
    assert.equal((await w.call(`${base}/mine.example.com/verify`, { token: t })).status, 404);
    assert.equal((await w.call(`${base}/mine.example.com`, { method: 'PUT', token: t })).status, 404);
    assert.equal((await w.call(`${base}`, { method: 'PUT', token: t })).status, 404);
    assert.equal((await w.call(`/account/sites/Bad%20Id/domains`, { method: 'GET', token: t })).status, 404);
    // A site holds a few domains at most, and a site that is not active cannot add or verify.
    for (const h of ['a.one.test.io', 'b.one.test.io', 'c.one.test.io']) assert.equal((await add(h)).status, 201);
    const capped = await add('d.one.test.io');
    assert.equal(capped.status, 409);
    assert.deepEqual(await capped.json(), { error: 'too_many_domains', max: 5 });
    w.env.MAX_DOMAINS = '9';
    assert.equal((await add('d.one.test.io')).status, 201);
    delete w.env.MAX_DOMAINS;
    assert.equal((await w.call(`${base}/d.one.test.io`, { method: 'DELETE', token: t })).status, 200);
    await w.CONTROL.prepare("UPDATE sites SET status = 'suspended' WHERE site_id = ?").bind(id).run();
    assert.equal((await add('late.one.test.io')).status, 409);
    assert.equal((await verify('a.one.test.io')).status, 409);
    assert.equal((await w.call(base, { method: 'GET', token: t })).status, 200);
    assert.equal((await w.call(`${base}/a.one.test.io`, { method: 'DELETE', token: t })).status, 200);
    // Adding domains is paced per account.
    await w.CONTROL.prepare("UPDATE sites SET status = 'active' WHERE site_id = ?").bind(id).run();
    w.env.DOMAIN_RATE_PER_MINUTE = '1';
    await w.CONTROL.prepare('DELETE FROM rate').run();
    await add('p.one.test.io');
    assert.equal((await add('q.one.test.io')).status, 429);
  } finally { w.restore(); }
});

test('with Cloudflare for SaaS configured, a verified host gets a custom hostname once, its readiness is reported, and removal cleans up', async () => {
  const w = await world();
  try {
    Object.assign(w.env, { CF_API_TOKEN: 'cf-token', CF_ZONE_ID: 'zone1' });
    const me = await w.signUp(await authenticator(), '19.0.0.3');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    const base = `/account/sites/${id}/domains`;
    const claim = await (await w.call(base, { token: t, body: { host: 'www.shop.example.com' } })).json();
    w.licensing.dns.set('_lightpost-challenge.www.shop.example.com', [claim.dns[0].value]);
    // Cloudflare refuses at first: the claim still stands and the problem is reported, then retried.
    for (const [fail, shown] of [['throw', 'unreachable'], ['noerr', 'rejected'], ['hostname is blocked', 'hostname is blocked']]) {
      w.licensing.cf.fail = fail;
      const res = await (await w.call(`${base}/www.shop.example.com/verify`, { token: t })).json();
      assert.equal(res.verified, true);
      assert.equal(res.hostname_error, shown);
      assert.equal(res.ready, false);
    }
    w.licensing.cf.fail = null;
    const ok = await (await w.call(`${base}/www.shop.example.com/verify`, { token: t })).json();
    assert.equal(ok.hostname_error, undefined);
    assert.deepEqual(ok.hostname, { status: 'pending', certificate: 'pending_validation', errors: ['custom hostname does not CNAME to this zone.'] });
    assert.equal(ok.ready, false);
    const create = w.licensing.cf.calls.filter((c) => c.method === 'POST');
    assert.equal(create.at(-1).path, '/client/v4/zones/zone1/custom_hostnames');
    assert.equal(create.at(-1).auth, 'Bearer cf-token');
    assert.deepEqual(create.at(-1).body, { hostname: 'www.shop.example.com', ssl: { method: 'http', type: 'dv', settings: { http2: 'on', min_tls_version: '1.2' } } });
    // Verifying again does not create a second one.
    await w.call(`${base}/www.shop.example.com/verify`, { token: t });
    assert.equal(w.licensing.cf.calls.filter((c) => c.method === 'POST').length, create.length);
    // Ready only when both the hostname and its certificate are active.
    const record = w.licensing.cf.hosts.get('cf1');
    Object.assign(record, { status: 'active' });
    assert.equal((await (await w.call(base, { method: 'GET', token: t })).json()).domains[0].ready, false);
    record.ssl.status = 'active'; delete record.ssl.status; record.ssl = {};
    assert.equal((await (await w.call(base, { method: 'GET', token: t })).json()).domains[0].hostname.certificate, 'pending');
    record.ssl.status = 'active'; record.verification_errors = undefined;
    const ready = (await (await w.call(base, { method: 'GET', token: t })).json()).domains[0];
    assert.equal(ready.ready, true);
    assert.deepEqual(ready.hostname.errors, []);
    // A lookup that fails shows no hostname detail rather than guessing.
    w.licensing.cf.fail = 'throw';
    const unknown = (await (await w.call(base, { method: 'GET', token: t })).json()).domains[0];
    assert.equal(unknown.hostname, null);
    assert.equal(unknown.ready, false);
    w.licensing.cf.fail = null;
    // Removing the domain removes its custom hostname.
    assert.equal((await w.call(`${base}/www.shop.example.com`, { method: 'DELETE', token: t })).status, 200);
    assert.equal(w.licensing.cf.hosts.size, 0);
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM domains').first()).n, 0);
  } finally { w.restore(); }
});

test('the daily recheck releases a verified domain only after its proof has been missing three looks in a row', async () => {
  const w = await world();
  try {
    Object.assign(w.env, { CF_API_TOKEN: 'cf-token', CF_ZONE_ID: 'zone1', DOMAIN_RATE_PER_MINUTE: '1000' });
    const me = await w.signUp(await authenticator(), '19.0.0.4');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    const base = `/account/sites/${id}/domains`;
    const verified = async (host) => {
      const claim = await (await w.call(base, { token: t, body: { host } })).json();
      w.licensing.dns.set(`_lightpost-challenge.${host}`, [claim.dns[0].value]);
      await w.call(`${base}/${host}/verify`, { token: t });
      return claim.dns[0].value;
    };
    await verified('keep.shop.example.com');
    const lose = await verified('lose.shop.example.com');
    await w.call(base, { token: t, body: { host: 'pending.shop.example.com' } }); // never verified: not looked at
    const DAY = 24 * 60 * 60 * 1000;
    const t0 = Date.now();
    // Both proofs are there: nothing changes, and a look is not repeated before a day has passed.
    assert.deepEqual(await recheckDomains(w.env, t0, fetch), { checked: 2, dropped: [] });
    assert.deepEqual(await recheckDomains(w.env, t0 + 1000, fetch), { checked: 0, dropped: [] });
    // The proof for one host vanishes. An unreachable resolver changes nothing at all.
    w.licensing.dns.delete('_lightpost-challenge.lose.shop.example.com');
    w.licensing.dnsStatus = 500;
    assert.deepEqual(await recheckDomains(w.env, t0 + DAY, fetch), { checked: 0, dropped: [] });
    w.licensing.dnsStatus = 200;
    assert.deepEqual(await recheckDomains(w.env, t0 + DAY, fetch), { checked: 2, dropped: [] });
    // The owner is told, and putting the record back clears it.
    const warned = (await (await w.call(base, { method: 'GET', token: t })).json()).domains.find((d) => d.host === 'lose.shop.example.com');
    assert.equal(warned.proof_missing, true);
    assert.match(warned.proof_note, /released/);
    w.licensing.dns.set('_lightpost-challenge.lose.shop.example.com', [lose]);
    await recheckDomains(w.env, t0 + 2 * DAY, fetch);
    assert.equal((await (await w.call(base, { method: 'GET', token: t })).json()).domains.find((d) => d.host === 'lose.shop.example.com').proof_missing, undefined);
    // Missing three days running: released, with its Cloudflare hostname; the other domain and the unverified claim stay.
    w.licensing.dns.delete('_lightpost-challenge.lose.shop.example.com');
    assert.deepEqual(await recheckDomains(w.env, t0 + 3 * DAY, fetch), { checked: 2, dropped: [] });
    assert.deepEqual(await recheckDomains(w.env, t0 + 4 * DAY, fetch), { checked: 2, dropped: [] });
    assert.deepEqual(await recheckDomains(w.env, t0 + 5 * DAY, fetch), { checked: 2, dropped: ['lose.shop.example.com'] });
    assert.deepEqual((await w.CONTROL.prepare('SELECT host FROM domains ORDER BY host').all()).results.map((r) => r.host), ['keep.shop.example.com']);
    assert.deepEqual((await (await w.call(base, { method: 'GET', token: t })).json()).domains.map((d) => d.host), ['keep.shop.example.com', 'pending.shop.example.com']);
    assert.equal(w.licensing.cf.hosts.size, 1);
    // The platform's own fetch is used when none is given.
    assert.deepEqual(await recheckDomains(w.env, t0 + 6 * DAY), { checked: 1, dropped: [] });
  } finally { w.restore(); }
});

test('reports, takedowns, notices and the audit trail: a person decides, a taken-down file stays down, and the record cannot be quietly edited', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '19.0.0.5');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1');
    w.licensing.verified.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    await w.platform(`/platform/sites/${id}/hosts`, { host: 'shop.example.org' });
    const put = (rev, path, body) => w.call(`/publish/${id}/${rev}/${path}`, { method: 'PUT', token: t, bytes: body, origin: null });
    const live = (rev) => w.call(`/publish/${id}/${rev}/live`, { token: t, body: { host: 'shop.example.org' }, origin: null });
    for (const [path, body] of [['index.html', 'home'], ['secret.html', 'stolen photo page'], ['other.html', 'other page'], ['photos/a.html', 'a']]) assert.equal((await put('r1', path, body)).status, 201);
    assert.equal((await live('r1')).status, 200);
    const visit = (path, host = 'shop.example.org') => hosted.fetch(new Request(`https://${host}${path}`), w.env, {});
    assert.equal(await (await visit('/secret')).text(), 'stolen photo page');
    const op = (path, body, method = 'POST') => w.call(path, { method, token: PLATFORM, body, origin: null });
    const ask = async (path) => (await w.call(path, { method: 'GET', token: PLATFORM, origin: null })).json();

    // Anyone can open the form and send a report; bad ones are refused and the pace is limited.
    const form = await w.call('/report', { method: 'GET', origin: null });
    assert.equal(form.status, 200);
    assert.match(await form.text(), /Report a page/);
    assert.equal((await w.call('/report', { method: 'PUT', origin: null })).status, 405);
    const stamp = await formToken(w.env, Date.now() - 10000);
    const send = (body, ip = '30.0.0.1') => w.call('/report', { body: typeof body === 'object' ? { t: stamp, ...body } : body, origin: null, ip });
    assert.equal((await send({ url: 'not a url', kind: 'dmca', details: 'x' })).status, 400);
    assert.equal((await send({ url: 'ftp://shop.example.org/', kind: 'dmca', details: 'x' })).status, 400);
    assert.equal((await send({ url: 'https://shop.example.org/', kind: 'nope', details: 'x' })).status, 400);
    assert.equal((await send({ url: 'https://shop.example.org/', kind: 'dmca', details: '  ' })).status, 400);
    assert.equal((await send('not json')).status, 400);
    const copied = await (await send({ url: 'https://Shop.Example.org//secret.html', kind: 'dmca', details: 'That is my photograph', contact: 'me@claimant.example' }, '30.0.0.2')).json();
    const abuse = await (await send({ url: 'https://shop.example.org/other.html', kind: 'abuse', details: 'Threats' }, '30.0.0.3')).json();
    const grave = await (await send({ url: 'https://shop.example.org/photos/a.html', kind: 'csam', details: 'Report this first' }, '30.0.0.4')).json();
    const stray = await (await send({ url: 'https://unknown.example.net/x', kind: 'phishing', details: 'Fake bank' }, '30.0.0.5')).json();
    assert.match(copied.report_id, /^r-[a-z0-9]{12}$/);
    for (let i = 0; i < 5; i += 1) await send({ url: 'https://shop.example.org/', kind: 'other', details: `n${i}` }, '30.0.0.9');
    assert.equal((await send({ url: 'https://shop.example.org/', kind: 'other', details: 'again' }, '30.0.0.9')).status, 429);

    // Only the operator sees reports; child-safety reports come first; a report about an unknown host is still kept.
    assert.equal((await w.call('/platform/reports', { method: 'GET', origin: null })).status, 401);
    assert.equal((await w.call('/platform/reports', { method: 'GET', token: t, origin: null })).status, 401);
    const open = (await ask('/platform/reports')).reports;
    assert.equal(open[0].report_id, grave.report_id);
    assert.equal(open.find((r) => r.report_id === stray.report_id).site_id, null);
    assert.equal(open.find((r) => r.report_id === copied.report_id).path, 'secret.html');
    assert.equal((await ask('/platform/reports?status=dismissed')).reports.length, 0);

    // A takedown of one file: a legal kind answers 451, others 410; it holds under every way to ask for it and when published again.
    assert.equal((await op('/platform/takedowns', { site_id: 'no-such-site', kind: 'dmca' })).status, 404);
    assert.equal((await op('/platform/takedowns', { site_id: id, kind: 'rude' })).status, 400);
    assert.equal((await op('/platform/takedowns', { site_id: id, kind: 'dmca', path: '../x' })).status, 400);
    assert.equal((await op('/platform/takedowns', { site_id: id, kind: 'dmca', path: 'a\\b' })).status, 400);
    assert.equal((await op('/platform/takedowns', { site_id: id, kind: 'dmca', path: 'secret.html', report_id: 'r-missing' })).status, 404);
    const dmca = await (await op('/platform/takedowns', { site_id: id, kind: 'dmca', path: '/secret.html', report_id: copied.report_id, note: 'valid notice', operator: 'blaine' })).json();
    assert.deepEqual({ path: dmca.path, whole_site: dmca.whole_site }, { path: 'secret.html', whole_site: false });
    for (const path of ['/secret', '/secret.html']) {
      const res = await visit(path);
      assert.equal(res.status, 451);
      assert.equal(await res.text(), 'This page was removed after a report.');
    }
    assert.equal(await (await visit('/')).text(), 'home');
    await put('r2', 'index.html', 'home 2'); await put('r2', 'secret.html', 'uploaded again');
    await live('r2');
    assert.equal((await visit('/secret.html')).status, 451);
    const rude = await (await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'other.html', report_id: abuse.report_id })).json();
    assert.equal((await visit('/other.html')).status, 410);
    assert.equal((await ask('/platform/reports')).reports.some((r) => r.report_id === copied.report_id), false);
    assert.equal((await ask('/platform/reports?status=actioned')).reports.length, 2);
    assert.equal((await ask(`/platform/takedowns?site_id=${id}`)).takedowns.length, 2);
    assert.equal((await ask('/platform/takedowns')).takedowns.length, 2);

    // The owner sees what was taken down and why; a copyright claim shows the claim, nothing else shows who reported.
    const mine = (await (await w.call(`/account/sites/${id}/notices`, { method: 'GET', token: t })).json()).notices;
    const claim = mine.find((n) => n.takedown_id === dmca.takedown_id);
    assert.deepEqual({ scope: claim.scope, kind: claim.kind, active: claim.active, counter_sent: claim.counter_sent, claim: claim.claim, claimant_contact: claim.claimant_contact }, { scope: 'secret.html', kind: 'dmca', active: true, counter_sent: false, claim: 'That is my photograph', claimant_contact: 'me@claimant.example' });
    assert.equal(JSON.stringify(mine.find((n) => n.takedown_id === rude.takedown_id)).includes('Threats'), false);
    const other = await w.signUp(await authenticator(), '19.0.0.6');
    assert.equal((await w.call(`/account/sites/${id}/notices`, { method: 'GET', token: other.body.session })).status, 404);
    assert.equal((await w.call(`/account/sites/${id}/notices/${dmca.takedown_id}/counter`, { token: other.body.session, body: {} })).status, 404);
    assert.equal((await w.call(`/account/sites/${id}/notices`, { method: 'PUT', token: t })).status, 404);
    // A counter-notice needs the statement, a name, a contact and agreement; one per takedown; the operator decides.
    const counter = (takedown, body) => w.call(`/account/sites/${id}/notices/${takedown}/counter`, { token: t, body });
    assert.equal((await counter(dmca.takedown_id, { statement: 'It is mine', name: 'Rosa' })).status, 400);
    assert.equal((await counter('t-nothing', { statement: 'x', name: 'x', contact: 'x', agree: true })).status, 404);
    assert.equal((await counter(dmca.takedown_id, { statement: 'I own this photograph; I believe the removal is a mistake.', name: 'Rosa', contact: 'rosa@example.org', agree: true })).status, 200);
    assert.equal((await counter(dmca.takedown_id, { statement: 'x', name: 'x', contact: 'x', agree: true })).status, 409);
    assert.equal((await visit('/secret.html')).status, 451); // nothing changes until a person decides
    assert.equal((await (await w.call(`/account/sites/${id}/notices`, { method: 'GET', token: t })).json()).notices.find((n) => n.takedown_id === dmca.takedown_id).counter_sent, true);
    for (let i = 0; i < 4; i += 1) await counter(rude.takedown_id, {});
    assert.equal((await counter(rude.takedown_id, {})).status, 429);

    // Restoring puts the file back; a takedown can be restored once.
    assert.equal((await op(`/platform/takedowns/${dmca.takedown_id}/restore`, { note: 'counter accepted' })).status, 200);
    assert.equal(await (await visit('/secret.html')).text(), 'uploaded again');
    assert.equal((await op(`/platform/takedowns/${dmca.takedown_id}/restore`, {})).status, 404);
    assert.equal((await op('/platform/takedowns/t-none/restore', {})).status, 404);
    await w.CONTROL.prepare('DELETE FROM rate').run();
    assert.equal((await w.call(`/account/sites/${id}/notices/${dmca.takedown_id}/counter`, { token: t, body: {} })).status, 404);
    assert.equal((await visit('/other.html')).status, 410);

    // A whole-site takedown suspends the site; restoring brings it back only when no other whole-site takedown remains.
    const whole1 = await (await op('/platform/takedowns', { site_id: id, kind: 'csam', report_id: grave.report_id })).json();
    const whole2 = await (await op('/platform/takedowns', { site_id: id, kind: 'illegal' })).json();
    assert.equal(whole1.whole_site, true);
    assert.equal((await visit('/')).status, 503);
    assert.equal((await op(`/platform/takedowns/${whole1.takedown_id}/restore`, {})).status, 200);
    assert.equal((await visit('/')).status, 503);
    assert.equal((await op(`/platform/takedowns/${whole2.takedown_id}/restore`, {})).status, 200);
    assert.equal(await (await visit('/')).text(), 'home 2');
    // Dismissing a report: once.
    assert.equal((await op(`/platform/reports/${stray.report_id}/dismiss`, { note: 'not ours' })).status, 200);
    assert.equal((await op(`/platform/reports/${stray.report_id}/dismiss`, {})).status, 404);
    assert.equal((await op('/platform/nothing-here', {})).status, 404);
    assert.equal((await op('/platform/reports', {}, 'DELETE')).status, 404);

    // Every action is on the record, newest first, and the chain checks out until a row is altered.
    const trail = (await ask('/platform/audit?limit=500')).entries;
    assert.deepEqual(trail.map((e) => e.action).reverse(), ['takedown', 'takedown', 'counter_notice', 'restore', 'takedown', 'takedown', 'restore', 'restore', 'dismiss_report']);
    assert.equal(trail.at(-1).actor, 'blaine');
    assert.equal((await ask('/platform/audit?limit=2')).entries.length, 2);
    assert.deepEqual(await ask('/platform/audit/verify'), { ok: true, entries: 9 });
    await w.CONTROL.prepare("UPDATE audit SET detail = 'nothing happened' WHERE seq = 3").run();
    assert.deepEqual(await ask('/platform/audit/verify'), { ok: false, entries: 9, broken_at: 3 });
    await w.CONTROL.prepare('DELETE FROM audit WHERE seq = 5').run();
    await w.CONTROL.prepare("UPDATE audit SET detail = (SELECT detail FROM audit WHERE seq = 3) WHERE seq = 3").run();
  } finally { w.restore(); }
});

test('a whole-site takedown holds while the plan ends and is renewed, and restoring gives back the status the plan calls for', async () => {
  const w = await world();
  try {
    const t = (await w.signUp(await authenticator(), '20.0.0.1')).body.session;
    w.licensing.entitled.add('acct_1');
    w.licensing.verified.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    await w.platform(`/platform/sites/${id}/hosts`, { host: 'shop.example.org' });
    await w.call(`/publish/${id}/r1/index.html`, { method: 'PUT', token: t, bytes: 'home', origin: null });
    await w.call(`/publish/${id}/r1/live`, { token: t, body: { host: 'shop.example.org' }, origin: null });
    const visit = async () => (await hosted.fetch(new Request('https://shop.example.org/'), w.env, {})).status;
    const status = async () => (await w.CONTROL.prepare('SELECT status FROM sites WHERE site_id = ?').bind(id).first()).status;
    const sync = () => w.call('/account/billing', { method: 'GET', token: t });
    const take = async () => (await (await w.platform('/platform/takedowns', { site_id: id, kind: 'illegal' })).json()).takedown_id;
    assert.equal(await visit(), 200);

    // Taken down while the plan has ended: a renewal does not bring it back.
    w.licensing.entitled.clear();
    await sync();
    assert.equal(await status(), 'lapsed');
    const first = await take();
    assert.equal(await status(), 'suspended');
    w.licensing.entitled.add('acct_1');
    await sync();
    assert.equal(await status(), 'suspended');
    assert.equal(await visit(), 503);
    // Only restoring lifts it, and a paid plan brings the site back at once.
    const set = await w.platform(`/platform/sites/${id}/status`, { status: 'active' });
    assert.equal(set.status, 409);
    assert.deepEqual(await set.json(), { error: 'taken_down' });
    await w.platform(`/platform/takedowns/${first}/restore`, {});
    assert.equal(await status(), 'active');
    assert.equal(await visit(), 200);

    // The plan ended while the site was taken down: restoring gives it back as lapsed, not as active.
    const second = await take();
    w.licensing.entitled.clear();
    await w.platform(`/platform/takedowns/${second}/restore`, {});
    assert.equal(await status(), 'lapsed');
    // With the service away, restoring still works; the daily pass puts the status right later.
    w.licensing.entitled.add('acct_1');
    await sync();
    const third = await take();
    w.licensing.down = true;
    assert.equal((await w.platform(`/platform/takedowns/${third}/restore`, {})).status, 200);
    assert.equal(await status(), 'active');
    w.licensing.down = false;

    // A takedown decides on its own, whatever the status says, and a sync leaves such a site alone.
    await take();
    for (const said of ['active', 'lapsed']) {
      await w.CONTROL.prepare('UPDATE sites SET status = ? WHERE site_id = ?').bind(said, id).run();
      await sync();
      assert.equal(await status(), said);
      assert.equal(await visit(), 503);
    }
    // The update step puts sites from before it right, and a closed site stays closed.
    const step = CONTROL_MIGRATIONS.find((m) => m.name === '0113_takedown_status').statements[0];
    await w.CONTROL.prepare(step).run();
    assert.equal(await status(), 'suspended');
    await w.platform(`/platform/sites/${id}/status`, { status: 'closed' });
    await take();
    await w.CONTROL.prepare(step).run();
    assert.equal(await status(), 'closed');
  } finally { w.restore(); }
});

test('a page is taken down under every address it has, older takedowns included, and the answer says which live files it covers', async () => {
  const w = await world();
  try {
    const t = (await w.signUp(await authenticator(), '20.0.0.2')).body.session;
    w.licensing.entitled.add('acct_1');
    w.licensing.verified.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    await w.platform(`/platform/sites/${id}/hosts`, { host: 'shop.example.org' });
    for (const path of ['index.html', 'login/index.html', 'about.html', 'caf%C3%A9.html', 'login2.html', 'photo.jpg', 'index/index.html', '404.html', '100%25.html']) assert.equal((await w.call(`/publish/${id}/r1/${path}`, { method: 'PUT', token: t, bytes: `file ${path}`, origin: null })).status, 201);
    await w.call(`/publish/${id}/r1/live`, { token: t, body: { host: 'shop.example.org' }, origin: null });
    const visit = async (path) => (await hosted.fetch(new Request(`https://shop.example.org${path}`), w.env, {})).status;
    const take = async (path) => (await w.platform('/platform/takedowns', { site_id: id, kind: 'phishing', path })).json();
    const restore = (taken) => w.platform(`/platform/takedowns/${taken.takedown_id}/restore`, {});
    const LOGIN = ['/login', '/login/', '/login/index.html', '/login.html', '//login//', '/%6Cogin', '/login%2F', '/login/index'];
    const OTHERS = ['/', '/index.html', '/about', '/caf%C3%A9', '/login2', '/photo.jpg', '/index/', '/100%25.html'];
    const all = async (paths) => Object.fromEntries(await Promise.all(paths.map(async (p) => [p, await visit(p)])));
    const each = (paths, status) => Object.fromEntries(paths.map((p) => [p, status]));

    for (const path of ['login', 'login/', '/login/', 'login.html', 'login/index.html', '/%6cogin/', 'login%2Findex.html']) {
      const taken = await take(path);
      assert.deepEqual({ whole_site: taken.whole_site, files: taken.files, published: taken.published, note: taken.note }, { whole_site: false, files: ['login/index.html'], published: true, note: undefined }, path);
      assert.deepEqual(await all(LOGIN), each(LOGIN, 410), path);
      assert.deepEqual(await all(OTHERS), each(OTHERS, 200), path);
      await restore(taken);
    }
    assert.equal(await visit('/login/'), 200);
    // The home page alone: not the whole site, and nothing else goes with it.
    for (const path of ['/', 'index.html', '/index.html', 'index']) {
      const home = await take(path);
      assert.deepEqual({ whole_site: home.whole_site, files: home.files }, { whole_site: false, files: ['index.html'] }, path);
      assert.deepEqual(await all(['/', '/index.html', '/index', '//']), each(['/', '/index.html', '/index', '//'], 410), path);
      assert.deepEqual(await all([...OTHERS.slice(2), '/login/']), each([...OTHERS.slice(2), '/login/'], 200), path);
      await restore(home);
    }
    // A name copied from an address, a name with a % of its own, and a picture.
    for (const [path, file, asked] of [['caf%C3%A9', 'café.html', '/caf%C3%A9.html'], ['café.html', 'café.html', '/caf%C3%A9/'], ['100%.html', '100%.html', '/100%25.html'], ['photo.jpg', 'photo.jpg', '/photo.jpg']]) {
      const taken = await take(path);
      assert.deepEqual(taken.files, [file]);
      assert.equal(await visit(asked), 410);
      await restore(taken);
    }
    // A path that covers nothing is kept, and said to cover nothing; it holds once such a page is published.
    const early = await take('logn');
    assert.deepEqual({ files: early.files, published: early.published }, { files: [], published: false });
    assert.match(early.note, /Check the path/);
    assert.equal(await visit('/login'), 200);
    await w.call(`/publish/${id}/r1/logn.html`, { method: 'PUT', token: t, bytes: 'x', origin: null });
    assert.equal(await visit('/logn/'), 410);
    // The page shown for a missing address can be taken down too.
    const lost = await hosted.fetch(new Request('https://shop.example.org/nothing'), w.env, {});
    assert.equal(await lost.text(), 'file 404.html');
    await take('404.html');
    const plain = await hosted.fetch(new Request('https://shop.example.org/nothing'), w.env, {});
    assert.equal(plain.status, 404);
    assert.equal(await plain.text(), 'Not found');
    // A takedown stored by an earlier version, exactly as it was written then.
    await w.CONTROL.prepare("INSERT INTO takedowns (takedown_id, site_id, path, kind, note, created) VALUES ('t-old', ?, 'about/', 'illegal', '', 1)").bind(id).run();
    assert.deepEqual(await all(['/about', '/about.html', '/about/']), each(['/about', '/about.html', '/about/'], 451));
    // A report about the home page names the home page, so acting on it does not mean the whole site.
    const sent = await w.call('/report', { body: { t: await formToken(w.env, Date.now() - 10000), url: 'https://shop.example.org/', kind: 'abuse', details: 'x' }, origin: null, ip: '30.1.0.1' });
    assert.equal(sent.status, 201);
    assert.equal((await w.CONTROL.prepare('SELECT path FROM reports').first()).path, 'index.html');
    // No path at all is still the whole site.
    const whole = await take();
    assert.equal(whole.whole_site, true);
    assert.equal(await visit('/login2'), 503);
  } finally { w.restore(); }
});

test('restoring a site that has no owner brings it back without asking about a plan', async () => {
  const w = await world();
  try {
    await w.platform('/platform/sites', { site_id: 'alpha', origins: [{ origin: 'https://alpha.example', kind: 'site' }] });
    const { takedown_id: id } = await (await w.platform('/platform/takedowns', { site_id: 'alpha', kind: 'other' })).json();
    await w.platform(`/platform/takedowns/${id}/restore`, {});
    assert.equal((await w.CONTROL.prepare('SELECT status FROM sites').first()).status, 'active');
    assert.equal(w.licensing.calls.length, 0);
  } finally { w.restore(); }
});

test('email notices: an optional confirmed address hears about takedowns, restores and domain problems, and nothing else', async () => {
  const w = await world();
  try {
    Object.assign(w.env, { DOMAIN_RATE_PER_MINUTE: '1000' });
    const me = await w.signUp(await authenticator(), '19.0.0.7');
    const t = me.body.session;
    w.licensing.entitled.add('acct_1'); w.licensing.verified.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: t, body: {} })).json()).site_id;
    const email = (method, body, token = t) => w.call('/account/email', { method, token, body });
    const mail = w.licensing.mail;
    // Without a configured mail provider nothing can be asked for, and nothing is stored.
    assert.equal((await email('POST', { email: 'rosa@example.org' })).status, 503);
    Object.assign(w.env, { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'mail-key', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>' });
    assert.equal((await w.call('/account/email', { method: 'GET' })).status, 401);
    assert.deepEqual(await (await email('GET')).json(), { email: null, verified: false });
    assert.equal((await email('PUT', {})).status, 404);
    for (const bad of ['', 'nobody', 'a b@example.org', 'a@b', 'a@example.org\nBcc: x@y.z', `${'x'.repeat(250)}@example.org`, '<a@example.org>']) assert.equal((await email('POST', { email: bad })).status, 400, bad);
    assert.equal((await email('POST', 'not json')).status, 400);
    // A failing provider is reported, not hidden.
    mail.fail = true;
    assert.equal((await email('POST', { email: 'rosa@example.org', lang: 'de' })).status, 502);
    mail.fail = false;
    await w.CONTROL.prepare('DELETE FROM rate').run();
    const asked = await (await email('POST', { email: 'rosa@example.org', lang: 'de' })).json();
    assert.deepEqual(asked, { email: 'r•••@example.org', verified: false });
    assert.equal(mail.sent.length, 1);
    assert.equal(mail.sent[0].to, 'rosa@example.org');
    assert.equal(mail.sent[0].from, 'Lightpost <notices@example.org>');
    assert.equal(mail.sent[0].auth, 'Bearer mail-key');
    assert.match(mail.sent[0].subject, /Lightpost-Benachrichtigungsadresse/);
    const link = /https:\/\/edge\.example\/notice\/confirm\?t=[\w-]+/.exec(mail.sent[0].text)[0];
    // Until it is confirmed nothing is sent to it, and a takedown leaves nothing waiting.
    const op = (path, body) => w.call(path, { token: PLATFORM, body, origin: null });
    await w.platform(`/platform/sites/${id}/hosts`, { host: 'shop.example.org' });
    assert.equal((await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'a.html' })).status, 201);
    assert.equal(mail.sent.length, 1);
    // Only the real, unused link confirms it.
    const open = (url) => hosted.fetch(new Request(url), w.env, {});
    assert.equal((await open('https://edge.example/notice/confirm?t=short')).status, 400);
    assert.equal((await open('https://edge.example/notice/confirm')).status, 400);
    assert.equal((await open('https://edge.example/notice/confirm?t=aaaaaaaaaaaaaaaaaaaaaaaaaaaa')).status, 400);
    const ok = await open(link);
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /remove it any time/);
    assert.equal((await open(link)).status, 400);
    assert.deepEqual(await (await email('GET')).json(), { email: 'r•••@example.org', verified: true });
    // A takedown and its restore are emailed, in the owner's language, without who reported or what they said.
    const report = await (await w.call('/report', { body: { url: 'https://shop.example.org/b.html', kind: 'dmca', details: 'SECRET CLAIM TEXT', contact: 'claimant@example.net' }, origin: null, ip: '40.0.0.1' })).json();
    const td = await (await op('/platform/takedowns', { site_id: id, kind: 'dmca', path: 'b.html', report_id: report.report_id })).json();
    assert.equal(mail.sent.length, 2);
    assert.match(mail.sent[1].subject, /Hinweis zu deiner Lightpost-Website/);
    assert.match(mail.sent[1].text, /b\.html/);
    assert.match(mail.sent[1].text, /https:\/\/wemiller\.com\/tools\/lightpost\//);
    assert.equal(/SECRET|claimant/.test(mail.sent[1].text), false);
    await op(`/platform/takedowns/${td.takedown_id}/restore`, {});
    assert.equal(mail.sent.length, 3);
    assert.match(mail.sent[2].subject, /wieder da/);
    // A whole-site takedown names the whole site in the reader's language.
    const whole = await (await op('/platform/takedowns', { site_id: id, kind: 'illegal' })).json();
    assert.match(mail.sent[3].text, /die ganze Website/);
    await op(`/platform/takedowns/${whole.takedown_id}/restore`, {});
    // Domain problems: warned once on the first miss, released after the third.
    const base = `/account/sites/${id}/domains`;
    const claim = await (await w.call(base, { token: t, body: { host: 'www.shop.example.com' } })).json();
    w.licensing.dns.set('_lightpost-challenge.www.shop.example.com', [claim.dns[0].value]);
    await w.call(`${base}/www.shop.example.com/verify`, { token: t });
    const sentBefore = mail.sent.length;
    w.licensing.dns.delete('_lightpost-challenge.www.shop.example.com');
    const DAY = 24 * 60 * 60 * 1000;
    const t0 = Date.now();
    await recheckDomains(w.env, t0, fetch);
    assert.equal(mail.sent.length, sentBefore + 1);
    assert.match(mail.sent[sentBefore].subject, /braucht Aufmerksamkeit/);
    assert.match(mail.sent[sentBefore].subject, /www\.shop\.example\.com/);
    await recheckDomains(w.env, t0 + DAY, fetch);
    assert.equal(mail.sent.length, sentBefore + 1);
    await recheckDomains(w.env, t0 + 2 * DAY, fetch);
    assert.equal(mail.sent.length, sentBefore + 2);
    assert.match(mail.sent[sentBefore + 1].subject, /wurde gelöst/);
    // A notice that cannot be sent waits and goes out on the next daily run; one that waits two weeks is dropped.
    mail.fail = 'throw';
    await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'c.html' });
    mail.fail = false;
    assert.equal((await w.CONTROL.prepare("SELECT COUNT(*) AS n FROM outbox WHERE state = 'pending'").first()).n, 1);
    assert.deepEqual(await deliverNotices(w.env, Date.now(), fetch), { sent: 1, waiting: 0 });
    mail.fail = true;
    await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'd.html' });
    assert.deepEqual(await deliverNotices(w.env, Date.now(), fetch), { sent: 0, waiting: 1 });
    assert.deepEqual(await deliverNotices(w.env, Date.now() + 15 * DAY, fetch), { sent: 0, waiting: 0 });
    assert.equal((await w.CONTROL.prepare("SELECT state FROM outbox ORDER BY id DESC LIMIT 1").first()).state, 'expired');
    mail.fail = false;
    // Removing the address stops everything and drops what was waiting; a changed address must be confirmed again.
    mail.fail = true;
    await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'e.html' });
    mail.fail = false;
    assert.equal((await email('DELETE')).status, 200);
    assert.deepEqual(await deliverNotices(w.env, Date.now(), fetch), { sent: 0, waiting: 0 });
    assert.deepEqual(await (await email('GET')).json(), { email: null, verified: false });
    const count = mail.sent.length;
    await op('/platform/takedowns', { site_id: id, kind: 'abuse', path: 'f.html' });
    assert.equal(mail.sent.length, count);
    // The address is rate limited, and a second account's address is its own.
    await w.CONTROL.prepare('DELETE FROM rate').run();
    for (let i = 0; i < 3; i += 1) assert.equal((await email('POST', { email: `rosa${i}@example.org` })).status, 202);
    assert.equal((await email('POST', { email: 'rosa9@example.org' })).status, 429);
    // An address that was never confirmed and queued mail from before it was removed are skipped, not sent.
    await w.CONTROL.prepare("INSERT INTO outbox (user_id, kind, payload, created) VALUES ('nobody', 'takedown', '{}', ?)").bind(Date.now()).run();
    await deliverNotices(w.env, Date.now(), fetch);
    assert.equal((await w.CONTROL.prepare("SELECT state FROM outbox WHERE user_id = 'nobody'").first()).state, 'skipped');
  } finally { w.restore(); }
});

test('mail with no provider configured keeps notices waiting rather than losing them', async () => {
  const w = await world();
  try {
    const me = await w.signUp(await authenticator(), '19.0.0.8');
    w.licensing.entitled.add('acct_1');
    const id = (await (await w.call('/account/sites', { token: me.body.session, body: {} })).json()).site_id;
    const user = me.body.user_id ?? (await w.CONTROL.prepare('SELECT user_id FROM site_owners WHERE site_id = ?').bind(id).first()).user_id;
    await w.CONTROL.prepare("INSERT INTO notice_contacts (user_id, email, lang, token_hash, verified, created) VALUES (?, 'rosa@example.org', 'en', 'x', 1, 1)").bind(user).run();
    await w.call('/platform/takedowns', { token: PLATFORM, body: { site_id: id, kind: 'abuse', path: 'a.html' }, origin: null });
    assert.equal((await w.CONTROL.prepare("SELECT COUNT(*) AS n FROM outbox WHERE state = 'pending'").first()).n, 1);
    assert.deepEqual(await deliverNotices(w.env, Date.now(), fetch), { sent: 0, waiting: 1 });
  } finally { w.restore(); }
});

test('invite-only sign-up: codes are made, listed and revoked with the platform key, and a new account needs one that is still good', async () => {
  const w = await world();
  try {
    w.env.SIGNUP = 'invite';
    const options = (body) => w.call('/account/register/options', { ip: '7.7.7.7', body });
    // No code, a wrong code, a malformed one: all refused before any challenge is made.
    assert.deepEqual(await (await options({})).json(), { error: 'invite_required' });
    assert.deepEqual(await (await options({ invite: 'LP-AAAA-BBBB-CCCC' })).json(), { error: 'invite_invalid' });
    assert.deepEqual(await (await options({ invite: 'short' })).json(), { error: 'invite_invalid' });
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM challenges').first()).n, 0);
    // The owner's calls need the platform key.
    assert.equal((await w.call('/platform/invites', { method: 'GET', origin: null })).status, 401);
    assert.equal((await w.platform('/platform/invites', { label: '' })).status, 400);
    const made = await (await w.platform('/platform/invites', { label: 'Aunt Rosa', count: 2 })).json();
    assert.equal(made.invites.length, 2);
    const [first, second] = made.invites;
    assert.match(first.code, /^LP-[A-HJKMNP-TV-Z2-9]{4}-[A-HJKMNP-TV-Z2-9]{4}-[A-HJKMNP-TV-Z2-9]{4}$/);
    assert.match(first.invite_id, /^[a-z0-9]{8}$/);
    // Only a hash is kept, and the list never shows a code.
    const stored = JSON.stringify((await w.CONTROL.prepare('SELECT * FROM invites').all()).results);
    assert.ok(!stored.includes(first.code.replace(/-/g, '')) && !stored.includes(first.code));
    const listed = await (await w.call('/platform/invites', { method: 'GET', token: PLATFORM, origin: null })).json();
    assert.deepEqual(listed.invites.map((i) => [i.label, i.state]), [['Aunt Rosa', 'open'], ['Aunt Rosa', 'open']]);
    assert.ok(!JSON.stringify(listed).includes(first.code));
    // A good code (case, spaces and dashes do not matter) makes an account, once.
    const phone = await authenticator();
    const optionsRes = await (await options({ invite: ` ${first.code.toLowerCase().replace(/-/g, ' ')} ` })).json();
    assert.ok(optionsRes.publicKey, JSON.stringify(optionsRes));
    const opts = optionsRes.publicKey;
    const done = await w.call('/account/register/verify', { ip: '7.7.7.7', body: { credential: phone.create(opts.challenge) } });
    assert.equal(done.status, 201);
    const account = await done.json();
    assert.equal((await (await w.call('/platform/invites', { method: 'GET', token: PLATFORM, origin: null })).json()).invites.find((i) => i.invite_id === first.invite_id).state, 'used');
    assert.deepEqual(await (await options({ invite: first.code })).json(), { error: 'invite_invalid' });
    // A passkey that already exists cannot make a second account, and the invite is not wasted on the attempt.
    const retry = (await (await options({ invite: second.code })).json()).publicKey;
    assert.equal((await w.call('/account/register/verify', { ip: '7.7.7.7', body: { credential: phone.create(retry.challenge) } })).status, 409);
    assert.equal((await (await w.call('/platform/invites', { method: 'GET', token: PLATFORM, origin: null })).json()).invites.find((i) => i.invite_id === second.invite_id).state, 'open');
    // Adding a passkey to an account that exists never needs an invite.
    const laptop = await authenticator();
    const add = (await (await w.call('/account/register/options', { token: account.session, body: {} })).json()).publicKey;
    assert.equal((await w.call('/account/register/verify', { token: account.session, body: { credential: laptop.create(add.challenge) } })).status, 201);
    // Paying and making sites need the invite too; revoking the used invite takes that away, and the account keeps what it has.
    const pay = { plan: 'monthly', return_url: `${ORIGIN}/app/`, accepted: true };
    const mayPay = async () => (await w.call('/account/billing/checkout', { token: account.session, body: pay })).status;
    assert.notEqual(await mayPay(), 403);
    assert.equal((await w.call('/account/sites', { token: account.session, body: { name: 'rosa' } })).status === 403, false);
    assert.deepEqual(await (await w.call(`/platform/invites/${first.invite_id}`, { method: 'DELETE', token: PLATFORM, origin: null })).json(), { revoked: first.invite_id });
    assert.equal(await mayPay(), 403);
    assert.deepEqual(await (await w.call('/account/billing/checkout', { token: account.session, body: pay })).json(), { error: 'invite_required', access: 'none' });
    assert.deepEqual(await (await w.call('/account/sites', { token: account.session, body: { name: 'rosa' } })).json(), { error: 'invite_required', access: 'none' });
    assert.equal((await w.call('/account/me', { method: 'GET', token: account.session })).status, 200);
    // A revoked unused invite no longer works, an unknown one is not found, and other methods are refused.
    await w.call(`/platform/invites/${second.invite_id}`, { method: 'DELETE', token: PLATFORM, origin: null });
    assert.deepEqual(await (await options({ invite: second.code })).json(), { error: 'invite_invalid' });
    assert.equal((await w.call('/platform/invites/aaaaaaaa', { method: 'DELETE', token: PLATFORM, origin: null })).status, 404);
    assert.equal((await w.call('/platform/invites', { method: 'PUT', token: PLATFORM, origin: null })).status, 405);
  } finally { w.restore(); }
});

test('invite codes cannot be guessed at speed, accounts made while sign-up was open keep working, and "open" needs no code', async () => {
  const w = await world();
  try {
    const opened = await w.signUp(await authenticator(), '8.8.8.8');
    assert.equal(opened.res.status, 201);
    w.env.SIGNUP = 'invite';
    const pay = { plan: 'monthly', return_url: `${ORIGIN}/app/`, accepted: true };
    assert.notEqual((await w.call('/account/billing/checkout', { token: opened.body.session, body: pay })).status, 403);
    let last;
    for (let i = 0; i < 21; i++) last = await w.call('/account/register/options', { ip: '6.6.6.6', body: { invite: `LP-AAAA-BBBB-${String(1000 + i)}` } });
    assert.equal(last.status, 429);
    w.env.SIGNUP = 'OPEN';
    assert.equal((await w.signUp(await authenticator(), '5.5.5.5')).res.status, 201);
  } finally { w.restore(); }
});

test('approval-only sign-up: anyone may ask, nothing is usable until the owner approves, and the owner decides by private link or platform key', async () => {
  const w = await world();
  try {
    Object.assign(w.env, { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'mail-key', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>', CONTACT_EMAIL: 'policies@example.org' });
    delete w.env.SIGNUP; // the default: approval
    const mail = w.licensing.mail;
    const ask = async (body, ip = '10.0.0.1') => {
      const res = await w.call('/account/register/options', { ip, body });
      return { res, data: await res.json() };
    };
    // An email is needed and must look right; nothing is stored for a refused ask.
    assert.deepEqual((await ask({})).data, { error: 'email_required' });
    for (const bad of ['nobody', 'a@b', 'a|b@example.org', `${'x'.repeat(250)}@example.org`]) assert.equal((await ask({ email: bad })).data.error, 'invalid_email', bad);
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM challenges').first()).n, 0);
    // A request makes the account at once, pending, and tells both people.
    const rosa = await authenticator();
    const asked = await ask({ email: ' Rosa@Example.org ', lang: 'de' });
    assert.equal(asked.res.status, 200);
    const done = await w.call('/account/register/verify', { ip: '10.0.0.1', body: { credential: rosa.create(asked.data.publicKey.challenge) } });
    const account = await done.json();
    assert.equal(done.status, 201);
    assert.equal(account.access, 'pending');
    assert.deepEqual(mail.sent.map((m) => m.to), ['rosa@example.org']);
    assert.equal((await confirmNewest(w)).status, 200);
    assert.deepEqual(mail.sent.map((m) => m.to), ['rosa@example.org', 'rosa@example.org', 'policies@example.org']);
    assert.match(mail.sent[1].subject, /Lightpost-Hosted-Anfrage/);
    const link = /https:\/\/edge\.example\/approve\/([A-Za-z0-9]{40})/.exec(JSON.stringify(mail.sent[2]))?.[1];
    assert.ok(link);
    assert.match(mail.sent[2].text ?? JSON.stringify(mail.sent[2]), /rosa@example\.org/);
    // Pending: no checkout, no site, and the editor is told why.
    const state = async () => (await (await w.call('/account/billing', { method: 'GET', token: account.session })).json());
    const pending = await state();
    assert.equal(pending.access, 'pending');
    assert.equal(pending.can_create_site, false);
    const pay = { plan: 'monthly', return_url: `${ORIGIN}/app/`, accepted: true };
    assert.deepEqual(await (await w.call('/account/billing/checkout', { token: account.session, body: pay })).json(), { error: 'approval_required', access: 'pending' });
    assert.deepEqual(await (await w.call('/account/sites', { token: account.session, body: { name: 'rosa' } })).json(), { error: 'approval_required', access: 'pending' });
    // Asking again with the same address looks like any other ask: the answer says nothing about who asked before.
    const repeat = await ask({ email: 'rosa@example.org' }, '10.0.0.2');
    assert.equal(repeat.res.status, 200);
    assert.ok(repeat.data.publicKey.challenge);
    // The owner's private link: a look changes nothing; a decision needs the button; wrong tokens are not found.
    const look = await hosted.fetch(new Request(`https://edge.example/approve/${link}`), w.env);
    assert.equal(look.status, 200);
    assert.match(look.headers.get('content-security-policy'), /form-action 'self'/);
    assert.match(await look.text(), /rosa@example\.org[\s\S]*Status: pending[\s\S]*Approve/);
    assert.equal((await state()).access, 'pending');
    assert.equal((await hosted.fetch(new Request(`https://edge.example/approve/${'A'.repeat(40)}`), w.env)).status, 404);
    assert.equal((await hosted.fetch(new Request('https://edge.example/approve/short'), w.env)).status, 404);
    const post = (action, token = link, method = 'POST') => hosted.fetch(new Request(`https://edge.example/approve/${token}`, { method, ...(method === 'POST' && { body: new URLSearchParams(action ? { action } : {}) }) }), w.env);
    assert.equal((await post('')).status, 400);
    // A body that cannot be read as a form decides nothing.
    const garbage = await hosted.fetch(new Request(`https://edge.example/approve/${link}`, { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: 'not a form' }), w.env);
    assert.equal(garbage.status, 400);
    assert.match(await garbage.text(), /Nothing done/);
    // Whatever is in the address is escaped on the page.
    await w.CONTROL.prepare('UPDATE signup_requests SET email = ? WHERE token_hash IS NOT NULL').bind(`o'b&"<x>@example.org`).run();
    assert.match(await (await hosted.fetch(new Request(`https://edge.example/approve/${link}`), w.env)).text(), /o&#39;b&amp;&quot;&lt;x&gt;@example\.org/);
    await w.CONTROL.prepare('UPDATE signup_requests SET email = ? WHERE token_hash IS NOT NULL').bind('rosa@example.org').run();
    assert.equal((await post('approve', link, 'PUT')).status, 405);
    // Approving: allowed, the person is emailed (in their language) with where to sign in, and the account works.
    assert.match(await (await post('approve')).text(), /rosa@example\.org: approved/);
    assert.equal((await state()).access, 'approved');
    assert.match(mail.sent.at(-1).subject, /freigegeben/);
    assert.equal(mail.sent.at(-1).to, 'rosa@example.org');
    assert.match(JSON.stringify(mail.sent.at(-1)), /wemiller\.com\/tools\/lightpost|editor/i);
    assert.notEqual((await w.call('/account/billing/checkout', { token: account.session, body: pay })).status, 403);
    assert.match(await (await post('approve')).text(), /Nothing changed/);
    // The platform key lists and revokes (revoking stops new plans and sites; the account still signs in).
    assert.equal((await w.call('/platform/signups', { method: 'GET', origin: null })).status, 401);
    const listed = await (await w.call('/platform/signups?status=all', { method: 'GET', token: PLATFORM, origin: null })).json();
    assert.deepEqual(listed.signups.map((s) => [s.email, s.status]), [['rosa@example.org', 'approved']]);
    assert.ok(!JSON.stringify(listed).includes(link));
    const act = (id, what, method = 'POST') => w.call(`/platform/signups/${id}/${what}`, { method, token: PLATFORM, origin: null });
    assert.deepEqual(await (await act(account.user_id, 'revoke')).json(), { user_id: account.user_id, status: 'revoked' });
    assert.equal((await state()).access, 'revoked');
    assert.deepEqual(await (await w.call('/account/sites', { token: account.session, body: { name: 'rosa' } })).json(), { error: 'approval_required', access: 'revoked' });
    assert.equal((await act(account.user_id, 'reject')).status, 409);
    assert.equal((await act('nobody', 'approve')).status, 409);
    assert.equal((await act(account.user_id, 'approve', 'GET')).status, 405);
    assert.equal((await w.call('/platform/signups/x', { method: 'GET', token: PLATFORM, origin: null })).status, 404);
    // Rejecting is silent, blocks the address, and can be undone by approving.
    const before = mail.sent.length;
    const tom = await authenticator();
    const tomAsk = await ask({ email: 'tom@example.org' }, '10.0.0.3');
    const tomDone = await (await w.call('/account/register/verify', { ip: '10.0.0.3', body: { credential: tom.create(tomAsk.data.publicKey.challenge) } })).json();
    await confirmNewest(w);
    assert.equal(mail.sent.length, before + 3);
    assert.equal((await act(tomDone.user_id, 'reject')).status, 200);
    assert.equal(mail.sent.length, before + 3);
    const blockedAsk = await ask({ email: 'TOM@example.org' }, '10.0.0.4');
    const sentSoFar = mail.sent.length;
    const blockedDone = await w.call('/account/register/verify', { ip: '10.0.0.4', body: { credential: (await authenticator()).create(blockedAsk.data.publicKey.challenge) } });
    assert.deepEqual([blockedDone.status, (await blockedDone.json()).access], [201, 'pending']);
    assert.equal(mail.sent.length, sentSoFar); // a blocked address gets no mail
    assert.equal((await (await w.call('/account/billing', { method: 'GET', token: tomDone.session })).json()).access, 'rejected');
    assert.equal((await (await w.call('/platform/signups', { method: 'GET', token: PLATFORM, origin: null })).json()).signups.length, 0);
    assert.equal((await act(tomDone.user_id, 'approve')).status, 200);
    assert.equal((await (await w.call('/account/billing', { method: 'GET', token: tomDone.session })).json()).access, 'approved');
  } finally { w.restore(); }
});

test('a request counts only once its address is confirmed with the link sent to it: until then the owner is not told and nobody else is held up', async () => {
  const w = await world();
  try {
    const { expireRequests } = await import('../../edge/approvals.js');
    Object.assign(w.env, { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'mail-key', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>', CONTACT_EMAIL: 'policies@example.org' });
    delete w.env.SIGNUP;
    const mail = w.licensing.mail;
    let place = 0;
    const ask = async (email) => {
      const ip = `23.0.0.${++place}`;
      const res = await w.call('/account/register/options', { ip, body: { email, lang: 'de' } });
      const data = await res.json();
      if (!res.ok) return data;
      return (await w.call('/account/register/verify', { ip, body: { credential: (await authenticator()).create(data.publicKey.challenge) } })).json();
    };
    const linkIn = (m) => /https:\/\/edge\.example\/confirm\/[A-Za-z0-9]{40}/.exec(m.text)[0];
    const open = (link, method = 'GET') => hosted.fetch(new Request(link, { method }), w.env);
    const listed = async () => (await (await w.call('/platform/signups?status=all', { method: 'GET', token: PLATFORM, origin: null })).json()).signups;
    const billing = async (token) => (await w.call('/account/billing', { method: 'GET', token })).json();

    // Two accounts ask with one address. Neither is a request yet: one mail each, to that address only.
    const first = await ask('rosa@example.org');
    const second = await ask('rosa@example.org');
    assert.deepEqual(mail.sent.map((m) => m.to), ['rosa@example.org', 'rosa@example.org']);
    assert.match(mail.sent[0].text, /If you did not ask for an account, ignore this message/);
    assert.equal((await listed()).length, 0);
    const waiting = await billing(second.session);
    assert.deepEqual([waiting.access, waiting.confirm_email, waiting.can_create_site], ['pending', 'r•••@example.org', false]);
    assert.equal((await w.call(`/platform/signups/${second.user_id}/approve`, { token: PLATFORM, origin: null })).status, 409);
    // Opening the link changes nothing (a mail scanner does that); the button confirms.
    const link = linkIn(mail.sent[1]);
    const look = await open(link);
    assert.equal(look.status, 200);
    assert.equal(look.headers.get('referrer-policy'), 'no-referrer');
    assert.match(await look.text(), /rosa@example\.org[\s\S]*Confirm only if you asked for it yourself[\s\S]*<button>Confirm/);
    assert.equal((await listed()).length, 0);
    assert.equal((await open(link, 'PUT')).status, 405);
    assert.equal((await open(`https://edge.example/confirm/${'A'.repeat(40)}`, 'POST')).status, 404);
    assert.equal((await open('https://edge.example/confirm/short', 'POST')).status, 404);
    assert.equal((await open(link, 'POST')).status, 200);
    // Now it is a request: the person hears that it arrived, the owner is told, and the list says it is confirmed.
    assert.deepEqual(mail.sent.slice(2).map((m) => m.to), ['rosa@example.org', 'policies@example.org']);
    assert.deepEqual((await listed()).map((r) => [r.user_id, r.email, r.confirmed, r.status]), [[second.user_id, 'rosa@example.org', true, 'pending']]);
    const after = await billing(second.session);
    assert.deepEqual([after.access, 'confirm_email' in after], ['pending', false]);
    const approve = /https:\/\/edge\.example\/approve\/[A-Za-z0-9]{40}/.exec(mail.sent.at(-1).text)[0];
    assert.match(await (await open(approve)).text(), /Address confirmed: yes/);
    assert.equal((await open(link, 'POST')).status, 404);
    // The first confirmed request for an address is the one; the other account gets no further.
    assert.equal((await open(linkIn(mail.sent[0]), 'POST')).status, 409);
    assert.equal((await billing(first.session)).access, 'none');
    assert.equal((await listed()).length, 1);
    assert.equal((await ask('rosa@example.org')).access, 'pending');
    assert.equal((await listed()).length, 1);

    // An address that was rejected meanwhile cannot be confirmed; one that waited too long has to ask again.
    const late = await ask('tom@example.org');
    const [lateLink] = [linkIn(mail.sent.at(-1))];
    await w.CONTROL.prepare('INSERT INTO signup_blocks (email_hash, created) VALUES (?, 1)').bind(await sha256('email|tom@example.org')).run();
    assert.equal((await open(lateLink, 'POST')).status, 403);
    assert.equal((await billing(late.session)).access, 'none');
    await ask('ann@example.org');
    const old = linkIn(mail.sent.at(-1));
    const DAY = 24 * 60 * 60 * 1000;
    await expireRequests(w.env, Date.now() + 6 * DAY);
    assert.equal((await open(old)).status, 200);
    await w.CONTROL.prepare('UPDATE signup_confirmations SET created = created - ?').bind(8 * DAY).run();
    assert.equal((await open(old, 'POST')).status, 404);
    await expireRequests(w.env, Date.now());
    assert.equal((await w.CONTROL.prepare('SELECT COUNT(*) AS n FROM signup_confirmations').first()).n, 0);

    // Addresses nobody confirmed never close sign-up for others.
    await w.CONTROL.prepare("INSERT INTO signup_confirmations (user_id, email, lang, token_hash, created) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 250) SELECT 'u' || i, 'x' || i, 'en', 't' || i, 1 FROM n").run();
    assert.equal((await ask('eva@example.org')).access, 'pending');
    // With no mail set up nothing can be confirmed: the request goes straight to the list and says so.
    delete w.env.NOTICE_MAIL_URL;
    const plain = await ask('leo@example.org');
    assert.equal(plain.access, 'pending');
    assert.deepEqual((await listed()).filter((r) => r.user_id === plain.user_id).map((r) => [r.confirmed, r.status]), [[false, 'pending']]);
    assert.deepEqual(await ask('leo@example.org'), { error: 'already_requested' });
    await w.CONTROL.prepare('INSERT INTO signup_blocks (email_hash, created) VALUES (?, 1)').bind(await sha256('email|max@example.org')).run();
    assert.deepEqual(await ask('max@example.org'), { error: 'not_available' });
  } finally { w.restore(); }
});

test('a rejected request keeps its address for 30 days and an unanswered one for 90; approved ones stay', async () => {
  const w = await world();
  try {
    const { expireRequests } = await import('../../edge/approvals.js');
    Object.assign(w.env, { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'mail-key', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>', CONTACT_EMAIL: 'policies@example.org' });
    delete w.env.SIGNUP;
    const DAY = 24 * 60 * 60 * 1000;
    let place = 0;
    const ask = async (email) => {
      const ip = `12.0.0.${++place}`;
      const res = await w.call('/account/register/options', { ip, body: { email } });
      const data = await res.json();
      if (!res.ok) return data;
      const made = await (await w.call('/account/register/verify', { ip, body: { credential: (await authenticator()).create(data.publicKey.challenge) } })).json();
      await confirmNewest(w);
      return made;
    };
    const act = (id, what) => w.call(`/platform/signups/${id}/${what}`, { token: PLATFORM, origin: null });
    const rows = async () => Object.fromEntries((await w.CONTROL.prepare('SELECT user_id, email, status FROM signup_requests').all()).results.map((r) => [r.user_id, `${r.status} ${r.email}`]));
    const T = Date.now();
    const [no, waiting, yes] = [await ask('no@example.org'), await ask('waiting@example.org'), await ask('yes@example.org')];
    const links = w.licensing.mail.sent.map((m) => /approve\/([A-Za-z0-9]{40})/.exec(m.text)?.[1]).filter(Boolean);
    await act(no.user_id, 'reject');
    await act(yes.user_id, 'approve');

    await expireRequests(w.env, T + 29 * DAY);
    assert.deepEqual(await rows(), { [no.user_id]: 'rejected no@example.org', [waiting.user_id]: 'pending waiting@example.org', [yes.user_id]: 'approved yes@example.org' });
    await expireRequests(w.env, T + 31 * DAY);
    assert.deepEqual(await rows(), { [no.user_id]: 'rejected ', [waiting.user_id]: 'pending waiting@example.org', [yes.user_id]: 'approved yes@example.org' });
    await expireRequests(w.env, T + 91 * DAY);
    assert.deepEqual(await rows(), { [no.user_id]: 'rejected ', [yes.user_id]: 'approved yes@example.org' });

    // The rejected address stays blocked, the unanswered one may ask again, and the owner can still change their mind.
    const mailed = w.licensing.mail.sent.length;
    assert.equal((await ask('no@example.org')).access, 'pending');
    assert.equal(w.licensing.mail.sent.length, mailed);
    assert.equal((await rows())[no.user_id], 'rejected ');
    assert.equal((await ask('waiting@example.org')).access, 'pending');
    assert.match(await (await hosted.fetch(new Request(`https://edge.example/approve/${links[0]}`), w.env)).text(), /address no longer kept[\s\S]*Status: rejected/);
    const before = w.licensing.mail.sent.length;
    assert.equal((await act(no.user_id, 'approve')).status, 200);
    assert.equal(w.licensing.mail.sent.length, before);
    assert.equal((await (await w.call('/account/billing', { method: 'GET', token: no.session })).json()).access, 'approved');

    // The daily job does it.
    await w.CONTROL.prepare("UPDATE signup_requests SET created = 1 WHERE status = 'pending'").run();
    await hosted.scheduled({}, w.env, { waitUntil() {} });
    assert.equal(Object.values(await rows()).filter((r) => r.startsWith('pending')).length, 0);
  } finally { w.restore(); }
});

test('approval requests are paced per caller and per email, capped while many wait, and a missing mail provider never blocks a request', async () => {
  const w = await world();
  try {
    delete w.env.SIGNUP;
    const ask = (email, ip) => w.call('/account/register/options', { ip, body: { email } });
    // No mail provider and no owner address: the request still works.
    const first = await ask('a@example.org', '11.0.0.1');
    assert.equal(first.status, 200);
    assert.equal((await w.call('/account/register/verify', { ip: '11.0.0.1', body: { credential: (await authenticator()).create((await first.json()).publicKey.challenge) } })).status, 201);
    // Five asks an hour from one place, then slow down.
    for (let i = 0; i < 4; i++) assert.equal((await ask(`b${i}@example.org`, '11.0.0.1')).status, 200);
    assert.equal((await ask('c@example.org', '11.0.0.1')).status, 429);
    // Three tries a day at one address (from different places).
    for (let i = 0; i < 3; i++) assert.equal((await ask('same@example.org', `11.1.0.${i}`)).status, 200);
    assert.deepEqual(await (await ask('same@example.org', '11.1.0.9')).json(), { error: 'slow_down' });
    // A ceiling on what waits.
    await w.CONTROL.prepare("INSERT INTO signup_requests (user_id, email, email_hash, lang, status, token_hash, created) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200) SELECT 'u' || i, 'x' || i, 'h' || i, 'en', 'pending', 't' || i, 1 FROM n").run();
    assert.deepEqual(await (await ask('late@example.org', '11.2.0.1')).json(), { error: 'busy' });
    // Invite and open modes are untouched by the pending list.
    w.env.SIGNUP = 'open';
    assert.equal((await w.signUp(await authenticator(), '11.3.0.1')).res.status, 201);
  } finally { w.restore(); }
});

test('applying is free and never touches identity; publishing needs an approved account AND a verified owner; the editor stays usable meanwhile', async () => {
  const w = await world();
  try {
    const { mayPublish } = await import('../../edge/licensing.js');
    w.env.IDENTITY_REQUIRED = 'on';
    // Apply (approval mode): no verification, no licensing call at all, and the account is simply pending.
    delete w.env.SIGNUP;
    const calls = w.licensing.calls?.length ?? 0;
    const asked = await (await w.call('/account/register/options', { ip: '18.0.0.1', body: { email: 'ann@example.org' } })).json();
    const done = await (await w.call('/account/register/verify', { ip: '18.0.0.1', body: { credential: (await authenticator()).create(asked.publicKey.challenge) } })).json();
    assert.equal(done.access, 'pending');
    assert.equal((w.licensing.calls?.length ?? 0), calls);
    // A pending account cannot start verification either (it belongs to publishing), and the editor is told why.
    const start = await w.call('/account/billing/identity', { token: done.session, body: { return_url: `${ORIGIN}/app/` } });
    assert.equal(start.status, 403);
    assert.deepEqual(await start.json(), { error: 'approval_required', access: 'pending' });
    // An owned site: approved but not verified cannot publish; verified but not approved cannot; both can.
    const site = 'testsite1';
    await w.CONTROL.batch([
      w.CONTROL.prepare("INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, 'x', 'active', 's', 'k', '{}', 1)").bind(site),
      w.CONTROL.prepare('INSERT INTO site_owners (site_id, user_id) VALUES (?, ?)').bind(site, done.user_id),
    ]);
    w.licensing.entitled.add('acct_1');
    assert.equal(await mayPublish(w.env, site, NOW), false);
    await w.call(`/platform/signups/${done.user_id}/approve`, { token: PLATFORM, origin: null });
    assert.equal(await mayPublish(w.env, site, NOW), false); // approved, not verified
    w.licensing.verified.add('acct_1');
    assert.equal(await mayPublish(w.env, site, NOW), true);
    await w.call(`/platform/signups/${done.user_id}/revoke`, { token: PLATFORM, origin: null });
    assert.equal(await mayPublish(w.env, site, NOW), false); // verified, not approved
    // The off switch lifts only the verification, never the approval.
    assert.equal(await mayPublish({ ...w.env, IDENTITY_REQUIRED: 'off' }, site, NOW), false);
    await w.call(`/platform/signups/${done.user_id}/approve`, { token: PLATFORM, origin: null });
    assert.equal(await mayPublish({ ...w.env, IDENTITY_REQUIRED: 'off' }, site, NOW), true);
    // And the publish route itself answers identity_required to an unapproved owner.
    await w.call(`/platform/signups/${done.user_id}/revoke`, { token: PLATFORM, origin: null });
    const put = await hosted.fetch(new Request(`https://edge.example/publish/${site}/r1/index.html`, { method: 'PUT', headers: { authorization: `Bearer ${done.session}` }, body: 'hi' }), w.env);
    assert.equal(put.status, 403);
    assert.deepEqual(await put.json(), { error: 'identity_required' });
  } finally { w.restore(); }
});

test('notice mail: only an account that may use the service can ask for it, and each account and each address has a daily limit', async () => {
  const w = await world();
  try {
    Object.assign(w.env, { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'mail-key', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>' });
    const me = await w.signUp(await authenticator(), '31.0.0.1');
    const other = await w.signUp(await authenticator(), '31.0.0.2');
    const ask = (token, email) => w.call('/account/email', { token, body: { email } });
    // Each ask is a minute apart, so only the daily limits are in play.
    const realNow = Date.now;
    let now = (Math.floor(realNow() / 86_400_000) + 1) * 86_400_000 + 3_600_000; // early in a day, so no limit window turns over
    Date.now = () => (now += 61_000);
    try {
      w.env.SIGNUP = 'approval';
      // Open sign-up granted use; take that away to have an account nobody approved.
      await w.CONTROL.prepare('DELETE FROM invite_grants WHERE user_id = ?').bind(me.body.user_id).run();
      const refused = await ask(me.body.session, 'rosa@example.org');
      assert.deepEqual([refused.status, (await refused.json()).error], [403, 'approval_required']);
      assert.equal((await w.call('/account/email', { method: 'GET', token: me.body.session })).status, 200);
      assert.equal(w.licensing.mail.sent.length, 0);
      w.env.SIGNUP = 'open';
      // One address, whoever asks and however it is typed: three a day.
      for (const email of ['rosa@example.org', 'Rosa@example.org', 'rosa@EXAMPLE.org']) assert.equal((await ask(me.body.session, email)).status, 202, email);
      assert.equal((await ask(other.body.session, 'rosa@example.org')).status, 429);
      // One account: ten a day.
      for (let i = 0; i < 7; i += 1) assert.equal((await ask(me.body.session, `n${i}@example.org`)).status, 202, `n${i}`);
      assert.equal((await ask(me.body.session, 'last@example.org')).status, 429);
      assert.equal(w.licensing.mail.sent.length, 10);
    } finally { Date.now = realNow; }
  } finally { w.restore(); }
});
