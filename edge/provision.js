// Lightpost Hosted: making sites, and the customer's publish upload.
//
// Two kinds of caller, two kinds of key. The platform (its own backend, with the platform key) creates a
// site, suspends or closes it, adds a host to it and rotates its key. A customer (with their own site's
// admin key, shown once) uploads the files of a new copy of their site and then makes it live on one of
// their hosts. A site's key opens that site only: the site is named in the path and checked against its
// own key hash, and every file lands under `pub/<site>/`, so there is no way to write into another site.

import { currentUser, limited } from './accounts.js';
import { mayPublish } from './licensing.js';
import { limitsFor, prune, recordFile, storageUsed } from './quota.js';
import { base64url, sha256 } from './worker.js';
import { allowedFile, claimHost, goLive, writeFile, readFile } from './serve.js';

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const SITE = /^[a-z0-9][a-z0-9-]{2,39}$/;
const REV = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ORIGIN = /^https:\/\/(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
const STATUSES = ['active', 'suspended', 'closed'];
const KINDS = ['site', 'admin'];

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const bearer = (request) => /^Bearer (\S{20,200})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const newKey = () => `lp_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
const readJson = async (request) => { try { const v = await request.json(); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

/** Platform-key routes under /platform/sites. Returns null for anything else. */
export async function provision(request, env, url, now = Date.now()) {
  const control = env.CONTROL;
  if (request.method === 'POST' && url.pathname === '/platform/sites') {
    const body = await readJson(request);
    const id = String(body.site_id ?? '');
    const origins = Array.isArray(body.origins) ? body.origins : [];
    const valid = SITE.test(id) && origins.length > 0 && origins.length <= 10
      && origins.every((o) => o && ORIGIN.test(String(o.origin)) && KINDS.includes(o.kind));
    if (!valid) return json(400, { error: 'invalid_site' });
    if (await control.prepare('SELECT 1 AS x FROM sites WHERE site_id = ?').bind(id).first()) return json(409, { error: 'exists' });
    const taken = await Promise.all(origins.map((o) => control.prepare('SELECT 1 AS x FROM site_origins WHERE origin = ?').bind(o.origin).first()));
    if (taken.some(Boolean)) return json(409, { error: 'origin_taken' });
    const key = newKey();
    const salt = base64url(crypto.getRandomValues(new Uint8Array(24)));
    await control.batch([
      control.prepare('INSERT INTO sites (site_id, name, status, salt, admin_key_hash, settings, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, String(body.name ?? '').slice(0, 80), 'active', salt, await sha256(key), '{}', now),
      ...origins.map((o) => control.prepare('INSERT INTO site_origins (origin, site_id, kind) VALUES (?, ?, ?)').bind(o.origin, id, o.kind)),
    ]);
    // The key is shown here and never again: only its hash is kept.
    return json(201, { site_id: id, admin_key: key });
  }
  const match = /^\/platform\/sites\/([^/]+)\/(status|hosts|key|owner)$/.exec(url.pathname);
  if (!match || request.method !== 'POST') return null;
  const [, id, action] = match;
  if (!SITE.test(id) || !(await control.prepare('SELECT 1 AS x FROM sites WHERE site_id = ?').bind(id).first())) return json(404, { error: 'not_found' });
  const body = await readJson(request);
  if (action === 'status') {
    if (!STATUSES.includes(body.status)) return json(400, { error: 'invalid_status' });
    // A whole-site takedown is lifted by restoring it, so that the record says who did and why.
    if (body.status === 'active' && await control.prepare("SELECT 1 AS x FROM takedowns WHERE site_id = ? AND path = '' AND restored IS NULL").bind(id).first()) return json(409, { error: 'taken_down' });
    await control.prepare('UPDATE sites SET status = ? WHERE site_id = ?').bind(body.status, id).run();
    return json(200, { site_id: id, status: body.status });
  }
  if (action === 'hosts') {
    return (await claimHost(control, id, String(body.host ?? ''), now)) ? json(201, { site_id: id, host: String(body.host).toLowerCase() }) : json(409, { error: 'host_unavailable' });
  }
  if (action === 'owner') {
    const user = String(body.user_id ?? '');
    if (!(await control.prepare('SELECT 1 AS x FROM users WHERE user_id = ?').bind(user).first())) return json(404, { error: 'unknown_user' });
    await control.prepare('INSERT INTO site_owners (site_id, user_id) VALUES (?, ?) ON CONFLICT(site_id) DO UPDATE SET user_id = excluded.user_id').bind(id, user).run();
    return json(200, { site_id: id, user_id: user });
  }
  const key = newKey();
  await control.prepare('UPDATE sites SET admin_key_hash = ? WHERE site_id = ?').bind(await sha256(key), id).run();
  return json(200, { site_id: id, admin_key: key });
}

/**
 * The customer's publish routes:
 *   PUT  /publish/<site>/<rev>/<path>   store one file of a new copy
 *   POST /publish/<site>/<rev>/live     {host} make that copy live on one of the site's hosts
 * Returns null for any other path.
 */
export async function publish(request, env, url, { now = Date.now(), fetch = globalThis.fetch } = {}) {
  const match = /^\/publish\/([^/]+)\/([^/]+)\/(.+)$/.exec(url.pathname);
  if (!match) return null;
  const [, id, rev, rest] = match;
  const live = rest === 'live' && request.method === 'POST';
  if (!live && request.method !== 'PUT') return json(405, { error: 'method_not_allowed' });
  const site = SITE.test(id) ? await env.CONTROL.prepare('SELECT status, admin_key_hash, settings FROM sites WHERE site_id = ?').bind(id).first() : null;
  const given = bearer(request);
  // The site's owner signed in with their passkey, or the site's own key. An unknown site and a wrong key look the same.
  const owner = given.startsWith('ls_') && site ? await currentUser(request, env, now) : null;
  const ownsIt = owner && await env.CONTROL.prepare('SELECT 1 AS x FROM site_owners WHERE site_id = ? AND user_id = ?').bind(id, owner).first();
  if (!site || !given || !(ownsIt || same(await sha256(given), site.admin_key_hash))) return json(401, { error: 'unauthorized' });
  if (site.status !== 'active') return json(403, { error: site.status === 'lapsed' ? 'billing_lapsed' : 'suspended' });
  if (!REV.test(rev)) return json(400, { error: 'invalid_rev' });
  if (!(await mayPublish(env, id, now, fetch))) return json(403, { error: 'identity_required' }); // not approved yet, or not verified yet
  // A site publishes at a human pace; a runaway script is told to slow down (counted per site, not per person).
  if (await limited(env, request, 'publish', Number(env.PUBLISH_RATE_PER_MINUTE) || 1200, now, id)) return json(429, { error: 'slow_down' });
  if (live) {
    const host = String((await readJson(request)).host ?? '').toLowerCase();
    const home = await readFile(env, `pub/${id}/${rev}/index.html`, { now, fetch });
    if (!home.ok) return json(409, { error: 'no_index' });
    if (!(await goLive(env.CONTROL, id, host, rev, now))) return json(404, { error: 'unknown_host' });
    await prune(env, id, now, { fetch });
    return json(200, { site_id: id, host, rev });
  }
  let path;
  try { path = decodeURIComponent(rest); } catch { return json(400, { error: 'invalid_path' }); }
  const parts = path.split('/');
  if (path.length > 200 || path.includes('\0') || path.includes('\\') || parts.some((p) => p === '' || p.startsWith('.')) || !allowedFile(path)) return json(400, { error: 'invalid_path' });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES) return json(413, { error: 'too_large' });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_FILE_BYTES) return json(413, { error: 'too_large' });
  // Fair use: room for this file, counting what it replaces.
  const limits = limitsFor(env, site.settings);
  const used = await storageUsed(env.CONTROL, id);
  const before = await env.CONTROL.prepare('SELECT bytes FROM site_files WHERE site_id = ? AND rev = ? AND path = ?').bind(id, rev, path).first();
  if (used.bytes - (before?.bytes ?? 0) + bytes.length > limits.storage) return json(413, { error: 'storage_quota', used: used.bytes, limit: limits.storage });
  if (!before && used.files >= limits.files) return json(413, { error: 'too_many_files', limit: limits.files });
  const stored = await writeFile(env, `pub/${id}/${rev}/${path}`, bytes, { now, fetch });
  if (!stored.ok) return json(502, { error: 'storage' });
  await recordFile(env.CONTROL, id, rev, path, bytes.length, now);
  return json(201, { path, bytes: bytes.length });
}
