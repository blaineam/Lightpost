// Serves a hosted site from S3-compatible storage (IDrive e2, Backblaze B2): the request's host says
// which site, the site's live revision says which copy, and the file comes from
// `pub/<site>/<rev>/<path>`. Nothing is logged and no cookie is set.

import { decryptFile, encryptFile, encryptPath, parseKeys } from './crypt.js';
import { READ_ONLY_MS } from './licensing.js';
import { removedPage, takedownFor } from './moderation.js';
import { limitsFor, monthOf, recordTraffic } from './quota.js';
import { s3Request } from './s3.js';

const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', xml: 'application/xml', txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', pdf: 'application/pdf', webmanifest: 'application/manifest+json',
};
const REV = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const HOST = /^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
const SITE = /^[a-z0-9][a-z0-9-]{2,39}$/;

const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'strict-transport-security': 'max-age=31536000' };
const text = (status, body, extra = {}) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...extra } });

/** The files to try for a request path, in order: the file itself, then a folder's index. Null if the path is unsafe. */
export function candidates(pathname) {
  let path;
  try { path = decodeURIComponent(pathname); } catch { return null; }
  if (path.includes('\0') || path.includes('\\') || path.split('/').some((p) => p === '..' || p === '.')) return null;
  const clean = path.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  if (clean === '' || clean.endsWith('/')) return [`${clean}index.html`];
  const last = clean.split('/').pop();
  return last.includes('.') ? [clean] : [clean, `${clean}/index.html`, `${clean}.html`];
}

/** Only these kinds of file may be published; anything else is refused at upload. */
export const allowedFile = (key) => Object.hasOwn(TYPES, (key.split('.').pop() ?? '').toLowerCase()) && key.includes('.');

export const contentType = (key) => TYPES[key.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

export function config(env) {
  return { endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, region: env.S3_REGION, accessKey: env.S3_KEY_ID, secretKey: env.S3_SECRET };
}

/**
 * Read one stored file. With `CRYPT_KEY` set (160 hex characters from scripts/crypt-key.mjs) the bucket
 * holds rclone-crypt files: the name is looked up encrypted and the contents are decrypted here, so the
 * storage company holds only ciphertext and the same bucket can be read and restored with rclone.
 */
export async function readFile(env, path, options) {
  if (!env.CRYPT_KEY) return s3Request(config(env), 'GET', path, options);
  const keys = parseKeys(env.CRYPT_KEY);
  const found = await s3Request(config(env), 'GET', encryptPath(keys, path), options);
  if (!found.ok) return found;
  const plain = decryptFile(keys, new Uint8Array(await found.arrayBuffer()));
  return plain ? new Response(plain, { status: 200, headers: { 'content-length': String(plain.length) } }) : new Response('', { status: 502 });
}

/** Store one file (encrypted when `CRYPT_KEY` is set). */
export async function writeFile(env, path, bytes, options) {
  if (!env.CRYPT_KEY) return s3Request(config(env), 'PUT', path, { ...options, body: bytes });
  const keys = parseKeys(env.CRYPT_KEY);
  return s3Request(config(env), 'PUT', encryptPath(keys, path), { ...options, body: encryptFile(keys, bytes) });
}

/** Remove one stored file. A missing file is fine. */
export async function deleteFile(env, path, options) {
  if (!env.CRYPT_KEY) return s3Request(config(env), 'DELETE', path, options);
  return s3Request(config(env), 'DELETE', encryptPath(parseKeys(env.CRYPT_KEY), path), options);
}

/** Answer a visitor's request for a hosted site. */
export async function serveSite(request, env, { now = Date.now(), fetch = globalThis.fetch, waitUntil } = {}) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method not allowed', { allow: 'GET, HEAD' });
  const url = new URL(request.url);
  const row = await env.CONTROL.prepare("SELECT d.site_id, d.rev, s.status, s.lapsed_at, s.settings, COALESCE(t.bytes, 0) AS served, EXISTS (SELECT 1 FROM takedowns k WHERE k.site_id = d.site_id AND k.path = '' AND k.restored IS NULL) AS down FROM domains d JOIN sites s ON s.site_id = d.site_id LEFT JOIN traffic t ON t.site_id = d.site_id AND t.month = ? WHERE d.host = ?").bind(monthOf(now), url.hostname.toLowerCase()).first();
  if (!row || !row.rev) return text(404, 'Not found');
  // A site whose plan has ended stays online, read-only, for the time the terms promise.
  const readOnly = row.status === 'lapsed' && row.lapsed_at !== null && now < row.lapsed_at + READ_ONLY_MS;
  if (!(row.status === 'active' || readOnly) || row.down) return text(503, 'This website is offline.');
  // Fair use: a site that has served its month's allowance pauses until the month turns.
  if (row.served >= limitsFor(env, row.settings).traffic) return text(503, 'This website has reached its monthly limit and is paused until next month.', { 'retry-after': '86400' });
  const tries = candidates(url.pathname);
  if (!tries) return text(400, 'Bad request');
  // A file the operator took down stays down, even if it is published again.
  const hidden = await takedownFor(env, row.site_id, tries);
  if (hidden) return removedPage(hidden.kind);
  const base = `pub/${row.site_id}/${row.rev}`;
  for (const [index, path] of [...tries, '404.html'].entries()) {
    const missing = index === tries.length;
    if (missing && await takedownFor(env, row.site_id, [path])) break;
    const found = await readFile(env, `${base}/${path}`, { now, fetch });
    // A key that is not there is a 404 on most S3 services and a 403 on some.
    if (found.status === 404 || found.status === 403) continue;
    if (!found.ok) return text(502, 'Try again in a moment.');
    const html = path.endsWith('.html');
    const size = Number(found.headers.get('content-length') ?? 0);
    if (size > 0 && request.method === 'GET') {
      const counting = recordTraffic(env.CONTROL, row.site_id, size, now).catch(() => {});
      if (waitUntil) waitUntil(counting); else await counting;
    }
    return new Response(request.method === 'HEAD' ? null : found.body, {
      status: missing ? 404 : 200,
      headers: { 'content-type': contentType(path), 'cache-control': html ? 'public, max-age=300' : 'public, max-age=86400', ...SECURITY },
    });
  }
  return text(404, 'Not found');
}

/** A site claims a host it does not already have. A host belongs to one site, ever. */
export async function claimHost(control, siteId, host, now = Date.now()) {
  const name = String(host).toLowerCase();
  if (!SITE.test(siteId) || !HOST.test(name)) return false;
  const result = await control.prepare('INSERT INTO domains (host, site_id, rev, updated) VALUES (?, ?, ?, ?) ON CONFLICT(host) DO NOTHING').bind(name, siteId, '', now).run();
  return result.meta.changes === 1;
}

/** Make a published copy live on one of the site's own hosts. Another site's host is never touched. */
export async function goLive(control, siteId, host, rev, now = Date.now()) {
  if (!REV.test(rev)) return false;
  const result = await control.prepare('UPDATE domains SET rev = ?, updated = ? WHERE host = ? AND site_id = ?').bind(rev, now, String(host).toLowerCase(), siteId).run();
  return result.meta.changes === 1;
}
