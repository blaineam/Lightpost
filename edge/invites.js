// Invite-only sign-up. While `SIGNUP` is not "open", a new account needs an invite code the owner made, and only an
// account that came in with an invite (or existed before invites) may pay or create a site. The owner makes, lists and
// revokes invites with the platform key (/platform/invites). Only a hash of each code is kept, so a code is shown once,
// when it is made. Adding another passkey to an account that already exists is never affected.

import { randomLetters, sha256 } from './worker.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** How new accounts come in: 'approval' (the default: anyone may ask, the owner approves), 'invite' (a code the owner made) or 'open'. */
export const signupMode = (env) => {
  const mode = String(env.SIGNUP ?? 'approval').toLowerCase();
  return mode === 'open' || mode === 'invite' ? mode : 'approval';
};
export const inviteOnly = (env) => signupMode(env) === 'invite';

/** What someone typed, made comparable: case, spaces and dashes do not matter. */
export const normalizeCode = (text) => {
  const plain = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return plain.length === 14 && plain.startsWith('LP') ? plain.slice(2) : plain;
};
const hashOf = (text) => sha256(`invite|${normalizeCode(text)}`);

/** Is this code one that can still be used? Returns its id, or null. Does not use it up. */
export async function findInvite(env, code) {
  if (normalizeCode(code).length < 12) return null;
  const row = await env.CONTROL.prepare('SELECT invite_id FROM invites WHERE code_hash = ? AND used_by IS NULL AND revoked = 0').bind(await hashOf(code)).first();
  return row?.invite_id ?? null;
}

/** Use an invite up for an account: once, atomically. Returns true when it was still good. */
export async function takeInvite(env, inviteId, userId, now) {
  const row = await env.CONTROL.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE invite_id = ? AND used_by IS NULL AND revoked = 0 RETURNING invite_id').bind(userId, now, inviteId).first();
  if (!row) return false;
  await env.CONTROL.prepare('INSERT OR IGNORE INTO invite_grants (user_id, invite_id, created) VALUES (?, ?, ?)').bind(userId, inviteId, now).run();
  return true;
}

/** Give a use-up back (the account could not be made after all). */
export async function returnInvite(env, inviteId, userId) {
  await env.CONTROL.prepare('UPDATE invites SET used_by = NULL, used_at = NULL WHERE invite_id = ? AND used_by = ?').bind(inviteId, userId).run();
  await env.CONTROL.prepare('DELETE FROM invite_grants WHERE user_id = ? AND invite_id = ?').bind(userId, inviteId).run();
}

/** May this account pay and create sites? Always yes when sign-up is open. */
export async function mayUse(env, userId) {
  if (signupMode(env) === 'open') return true;
  return Boolean(await env.CONTROL.prepare('SELECT user_id FROM invite_grants WHERE user_id = ?').bind(userId).first());
}

const display = (code) => `LP-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;

/** The owner's three calls, under /platform/invites (the platform key is already checked). Null for other paths. */
export async function inviteRoutes(request, env, url, now) {
  const path = url.pathname;
  if (path === '/platform/invites' && request.method === 'POST') {
    let body = {};
    try { body = await request.json(); } catch { /* empty */ }
    const label = String(body?.label ?? '').trim().slice(0, 80);
    if (!label) return json(400, { error: 'label_required' });
    const count = Math.min(Math.max(Number(body?.count) || 1, 1), 20);
    const made = [];
    for (let i = 0; i < count; i++) {
      const code = randomLetters(ALPHABET, 12);
      const id = randomLetters('abcdefghjkmnpqrstvwxyz23456789', 8);
      await env.CONTROL.prepare('INSERT INTO invites (invite_id, code_hash, label, created) VALUES (?, ?, ?, ?)').bind(id, await hashOf(code), label, now).run();
      made.push({ invite_id: id, code: display(code) });
    }
    return json(201, { invites: made, note: 'The codes are shown only now.' });
  }
  if (path === '/platform/invites' && request.method === 'GET') {
    const rows = (await env.CONTROL.prepare('SELECT invite_id, label, created, used_by, used_at, revoked FROM invites ORDER BY created DESC, invite_id LIMIT 500').all()).results;
    return json(200, { invites: rows.map((r) => ({ invite_id: r.invite_id, label: r.label, created: r.created, state: r.revoked ? 'revoked' : r.used_by ? 'used' : 'open', used_at: r.used_at ?? null })) });
  }
  const id = /^\/platform\/invites\/([a-z0-9]{8})$/.exec(path)?.[1];
  if (id && request.method === 'DELETE') {
    const row = await env.CONTROL.prepare('UPDATE invites SET revoked = 1 WHERE invite_id = ? RETURNING used_by').bind(id).first();
    if (!row) return json(404, { error: 'not_found' });
    // Taking back a used invite also stops that account from paying or making new sites; what it already has keeps running.
    if (row.used_by) await env.CONTROL.prepare('DELETE FROM invite_grants WHERE user_id = ? AND invite_id = ?').bind(row.used_by, id).run();
    return json(200, { revoked: id });
  }
  if (path.startsWith('/platform/invites')) return json(405, { error: 'method_not_allowed' });
  return null;
}
