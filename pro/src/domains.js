// Domains: every site lives on a domain its owner chooses. We search, charge the
// card, register it in the owner's name at Cloudflare, make its zone and attach
// the Worker (Cloudflare adds the DNS records and the certificate). Each outside
// service sits behind a small adapter (see services.js), so these steps are the
// same in tests and live.
//
//   registrar.check(domain)             -> { available, cost, renewal, currency }   cents per year
//   registrar.register(domain, contact) -> { ref, expires|null }
//   registrar.info(domain)              -> { status, expires, autoRenew }
//   registrar.renew(domain)             -> { expires }       (auto-renew; we only confirm)
//   registrar.setAutoRenew(domain, on)  -> void
//   edge.addHostnames(domain)           -> void    zone + apex + www; throws until the zone is active
//   edge.status(hostname)               -> 'pending' | 'active'
//   payments.charge(tenant, { cents, currency, description, key }) -> { id }
//   payments.refund(id)                 -> void

import { randomId } from './crypto.js';
import { PLANS, cleanDomain, isServing } from './plans.js';
import { audit, getJson, putJson, saveTenant } from './store.js';

export class DomainError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const SUGGEST = ['com', 'net', 'org', 'co', 'io'];
const DAY = 86_400_000;

/** What we charge for a year: the registrar's price plus our margin, never less than a minimum fee. */
export function priceFor(env, cost) {
  const percent = Number(env.DOMAIN_MARGIN_PERCENT ?? 15);
  const fee = Number(env.DOMAIN_MIN_FEE_CENTS ?? 300);
  return Math.ceil(cost * (1 + percent / 100)) + fee;
}

/** Availability and price of what was typed, and of a few other endings for the same name. */
export async function searchDomains(env, svc, input) {
  const first = cleanDomain(input);
  const label = (first || String(input ?? '').toLowerCase().replace(/^www\./, '').split('.')[0]).replace(/[^a-z0-9-]/g, '');
  const names = [...new Set([first, ...SUGGEST.map((t) => cleanDomain(`${label}.${t}`))].filter(Boolean))].slice(0, 6);
  if (!names.length) throw new DomainError('Type the name you want, like juniperbakery.com.');
  const results = await Promise.all(names.map(async (domain) => {
    const taken = await env.META.get(`domain:${domain}`);
    if (taken) return { domain, available: false };
    try {
      const quote = await svc.registrar.check(domain);
      return quote.available ? { domain, available: true, cents: priceFor(env, quote.cost), currency: quote.currency } : { domain, available: false };
    } catch {
      return { domain, available: false, unknown: true };
    }
  }));
  return results;
}

const CONTACT_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'postalCode', 'country'];

/** The registrant details the registry requires, trimmed, or an error naming what is missing. */
export function cleanContact(input, email) {
  const contact = {};
  for (const field of CONTACT_FIELDS) contact[field] = String(input?.[field] ?? (field === 'email' ? email : '')).trim().slice(0, 120);
  contact.state = String(input?.state ?? '').trim().slice(0, 60);
  contact.organization = String(input?.organization ?? '').trim().slice(0, 120);
  const missing = CONTACT_FIELDS.filter((f) => !contact[f]);
  if (missing.length) throw new DomainError(`The domain registration needs: ${missing.join(', ')}.`);
  if (!/^[A-Za-z]{2}$/.test(contact.country)) throw new DomainError('Use a two-letter country code, like US.');
  contact.country = contact.country.toUpperCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new DomainError('The registrant needs a working email address.');
  return contact;
}

/** Attach the site to its domain. Safe to repeat. */
export async function connect(env, svc, site) {
  await svc.edge.addHostnames(site.domain);
  const record = (await getJson(env.META, `domain:${site.domain}`)) ?? {};
  await putJson(env.META, `domain:${site.domain}`, { ...record, status: 'connecting' });
  const next = { ...site, domainStatus: 'connecting' };
  await putJson(env.META, `site:${site.id}`, next);
  return next;
}

/** Buy the domain and create the site on it. */
export async function createSite(env, svc, tenant, body, now = Date.now()) {
  if (!isServing(tenant)) throw new DomainError('Subscribe to create a site.', 402);
  const domain = cleanDomain(body.domain);
  if (!domain) throw new DomainError('Enter a domain like juniperbakery.com.');
  const plan = PLANS[tenant.plan] ?? PLANS.starter;
  const ids = (await getJson(env.META, `tsites:${tenant.id}`)) ?? [];
  if (ids.length >= plan.sites) throw new DomainError(`Your ${plan.label} plan includes ${plan.sites} site${plan.sites === 1 ? '' : 's'}.`, 402);
  const contact = cleanContact(body.contact, tenant.email);
  if (await env.META.get(`domain:${domain}`)) throw new DomainError('That domain is taken.', 409);

  const quote = await svc.registrar.check(domain);
  if (!quote.available) throw new DomainError('That domain is not available.', 409);
  const cents = priceFor(env, quote.cost);
  // The price the customer was shown must still hold; if not they are asked again.
  if (body.expectCents !== undefined && Number(body.expectCents) !== cents) throw new DomainError(`The price changed to ${(cents / 100).toFixed(2)}. Check it and try again.`, 409);

  // Hold the name for this customer while money moves.
  await putJson(env.META, `domain:${domain}`, { tenant: tenant.id, status: 'buying', started: now }, { expirationTtl: 3600 });
  let payment;
  try {
    payment = await svc.payments.charge(tenant, { cents, currency: quote.currency, description: `Domain ${domain}, 1 year`, key: `domain-${tenant.id}-${domain}` });
  } catch (error) {
    await env.META.delete(`domain:${domain}`);
    throw new DomainError(`The card could not be charged: ${error.message}`, 402);
  }
  let registered;
  try {
    registered = await svc.registrar.register(domain, contact);
  } catch (error) {
    await svc.payments.refund(payment.id);
    await env.META.delete(`domain:${domain}`);
    await audit(env, tenant.id, 'domain-failed', { domain, reason: error.message });
    throw new DomainError('The domain could not be registered, so nothing was charged. Try another name.', 502);
  }
  const site = { id: `s_${randomId()}`, tenant: tenant.id, name: String(body.name ?? domain).slice(0, 80), domain, domainStatus: 'registered', status: 'active', current: '', versions: [], created: now };
  await putJson(env.META, `domain:${domain}`, { site: site.id, tenant: tenant.id, status: 'registered', expires: registered.expires ?? '', ref: registered.ref, autoRenew: true, payment: payment.id });
  await putJson(env.META, `site:${site.id}`, site);
  await putJson(env.META, `tsites:${tenant.id}`, [...ids, site.id]);
  await audit(env, tenant.id, 'domain-bought', { domain, cents, site: site.id });
  // Registered and paid for. If the wiring fails, the owner keeps the domain and can retry.
  try {
    return { site: await connect(env, svc, site), cents };
  } catch (error) {
    await audit(env, tenant.id, 'domain-connect-failed', { domain, reason: error.message });
    const retry = { ...site, domainStatus: 'needs-retry' };
    await putJson(env.META, `site:${site.id}`, retry);
    return { site: retry, cents, warning: 'The domain is yours, but connecting it did not finish. Try again in a minute.' };
  }
}

/** Move a new domain along: finish connecting it, learn its expiry, and see if its certificate is ready. */
export async function refresh(env, svc, site) {
  if (site.domainStatus === 'live') return site;
  let current = site;
  if (current.domainStatus === 'registered' || current.domainStatus === 'needs-retry') {
    try {
      current = await connect(env, svc, current);
    } catch {
      // Cloudflare is still setting the domain up; try again on the next check.
      return current;
    }
  }
  const record = (await getJson(env.META, `domain:${site.domain}`)) ?? {};
  if (!record.expires) {
    const info = await svc.registrar.info(site.domain).catch(() => null);
    if (info?.expires) await putJson(env.META, `domain:${site.domain}`, { ...record, expires: info.expires });
  }
  const [apex, www] = await Promise.all([svc.edge.status(site.domain), svc.edge.status(`www.${site.domain}`)]);
  const status = apex === 'active' && www === 'active' ? 'live' : 'connecting';
  if (status === current.domainStatus) return current;
  const next = { ...current, domainStatus: status };
  await putJson(env.META, `site:${site.id}`, next);
  const latest = (await getJson(env.META, `domain:${site.domain}`)) ?? {};
  await putJson(env.META, `domain:${site.domain}`, { ...latest, status });
  return next;
}

/**
 * Another registrar needs a code Cloudflare only issues in its dashboard, so the
 * request is queued for staff and the owner is told when to expect it. Cloudflare
 * does not allow a transfer in the first 60 days after registration.
 */
export async function transferCode(env, svc, site, tenant, now = Date.now()) {
  const code = await svc.registrar.authCode(site.domain);
  await putJson(env.META, `transfer:${site.domain}`, { tenant: tenant.id, email: tenant.email, requested: now });
  await audit(env, tenant.id, 'transfer-requested', { domain: site.domain });
  const earliest = site.created + 60 * DAY;
  return code ? { code } : { queued: true, notBefore: now < earliest ? earliest : null };
}

/**
 * Daily job. Cloudflare renews on its own near the expiry date, at its cost, so
 * the owner is charged about 30 days ahead, once per expiry. If the owner's
 * subscription has lapsed, auto-renew is switched off so we do not pay for a
 * domain they stopped paying for; it stays theirs until it expires and can still
 * be transferred out. Paying again switches it back on.
 */
export async function renewDue(env, svc, now = Date.now()) {
  const list = await env.META.list({ prefix: 'domain:' });
  const done = [];
  for (const { name } of list.keys) {
    const record = await getJson(env.META, name);
    if (!record?.tenant || !record.expires || record.status === 'buying') continue;
    const tenant = await getJson(env.META, `tenant:${record.tenant}`);
    const domain = name.slice('domain:'.length);
    const serving = isServing(tenant);
    if (serving !== (record.autoRenew !== false)) {
      try {
        await svc.registrar.setAutoRenew(domain, serving);
        await putJson(env.META, name, { ...record, autoRenew: serving });
      } catch (error) {
        await audit(env, record.tenant, 'auto-renew-change-failed', { domain, reason: error.message });
      }
      continue;
    }
    if (!serving || Date.parse(record.expires) - now > 30 * DAY || record.paidThrough === record.expires) continue;
    try {
      const quote = await svc.registrar.check(domain).catch(() => null);
      const cost = quote?.renewal ?? quote?.cost ?? Number(env.DOMAIN_RENEW_FALLBACK_CENTS ?? 2000);
      const cents = priceFor(env, cost);
      const payment = await svc.payments.charge(tenant, { cents, currency: quote?.currency ?? 'usd', description: `Domain ${domain}, renewal`, key: `renew-${domain}-${record.expires}` });
      await putJson(env.META, name, { ...record, paidThrough: record.expires, payment: payment.id });
      await audit(env, tenant.id, 'domain-renewal-charged', { domain, cents });
      done.push(domain);
    } catch (error) {
      await audit(env, tenant.id, 'domain-renew-failed', { domain, reason: error.message });
      tenant.renewalProblem = domain;
      await saveTenant(env, tenant);
    }
  }
  return done;
}

/** After Cloudflare renews, record the new date. Run daily with renewDue. */
export async function syncExpiry(env, svc) {
  const list = await env.META.list({ prefix: 'domain:' });
  for (const { name } of list.keys) {
    const record = await getJson(env.META, name);
    if (!record?.expires || !record.paidThrough || record.paidThrough !== record.expires) continue;
    const info = await svc.registrar.info(name.slice('domain:'.length)).catch(() => null);
    if (info?.expires && info.expires !== record.expires) await putJson(env.META, name, { ...record, expires: info.expires });
  }
}
