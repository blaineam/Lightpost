// Lightpost Hosted accounts: passkeys only (WebAuthn), and the server copy of each site's project.
//
// No passwords and no emails. An account is one or more passkeys plus a recovery code shown once. Only
// ES256 (ECDSA P-256) passkeys are accepted and attestation is not requested, so what is stored for a
// passkey is its id, its public key and its counter. Sessions are random tokens kept as hashes. Challenges
// are single use and expire in five minutes. Sign-in and recovery are rate limited per caller, under a
// salted hash that is dropped a minute later.
//
// Bindings (besides CONTROL and the storage in serve.js): RP_ID (the domain passkeys belong to: wemiller.com, the
// editor's own site) and ACCOUNT_ORIGINS (comma-separated origins allowed to sign in and to call this API).

import { PLANS, MAX_SITES, READ_ONLY_MS, checkout, configured, entitlement, planTrial, portal, startIdentity, syncSites } from './licensing.js';
import { domainNote } from '../engine/domain-note.js';
import { supportNote } from '../engine/support-note.js';
import { TERMS_VERSION } from '../engine/terms.js';
import { verificationNote } from '../engine/verification-note.js';
import { domainRoutes } from './domains.js';
import { counterNotice, notices } from './moderation.js';
import { emailRoutes } from './notify.js';
import { limitsFor, monthOf, storageUsed } from './quota.js';
import { deleteFile, readFile, writeFile } from './serve.js';
import { base64url, sha256 } from './worker.js';
import { accessOf, askToConfirm, confirming, requestStatements, screenRequest } from './approvals.js';
import { findInvite, inviteOnly, mayUse, returnInvite, signupMode, takeInvite } from './invites.js';

export const MAX_PROJECT_BYTES = 20 * 1024 * 1024;
const CHALLENGE_MS = 5 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const SITE = /^[a-z0-9][a-z0-9-]{2,39}$/;

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const random = (bytes) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const bytesOf = (text) => { try { return fromB64(text); } catch { return null; } };
const digest = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const readJson = async (request) => { try { const v = await request.json(); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

// ---- CBOR (just enough for attestation objects and COSE keys) ----
export function cbor(bytes, at = 0) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = at;
  const item = () => {
    if (i >= bytes.length) throw new Error('cbor');
    const major = bytes[i] >> 5;
    const info = bytes[i] & 31;
    i += 1;
    let n = info;
    if (info === 24) { n = bytes[i]; i += 1; } else if (info === 25) { n = view.getUint16(i); i += 2; } else if (info === 26) { n = view.getUint32(i); i += 4; } else if (info > 26) throw new Error('cbor');
    if (major === 0) return n;
    if (major === 1) return -1 - n;
    if (major === 2 || major === 3) {
      if (i + n > bytes.length) throw new Error('cbor');
      const slice = bytes.slice(i, i + n);
      i += n;
      return major === 2 ? slice : new TextDecoder().decode(slice);
    }
    if (major === 4) return Array.from({ length: n }, item);
    if (major === 5) { const map = new Map(); for (let k = 0; k < n; k += 1) { const key = item(); map.set(key, item()); } return map; }
    if (major === 7 && info >= 20 && info <= 22) return info === 20 ? false : info === 21 ? true : null;
    throw new Error('cbor');
  };
  const value = item();
  return { value, end: i };
}

// ---- WebAuthn ----
/** A signature from an authenticator is DER (a pair of integers); WebCrypto wants r then s, 32 bytes each. */
function derToRaw(der) {
  if (der[0] !== 0x30) throw new Error('der');
  let i = 2 + (der[1] & 0x80 ? der[1] & 0x7f : 0);
  const out = new Uint8Array(64);
  for (const offset of [0, 32]) {
    if (der[i] !== 0x02) throw new Error('der');
    let length = der[i + 1];
    let start = i + 2;
    i = start + length;
    while (length > 32 && der[start] === 0) { start += 1; length -= 1; }
    if (length > 32) throw new Error('der');
    out.set(der.slice(start, start + length), offset + 32 - length);
  }
  return out;
}

function clientData(text, kind, challenge, origins) {
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytesOf(text))); } catch { return null; }
  const good = data && data.type === kind && data.challenge === challenge && origins.includes(data.origin) && data.crossOrigin !== true;
  return good ? data : null;
}

const flagsOk = (flags) => (flags & 1) && (flags & 4); // user present and verified

/** The new passkey's id and public key from a registration, or null if anything is off. */
export async function checkRegistration(credential, challenge, env) {
  try {
    const origins = String(env.ACCOUNT_ORIGINS).split(',');
    const response = credential.response;
    if (!clientData(response.clientDataJSON, 'webauthn.create', challenge, origins)) return null;
    const attestation = cbor(bytesOf(response.attestationObject)).value;
    const auth = attestation.get('authData');
    if (!(auth instanceof Uint8Array) || auth.length < 55) return null;
    if (!same(auth.slice(0, 32), await digest(new TextEncoder().encode(env.RP_ID)))) return null;
    if (!flagsOk(auth[32]) || !(auth[32] & 64)) return null;
    const idLength = (auth[53] << 8) | auth[54];
    const id = auth.slice(55, 55 + idLength);
    if (id.length !== idLength || idLength < 16 || base64url(id) !== credential.id) return null;
    const key = cbor(auth, 55 + idLength).value;
    if (key.get(1) !== 2 || key.get(3) !== -7 || key.get(-1) !== 1) return null;
    const [x, y] = [key.get(-2), key.get(-3)];
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) return null;
    const imported = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: base64url(x), y: base64url(y) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).catch(() => null);
    return imported ? { id: credential.id, x: base64url(x), y: base64url(y) } : null;
  } catch { return null; }
}

/** The new counter if the sign-in proves possession of the stored passkey, else null. */
export async function checkAssertion(credential, challenge, stored, env) {
  try {
    const origins = String(env.ACCOUNT_ORIGINS).split(',');
    const response = credential.response;
    if (!clientData(response.clientDataJSON, 'webauthn.get', challenge, origins)) return null;
    const auth = bytesOf(response.authenticatorData);
    if (!auth || auth.length < 37 || !same(auth.slice(0, 32), await digest(new TextEncoder().encode(env.RP_ID))) || !flagsOk(auth[32])) return null;
    const counter = new DataView(auth.buffer, auth.byteOffset).getUint32(33);
    // A counter that does not go up means a copied passkey (0 means the authenticator keeps no counter).
    if ((counter !== 0 || stored.counter !== 0) && counter <= stored.counter) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: stored.x, y: stored.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const hash = await digest(bytesOf(response.clientDataJSON));
    const signed = new Uint8Array(auth.length + 32);
    signed.set(auth);
    signed.set(hash, auth.length);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(bytesOf(response.signature)), signed);
    return ok ? counter : null;
  } catch { return null; }
}

// ---- Accounts ----
export async function limited(env, request, name, limit, now, who, minutes = 1) {
  const bucket = Math.floor(now / (minutes * 60000));
  const caller = who ?? request.headers.get('cf-connecting-ip') ?? 'unknown';
  const key = await sha256(`${name}|${caller}|${env.PLATFORM_KEY_HASH}|${minutes}|${bucket}`);
  // The stored window is the last minute of the bucket, so a row is cleared as soon as its bucket is over (hours and days too).
  const lastMinute = (bucket + 1) * minutes - 1;
  await env.CONTROL.prepare('DELETE FROM rate WHERE window < ?').bind(Math.floor(now / 60000)).run();
  const row = await env.CONTROL.prepare('INSERT INTO rate (key, window, n) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET n = n + 1 RETURNING n').bind(key, lastMinute).first();
  return row.n > limit;
}

async function startSession(env, userId, now) {
  const token = `ls_${random(32)}`;
  await env.CONTROL.prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)').bind(await sha256(token), userId, now + SESSION_MS).run();
  return token;
}

const recoveryCode = () => random(15).replace(/[-_]/g, 'x').match(/.{1,5}/g).join('-');

const sessionToken = (request) => /^Bearer (ls_[A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1];

export async function currentUser(request, env, now) {
  const given = sessionToken(request);
  if (!given) return null;
  const row = await env.CONTROL.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires > ?').bind(await sha256(given), now).first();
  return row?.user_id ?? null;
}

async function issueChallenge(env, kind, userId, extra, now) {
  const challenge = random(32);
  await env.CONTROL.prepare('DELETE FROM challenges WHERE expires < ?').bind(now).run();
  await env.CONTROL.prepare('INSERT INTO challenges (challenge, kind, user_id, extra, expires) VALUES (?, ?, ?, ?, ?)').bind(challenge, kind, userId, extra, now + CHALLENGE_MS).run();
  return challenge;
}

/** Use up a challenge: it works once, for the kind it was issued for, before it expires. */
const takeChallenge = (env, challenge, kind, now) => env.CONTROL.prepare('DELETE FROM challenges WHERE challenge = ? AND kind = ? AND expires > ? RETURNING user_id, extra').bind(String(challenge), kind, now).first();

/** Why an account cannot pay or make a site yet. */
async function refused(env, user) {
  const access = await accessOf(env, user);
  return json(403, { error: signupMode(env) === 'approval' ? 'approval_required' : 'invite_required', access });
}

async function register(request, env, url, now, options = {}) {
  const user = await currentUser(request, env, now);
  if (url.pathname.endsWith('/options')) {
    const body = await readJson(request);
    const userId = user ?? random(16);
    // While sign-up is by invitation, a new account needs a code that is still good (it is used up when the passkey is made).
    let extra = user ? 'add' : 'new';
    if (!user && inviteOnly(env)) {
      if (await limited(env, request, 'invite', 20, now, undefined, 60)) return json(429, { error: 'slow_down' });
      if (!body.invite) return json(403, { error: 'invite_required' });
      const inviteId = await findInvite(env, body.invite);
      if (!inviteId) return json(403, { error: 'invite_invalid' });
      extra = `new:${inviteId}`;
    }
    if (!user && signupMode(env) === 'approval') {
      const screened = await screenRequest(request, env, body, now);
      if (screened.error) return screened.error;
      extra = `new|${screened.email}|${screened.lang}`;
    }
    const challenge = await issueChallenge(env, 'register', userId, extra, now);
    const taken = user ? (await env.CONTROL.prepare('SELECT cred_id FROM credentials WHERE user_id = ?').bind(user).all()).results : [];
    return json(200, { publicKey: {
      rp: { id: env.RP_ID, name: 'Lightpost' },
      user: { id: userId, name: String(body.name ?? '').trim().slice(0, 60) || 'Lightpost account', displayName: 'Lightpost account' },
      challenge,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      attestation: 'none',
      excludeCredentials: taken.map((c) => ({ type: 'public-key', id: c.cred_id })),
      timeout: CHALLENGE_MS,
    } });
  }
  const body = await readJson(request);
  const parsed = bytesOf(body.credential?.response?.clientDataJSON ?? '');
  let challenge = '';
  try { challenge = JSON.parse(new TextDecoder().decode(parsed)).challenge; } catch { /* not a registration */ }
  const used = await takeChallenge(env, challenge, 'register', now);
  if (!used) return json(400, { error: 'invalid' });
  // Adding a passkey needs the signed-in account the challenge was made for.
  if (used.extra === 'add' && used.user_id !== user) return json(400, { error: 'invalid' });
  const found = await checkRegistration(body.credential, challenge, env);
  if (!found) return json(400, { error: 'invalid' });
  const isNew = used.extra.startsWith('new');
  const inviteId = used.extra.startsWith('new:') ? used.extra.slice(4) : '';
  const [, requestEmail, requestLang] = used.extra.startsWith('new|') ? used.extra.split('|') : [];
  // Use the invite up now, once; if the account cannot be made after all it is given back below.
  if (isNew && inviteOnly(env) && !(inviteId && await takeInvite(env, inviteId, used.user_id, now))) return json(403, { error: 'invite_invalid' });
  let code = null;
  const batch = [];
  if (isNew) {
    code = recoveryCode();
    batch.push(env.CONTROL.prepare('INSERT INTO users (user_id, recovery_hash, created) VALUES (?, ?, ?)').bind(used.user_id, await sha256(code), now));
  }
  // Open sign-up and invitations grant use at once; approval waits for the owner.
  if (isNew && !requestEmail) batch.push(env.CONTROL.prepare('INSERT OR IGNORE INTO invite_grants (user_id, invite_id, created) VALUES (?, ?, ?)').bind(used.user_id, inviteId || null, now));
  let asked = null;
  if (isNew && requestEmail) {
    asked = await requestStatements(env, used.user_id, { email: requestEmail, lang: requestLang }, now);
    batch.push(asked.statement);
  }
  batch.push(env.CONTROL.prepare('INSERT INTO credentials (cred_id, user_id, x, y, counter, created) VALUES (?, ?, ?, ?, 0, ?)').bind(found.id, used.user_id, found.x, found.y, now));
  try { await env.CONTROL.batch(batch); } catch {
    if (inviteId) await returnInvite(env, inviteId, used.user_id);
    return json(409, { error: 'passkey_exists' });
  }
  if (asked) await askToConfirm(env, { email: requestEmail, lang: requestLang, confirm: asked.confirm }, options.fetch);
  return json(201, { user_id: used.user_id, ...(asked && { access: 'pending' }), ...(code && { recovery_code: code, session: await startSession(env, used.user_id, now) }) });
}

async function login(request, env, url, now) {
  if (url.pathname.endsWith('/options')) {
    const challenge = await issueChallenge(env, 'login', '', '', now);
    return json(200, { publicKey: { challenge, rpId: env.RP_ID, userVerification: 'required', allowCredentials: [], timeout: CHALLENGE_MS } });
  }
  const body = await readJson(request);
  const credential = body.credential ?? {};
  let challenge = '';
  try { challenge = JSON.parse(new TextDecoder().decode(bytesOf(credential.response?.clientDataJSON ?? ''))).challenge; } catch { /* not a sign-in */ }
  if (!(await takeChallenge(env, challenge, 'login', now))) return json(400, { error: 'invalid' });
  const stored = await env.CONTROL.prepare('SELECT cred_id, user_id, x, y, counter FROM credentials WHERE cred_id = ?').bind(String(credential.id ?? '')).first();
  const handle = credential.response?.userHandle;
  if (!stored || (handle && handle !== stored.user_id)) return json(401, { error: 'invalid' });
  const counter = await checkAssertion(credential, challenge, stored, env);
  if (counter === null) return json(401, { error: 'invalid' });
  await env.CONTROL.prepare('UPDATE credentials SET counter = ? WHERE cred_id = ?').bind(counter, stored.cred_id).run();
  return json(200, { user_id: stored.user_id, session: await startSession(env, stored.user_id, now) });
}

async function recover(request, env, now) {
  const code = String((await readJson(request)).recovery_code ?? '').trim();
  const row = code ? await env.CONTROL.prepare('SELECT user_id FROM users WHERE recovery_hash = ?').bind(await sha256(code)).first() : null;
  if (!row) return json(401, { error: 'invalid' });
  // A recovery code works once; the next one is shown here. Everyone signed in before is signed out.
  const next = recoveryCode();
  await env.CONTROL.batch([
    env.CONTROL.prepare('UPDATE users SET recovery_hash = ? WHERE user_id = ?').bind(await sha256(next), row.user_id),
    env.CONTROL.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id),
  ]);
  return json(200, { user_id: row.user_id, recovery_code: next, session: await startSession(env, row.user_id, now) });
}

/** Remove one of the account's passkeys and sign out everywhere else. The last one stays: add another first. */
async function removePasskey(request, env, user, id) {
  const gone = await env.CONTROL.prepare('DELETE FROM credentials WHERE cred_id = ? AND user_id = ? AND (SELECT COUNT(*) FROM credentials WHERE user_id = ?) > 1').bind(id, user, user).run();
  if (gone.meta.changes !== 1) {
    const mine = await env.CONTROL.prepare('SELECT 1 AS x FROM credentials WHERE cred_id = ? AND user_id = ?').bind(id, user).first();
    return mine ? json(409, { error: 'last_passkey' }) : json(404, { error: 'not_found' });
  }
  // A session does not say which passkey opened it, so all but the one asking end.
  await env.CONTROL.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user, await sha256(sessionToken(request))).run();
  return json(200, { removed: true });
}

// ---- Project storage ----
async function project(request, env, user, id, now, options) {
  if (!SITE.test(id) || !(await env.CONTROL.prepare('SELECT 1 AS x FROM site_owners WHERE site_id = ? AND user_id = ?').bind(id, user).first())) return json(404, { error: 'not_found' });
  const site = await env.CONTROL.prepare('SELECT status, settings FROM sites WHERE site_id = ?').bind(id).first();
  if (!site || site.status === 'closed') return json(404, { error: 'not_found' });
  const row = await env.CONTROL.prepare('SELECT rev, blob_key FROM projects WHERE site_id = ?').bind(id).first();
  if (request.method === 'GET') {
    if (!row) return json(404, { error: 'no_project' });
    const found = await readFile(env, row.blob_key, { now, ...options });
    return found.ok ? new Response(found.body, { status: 200, headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', etag: `"${row.rev}"` } }) : json(502, { error: 'storage' });
  }
  if (site.status !== 'active') return json(403, { error: site.status === 'lapsed' ? 'billing_lapsed' : 'suspended' });
  const expected = /^"?(\d{1,9})"?$/.exec(request.headers.get('if-match') ?? '')?.[1];
  if (expected === undefined) return json(428, { error: 'if_match_required' });
  const have = row?.rev ?? 0;
  if (Number(expected) !== have) return json(409, { error: 'stale', rev: have });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_PROJECT_BYTES) return json(413, { error: 'too_large' });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_PROJECT_BYTES) return json(413, { error: 'too_large' });
  // Saves are paced per account, and the project counts toward the site's storage.
  if (await limited(env, request, 'project', Number(env.PROJECT_RATE_PER_MINUTE) || 60, now, user)) return json(429, { error: 'slow_down' });
  const used = await storageUsed(env.CONTROL, id);
  const limits = limitsFor(env, site.settings);
  const before = (await env.CONTROL.prepare('SELECT size FROM projects WHERE site_id = ?').bind(id).first())?.size ?? 0;
  if (used.bytes - before + bytes.length > limits.storage) return json(413, { error: 'storage_quota', used: used.bytes, limit: limits.storage });
  // Each save is a new file; the revision decides which one is current, so a lost race leaves nothing wrong behind.
  const blob = `sites/${id}/project-${random(12)}`;
  if (!(await writeFile(env, blob, bytes, { now, ...options })).ok) return json(502, { error: 'storage' });
  const result = row
    ? await env.CONTROL.prepare('UPDATE projects SET rev = rev + 1, blob_key = ?, size = ?, updated = ? WHERE site_id = ? AND rev = ?').bind(blob, bytes.length, now, id, have).run()
    : await env.CONTROL.prepare('INSERT INTO projects (site_id, rev, blob_key, size, updated) VALUES (?, 1, ?, ?, ?) ON CONFLICT(site_id) DO NOTHING').bind(id, blob, bytes.length, now).run();
  if (result.meta.changes !== 1) {
    await deleteFile(env, blob, { now, ...options });
    const current = await env.CONTROL.prepare('SELECT rev FROM projects WHERE site_id = ?').bind(id).first();
    return json(409, { error: 'stale', rev: current.rev });
  }
  if (row) await deleteFile(env, row.blob_key, { now, ...options });
  return json(200, { rev: have + 1 });
}

// ---- Billing (through the Licensing service) and site creation ----
const siteId = () => `s-${random(8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;

/** Is this address a page on one of the editor's own origins? */
function ownPage(env, address) {
  try { return String(env.ACCOUNT_ORIGINS).split(',').includes(new URL(address).origin); } catch { return false; }
}

async function billingRoutes(request, env, path, user, now, options, origin) {
  if (!configured(env)) return json(503, { error: 'billing_off' });
  const post = request.method === 'POST';
  try {
    if (request.method === 'GET' && path === '/account/billing') {
      const ent = await entitlement(env, user, now, options.fetch);
      await syncSites(env, user, ent, now);
      const owned = (await env.CONTROL.prepare('SELECT count(*) AS n FROM site_owners WHERE user_id = ?').bind(user).first()).n;
      const access = await accessOf(env, user);
      const allowed = access === 'approved';
      const confirm = access === 'pending' ? await confirming(env, user) : null;
      return json(200, { ...ent, access, ...(confirm && { confirm_email: confirm }), can_create_site: allowed && ent.active && owned < MAX_SITES, can_publish: allowed && ent.active && ent.identity.status === 'verified' });
    }
    if (request.method === 'GET' && path === '/account/billing/terms') {
      // The fee and the days are read from the Licensing service's catalog, the same numbers it charges.
      const params = new URL(request.url).searchParams;
      const plan = params.get('plan') ?? 'monthly';
      if (!Object.hasOwn(PLANS, plan)) return json(400, { error: 'invalid_plan' });
      const trial = await planTrial(env, plan, options.fetch);
      const lang = params.get('lang');
      return json(200, { fee: trial, ...(trial && { note: verificationNote(lang, trial) }), domain: domainNote(lang), support: supportNote(lang), terms_url: `${new URL(request.url).origin}/terms?lang=${encodeURIComponent(lang ?? '')}`, terms_version: TERMS_VERSION });
    }
    if (post && /^\/account\/billing\/(checkout|portal|identity)$/.test(path)) {
      if (await limited(env, request, 'billing', 30, now)) return json(429, { error: 'slow_down' });
      const body = await readJson(request);
      // Pages Stripe sends people back to must be this editor's own origins.
      const back = String(body.return_url ?? origin ?? '');
      if (!ownPage(env, back)) return json(400, { error: 'invalid_return_url' });
      if (path.endsWith('/portal')) return json(200, await portal(env, user, back, now, options.fetch));
      // Verification belongs to publishing: it starts once the account is approved, not while applying.
      if (path.endsWith('/identity')) return (await mayUse(env, user)) ? json(200, await startIdentity(env, user, back, now, options.fetch)) : refused(env, user);
      if (!Object.hasOwn(PLANS, body.plan)) return json(400, { error: 'invalid_plan' });
      if (!(await mayUse(env, user))) return refused(env, user);
      // One verification fee per account: someone already subscribed or in their verification window is not sent to pay again.
      if ((await entitlement(env, user, now, options.fetch)).active) return json(409, { error: 'already_subscribed' });
      const cancel = body.cancel_url ? String(body.cancel_url) : back;
      if (!ownPage(env, cancel)) return json(400, { error: 'invalid_return_url' });
      // A plan with a verification fee is shown to the customer in plain words on Lightpost's own page before
      // they are sent to pay (Stripe's page cannot carry it under Managed Payments): checkout waits until the
      // page says it showed the note, and the note is handed back so it can.
      const trial = await planTrial(env, body.plan, options.fetch);
      const disclosure = trial ? verificationNote(body.lang, trial) : undefined;
      // Paying means agreeing to the terms, so checkout also waits for that, with or without a fee.
      if (body.accepted !== true) return json(400, { error: 'terms_required', fee: trial, ...(trial && { note: disclosure }), domain: domainNote(body.lang), support: supportNote(body.lang), terms_url: `${new URL(request.url).origin}/terms?lang=${encodeURIComponent(body.lang ?? '')}`, terms_version: TERMS_VERSION });
      await env.CONTROL.prepare('INSERT OR IGNORE INTO terms_accepted (user_id, version, accepted_at) VALUES (?, ?, ?)').bind(user, TERMS_VERSION, now).run();
      return json(200, await checkout(env, user, body.plan, { success: back, cancel }, now, options.fetch, disclosure));
    }
    if (post && path === '/account/sites') {
      if (await limited(env, request, 'billing', 30, now)) return json(429, { error: 'slow_down' });
      if (!(await mayUse(env, user))) return refused(env, user);
      // A site exists only for an account that has paid; the answer is asked fresh, never trusted from earlier.
      const ent = await entitlement(env, user, now, options.fetch);
      if (!ent.active) return json(402, { error: 'payment_required' });
      if ((await env.CONTROL.prepare('SELECT count(*) AS n FROM site_owners WHERE user_id = ?').bind(user).first()).n >= MAX_SITES) return json(409, { error: 'site_limit' });
      const id = siteId();
      const name = String((await readJson(request)).name ?? '').trim().slice(0, 80);
      // Nobody is given this admin key: the owner works through their signed-in account.
      const unused = await sha256(random(32));
      await env.CONTROL.batch([
        env.CONTROL.prepare("INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, 'active', ?, ?, '{}', ?)").bind(id, name, random(24), unused, now),
        env.CONTROL.prepare('INSERT INTO site_owners (site_id, user_id) VALUES (?, ?)').bind(id, user),
      ]);
      return json(201, { site_id: id });
    }
  } catch (error) {
    // The service being away is not the customer's fault, and is never read as "not paid".
    return error.status === 409 ? json(409, { error: error.code || 'conflict' }) : json(502, { error: 'billing_unavailable' });
  }
  return json(404, { error: 'not_found' });
}

/** What a site has used against its limits, so nobody is surprised by them. */
async function usageOf(env, user, id, now) {
  if (!SITE.test(id) || !(await env.CONTROL.prepare('SELECT 1 AS x FROM site_owners WHERE site_id = ? AND user_id = ?').bind(id, user).first())) return json(404, { error: 'not_found' });
  const site = await env.CONTROL.prepare('SELECT settings FROM sites WHERE site_id = ?').bind(id).first();
  const limits = limitsFor(env, site.settings);
  const used = await storageUsed(env.CONTROL, id);
  const month = monthOf(now);
  const traffic = (await env.CONTROL.prepare('SELECT bytes FROM traffic WHERE site_id = ? AND month = ?').bind(id, month).first())?.bytes ?? 0;
  return json(200, { month, storage: { used: used.bytes, limit: limits.storage, files: used.files, max_files: limits.files }, traffic: { used: traffic, limit: limits.traffic } });
}

/** Everything under /account/. Returns null for other paths. */
export async function account(request, env, url, { now = Date.now(), fetch } = {}) {
  if (!url.pathname.startsWith('/account/')) return null;
  const origins = String(env.ACCOUNT_ORIGINS ?? '').split(',').filter(Boolean);
  const origin = request.headers.get('origin') ?? '';
  const allowed = origins.includes(origin);
  const cors = allowed ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, if-match', 'access-control-expose-headers': 'etag', vary: 'origin' } : {};
  const finish = (res) => { for (const [k, v] of Object.entries(cors)) res.headers.set(k, v); return res; };
  if (!env.RP_ID || !origins.length) return json(503, { error: 'not_configured' });
  if (request.method === 'OPTIONS') return finish(new Response(null, { status: allowed ? 204 : 403 }));
  // Accounts are for the editor's own origins; a page elsewhere cannot start a sign-in.
  if (origin && !allowed) return json(403, { error: 'forbidden' });
  const options = fetch ? { fetch } : {};
  const path = url.pathname;
  const post = request.method === 'POST';
  if (post && /^\/account\/(register|login)\/(options|verify)$/.test(path)) {
    if (await limited(env, request, 'auth', 20, now)) return finish(json(429, { error: 'slow_down' }));
    return finish(await (path.startsWith('/account/register') ? register(request, env, url, now, options) : login(request, env, url, now)));
  }
  if (post && path === '/account/recover') {
    if (await limited(env, request, 'recover', 5, now)) return finish(json(429, { error: 'slow_down' }));
    return finish(await recover(request, env, now));
  }
  const user = await currentUser(request, env, now);
  if (!user) return finish(json(401, { error: 'unauthorized' }));
  if (post && path === '/account/logout') {
    await env.CONTROL.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(sessionToken(request))).run();
    return finish(json(200, { ok: true }));
  }
  if (post && path === '/account/logout/everywhere') {
    await env.CONTROL.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user).run();
    return finish(json(200, { ok: true }));
  }
  const passkey = /^\/account\/passkeys\/([A-Za-z0-9_-]+)$/.exec(path);
  if (passkey && request.method === 'DELETE') return finish(await removePasskey(request, env, user, passkey[1]));
  if (request.method === 'GET' && path === '/account/me') {
    const passkeys = (await env.CONTROL.prepare('SELECT cred_id, created FROM credentials WHERE user_id = ? ORDER BY created').bind(user).all()).results;
    const sites = (await env.CONTROL.prepare('SELECT o.site_id, s.status, s.lapsed_at FROM site_owners o JOIN sites s ON s.site_id = o.site_id WHERE o.user_id = ? ORDER BY o.site_id').bind(user).all()).results
      // A site whose plan has ended says until when it stays online.
      .map(({ lapsed_at: since, ...site }) => ({ ...site, ...(site.status === 'lapsed' && since !== null && { read_only_until: since + READ_ONLY_MS }) }));
    return finish(json(200, { user_id: user, passkeys, sites }));
  }
  if (path.startsWith('/account/billing') || (post && path === '/account/sites')) return finish(await billingRoutes(request, env, path, user, now, options, origin));
  // Only an account that may use the service can have mail sent to an address; reading and removing stay open to all.
  if (post && path === '/account/email' && !(await mayUse(env, user))) return finish(await refused(env, user));
  if (path === '/account/email') return finish(await emailRoutes(request, env, user, now, options.fetch ?? globalThis.fetch));
  const usage = /^\/account\/sites\/([^/]+)\/usage$/.exec(path);
  if (usage && request.method === 'GET') return finish(await usageOf(env, user, usage[1], now));
  const domains = /^\/account\/sites\/([^/]+)\/domains(?:\/([^/]+)(?:\/(verify))?)?$/.exec(path);
  if (domains) {
    const [, id, host, action] = domains;
    const site = SITE.test(id) && (await env.CONTROL.prepare('SELECT s.status FROM site_owners o JOIN sites s ON s.site_id = o.site_id WHERE o.site_id = ? AND o.user_id = ?').bind(id, user).first());
    if (!site || site.status === 'closed') return finish(json(404, { error: 'not_found' }));
    if (request.method !== 'GET' && (await limited(env, request, 'domains', Number(env.DOMAIN_RATE_PER_MINUTE) || 30, now, user))) return finish(json(429, { error: 'slow_down' }));
    return finish(await domainRoutes(request, env, id, site, [host, action].filter(Boolean), now, options.fetch ?? globalThis.fetch));
  }
  const notice = /^\/account\/sites\/([^/]+)\/notices(?:\/([^/]+)\/counter)?$/.exec(path);
  if (notice) {
    const [, id, takedown] = notice;
    const mine = SITE.test(id) && (await env.CONTROL.prepare('SELECT 1 AS x FROM site_owners WHERE site_id = ? AND user_id = ?').bind(id, user).first());
    if (!mine) return finish(json(404, { error: 'not_found' }));
    if (!takedown && request.method === 'GET') return finish(await notices(env, id));
    if (takedown && post) return finish((await limited(env, request, 'counter', 5, now, user)) ? json(429, { error: 'slow_down' }) : await counterNotice(request, env, id, takedown, now));
    return finish(json(404, { error: 'not_found' }));
  }
  const match = /^\/account\/sites\/([^/]+)\/project$/.exec(path);
  if (match && (request.method === 'GET' || request.method === 'PUT')) return finish(await project(request, env, user, match[1], now, options));
  return finish(json(404, { error: 'not_found' }));
}
