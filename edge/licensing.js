// Lightpost Hosted billing, through the shared Licensing service (the same one Shoutfetti uses).
//
// The Licensing service holds the Stripe keys, takes the webhooks and is the one place that knows who
// has paid (Stripe Managed Payments there makes Stripe the seller of record for tax). This Worker holds
// no payment key and no webhook: it asks the service for a checkout page, and later asks whether the
// account is entitled. Bindings: LICENSING_URL, LICENSING_KEY (a service key; the service stores only its hash).

import { mayUse } from './invites.js';

export const PRODUCT = 'lightpost';
export const PLANS = { monthly: 'hosted-monthly', yearly: 'hosted-yearly' };
export const MAX_SITES = 3;

async function call(env, method, path, body, fetch = globalThis.fetch) {
  const res = await fetch(`${String(env.LICENSING_URL).replace(/\/+$/, '')}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.LICENSING_KEY}`, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error('licensing_error'), { status: res.status, code: data?.error ?? '' });
  return data;
}

export const configured = (env) => Boolean(env.LICENSING_URL && env.LICENSING_KEY);

/** This user's Licensing account, made on first use (the service keeps one per external reference). */
export async function accountFor(env, user, now, fetch) {
  const have = await env.CONTROL.prepare('SELECT account_id FROM billing WHERE user_id = ?').bind(user).first();
  if (have) return have.account_id;
  const made = await call(env, 'POST', '/v1/accounts', { external_ref: user }, fetch);
  await env.CONTROL.prepare('INSERT INTO billing (user_id, account_id, created) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING').bind(user, made.account_id, now).run();
  return (await env.CONTROL.prepare('SELECT account_id FROM billing WHERE user_id = ?').bind(user).first()).account_id;
}

/** What the account is entitled to now. Only the answers the editor needs. */
export async function entitlement(env, user, now, fetch) {
  const account = await accountFor(env, user, now, fetch);
  const e = await call(env, 'GET', `/v1/accounts/${encodeURIComponent(account)}/entitlement?product=${PRODUCT}`, undefined, fetch);
  const id = e.identity ?? {};
  const identity = { status: String(id.status ?? 'none'), error: id.error_code ?? null, attempts: Number(id.attempts ?? 0) };
  // Verified is final, so it is remembered: publishing does not ask the service every time.
  if (identity.status === 'verified') await env.CONTROL.prepare('UPDATE billing SET verified = 1 WHERE user_id = ?').bind(user).run();
  return { active: e.active === true, status: String(e.status ?? 'none'), plan: e.plan ?? null, until: e.expires_at ?? null, renews: e.auto_renew === true, identity, trial: e.trial ? { ends: e.trial.ends_at ?? null, feeCents: Number(e.trial.fee_cents) } : null };
}

export async function startIdentity(env, user, returnUrl, now, fetch) {
  const account = await accountFor(env, user, now, fetch);
  const out = await call(env, 'POST', '/v1/identity', { account_id: account, return_url: returnUrl }, fetch);
  return { url: out.url, status: out.status, attempts: out.attempts };
}

/**
 * May this site's owner publish? A site that has an owner goes live only when that account is approved and the owner's identity is
 * verified (IDENTITY_REQUIRED=off lifts this, for testing). Asked fresh once, then remembered.
 */
export async function mayPublish(env, siteId, now, fetch) {
  const owner = await env.CONTROL.prepare('SELECT o.user_id, b.verified FROM site_owners o LEFT JOIN billing b ON b.user_id = o.user_id WHERE o.site_id = ?').bind(siteId).first();
  if (!owner) return true; // a platform-made site has no account to verify
  // Publishing needs an approved account AND a verified owner; applying and the editor need neither.
  if (!(await mayUse(env, owner.user_id))) return false;
  if (env.IDENTITY_REQUIRED === 'off' || !configured(env)) return true;
  if (owner.verified === 1) return true;
  try { return (await entitlement(env, owner.user_id, now, fetch)).identity.status === 'verified'; } catch { return false; }
}

/** The verification fee and window a plan charges, read from the service's catalog (never copied into this repo), or null. */
export async function planTrial(env, plan, fetch) {
  const { plans } = await call(env, 'GET', `/v1/plans/${PRODUCT}`, undefined, fetch);
  const found = plans.find((p) => p.plan === PLANS[plan]);
  return found?.trial ? { cents: found.trial.fee_cents, currency: found.trial.currency, days: found.trial.days } : null;
}

export async function checkout(env, user, plan, urls, now, fetch, disclosure) {
  const account = await accountFor(env, user, now, fetch);
  const out = await call(env, 'POST', '/v1/checkout', { product: PRODUCT, plan: PLANS[plan], success_url: urls.success, cancel_url: urls.cancel, account_id: account, ...(disclosure && { disclosure }) }, fetch);
  return { url: out.url };
}

export async function portal(env, user, returnUrl, now, fetch) {
  const account = await accountFor(env, user, now, fetch);
  return { url: (await call(env, 'POST', '/v1/portal', { account_id: account, return_url: returnUrl }, fetch)).url };
}

/**
 * Keep a user's sites in step with what they pay for: a lapsed entitlement takes their sites offline
 * (status `lapsed`: nothing deleted), a renewed one brings back only the sites that billing took offline.
 * A site a moderator suspended stays suspended. Never changes anything unless the service answered.
 */
export async function syncSites(env, user, ent) {
  if (ent.active) await env.CONTROL.prepare("UPDATE sites SET status = 'active' WHERE status = 'lapsed' AND site_id IN (SELECT site_id FROM site_owners WHERE user_id = ?)").bind(user).run();
  else await env.CONTROL.prepare("UPDATE sites SET status = 'lapsed' WHERE status = 'active' AND site_id IN (SELECT site_id FROM site_owners WHERE user_id = ?)").bind(user).run();
}

/** The daily pass: every account with sites. One account failing never stops the rest. */
export async function syncAll(env, now, fetch) {
  if (!configured(env)) return [];
  const users = (await env.CONTROL.prepare('SELECT DISTINCT user_id FROM site_owners ORDER BY user_id').all()).results;
  const done = [];
  for (const { user_id: user } of users) {
    try { await syncSites(env, user, await entitlement(env, user, now, fetch)); done.push(user); } catch { /* try again tomorrow */ }
  }
  return done;
}
