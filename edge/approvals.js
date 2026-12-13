// Approval-only sign-up. Anyone may ask for an account with an email address; the account exists at once, but nothing is usable
// (no checkout, no site) until the owner approves it. The owner is told by email with a private link to approve or reject
// (/approve/<token>), or uses the platform key at /platform/signups. Approving emails the person; rejecting is silent and blocks
// that address from asking again. Identity verification is unchanged and still comes before a site can go live.

import { approvalMail } from '../engine/approval-mail.js';
import { sendMail } from './notify.js';
import { signupMode } from './invites.js';
import { limited } from './accounts.js';
import { randomLetters, sha256 } from './worker.js';

const EMAIL = /^[^\s@<>(),;:"\\|]{1,64}@[^\s@<>(),;:"\\|]{1,190}\.[^\s@<>(),;:"\\.|]{2,63}$/;
const TOKEN = /^[A-Za-z0-9]{40}$/;
const MAX_PENDING = 200;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const emailHash = (email) => sha256(`email|${email}`);
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ownerAddress = (env) => env.OWNER_EMAIL ?? env.CONTACT_EMAIL ?? '';

/** Where an account stands: 'approved' (or sign-up is open), 'pending', 'rejected', 'revoked', or 'none' for one that never asked. */
export async function accessOf(env, userId) {
  if (signupMode(env) === 'open') return 'approved';
  if (await env.CONTROL.prepare('SELECT user_id FROM invite_grants WHERE user_id = ?').bind(userId).first()) return 'approved';
  return (await env.CONTROL.prepare('SELECT status FROM signup_requests WHERE user_id = ?').bind(userId).first())?.status ?? 'none';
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
  if (await env.CONTROL.prepare('SELECT email_hash FROM signup_blocks WHERE email_hash = ?').bind(hash).first()) return { error: json(403, { error: 'not_available' }) };
  if (await env.CONTROL.prepare('SELECT user_id FROM signup_requests WHERE email_hash = ?').bind(hash).first()) return { error: json(409, { error: 'already_requested' }) };
  return { email, lang: String(body?.lang ?? '').slice(0, 12) };
}

/** The statements that record a request, and the private token the owner's link carries. */
export async function requestStatements(env, userId, { email, lang }, now) {
  const token = randomLetters('ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', 40);
  const statement = env.CONTROL.prepare('INSERT INTO signup_requests (user_id, email, email_hash, lang, status, token_hash, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(userId, email, await emailHash(email), lang, 'pending', await sha256(`approve|${token}`), now);
  return { statement, token };
}

/** After the account is made: tell the person it arrived and tell the owner, with the link. Failures never fail the sign-up. */
export async function announce(env, { email, lang, token }, fetch = globalThis.fetch, smtp) {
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
  if (action === 'approve') {
    const mail = approvalMail('approved', row.lang, { editorUrl: env.EDITOR_URL ?? 'https://wemiller.com/tools/lightpost/studio/' });
    await sendMail(env, row.email, mail.subject, mail.text, fetch, smtp);
  }
  return status;
}

/** The owner's calls with the platform key (already checked): list, approve, reject, revoke. Null for other paths. */
export async function signupRoutes(request, env, url, now, fetch, smtp) {
  if (url.pathname === '/platform/signups' && request.method === 'GET') {
    const status = url.searchParams.get('status') ?? 'pending';
    const rows = (await env.CONTROL.prepare(`SELECT user_id, email, status, created, decided FROM signup_requests ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY created DESC LIMIT 500`).bind(...(status === 'all' ? [] : [status])).all()).results;
    return json(200, { signups: rows });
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
const page = (body, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Lightpost approvals</title><style>body{font:16px system-ui;max-width:32rem;margin:2rem auto;padding:0 1rem}button{font:inherit;padding:.6rem 1.2rem;margin-right:.5rem}</style>${body}`, { status, headers: PAGE_HEADERS });

/** The owner's private link from the email: /approve/<token>. GET shows the request, POST decides (a mail scanner opening the link changes nothing). */
export async function approvePage(request, env, url, now, fetch, smtp) {
  const token = /^\/approve\/([^/]+)$/.exec(url.pathname)?.[1];
  const row = token && TOKEN.test(token) ? await env.CONTROL.prepare('SELECT user_id, email, status FROM signup_requests WHERE token_hash = ?').bind(await sha256(`approve|${token}`)).first() : null;
  if (!row) return page('<h1>Not found</h1><p>This link is not valid.</p>', 404);
  if (request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    const action = String(form?.get('action') ?? '');
    if (!['approve', 'reject'].includes(action)) return page('<h1>Nothing done</h1>', 400);
    const status = await decide(env, row.user_id, action, now, fetch, smtp);
    return page(status ? `<h1>${escape(row.email)}: ${status}</h1>` : `<h1>Nothing changed</h1><p>This request is already ${escape(row.status)}.</p>`);
  }
  if (request.method !== 'GET') return page('<h1>Not allowed</h1>', 405);
  const buttons = row.status === 'pending' ? '<form method="post"><button name="action" value="approve">Approve</button><button name="action" value="reject">Reject</button></form>' : '';
  return page(`<h1>Account request</h1><p>${escape(row.email)} asked for a Lightpost Hosted account.</p><p>Status: ${escape(row.status)}.</p>${buttons}`);
}
