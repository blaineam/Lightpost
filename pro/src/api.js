// The control API: sign in, subscribe, create a site, save, publish, roll back.
// It answers on the app host only. Every change needs the signed-in cookie and a
// custom header, which a page on another site cannot send.

import { randomId, sign, verify } from './crypto.js';
import { sendMail } from './mail.js';
import { PLANS, cleanSubdomain, isServing, planForPrice, statusFromStripe } from './plans.js';
import { PublishError, cleanPath, publish, rollback } from './publish.js';
import { audit, getJson, putJson, saveTenant, sitesOf, tenantForEmail } from './store.js';
import { checkoutUrl, portalUrl, verifyWebhook } from './stripe.js';

const DAY = 24 * 60 * 60 * 1000;
export const LIMITS = { draft: 4 * 1024 * 1024, upload: 25 * 1024 * 1024, signInsPerHour: 5 };
const COOKIE = 'lp_session';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (status, error) => json({ error }, status);

const cookieOf = (request, name) => (request.headers.get('cookie') ?? '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1] ?? '';

async function session(request, env, now) {
  const payload = await verify(env.SECRET, cookieOf(request, COOKIE), now);
  if (payload?.kind !== 'session') return null;
  const tenant = await getJson(env.META, `tenant:${payload.tenant}`);
  return tenant ? { tenant } : null;
}

const validEmail = (email) => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function signInStart(request, env, { fetcher, now }) {
  const body = await request.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!validEmail(email)) return fail(400, 'Enter a valid email address.');
  const hour = `signin:${email}:${Math.floor(now / 3_600_000)}`;
  const tries = Number(await env.META.get(hour)) || 0;
  if (tries >= LIMITS.signInsPerHour) return fail(429, 'Too many sign-in emails. Try again in an hour.');
  await env.META.put(hour, String(tries + 1), { expirationTtl: 7200 });
  const token = await sign(env.SECRET, { kind: 'link', email, exp: now + 15 * 60 * 1000 });
  const link = `https://${env.APP_HOST}/api/auth/verify?token=${encodeURIComponent(token)}`;
  await sendMail(env, { to: email, subject: 'Your Lightpost sign-in link', text: `Open this link to sign in. It works once for 15 minutes.\n\n${link}\n\nIf you did not ask for it, ignore this email.` }, fetcher);
  // The same answer whether or not the address has an account.
  return json({ ok: true });
}

async function signInFinish(request, env, { now }) {
  const token = new URL(request.url).searchParams.get('token');
  const payload = await verify(env.SECRET, token, now);
  if (payload?.kind !== 'link') return fail(400, 'That sign-in link has expired. Ask for a new one.');
  // A link works once.
  const used = `used:${payload.exp}:${payload.email}`;
  if (await env.META.get(used)) return fail(400, 'That sign-in link was already used. Ask for a new one.');
  await env.META.put(used, '1', { expirationTtl: 1800 });
  const tenant = await tenantForEmail(env, payload.email);
  const cookie = await sign(env.SECRET, { kind: 'session', tenant: tenant.id, exp: now + 30 * DAY });
  return new Response(null, {
    status: 302,
    headers: { location: '/', 'set-cookie': `${COOKIE}=${cookie}; Max-Age=${30 * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store' },
  });
}

async function createSite(request, env, { tenant, now }) {
  if (!isServing(tenant)) return fail(402, 'Subscribe to create a site.');
  const body = await request.json().catch(() => ({}));
  const subdomain = cleanSubdomain(body.subdomain);
  if (!subdomain) return fail(400, 'Choose a name of 3 to 40 letters, numbers or single dashes.');
  const plan = PLANS[tenant.plan] ?? PLANS.starter;
  const ids = (await getJson(env.META, `tsites:${tenant.id}`)) ?? [];
  if (ids.length >= plan.sites) return fail(402, `Your ${plan.label} plan includes ${plan.sites} site${plan.sites === 1 ? '' : 's'}.`);
  const host = `${subdomain}.${env.SITES_DOMAIN}`;
  const claim = `claim:${host}`;
  if ((await env.META.get(claim)) || (await env.META.get(`host:${host}`))) return fail(409, 'That address is taken.');
  await env.META.put(claim, tenant.id);
  const site = { id: `s_${randomId()}`, tenant: tenant.id, name: String(body.name ?? subdomain).slice(0, 80), subdomain, status: 'active', current: '', versions: [], created: now };
  await putJson(env.META, `site:${site.id}`, site);
  await putJson(env.META, `tsites:${tenant.id}`, [...ids, site.id]);
  await audit(env, tenant.id, 'site-created', { site: site.id, subdomain });
  return json({ site }, 201);
}

async function billing(request, env, kind, { tenant, fetcher }) {
  const returnUrl = `https://${env.APP_HOST}/`;
  if (kind === 'portal') {
    if (!tenant.stripeCustomer) return fail(400, 'There is no subscription to manage yet.');
    return json({ url: await portalUrl(env, { customer: tenant.stripeCustomer, returnUrl }, fetcher) });
  }
  const body = await request.json().catch(() => ({}));
  const price = JSON.parse(env.PRICES ?? '{}')[`${body.plan}_${body.interval === 'year' ? 'year' : 'month'}`];
  if (!price) return fail(400, 'Choose a plan.');
  return json({ url: await checkoutUrl(env, { tenant, email: tenant.email, price, returnUrl }, fetcher) });
}

/** What a Stripe event means for the account it belongs to. */
async function applyEvent(env, event) {
  const object = event.data?.object ?? {};
  let tenantId = object.client_reference_id || object.metadata?.tenant || '';
  if (!tenantId && object.customer) tenantId = (await env.META.get(`cust:${object.customer}`)) ?? '';
  const tenant = tenantId ? await getJson(env.META, `tenant:${tenantId}`) : null;
  if (!tenant) return;
  if (event.type === 'checkout.session.completed') {
    tenant.stripeCustomer = object.customer || tenant.stripeCustomer;
    tenant.stripeSub = object.subscription || tenant.stripeSub;
    if (object.payment_status === 'paid' || object.payment_status === 'no_payment_required') tenant.status = 'active';
    if (tenant.stripeCustomer) await env.META.put(`cust:${tenant.stripeCustomer}`, tenant.id);
  } else if (event.type.startsWith('customer.subscription.')) {
    tenant.stripeCustomer = object.customer || tenant.stripeCustomer;
    tenant.stripeSub = object.id || tenant.stripeSub;
    tenant.status = event.type.endsWith('.deleted') ? 'paused' : statusFromStripe(object.status);
    const plan = planForPrice(JSON.parse(env.PRICES ?? '{}'), object.items?.data?.[0]?.price?.id);
    if (plan) tenant.plan = plan;
    if (tenant.stripeCustomer) await env.META.put(`cust:${tenant.stripeCustomer}`, tenant.id);
  } else return;
  await saveTenant(env, tenant);
  await audit(env, tenant.id, 'billing', { event: event.type, status: tenant.status, plan: tenant.plan });
}

async function webhook(request, env, { now }) {
  const body = await request.text();
  if (!(await verifyWebhook(body, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, now))) return fail(400, 'Bad signature.');
  const event = JSON.parse(body);
  if (await env.META.get(`evt:${event.id}`)) return json({ ok: true, duplicate: true });
  await applyEvent(env, event);
  await env.META.put(`evt:${event.id}`, '1', { expirationTtl: 7 * 86400 });
  return json({ ok: true });
}

async function ownSite(env, tenant, id) {
  const site = await getJson(env.META, `site:${id}`);
  return site?.tenant === tenant.id ? site : null;
}

async function saveDraft(request, env, site) {
  const text = await request.text();
  if (text.length > LIMITS.draft) return fail(413, 'The site is too large to save.');
  try {
    JSON.parse(text);
  } catch {
    return fail(400, 'That is not a site document.');
  }
  await env.SITES.put(`drafts/${site.id}/site.json`, text);
  return json({ ok: true });
}

async function saveContent(request, env, site, path) {
  const clean = cleanPath(path);
  if (!clean) return fail(400, 'That file name is not allowed.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > LIMITS.upload) return fail(413, 'That file is too large.');
  await env.SITES.put(`drafts/${site.id}/content/${clean}`, bytes);
  return json({ ok: true });
}

/** Route one request. `deps` lets tests supply a pretend clock and network. */
export async function handle(request, env, deps = {}) {
  const ctx = { fetcher: deps.fetch ?? fetch, now: deps.now ?? Date.now() };
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  try {
    if (method === 'POST' && path === '/webhooks/stripe') return await webhook(request, env, ctx);
    if (method === 'POST' && path === '/api/auth/start') return await signInStart(request, env, ctx);
    if (method === 'GET' && path === '/api/auth/verify') return await signInFinish(request, env, ctx);
    if (!path.startsWith('/api/')) return fail(404, 'Not found.');

    const who = await session(request, env, ctx.now);
    if (!who) return fail(401, 'Sign in first.');
    const tenant = who.tenant;
    if (method === 'POST' && path === '/api/auth/logout') {
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax` });
    }
    if (method !== 'GET' && request.headers.get('x-lightpost') !== '1') return fail(403, 'Missing request header.');

    if (method === 'GET' && path === '/api/me') {
      const { stripeCustomer, stripeSub, ...safe } = tenant;
      return json({ tenant: { ...safe, plan: PLANS[tenant.plan]?.label ?? '', subscribed: Boolean(stripeCustomer) }, sites: await sitesOf(env, tenant.id) });
    }
    if (method === 'POST' && path === '/api/sites') return await createSite(request, env, { ...ctx, tenant });
    if (method === 'POST' && path === '/api/billing/checkout') return await billing(request, env, 'checkout', { ...ctx, tenant });
    if (method === 'POST' && path === '/api/billing/portal') return await billing(request, env, 'portal', { ...ctx, tenant });

    const match = /^\/api\/sites\/(s_[\w-]+)\/(draft|publish|rollback|content\/.+)$/.exec(path);
    if (!match) return fail(404, 'Not found.');
    const site = await ownSite(env, tenant, match[1]);
    if (!site) return fail(404, 'Not found.');
    const [, , action] = match;
    if (method === 'GET' && action === 'draft') {
      const draft = await env.SITES.get(`drafts/${site.id}/site.json`);
      return draft ? new Response(draft.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }) : fail(404, 'Nothing saved yet.');
    }
    if (method === 'PUT' && action === 'draft') return await saveDraft(request, env, site);
    if (method === 'PUT' && action.startsWith('content/')) return await saveContent(request, env, site, decodeURIComponent(action.slice(8)));
    if (method === 'POST' && action === 'publish') {
      if (!isServing(tenant)) return fail(402, 'Your subscription is not active. Renew it to publish.');
      const done = await publish(env, site, tenant, { now: ctx.now });
      return json({ version: done.version, url: `https://${site.subdomain}.${env.SITES_DOMAIN}/`, missing: done.missing });
    }
    if (method === 'POST' && action === 'rollback') {
      const body = await request.json().catch(() => ({}));
      const next = await rollback(env, site, tenant, body.version);
      return json({ version: next.current });
    }
    return fail(404, 'Not found.');
  } catch (error) {
    if (error instanceof PublishError) return fail(error.status, error.message);
    return fail(500, 'Something went wrong on our side. Try again in a moment.');
  }
}
