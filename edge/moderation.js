// Reports, takedowns and the record of both.
//
//  - Anyone can report a page (`POST /report`, no account, never stores who they are beyond the contact they choose to give).
//  - Only the operator (the platform key) acts: take down one file or a whole site, restore, dismiss.
//  - A takedown holds even if the same path is published again. A whole-site takedown suspends the site.
//  - Owners see notices about their sites and may send a counter-notice or appeal; the operator decides.
//  - Every action is written to an append-only, hash-chained audit trail that can be checked for tampering.
//
// Nothing here scans content, and nothing is decided automatically: a person looks at each report.

import { HEAD_BITS, MARK, PAGE_CSS } from '../engine/shell.js';
import { limited } from './accounts.js';
import { syncSite } from './licensing.js';
import { notify } from './notify.js';
import { challengeOn, challengePassed, checkFormToken, formToken, overLimits, readCapped } from './report-guard.js';
import { base64url, sha256 } from './worker.js';

export const KINDS = ['csam', 'dmca', 'illegal', 'abuse', 'phishing', 'other'];
const LEGAL = new Set(['dmca', 'illegal', 'csam']);
const SITE = /^[a-z0-9][a-z0-9-]{2,39}$/;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const readJson = async (request) => { try { const v = await request.json(); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const id = (prefix) => `${prefix}-${base64url(crypto.getRandomValues(new Uint8Array(9))).replace(/[-_]/g, 'x').toLowerCase()}`;
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const cleanPath = (value) => String(value ?? '').trim().replace(/^\/+/, '').replace(/\/{2,}/g, '/');

/** Append to the audit trail. Each entry's hash covers the one before it, so an edit or a removal shows. */
export async function audit(env, actor, action, siteId, detail, now) {
  const last = await env.CONTROL.prepare('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1').first();
  const prev = last?.hash ?? '';
  const text = clip(typeof detail === 'string' ? detail : JSON.stringify(detail), 2000);
  const hash = await sha256([prev, now, actor, action, siteId, text].join('|'));
  await env.CONTROL.prepare('INSERT INTO audit (at, actor, action, site_id, detail, prev, hash) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(now, actor, action, siteId, text, prev, hash).run();
}

async function verifyAudit(env) {
  const rows = (await env.CONTROL.prepare('SELECT seq, at, actor, action, site_id, detail, prev, hash FROM audit ORDER BY seq').all()).results;
  let prev = '';
  for (const r of rows) {
    if (r.prev !== prev || r.hash !== (await sha256([r.prev, r.at, r.actor, r.action, r.site_id, r.detail].join('|')))) return { ok: false, entries: rows.length, broken_at: r.seq };
    prev = r.hash;
  }
  return { ok: true, entries: rows.length };
}

/**
 * One name for a page, however it is asked for or stored: `login`, `login/`, `login.html` and `login/index.html` are all `login`,
 * and the home page is `/`. Any other file keeps its own name.
 */
export function pageKey(path) {
  const file = cleanPath(path.endsWith('/') ? `${path}index.html` : path);
  return file === 'index' || file === 'index.html' ? '/' : file.replace(/\.html$/, '').replace(/\/index$/, '');
}

/** The names a takedown covers: its path as written and, for one copied from an address, with the percent-encoding undone. */
function coveredBy(path) {
  let plain = path;
  try { plain = decodeURIComponent(path); } catch { /* a name with a bare % in it */ }
  return [pageKey(path), pageKey(plain)];
}

/** The takedown that hides a requested file, if any: whole-site ones suspend the site instead, so only files are checked. */
export async function takedownFor(env, siteId, paths) {
  const asked = new Set(paths.map(pageKey));
  const rows = (await env.CONTROL.prepare("SELECT path, kind FROM takedowns WHERE site_id = ? AND restored IS NULL AND path != '' ORDER BY created").bind(siteId).all()).results;
  return rows.find((r) => coveredBy(r.path).some((key) => asked.has(key))) ?? null;
}

/** The files of the site's live copies that a takedown path covers. */
async function liveFiles(env, siteId, path) {
  const keys = coveredBy(path);
  const rows = (await env.CONTROL.prepare('SELECT DISTINCT f.path FROM site_files f JOIN domains d ON d.site_id = f.site_id AND d.rev = f.rev WHERE f.site_id = ? ORDER BY f.path').bind(siteId).all()).results;
  return rows.map((r) => r.path).filter((p) => keys.includes(pageKey(p)));
}

export const removedPage = (kind) => new Response('This page was removed after a report.', { status: LEGAL.has(kind) ? 451 : 410, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

const htmlText = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (token, siteKey, contact = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${HEAD_BITS}<title>Report a page</title>
<style>${PAGE_CSS}.hp{position:absolute;left:-9999px;height:0;overflow:hidden}</style></head><body><a class="skip" href="#main">Skip to content</a><header class="top"><div class="wrap"><a class="brand" href="/">${MARK}Lightpost <span style="font-weight:500;color:var(--faint)">Hosted</span></a></div></header><div class="wrap"><main id="main" class="prose form">
${siteKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}
<h1>Report a page</h1><p>Tell us about a page on a Lightpost site that is illegal, abusive or misleading. A person reads every report. If you are reporting child sexual abuse material, say so below: it is handled first.</p>${contact ? `<p>Copyright notices and other legal questions can also be sent to <a href="mailto:${htmlText(contact)}">${htmlText(contact)}</a>.</p>` : ''}
<form id="f"><input type="hidden" name="t" value="${token}"><div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
<label>Address of the page<input name="url" required placeholder="https://"></label>
<label>What is wrong<select name="kind"><option value="csam">Child sexual abuse material</option><option value="dmca">My work was copied (copyright)</option><option value="illegal">Illegal content</option><option value="phishing">Phishing or malware</option><option value="abuse">Hateful, abusive or threatening</option><option value="other">Something else</option></select></label>
<label>Details<textarea name="details" rows="5" required maxlength="4000"></textarea></label>
<label>Your email (optional; needed for a copyright report)<input name="contact" type="email" maxlength="200"></label>
<p><small>For a copyright report, the site’s owner is shown this address so that they can reply.</small></p>
${siteKey ? `<div class="cf-turnstile" data-sitekey="${siteKey}" data-action="report"></div>` : ''}
<p><button>Send report</button></p><p id="m" role="status"></p></form>
<script>const say={form_expired:'This form is too old. Reload the page and try again.',try_again:'That was sent too fast. Wait a moment and try again.',challenge_failed:'The check did not pass. Try again.',slow_down:'Too many reports from here. Try again later.',busy:'We are receiving many reports. Try again in a little while.'};
f.onsubmit=async e=>{e.preventDefault();m.textContent='Sending…';const r=await fetch('/report',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))});const d=await r.json().catch(()=>({}));m.textContent=r.ok?'Thank you. Your report was received.':say[d.error]||'Could not send the report. Check the address and try again.';if(!r.ok&&window.turnstile)turnstile.reset()}</script></main></div></body></html>`;

const FORM_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "frame-ancestors 'none'; base-uri 'none'; img-src 'self'; font-src 'self'; form-action 'self'", 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };
const EMAIL = /^[^\s@<>(),;:"\\]{1,64}@[^\s@<>(),;:"\\]{1,190}\.[^\s@<>(),;:"\\.]{2,63}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const escapeAttr = (v) => String(v).replace(/[^\w.-]/g, '');

/** Public: GET /report is the form, POST /report files a report. */
export async function report(request, env, now) {
  if (request.method === 'GET') return new Response(page(await formToken(env, now), challengeOn(env) ? escapeAttr(env.TURNSTILE_SITE_KEY) : '', env.CONTACT_EMAIL ?? ''), { status: 200, headers: FORM_HEADERS });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (await limited(env, request, 'report', Number(env.REPORT_RATE_PER_MINUTE) || 5, now)) return json(429, { error: 'slow_down' });
  const text = await readCapped(request);
  if (text === null) return json(413, { error: 'too_large' });
  let body = {};
  try { const v = JSON.parse(text); if (v && typeof v === 'object' && !Array.isArray(v)) body = v; } catch { /* the checks below refuse it */ }
  let where;
  try { where = new URL(String(body.url ?? '').trim()); } catch { return json(400, { error: 'invalid_url' }); }
  if (where.protocol !== 'https:' && where.protocol !== 'http:') return json(400, { error: 'invalid_url' });
  const kind = String(body.kind ?? '');
  const details = clip(body.details, 4000);
  if (!KINDS.includes(kind) || !details) return json(400, { error: 'invalid_report' });
  const contact = clip(body.contact, 200);
  if (contact && !EMAIL.test(contact)) return json(400, { error: 'invalid_contact' });
  const child = kind === 'csam';
  if (!child) {
    // A hidden field only a script fills in: answer as if it worked and keep nothing.
    if (clip(body.website, 200)) return json(201, { report_id: id('r') });
    const token = await checkFormToken(env, body.t, now);
    if (token !== 'ok') return json(400, { error: token === 'early' ? 'try_again' : 'form_expired' });
    if (!(await challengePassed(env, body['cf-turnstile-response'], request.headers.get('cf-connecting-ip')))) return json(400, { error: 'challenge_failed' });
  }
  const host = where.hostname.toLowerCase();
  const over = await overLimits(env, request, now, { host, child });
  if (over) return over.error ? json(over.status, { error: over.error }) : json(over.status, { received: true });
  const path = cleanPath(where.pathname) || 'index.html'; // an empty path would mean the whole site
  // The same report again within a day is the one already on the list, not a new one.
  const same = await env.CONTROL.prepare('SELECT report_id FROM reports WHERE host = ? AND path = ? AND kind = ? AND details = ? AND created > ? LIMIT 1').bind(host, path, kind, details, now - DAY_MS).first();
  if (same) return json(200, { report_id: same.report_id });
  const site = await env.CONTROL.prepare('SELECT site_id FROM domains WHERE host = ?').bind(host).first();
  const reportId = id('r');
  await env.CONTROL.prepare('INSERT INTO reports (report_id, site_id, host, path, kind, details, contact, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(reportId, site?.site_id ?? null, host, path, kind, details, contact, now).run();
  return json(201, { report_id: reportId });
}

/** Operator routes under /platform/ (the platform key is already checked). Returns null for other paths. */
export async function moderation(request, env, url, now = Date.now(), fetch = globalThis.fetch) {
  const path = url.pathname;
  const method = request.method;
  if (method === 'GET' && path === '/platform/reports') {
    const status = url.searchParams.get('status') ?? 'open';
    const rows = (await env.CONTROL.prepare("SELECT r.report_id, r.site_id, r.host, r.path, r.kind, r.details, r.contact, r.created, r.status, (SELECT COUNT(*) FROM takedowns t WHERE t.site_id = r.site_id) AS earlier_takedowns FROM reports r WHERE r.status = ? ORDER BY (r.kind = 'csam') DESC, r.created LIMIT 200").bind(status).all()).results;
    return json(200, { reports: rows });
  }
  if (method === 'GET' && path === '/platform/takedowns') {
    const site = url.searchParams.get('site_id');
    const rows = (await (site ? env.CONTROL.prepare('SELECT * FROM takedowns WHERE site_id = ? ORDER BY created DESC').bind(site) : env.CONTROL.prepare('SELECT * FROM takedowns ORDER BY created DESC LIMIT 200')).all()).results;
    return json(200, { takedowns: rows });
  }
  if (method === 'GET' && path === '/platform/audit') {
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 50));
    return json(200, { entries: (await env.CONTROL.prepare('SELECT seq, at, actor, action, site_id, detail, hash FROM audit ORDER BY seq DESC LIMIT ?').bind(limit).all()).results });
  }
  if (method === 'GET' && path === '/platform/audit/verify') return json(200, await verifyAudit(env));
  if (method !== 'POST') return null;
  const body = await readJson(request);
  const actor = clip(body.operator, 40) || 'operator';
  const dismiss = /^\/platform\/reports\/([^/]+)\/dismiss$/.exec(path);
  if (dismiss) {
    const done = await env.CONTROL.prepare("UPDATE reports SET status = 'dismissed' WHERE report_id = ? AND status = 'open'").bind(dismiss[1]).run();
    if (done.meta.changes !== 1) return json(404, { error: 'not_found' });
    await audit(env, actor, 'dismiss_report', '-', { report: dismiss[1], note: clip(body.note, 500) }, now);
    return json(200, { report_id: dismiss[1], status: 'dismissed' });
  }
  if (path === '/platform/takedowns') {
    const site = String(body.site_id ?? '');
    const kind = String(body.kind ?? '');
    if (!SITE.test(site) || !(await env.CONTROL.prepare('SELECT 1 AS x FROM sites WHERE site_id = ?').bind(site).first())) return json(404, { error: 'unknown_site' });
    if (!KINDS.includes(kind)) return json(400, { error: 'invalid_kind' });
    // No path means the whole site; `/` is the home page.
    const file = cleanPath(body.path) || (String(body.path ?? '').trim() ? 'index.html' : '');
    if (file.includes('..') || file.includes('\\')) return json(400, { error: 'invalid_path' });
    const reportId = body.report_id ? String(body.report_id) : null;
    if (reportId && !(await env.CONTROL.prepare('SELECT 1 AS x FROM reports WHERE report_id = ?').bind(reportId).first())) return json(404, { error: 'unknown_report' });
    const takedown = id('t');
    await env.CONTROL.prepare('INSERT INTO takedowns (takedown_id, site_id, path, kind, report_id, note, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(takedown, site, file, kind, reportId, clip(body.note, 1000), now).run();
    // A whole-site takedown stops the site answering; a file one hides only that path, even if it is published again.
    if (!file) await env.CONTROL.prepare("UPDATE sites SET status = 'suspended' WHERE site_id = ? AND status != 'closed'").bind(site).run();
    if (reportId) await env.CONTROL.prepare("UPDATE reports SET status = 'actioned' WHERE report_id = ?").bind(reportId).run();
    await audit(env, actor, 'takedown', site, { takedown, path: file || '(whole site)', kind, report: reportId, note: clip(body.note, 500) }, now);
    await notify(env, site, 'takedown', { path: file }, now, fetch);
    const files = file ? await liveFiles(env, site, file) : [];
    // A takedown holds for a page published later too, so one that matches nothing now is kept, and said to match nothing.
    return json(201, { takedown_id: takedown, site_id: site, path: file, whole_site: !file, ...(file && { files, published: files.length > 0, ...(!files.length && { note: 'No live file of this site has that address. Check the path.' }) }) });
  }
  const restore = /^\/platform\/takedowns\/([^/]+)\/restore$/.exec(path);
  if (restore) {
    const row = await env.CONTROL.prepare('SELECT site_id, path FROM takedowns WHERE takedown_id = ? AND restored IS NULL').bind(restore[1]).first();
    if (!row) return json(404, { error: 'not_found' });
    await env.CONTROL.prepare('UPDATE takedowns SET restored = ? WHERE takedown_id = ?').bind(now, restore[1]).run();
    if (!row.path) {
      const other = await env.CONTROL.prepare("SELECT 1 AS x FROM takedowns WHERE site_id = ? AND path = '' AND restored IS NULL").bind(row.site_id).first();
      if (!other) {
        await env.CONTROL.prepare("UPDATE sites SET status = 'active' WHERE site_id = ? AND status = 'suspended'").bind(row.site_id).run();
        // The plan may have ended or been renewed meanwhile; the daily pass does this too when the service cannot be asked now.
        await syncSite(env, row.site_id, now, fetch).catch(() => {});
      }
    }
    await audit(env, actor, 'restore', row.site_id, { takedown: restore[1], note: clip(body.note, 500) }, now);
    await notify(env, row.site_id, 'restored', { path: row.path }, now, fetch);
    return json(200, { takedown_id: restore[1], restored: true });
  }
  return null;
}

/** What an owner sees about their site: notices, never anything about who reported (except a copyright reporter's contact, which a counter-notice needs). */
export async function notices(env, siteId) {
  const rows = (await env.CONTROL.prepare('SELECT t.takedown_id, t.path, t.kind, t.created, t.restored, t.counter_at, r.details, r.contact FROM takedowns t LEFT JOIN reports r ON r.report_id = t.report_id WHERE t.site_id = ? ORDER BY t.created DESC').bind(siteId).all()).results;
  return json(200, { notices: rows.map((r) => ({ takedown_id: r.takedown_id, scope: r.path || 'whole site', kind: r.kind, created: r.created, active: r.restored === null, counter_sent: r.counter_at !== null, ...(r.kind === 'dmca' && r.details && { claim: r.details, claimant_contact: r.contact || null }) })) });
}

/** The owner's counter-notice or appeal. One per takedown; the operator decides what happens next. */
export async function counterNotice(request, env, siteId, takedownId, now) {
  const row = await env.CONTROL.prepare('SELECT counter_at, restored FROM takedowns WHERE takedown_id = ? AND site_id = ?').bind(takedownId, siteId).first();
  if (!row || row.restored !== null) return json(404, { error: 'not_found' });
  if (row.counter_at !== null) return json(409, { error: 'already_sent' });
  const body = await readJson(request);
  const statement = clip(body.statement, 3000);
  const name = clip(body.name, 200);
  const contact = clip(body.contact, 300);
  if (!statement || !name || !contact || body.agree !== true) return json(400, { error: 'incomplete' });
  await env.CONTROL.prepare('UPDATE takedowns SET counter = ?, counter_at = ? WHERE takedown_id = ?').bind(JSON.stringify({ statement, name, contact }), now, takedownId).run();
  await audit(env, `owner:${name}`, 'counter_notice', siteId, { takedown: takedownId }, now);
  return json(200, { takedown_id: takedownId, counter_sent: true });
}
