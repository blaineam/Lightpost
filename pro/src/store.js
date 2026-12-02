// Small helpers over the Worker bindings. META is a key-value namespace for
// accounts and sites, SITES is the object bucket for drafts and published files.
// Keys:
//   user:<email>            { tenant }
//   tenant:<id>             { id, email, status, plan, stripeCustomer, stripeSub }
//   cust:<stripe customer>  tenant id
//   site:<id>               { id, tenant, name, domain, status, current, versions, published }
//   domain:<name>           { site, tenant, status, expires, hostname, registrarRef }
//   tsites:<tenant id>      [site ids]
//   host:<hostname>         { site, tenant }
//   evt:<stripe event id>   "1"   (so a repeated webhook is ignored)

import { randomId } from './crypto.js';

export const getJson = async (kv, key, cacheTtl) => (await kv.get(key, cacheTtl ? { type: 'json', cacheTtl } : { type: 'json' })) ?? null;
export const putJson = (kv, key, value, options) => kv.put(key, JSON.stringify(value), options);

export const newTenant = (email) => ({ id: `t_${randomId()}`, email, status: 'new', plan: '', stripeCustomer: '', stripeSub: '', created: Date.now() });

/** Find the person's account, making one the first time they sign in. */
export async function tenantForEmail(env, email) {
  const user = await getJson(env.META, `user:${email}`);
  if (user) return getJson(env.META, `tenant:${user.tenant}`);
  const tenant = newTenant(email);
  await putJson(env.META, `tenant:${tenant.id}`, tenant);
  await putJson(env.META, `user:${email}`, { tenant: tenant.id });
  return tenant;
}

export const saveTenant = (env, tenant) => putJson(env.META, `tenant:${tenant.id}`, tenant);

/** A record of something that matters later: billing changes, takedowns, publishes. */
export const audit = (env, tenant, kind, detail = {}) =>
  putJson(env.META, `audit:${tenant}:${Date.now()}:${randomId(3)}`, { kind, at: Date.now(), ...detail }, { expirationTtl: 60 * 60 * 24 * 400 });

export async function sitesOf(env, tenantId) {
  const ids = (await getJson(env.META, `tsites:${tenantId}`)) ?? [];
  return (await Promise.all(ids.map((id) => getJson(env.META, `site:${id}`)))).filter(Boolean);
}

/** Every object key under a prefix, following the bucket's pages. */
export async function listAll(bucket, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}
