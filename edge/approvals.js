// Approval-only sign-up. Anyone may ask for an account with an email address; the account exists at once, but nothing is usable
// (no checkout, no site) until the owner approves it. The person confirms the address first, with a link sent to it
// (/confirm/<token>); only then is it a request. The owner is told by email with a private link to approve or reject
// (/approve/<token>), or uses the platform key at /platform/signups. Approving emails the person; rejecting is silent and blocks
// that address from asking again. Identity verification is unchanged and still comes before a site can go live.

import { approvalMail } from '../engine/approval-mail.js';
import { mailReady, masked, sendMail } from './notify.js';
import { signupMode } from './invites.js';
import { limited } from './accounts.js';
import { randomLetters, sha256 } from './worker.js';

const EMAIL = /^[^\s@<>(),;:"\\|]{1,64}@[^\s@<>(),;:"\\|]{1,190}\.[^\s@<>(),;:"\\.|]{2,63}$/;
const TOKEN = /^[A-Za-z0-9]{40}$/;
const MAX_PENDING = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a request's email address is kept: after a rejection, and when nobody has answered it. */
export const REJECTED_MS = 30 * DAY_MS;
export const UNANSWERED_MS = 90 * DAY_MS;
/** How long the link that confirms an address works. */
export const CONFIRM_MS = 7 * DAY_MS;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const emailHash = (email) => sha256(`email|${email}`);
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ownerAddress = (env) => env.OWNER_EMAIL ?? env.CONTACT_EMAIL ?? '';

/** Where an account stands: 'approved' (or sign-up is open), 'pending', 'rejected', 'revoked', or 'none' for one that never asked. */
export async function accessOf(env, userId) {
  if (signupMode(env) === 'open') return 'approved';
  if (await env.CONTROL.prepare('SELECT user_id FROM invite_grants WHERE user_id = ?').bind(userId).first()) return 'approved';
  const status = (await env.CONTROL.prepare('SELECT status FROM signup_requests WHERE user_id = ?').bind(userId).first())?.status;
  return status ?? ((await confirming(env, userId)) ? 'pending' : 'none');
}

/** The address (masked) this account still has to confirm before its request counts, or null. */
export async function confirming(env, userId) {
  const row = await env.CONTROL.prepare('SELECT email FROM signup_confirmations WHERE user_id = ?').bind(userId).first();
  return row ? masked(row.email) : null;
}

/** Before a passkey is made for a new account: is this request acceptable? Returns { email, lang } or { error: Response }. */
export async function screenRequest(request, env, body, now) {
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!email) return { error: json(400, { error: 'email_required' }) };
  if (email.length > 254 || !EMAIL.test(email)) return { error: json(400, { error: 'invalid_email' }) };
  const hash = await emailHash(email);
  // Pacing before anything is looked up or stored: per address of the caller, per email, and a ceiling on what waits.
  if (await limited(env, request, 'signup', 5, now, undefined, 60)) return { error: json(429, { error: 'slow_down' }) };
  if (await limited(env, request, 'signup-email', 3, now, hash, 1440)) return { error: json(429, { error: 'slow_down' }) };
  if ((await env.CONTROL.prepare("SELECT COUNT(*) AS n FROM signup_requests WHERE status = 'pending'").first()).n >= MAX_PENDING) return { error: json(429, { error: 'busy' }) };
  // With mail, every address gets the same answer here: whether it already asked, or is blocked, is told only to whoever
  // opens the link sent to it (confirmPage). Without mail there is no such link, so the answer has to be given now.
  if (!mailReady(env)) {
    if (await isBlocked(env, hash)) return { error: json(403, { error: 'not_available' }) };
    if (await env.CONTROL.prepare('SELECT user_id FROM signup_requests WHERE email_hash = ?').bind(hash).first()) return { error: json(409, { error: 'already_requested' }) };
  }
  return { email, lang: String(body?.lang ?? '').slice(0, 12) };
}

const isBlocked = (env, hash) => env.CONTROL.prepare('SELECT email_hash FROM signup_blocks WHERE email_hash = ?').bind(hash).first();

const newToken = () => randomLetters('ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', 40);

/** The statement that records a request the owner can decide on, and the private token the owner's link carries. */
async function requestStatement(env, userId, { email, lang }, confirmed, now) {
  const token = newToken();
  const statement = env.CONTROL.prepare(`INSERT ${confirmed ? 'OR IGNORE ' : ''}INTO signup_requests (user_id, email, email_hash, lang, status, token_hash, created, confirmed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(userId, email, await emailHash(email), lang, 'pending', await sha256(`approve|${token}`), now, confirmed ? 1 : 0);
  return { statement, token };
}

/**
 * What to store with a new account that asks for approval. The address waits for its confirmation, and until then it is no request:
 * the owner is not told, it does not count toward what waits, and it does not stop anyone else asking with that address.
 * With no mail set up there is nothing to confirm with, so the request goes straight to the list, marked as not confirmed.
 */
export async function requestStatements(env, userId, { email, lang }, now) {
  if (!mailReady(env)) return requestStatement(env, userId, { email, lang }, false, now);
  const confirm = newToken();
  const statement = env.CONTROL.prepare('INSERT INTO signup_confirmations (user_id, email, lang, token_hash, created) VALUES (?, ?, ?, ?, ?)').bind(userId, email, lang, await sha256(`confirm|${confirm}`), now);
  return { statement, confirm };
}

/** After the account is made: send the link that confirms the address. A failure never fails the sign-up. */
export async function askToConfirm(env, { email, lang, confirm }, fetch = globalThis.fetch, smtp) {
  // A blocked address gets no mail.
  if (!confirm || !env.PLATFORM_HOST || await isBlocked(env, await emailHash(email))) return;
  const mail = approvalMail('confirm', lang, { link: `https://${env.PLATFORM_HOST}/confirm/${confirm}` });
  await sendMail(env, email, mail.subject, mail.text, fetch, smtp);
}

/** Once the address is confirmed: tell the person the request arrived and tell the owner, with the link. */
async function announce(env, { email, lang, token }, fetch = globalThis.fetch, smtp) {
  const mine = approvalMail('received', lang);
  await sendMail(env, email, mine.subject, mine.text, fetch, smtp);
  const owner = ownerAddress(env);
  if (owner && env.PLATFORM_HOST) await sendMail(env, owner, 'Lightpost: a new account is waiting for approval', `${email} asked for a Lightpost Hosted account.\n\nApprove or reject it here (private link):\nhttps://${env.PLATFORM_HOST}/approve/${token}\n\nOr list them with the platform key: GET /platform/signups?status=pending`, fetch, smtp);
}

/** The owner's decision. Returns the new status, or null when that step does not apply to where the request stands. */
export async function decide(env, userId, action, now, fetch = globalThis.fetch, smtp) {
  const row = await env.CONTROL.prepare('SELECT email, email_hash, lang, status FROM signup_requests WHERE user_id = ?').bind(userId).first();
  if (!row) return null;
  const allowed = { approve: ['pending', 'rejected', 'revoked'], reject: ['pending'], revoke: ['approved'] }[action];
  if (!allowed?.includes(row.status)) return null;
  const status = { approve: 'approved', reject: 'rejected', revoke: 'revoked' }[action];
  const batch = [env.CONTROL.prepare('UPDATE signup_requests SET status = ?, decided = ? WHERE user_id = ?').bind(status, now, userId)];
  if (action === 'approve') {
    batch.push(env.CONTROL.prepare('INSERT OR IGNORE INTO invite_grants (user_id, invite_id, created) VALUES (?, NULL, ?)').bind(userId, now), env.CONTROL.prepare('DELETE FROM signup_blocks WHERE email_hash = ?').bind(row.email_hash));
  } else {
    batch.push(env.CONTROL.prepare('DELETE FROM invite_grants WHERE user_id = ?').bind(userId));
    if (action === 'reject') batch.push(env.CONTROL.prepare('INSERT OR IGNORE INTO signup_blocks (email_hash, created) VALUES (?, ?)').bind(row.email_hash, now));
  }
  await env.CONTROL.batch(batch);
  if (action === 'approve' && row.email) {
    const mail = approvalMail('approved', row.lang, { editorUrl: env.EDITOR_URL ?? 'https://wemiller.com/tools/lightpost/studio/' });
    await sendMail(env, row.email, mail.subject, mail.text, fetch, smtp);
  }
  return status;
}

/**
 * The daily tidy-up. A rejected request loses its address after REJECTED_MS (the decision stays, the address stays blocked by its
 * hash, and approving later still works); an unanswered one is removed after UNANSWERED_MS and an address never confirmed after
 * CONFIRM_MS, and that person may ask again.
 */
export async function expireRequests(env, now) {
  await env.CONTROL.prepare("UPDATE signup_requests SET email = '' WHERE status = 'rejected' AND email != '' AND decided <= ?").bind(now - REJECTED_MS).run();
  await env.CONTROL.prepare("DELETE FROM signup_requests WHERE status = 'pending' AND created <= ?").bind(now - UNANSWERED_MS).run();
  await env.CONTROL.prepare('DELETE FROM signup_confirmations WHERE created <= ?').bind(now - CONFIRM_MS).run();
}

/** The owner's calls with the platform key (already checked): list, approve, reject, revoke. Null for other paths. */
export async function signupRoutes(request, env, url, now, fetch, smtp) {
  if (url.pathname === '/platform/signups' && request.method === 'GET') {
    const status = url.searchParams.get('status') ?? 'pending';
    const rows = (await env.CONTROL.prepare(`SELECT user_id, email, confirmed, status, created, decided FROM signup_requests ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY created DESC LIMIT 500`).bind(...(status === 'all' ? [] : [status])).all()).results;
    return json(200, { signups: rows.map((r) => ({ ...r, confirmed: r.confirmed === 1 })) });
  }
  const one = /^\/platform\/signups\/([A-Za-z0-9_-]{1,64})\/(approve|reject|revoke)$/.exec(url.pathname);
  if (one && request.method === 'POST') {
    const status = await decide(env, one[1], one[2], now, fetch, smtp);
    return status ? json(200, { user_id: one[1], status }) : json(409, { error: 'not_applicable' });
  }
  if (url.pathname.startsWith('/platform/signups')) return json(one ? 405 : 404, { error: one ? 'method_not_allowed' : 'not_found' });
  return null;
}

const PAGE_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const page = (body, status = 200, title = 'Lightpost approvals') => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title><style>body{font:16px system-ui;max-width:32rem;margin:2rem auto;padding:0 1rem}button{font:inherit;padding:.6rem 1.2rem;margin-right:.5rem}</style>${body}`, { status, headers: PAGE_HEADERS });

/** The owner's private link from the email: /approve/<token>. GET shows the request, POST decides (a mail scanner opening the link changes nothing). */
export async function approvePage(request, env, url, now, fetch, smtp) {
  const token = /^\/approve\/([^/]+)$/.exec(url.pathname)?.[1];
  const found = token && TOKEN.test(token) ? await env.CONTROL.prepare('SELECT user_id, email, confirmed, status FROM signup_requests WHERE token_hash = ?').bind(await sha256(`approve|${token}`)).first() : null;
  if (!found) return page('<h1>Not found</h1><p>This link is not valid.</p>', 404);
  const row = { ...found, email: found.email || 'Someone (address no longer kept)' };
  if (request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    const action = String(form?.get('action') ?? '');
    if (!['approve', 'reject'].includes(action)) return page('<h1>Nothing done</h1>', 400);
    const status = await decide(env, row.user_id, action, now, fetch, smtp);
    return page(status ? `<h1>${escape(row.email)}: ${status}</h1>` : `<h1>Nothing changed</h1><p>This request is already ${escape(row.status)}.</p>`);
  }
  if (request.method !== 'GET') return page('<h1>Not allowed</h1>', 405);
  const buttons = row.status === 'pending' ? '<form method="post"><button name="action" value="approve">Approve</button><button name="action" value="reject">Reject</button></form>' : '';
  return page(`<h1>Account request</h1><p>${escape(row.email)} asked for a Lightpost Hosted account.</p><p>Status: ${escape(row.status)}. Address confirmed: ${row.confirmed ? 'yes' : 'no'}.</p>${buttons}`);
}

/** The person's link from the email: /confirm/<token>. GET shows what is being confirmed, POST confirms (opening the link changes nothing). */
export async function confirmPage(request, env, url, now, fetch, smtp) {
  const answer = (body, status) => page(body, status, 'Lightpost Hosted');
  const token = /^\/confirm\/([^/]+)$/.exec(url.pathname)?.[1];
  const row = token && TOKEN.test(token) ? await env.CONTROL.prepare('SELECT user_id, email, lang FROM signup_confirmations WHERE token_hash = ? AND created > ?').bind(await sha256(`confirm|${token}`), now - CONFIRM_MS).first() : null;
  if (!row) return answer('<h1>Not found</h1><p>This link is not valid any more.</p>', 404);
  if (request.method === 'GET') return answer(`<h1>Confirm your email address</h1><p>${escape(row.email)} was given to ask for a Lightpost Hosted account. Confirm only if you asked for it yourself.</p><form method="post"><button>Confirm</button></form>`);
  if (request.method !== 'POST') return answer('<h1>Not allowed</h1>', 405);
  const blocked = await isBlocked(env, await emailHash(row.email));
  const made = await requestStatement(env, row.user_id, row, true, now);
  // One request for each address: the first one confirmed is it.
  const added = !blocked && (await made.statement.run()).meta.changes === 1;
  await env.CONTROL.prepare('DELETE FROM signup_confirmations WHERE user_id = ?').bind(row.user_id).run();
  if (blocked) return answer('<h1>Not available</h1><p>We cannot create an account for that address.</p>', 403);
  if (!added) return answer('<h1>Nothing changed</h1><p>A request for that address already exists. Sign in instead, or wait for the approval email.</p>', 409);
  await announce(env, { ...row, token: made.token }, fetch, smtp);
  return answer('<h1>Thank you</h1><p>Your request is waiting for approval. We will email you when it is approved; until then nothing here is available.</p>');
}
