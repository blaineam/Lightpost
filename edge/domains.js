// Self-serve domains: an owner adds their own domain, proves they control it, and it starts serving the site.
//
// Ownership is proved by a TXT record only the domain's DNS controller can create:
//   _lightpost-challenge.<host>  TXT  lightpost-site-verification=<random token for this site and host>
// The record is read over DNS-over-HTTPS from a public resolver (`DOH_URL`). Nothing is claimed until it is seen,
// a host already held by another self-serve site moves only when the new claimant proves control and the old
// token is gone, and platform-made hosts and the platform's own names can never be claimed this way.
//
// With Cloudflare for SaaS configured (`CF_API_TOKEN`, `CF_ZONE_ID`) a verified host also gets a custom hostname
// (a certificate and routing); without it the claim still works and the platform adds the hostname by hand.

import { notify } from './notify.js';
import { HOST, claimHost } from './serve.js';
import { base64url, sha256 } from './worker.js';

export const MAX_DOMAINS = 5;
export const RECHECK_AFTER_MS = 20 * 60 * 60 * 1000; // about daily
export const MISSES_BEFORE_DROP = 3; // three looks in a row on three days: a DNS hiccup or a move in progress is forgiven
export const RECHECK_BATCH = 100;
const RESERVED_TLDS = /\.(local|localhost|internal|test|example|invalid|onion|arpa|lan|home|corp)$/;
const PREFIX = 'lightpost-site-verification=';
const challengeName = (host) => `_lightpost-challenge.${host}`;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const token = () => base64url(crypto.getRandomValues(new Uint8Array(24)));

/** A host a customer may claim, or null: lowercase, a real name, never one of the platform's own. */
export function cleanHost(env, value) {
  const host = String(value ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!HOST.test(host) || RESERVED_TLDS.test(host)) return null;
  const own = [env.PLATFORM_HOST, env.CNAME_TARGET, ...String(env.RESERVED_DOMAINS ?? '').split(',')].map((h) => String(h ?? '').trim().toLowerCase()).filter(Boolean);
  return own.some((d) => host === d || host.endsWith(`.${d}`) || d.endsWith(`.${host}`)) ? null : host;
}

/** TXT values at a name, or null when the resolver cannot be asked. A name that does not exist has none. */
export async function lookupTxt(env, name, fetch) {
  try {
    const res = await fetch(`${env.DOH_URL ?? 'https://cloudflare-dns.com/dns-query'}?name=${encodeURIComponent(name)}&type=TXT`, { headers: { accept: 'application/dns-json' } });
    if (!res.ok) return null;
    const answer = await res.json();
    if (answer.Status !== 0 && answer.Status !== 3) return null;
    // A TXT answer is one or more quoted pieces that join into one value.
    return (answer.Answer ?? []).filter((a) => a.type === 16).map((a) => String(a.data).replace(/"\s+"/g, '').replace(/^"|"$/g, ''));
  } catch { return null; }
}

const cf = async (env, method, path, body, fetch) => {
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames${path}`, { method, headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    const data = await res.json();
    return data.success ? { ok: true, result: data.result } : { ok: false, error: data.errors?.[0]?.message ?? 'rejected' };
  } catch { return { ok: false, error: 'unreachable' }; }
};
const cfConfigured = (env) => Boolean(env.CF_API_TOKEN && env.CF_ZONE_ID);

const instructions = (env, host, claim) => ({
  host,
  dns: [
    { type: 'TXT', name: challengeName(host), value: `${PREFIX}${claim.token}`, purpose: 'proves the domain is yours' },
    ...(env.CNAME_TARGET ? [{ type: 'CNAME', name: host, value: env.CNAME_TARGET, purpose: 'sends visitors to your site', apex_note: host.split('.').length === 2 ? 'A bare domain needs a CNAME-flattening/ALIAS record at your DNS provider, or use www.' : undefined }] : []),
  ],
});

async function describe(env, claim, fetch, refresh) {
  const live = claim.verified ? await env.CONTROL.prepare('SELECT rev FROM domains WHERE host = ? AND site_id = ?').bind(claim.host, claim.site_id).first() : null;
  let hostname = null;
  if (claim.cf_id && cfConfigured(env)) {
    const got = refresh ? await cf(env, 'GET', `/${claim.cf_id}`, undefined, fetch) : { ok: false };
    if (got.ok) hostname = { status: got.result.status, certificate: got.result.ssl?.status ?? 'pending', errors: got.result.verification_errors ?? [] };
  }
  const ready = Boolean(claim.verified && (!cfConfigured(env) || (hostname?.status === 'active' && hostname.certificate === 'active')));
  return { ...instructions(env, claim.host, claim), verified: Boolean(claim.verified), live_rev: live?.rev || null, hostname, ready, ...(claim.misses > 0 && { proof_missing: true, proof_note: 'The verification record was not found at the last check. Put it back, or this domain will be released.' }) };
}

/**
 * The daily look at every verified domain: is the proof still in DNS? A host that misses three looks in a
 * row is released (its site stops answering for it, its Cloudflare hostname goes), so a domain that has been
 * sold or moved cannot keep serving. A resolver that cannot be asked changes nothing, ever. Bounded per run.
 */
export async function recheckDomains(env, now, fetch = globalThis.fetch) {
  const due = (await env.CONTROL.prepare('SELECT host, site_id, token, verified, cf_id, misses FROM domain_claims WHERE verified = 1 AND checked <= ? ORDER BY checked LIMIT ?').bind(now - RECHECK_AFTER_MS, RECHECK_BATCH).all()).results;
  const out = { checked: 0, dropped: [] };
  for (const claim of due) {
    const found = await lookupTxt(env, challengeName(claim.host), fetch);
    if (found === null) continue;
    out.checked += 1;
    if (found.includes(`${PREFIX}${claim.token}`)) {
      await env.CONTROL.prepare('UPDATE domain_claims SET checked = ?, misses = 0 WHERE host = ? AND site_id = ?').bind(now, claim.host, claim.site_id).run();
    } else if (claim.misses + 1 >= MISSES_BEFORE_DROP) {
      await release(env, claim, fetch);
      out.dropped.push(claim.host);
      await notify(env, claim.site_id, 'domain_released', { host: claim.host }, now, fetch);
    } else {
      await env.CONTROL.prepare('UPDATE domain_claims SET checked = ?, misses = misses + 1 WHERE host = ? AND site_id = ?').bind(now, claim.host, claim.site_id).run();
      // Told once, on the first miss, so a missing record is not nagged about every day.
      if (claim.misses === 0) await notify(env, claim.site_id, 'domain_warning', { host: claim.host }, now, fetch);
    }
  }
  return out;
}

const claimOf = (env, id, host) => env.CONTROL.prepare('SELECT host, site_id, token, verified, cf_id, misses FROM domain_claims WHERE host = ? AND site_id = ?').bind(host, id).first();

/** Create the Cloudflare hostname for a verified claim, once. A failure is kept for the next try, never fatal. */
async function provision(env, claim, fetch) {
  if (!cfConfigured(env) || claim.cf_id) return null;
  const made = await cf(env, 'POST', '', { hostname: claim.host, ssl: { method: 'http', type: 'dv', settings: { http2: 'on', min_tls_version: '1.2' } } }, fetch);
  if (!made.ok) return made.error;
  await env.CONTROL.prepare('UPDATE domain_claims SET cf_id = ? WHERE host = ? AND site_id = ?').bind(made.result.id, claim.host, claim.site_id).run();
  claim.cf_id = made.result.id;
  return null;
}

async function release(env, claim, fetch) {
  if (claim.cf_id && cfConfigured(env)) await cf(env, 'DELETE', `/${claim.cf_id}`, undefined, fetch);
  await env.CONTROL.prepare('DELETE FROM domains WHERE host = ? AND site_id = ?').bind(claim.host, claim.site_id).run();
  await env.CONTROL.prepare('DELETE FROM domain_claims WHERE host = ? AND site_id = ?').bind(claim.host, claim.site_id).run();
}

/**
 * /account/sites/<id>/domains[/<host>[/verify]] for the site's owner. `site` is the site row (already checked as theirs).
 */
export async function domainRoutes(request, env, id, site, rest, now, fetch) {
  const [rawHost, action] = rest;
  const method = request.method;
  if (!rawHost) {
    if (method === 'GET') {
      const claims = (await env.CONTROL.prepare('SELECT host, site_id, token, verified, cf_id, misses FROM domain_claims WHERE site_id = ? ORDER BY host').bind(id).all()).results;
      return json(200, { domains: await Promise.all(claims.map((c) => describe(env, c, fetch, true))), max: MAX_DOMAINS });
    }
    if (method !== 'POST') return json(404, { error: 'not_found' });
    if (site.status !== 'active') return json(409, { error: 'site_not_active' });
    let body = {};
    try { body = await request.json(); } catch { /* empty */ }
    const host = cleanHost(env, body?.host);
    if (!host) return json(400, { error: 'invalid_host' });
    const existing = await claimOf(env, id, host);
    if (existing) return json(200, await describe(env, existing, fetch, false));
    const count = (await env.CONTROL.prepare('SELECT COUNT(*) AS n FROM domain_claims WHERE site_id = ?').bind(id).first()).n;
    if (count >= (Number(env.MAX_DOMAINS) || MAX_DOMAINS)) return json(409, { error: 'too_many_domains', max: Number(env.MAX_DOMAINS) || MAX_DOMAINS });
    const claim = { host, site_id: id, token: token(), verified: 0, cf_id: null };
    await env.CONTROL.prepare('INSERT INTO domain_claims (host, site_id, token, created) VALUES (?, ?, ?, ?)').bind(host, id, claim.token, now).run();
    return json(201, await describe(env, claim, fetch, false));
  }
  const host = cleanHost(env, rawHost) ?? String(rawHost).toLowerCase();
  const claim = await claimOf(env, id, host);
  if (!claim) return json(404, { error: 'not_found' });
  if (method === 'DELETE' && !action) {
    await release(env, claim, fetch);
    return json(200, { host, removed: true });
  }
  if (method === 'POST' && action === 'verify') {
    if (site.status !== 'active') return json(409, { error: 'site_not_active' });
    if (!claim.verified) {
      const found = await lookupTxt(env, challengeName(host), fetch);
      if (found === null) return json(502, { error: 'dns_unavailable' });
      if (!found.includes(`${PREFIX}${claim.token}`)) return json(200, { ...(await describe(env, claim, fetch, false)), reason: 'txt_not_found' });
      const held = await env.CONTROL.prepare('SELECT site_id FROM domains WHERE host = ?').bind(host).first();
      if (held && held.site_id !== id) {
        // Only a host another customer claimed this way can move, and only when their proof is gone from DNS too.
        const other = await claimOf(env, held.site_id, host);
        if (!other || found.includes(`${PREFIX}${other.token}`)) return json(409, { error: 'host_unavailable' });
        await release(env, other, fetch);
        await notify(env, other.site_id, 'domain_released', { host }, now, fetch);
      }
      if (!(await claimHost(env.CONTROL, id, host, now)) && held?.site_id !== id) return json(409, { error: 'host_unavailable' });
      await env.CONTROL.prepare('UPDATE domain_claims SET verified = 1 WHERE host = ? AND site_id = ?').bind(host, id).run();
      claim.verified = 1;
    }
    const problem = await provision(env, claim, fetch);
    return json(200, { ...(await describe(env, claim, fetch, true)), ...(problem && { hostname_error: problem }) });
  }
  return json(404, { error: 'not_found' });
}
