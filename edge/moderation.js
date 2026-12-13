// Reports, takedowns and the record of both.
//
//  - Anyone can report a page (`POST /report`, no account, never stores who they are beyond the contact they choose to give).
//  - Only the operator (the platform key) acts: take down one file or a whole site, restore, dismiss.
//  - A takedown holds even if the same path is published again. A whole-site takedown suspends the site.
//  - Owners see notices about their sites and may send a counter-notice or appeal; the operator decides.
//  - Every action is written to an append-only, hash-chained audit trail that can be checked for tampering.
//
// Nothing here scans content, and nothing is decided automatically: a person looks at each report.

import { limited } from './accounts.js';
import { notify } from './notify.js';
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

/** The takedown that hides a requested file, if any: whole-site ones suspend the site instead, so only files are checked. */
export async function takedownFor(env, siteId, paths) {
  const marks = paths.map(() => '?').join(', ');
  return env.CONTROL.prepare(`SELECT kind FROM takedowns WHERE site_id = ? AND restored IS NULL AND path != '' AND path IN (${marks}) LIMIT 1`).bind(siteId, ...paths).first();
}

export const removedPage = (kind) => new Response('This page was removed after a report.', { status: LEGAL.has(kind) ? 451 : 410, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

const FORM = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Report a page</title>
<style>body{font:16px system-ui;max-width:34rem;margin:2rem auto;padding:0 1rem}label{display:block;margin:1rem 0 .25rem}input,select,textarea,button{font:inherit;width:100%;box-sizing:border-box;padding:.5rem}</style>
<h1>Report a page</h1><p>Tell us about a page on a Lightpost site that is illegal, abusive or misleading. A person reads every report. If you are reporting child sexual abuse material, say so below: it is handled first.</p>
<form id="f"><label>Address of the page<input name="url" required placeholder="https://"></label>
<label>What is wrong<select name="kind"><option value="csam">Child sexual abuse material</option><option value="dmca">My work was copied (copyright)</option><option value="illegal">Illegal content</option><option value="phishing">Phishing or malware</option><option value="abuse">Hateful, abusive or threatening</option><option value="other">Something else</option></select></label>
<label>Details<textarea name="details" rows="5" required maxlength="4000"></textarea></label>
<label>Your email (optional; needed for a copyright report)<input name="contact" type="email" maxlength="200"></label>
<p><button>Send report</button></p><p id="m" role="status"></p></form>
<script>f.onsubmit=async e=>{e.preventDefault();m.textContent='Sending…';const r=await fetch('/report',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))});m.textContent=r.ok?'Thank you. Your report was received.':'Could not send the report. Check the address and try again.'}</script>`;

/** Public: GET /report is the form, POST /report files a report. */
export async function report(request, env, now) {
  if (request.method === 'GET') return new Response(FORM, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (await limited(env, request, 'report', Number(env.REPORT_RATE_PER_MINUTE) || 5, now)) return json(429, { error: 'slow_down' });
  const body = await readJson(request);
  let where;
  try { where = new URL(String(body.url ?? '').trim()); } catch { return json(400, { error: 'invalid_url' }); }
  if (where.protocol !== 'https:' && where.protocol !== 'http:') return json(400, { error: 'invalid_url' });
  const kind = String(body.kind ?? '');
  const details = clip(body.details, 4000);
  if (!KINDS.includes(kind) || !details) return json(400, { error: 'invalid_report' });
  const host = where.hostname.toLowerCase();
  const site = await env.CONTROL.prepare('SELECT site_id FROM domains WHERE host = ?').bind(host).first();
  const reportId = id('r');
  await env.CONTROL.prepare('INSERT INTO reports (report_id, site_id, host, path, kind, details, contact, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(reportId, site?.site_id ?? null, host, cleanPath(where.pathname), kind, details, clip(body.contact, 200), now).run();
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
    const file = cleanPath(body.path);
    if (file.includes('..') || file.includes('\\')) return json(400, { error: 'invalid_path' });
    const reportId = body.report_id ? String(body.report_id) : null;
    if (reportId && !(await env.CONTROL.prepare('SELECT 1 AS x FROM reports WHERE report_id = ?').bind(reportId).first())) return json(404, { error: 'unknown_report' });
    const takedown = id('t');
    await env.CONTROL.prepare('INSERT INTO takedowns (takedown_id, site_id, path, kind, report_id, note, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(takedown, site, file, kind, reportId, clip(body.note, 1000), now).run();
    // A whole-site takedown stops the site answering; a file one hides only that path, even if it is published again.
    if (!file) await env.CONTROL.prepare("UPDATE sites SET status = 'suspended' WHERE site_id = ? AND status = 'active'").bind(site).run();
    if (reportId) await env.CONTROL.prepare("UPDATE reports SET status = 'actioned' WHERE report_id = ?").bind(reportId).run();
    await audit(env, actor, 'takedown', site, { takedown, path: file || '(whole site)', kind, report: reportId, note: clip(body.note, 500) }, now);
    await notify(env, site, 'takedown', { path: file }, now, fetch);
    return json(201, { takedown_id: takedown, site_id: site, path: file, whole_site: !file });
  }
  const restore = /^\/platform\/takedowns\/([^/]+)\/restore$/.exec(path);
  if (restore) {
    const row = await env.CONTROL.prepare('SELECT site_id, path FROM takedowns WHERE takedown_id = ? AND restored IS NULL').bind(restore[1]).first();
    if (!row) return json(404, { error: 'not_found' });
    await env.CONTROL.prepare('UPDATE takedowns SET restored = ? WHERE takedown_id = ?').bind(now, restore[1]).run();
    if (!row.path) {
      const other = await env.CONTROL.prepare("SELECT 1 AS x FROM takedowns WHERE site_id = ? AND path = '' AND restored IS NULL").bind(row.site_id).first();
      if (!other) await env.CONTROL.prepare("UPDATE sites SET status = 'active' WHERE site_id = ? AND status = 'suspended'").bind(row.site_id).run();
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
