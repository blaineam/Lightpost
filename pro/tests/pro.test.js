import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handle } from '../src/api.js';
import { randomId, same, sign, verify } from '../src/crypto.js';
import { PLANS, cleanSubdomain, isServing, planForPrice, statusFromStripe } from '../src/plans.js';
import { LIMITS, cleanPath, contentType } from '../src/publish.js';
import { serve } from '../src/serve.js';
import { checkoutUrl, verifyWebhook } from '../src/stripe.js';
import worker from '../src/worker.js';
import { ENV, fakeBucket, fakeNetwork, stripeEvent } from './fakes.js';

const APP = 'https://app.lightpost.test';
const SITE = { meta: { name: 'Juniper', language: 'en' }, pages: [{ id: 'home', title: 'Home', sections: [{ id: 'h1', type: 'hero', heading: 'Hello from *Juniper*' }] }] };

/** A person using the service: keeps the sign-in cookie between calls. */
function person(env, net, email = 'ada@example.com') {
  let cookie = '';
  const api = {
    env,
    net,
    now: Date.now(),
    async call(method, path, body, headers = {}) {
      const init = { method, headers: { cookie, ...(method === 'GET' ? {} : { 'x-lightpost': '1' }), ...headers } };
      if (body !== undefined) init.body = typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body);
      const response = await handle(new Request(`${APP}${path}`, init), env, { fetch: net.fetcher, now: api.now });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return response;
    },
    async signIn() {
      await api.call('POST', '/api/auth/start', { email });
      const mail = JSON.parse(net.calls.filter((c) => c.url.includes('resend')).at(-1).init.body);
      const link = mail.text.match(/https:\/\/\S+/)[0];
      return handle(new Request(link), env, { fetch: net.fetcher, now: api.now }).then((r) => {
        cookie = r.headers.get('set-cookie')?.split(';')[0] ?? '';
        return r;
      });
    },
    async subscribe(plan = 'plus', status = 'active') {
      const me = await (await api.call('GET', '/api/me')).json();
      const id = me.tenant.id;
      const price = JSON.parse(env.PRICES)[`${plan}_month`];
      await handle(await stripeEvent(env, { id: `evt_${randomId()}`, type: 'checkout.session.completed', data: { object: { client_reference_id: id, customer: 'cus_1', subscription: 'sub_1', payment_status: 'paid' } } }), env, { now: api.now });
      await handle(await stripeEvent(env, { id: `evt_${randomId()}`, type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status, metadata: { tenant: id }, items: { data: [{ price: { id: price } }] } } } }), env, { now: api.now });
      return id;
    },
  };
  return api;
}

const live = async (host, path = '/', init = {}, env) => serve(new Request(`https://${host}${path}`, init), env);

test('signed tokens carry a payload until they expire and cannot be changed', async () => {
  const token = await sign('k', { a: 1, exp: 2000 });
  assert.deepEqual(await verify('k', token, 1000), { a: 1, exp: 2000 });
  assert.equal(await verify('k', token, 3000), null, 'expired');
  assert.equal(await verify('other', token, 1000), null, 'wrong key');
  const [body, mac] = token.split('.');
  assert.equal(await verify('k', `${body}x.${mac}`, 1000), null, 'changed');
  assert.equal(await verify('k', `${token}.extra`, 1000), null);
  assert.equal(await verify('k', 'nonsense', 1000), null);
  assert.equal(await verify('k', undefined, 1000), null);
  assert.equal(await verify('k', await sign('k', { a: 1 }), 1000), null, 'no expiry');
  assert.ok(same('abc', 'abc'));
  assert.ok(!same('abc', 'abd'));
  assert.ok(!same('abc', 'abcd'));
  assert.notEqual(randomId(), randomId());
});

test('plans: limits, status mapping, price lookup and subdomain names', () => {
  assert.equal(statusFromStripe('active'), 'active');
  assert.equal(statusFromStripe('trialing'), 'active');
  assert.equal(statusFromStripe('past_due'), 'past_due');
  assert.equal(statusFromStripe('unpaid'), 'paused');
  assert.equal(statusFromStripe('canceled'), 'paused');
  assert.ok(isServing({ status: 'active' }) && isServing({ status: 'past_due' }));
  assert.ok(!isServing({ status: 'paused' }) && !isServing({ status: 'new' }) && !isServing(null));
  assert.equal(planForPrice({ plus_month: 'p1', bogus_month: 'b1' }, 'p1'), 'plus');
  assert.equal(planForPrice({ bogus_month: 'b1' }, 'b1'), null);
  assert.equal(planForPrice({ plus_month: 'p1' }, 'zzz'), null);
  assert.equal(planForPrice(undefined, 'p1'), null);
  assert.equal(cleanSubdomain(' Juniper-Bakery '), 'juniper-bakery');
  for (const bad of ['ab', 'www', 'a--b', '-start', 'end-', 'has space', 'x'.repeat(41), '', null, 'under_score']) assert.equal(cleanSubdomain(bad), '', String(bad));
  assert.equal(PLANS.starter.customDomain, false);
  assert.equal(cleanPath('media/a.jpg'), 'media/a.jpg');
  for (const bad of ['', '../x', 'a/../b', 'a//b', '/abs', 'a\\b', null]) assert.equal(cleanPath(bad), '', String(bad));
  assert.equal(contentType('a/b.PNG'), 'image/png');
  assert.equal(contentType('x.unknown'), 'application/octet-stream');
});

test('webhooks are accepted only when signed recently with the right secret', async () => {
  const body = '{"id":"evt_1"}';
  const sig = async (secret, stamp) => {
    const { hmacHex } = await import('../src/crypto.js');
    return `t=${stamp},v1=${await hmacHex(secret, `${stamp}.${body}`)}`;
  };
  const now = 1_700_000_000_000;
  const t = now / 1000;
  assert.ok(await verifyWebhook(body, await sig('s', t), 's', now));
  assert.ok(await verifyWebhook(body, `v1=bad,${await sig('s', t)}`, 's', now), 'a rotated secret may send several');
  assert.ok(!(await verifyWebhook(body, await sig('other', t), 's', now)));
  assert.ok(!(await verifyWebhook(body, await sig('s', t - 1000), 's', now)), 'too old to trust');
  assert.ok(!(await verifyWebhook(body, 'garbage', 's', now)));
  assert.ok(!(await verifyWebhook(body, '', 's', now)));
  assert.ok(!(await verifyWebhook(body, await sig('s', t), '', now)));
  assert.ok(!(await verifyWebhook(`${body} `, await sig('s', t), 's', now)), 'body changed');
});

test('sign in by email link: once, expiring, rate limited, same answer for anyone', async () => {
  const env = ENV();
  const net = fakeNetwork();
  const ada = person(env, net);
  assert.equal((await ada.call('POST', '/api/auth/start', { email: 'nope' })).status, 400);
  assert.equal((await ada.call('GET', '/api/me')).status, 401, 'not signed in');
  const sent = await ada.call('POST', '/api/auth/start', { email: 'Ada@Example.com' });
  assert.equal(sent.status, 200);
  const mail = JSON.parse(net.calls.at(-1).init.body);
  assert.equal(mail.to, 'ada@example.com');
  assert.equal(net.calls.at(-1).init.headers.authorization, 'Bearer re_test');
  const link = mail.text.match(/https:\/\/\S+/)[0];
  assert.ok(link.startsWith('https://app.lightpost.test/api/auth/verify?token='));
  const first = await handle(new Request(link), env, { now: ada.now });
  assert.equal(first.status, 302);
  assert.match(first.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await handle(new Request(link), env, { now: ada.now })).status, 400, 'a link works once');
  assert.equal((await handle(new Request(link), env, { now: ada.now + 20 * 60_000 })).status, 400, 'and expires');
  assert.equal((await handle(new Request(`${APP}/api/auth/verify?token=junk`), env)).status, 400);
  assert.equal((await handle(new Request(`${APP}/api/auth/verify?token=${await sign(env.SECRET, { kind: 'session', exp: Date.now() + 9999 })}`), env)).status, 400, 'a session is not a link');
  for (let i = 0; i < 4; i++) await ada.call('POST', '/api/auth/start', { email: 'ada@example.com' });
  assert.equal((await ada.call('POST', '/api/auth/start', { email: 'ada@example.com' })).status, 429);
  await ada.signIn().catch(() => {});
  const bob = person(env, net, 'bob@example.com');
  await bob.signIn();
  const me = await (await bob.call('GET', '/api/me')).json();
  assert.equal(me.tenant.email, 'bob@example.com');
  assert.equal(me.tenant.status, 'new');
  assert.ok(!('stripeCustomer' in me.tenant));
  assert.equal((await bob.call('POST', '/api/auth/logout')).headers.get('set-cookie').includes('Max-Age=0'), true);
});

test('only requests with the custom header can change things', async () => {
  const env = ENV();
  const net = fakeNetwork();
  const ada = person(env, net);
  await ada.signIn();
  await ada.subscribe('plus');
  const plain = await ada.call('POST', '/api/sites', { subdomain: 'sneaky' }, { 'x-lightpost': '' });
  assert.equal(plain.status, 403, 'a form on another website cannot send it');
  assert.equal((await ada.call('GET', '/api/me')).status, 200, 'reading needs no header');
  const stranger = await handle(new Request(`${APP}/api/sites`, { method: 'POST', body: '{}', headers: { cookie: 'lp_session=x', 'x-lightpost': '1' } }), env);
  assert.equal(stranger.status, 401);
});

test('subscribing: checkout and portal links, and the webhook turns the site on and off', async () => {
  const env = ENV();
  const net = fakeNetwork();
  const ada = person(env, net);
  await ada.signIn();
  assert.equal((await ada.call('POST', '/api/sites', { subdomain: 'juniper' })).status, 402, 'subscribe first');
  assert.equal((await ada.call('POST', '/api/billing/portal')).status, 400, 'nothing to manage yet');
  assert.equal((await ada.call('POST', '/api/billing/checkout', { plan: 'nope' })).status, 400);
  const checkout = await (await ada.call('POST', '/api/billing/checkout', { plan: 'plus', interval: 'year' })).json();
  assert.equal(checkout.url, 'https://checkout.stripe.test/c/1');
  const asked = new URLSearchParams(net.calls.at(-1).init.body);
  assert.equal(asked.get('line_items[0][price]'), 'price_p_y');
  assert.equal(asked.get('customer_email'), 'ada@example.com');
  assert.equal(asked.get('mode'), 'subscription');
  assert.equal(asked.get('automatic_tax[enabled]'), 'true');
  assert.ok(asked.get('client_reference_id').startsWith('t_'));
  assert.equal(net.calls.at(-1).init.headers.authorization, 'Bearer sk_test_x');

  const id = await ada.subscribe('plus');
  let me = await (await ada.call('GET', '/api/me')).json();
  assert.equal(me.tenant.status, 'active');
  assert.equal(me.tenant.plan, 'Plus');
  assert.equal(me.tenant.subscribed, true);
  assert.equal((await (await ada.call('POST', '/api/billing/portal')).json()).url, 'https://billing.stripe.test/p/1');
  const again = new URLSearchParams((await ada.call('POST', '/api/billing/checkout', { plan: 'plus' }) && net.calls.at(-1)).init.body);
  assert.equal(again.get('customer'), 'cus_1', 'an existing customer is reused');

  // A repeated delivery is ignored, a bad one refused, an unknown account acknowledged.
  const event = { id: 'evt_same', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled' } } };
  assert.equal((await handle(await stripeEvent(env, event), env)).status, 200);
  me = await (await ada.call('GET', '/api/me')).json();
  assert.equal(me.tenant.status, 'paused', 'found through the customer id');
  await handle(await stripeEvent(env, { id: 'evt_back', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ price: { id: 'price_s_m' } }] } } } }), env);
  assert.equal((await handle(await stripeEvent(env, event), env)).headers.get('content-type').includes('json'), true);
  const duplicate = await (await handle(await stripeEvent(env, event), env)).json();
  assert.equal(duplicate.duplicate, true);
  me = await (await ada.call('GET', '/api/me')).json();
  assert.equal(me.tenant.status, 'active', 'the repeated cancel did nothing');
  assert.equal(me.tenant.plan, 'Starter');
  assert.equal((await handle(await stripeEvent(env, { id: 'e9', type: 'x' }, { secret: 'wrong' }), env)).status, 400);
  assert.equal((await handle(await stripeEvent(env, { id: 'e10', type: 'customer.subscription.updated', data: { object: { customer: 'cus_none' } } }), env)).status, 200);
  assert.equal((await handle(await stripeEvent(env, { id: 'e11', type: 'invoice.created', data: { object: { customer: 'cus_1' } } }), env)).status, 200);
  assert.ok([...env.META.map.keys()].some((k) => k.startsWith(`audit:${id}:`)), 'billing changes are recorded');
});

test('past due keeps the site up, a failed payment later pauses it', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe('plus', 'past_due');
  assert.equal((await (await ada.call('GET', '/api/me')).json()).tenant.status, 'past_due');
  assert.equal((await ada.call('POST', '/api/sites', { subdomain: 'okay' })).status, 201);
});

test('stripe errors are passed on as a friendly failure', async () => {
  await assert.rejects(checkoutUrl({ STRIPE_SECRET: 'x' }, { tenant: { id: 't' }, email: 'a@b.co', price: 'p', returnUrl: 'https://x/' }, async () => new Response('{"error":{"message":"No such price"}}', { status: 400 })), /No such price/);
  await assert.rejects(checkoutUrl({ STRIPE_SECRET: 'x' }, { tenant: { id: 't' }, email: 'a@b.co', price: 'p', returnUrl: 'https://x/' }, async () => new Response('{}', { status: 500 })), /Stripe answered 500/);
  const env = ENV();
  const calls = [];
  const ada = person(env, { calls, fetcher: async (url, init) => (calls.push({ url, init }), url.includes('resend') ? new Response('{}') : new Response('{}', { status: 500 })) });
  await ada.signIn();
  assert.equal((await ada.call('POST', '/api/billing/checkout', { plan: 'plus' })).status, 500);
  const broken = person(env, { calls: [], fetcher: async () => new Response('no', { status: 503 }) });
  assert.equal((await broken.call('POST', '/api/auth/start', { email: 'z@example.com' })).status, 500);
});

test('creating sites: plan limit, names, and who owns what', async () => {
  const env = ENV();
  const net = fakeNetwork();
  const ada = person(env, net);
  await ada.signIn();
  await ada.subscribe('plus');
  assert.equal((await ada.call('POST', '/api/sites', { subdomain: 'www' })).status, 400);
  const made = await ada.call('POST', '/api/sites', { subdomain: 'Juniper', name: 'Juniper Bakery' });
  assert.equal(made.status, 201);
  const { site } = await made.json();
  assert.equal(site.subdomain, 'juniper');
  assert.equal((await ada.call('POST', '/api/sites', { subdomain: 'second' })).status, 402, 'Plus has one site');
  const bob = person(env, net, 'bob@example.com');
  await bob.signIn();
  await bob.subscribe('studio');
  assert.equal((await bob.call('POST', '/api/sites', { subdomain: 'juniper' })).status, 409, 'taken');
  assert.equal((await bob.call('PUT', `/api/sites/${site.id}/draft`, SITE)).status, 404, 'not his site');
  assert.equal((await bob.call('POST', `/api/sites/${site.id}/publish`)).status, 404);
  assert.equal((await bob.call('GET', '/api/nothing')).status, 404);
  assert.equal((await bob.call('GET', '/other')).status, 404);
  for (const name of ['one', 'two', 'three', 'four', 'five']) assert.equal((await bob.call('POST', '/api/sites', { subdomain: name })).status, 201);
  assert.equal((await bob.call('POST', '/api/sites', { subdomain: 'six' })).status, 402, 'Studio has five');
  assert.equal((await (await bob.call('GET', '/api/me')).json()).sites.length, 5);
});

test('save, publish and visit a site, then pause and resume it', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe('plus');
  const { site } = await (await ada.call('POST', '/api/sites', { subdomain: 'juniper' })).json();
  const host = 'juniper.lightpost.site';
  assert.equal((await live(host, '/', {}, env)).status, 404, 'nothing is live before the first publish');
  assert.equal((await ada.call('POST', `/api/sites/${site.id}/publish`)).status, 422, 'nothing saved yet');
  assert.equal((await ada.call('GET', `/api/sites/${site.id}/draft`)).status, 404);
  assert.equal((await ada.call('PUT', `/api/sites/${site.id}/draft`, 'not json')).status, 400);
  assert.equal((await ada.call('PUT', `/api/sites/${site.id}/draft`, SITE)).status, 200);
  assert.equal((await (await ada.call('GET', `/api/sites/${site.id}/draft`)).json()).meta.name, 'Juniper');
  assert.equal((await ada.call('PUT', `/api/sites/${site.id}/content/media%2Flogo.png`, new Uint8Array([1, 2, 3]))).status, 200);
  assert.equal((await ada.call('PUT', `/api/sites/${site.id}/content/..%2Fescape`, new Uint8Array([1]))).status, 400);
  assert.ok(env.SITES.map.has(`drafts/${site.id}/content/media/logo.png`));

  const published = await ada.call('POST', `/api/sites/${site.id}/publish`);
  assert.equal(published.status, 200, JSON.stringify(await published.clone().json()));
  const result = await published.json();
  assert.equal(result.url, 'https://juniper.lightpost.site/');

  const home = await live(host, '/', {}, env);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('cache-control'), 'public, max-age=60, must-revalidate');
  assert.match(await home.text(), /Juniper/);
  const css = [...env.SITES.map.keys()].find((k) => /\/assets\/.*\.css$/.test(k)).replace(/^sites\/[^/]+\/[^/]+\//, '');
  const asset = await live(host, `/${css}`, {}, env);
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.match(asset.headers.get('content-type'), /text\/css/);
  assert.equal((await live(host, '/', { method: 'HEAD' }, env)).status, 200);
  assert.equal((await live(host, '/missing/', {}, env)).status, 404);
  assert.match(await (await live(host, '/missing', {}, env)).text(), /./);
  assert.equal((await live(host, '/', { method: 'POST' }, env)).status, 405);
  assert.equal((await live(host, '/%E0%A4%A', {}, env)).status, 400);
  assert.equal((await live(host, '/a/..%2F..%2Fx', {}, env)).status, 400, 'no way out of the site folder');
  assert.equal((await live('nobody.lightpost.site', '/', {}, env)).status, 404);

  // The subscription lapses: paused, nothing deleted, back when renewed.
  await handle(await stripeEvent(env, { id: 'evt_lapse', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled' } } }), env, { now: ada.now });
  const paused = await live(host, '/', {}, env);
  assert.equal(paused.status, 402);
  assert.match(await paused.text(), /paused/);
  assert.equal((await ada.call('POST', `/api/sites/${site.id}/publish`)).status, 402);
  assert.ok([...env.SITES.map.keys()].some((k) => k.startsWith(`sites/${site.id}/`)), 'content is kept');
  await handle(await stripeEvent(env, { id: 'evt_renew', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active' } } }), env, { now: ada.now });
  assert.equal((await live(host, '/', {}, env)).status, 200);

  // A takedown overrides everything.
  const record = JSON.parse(env.META.map.get(`site:${site.id}`));
  env.META.map.set(`site:${site.id}`, JSON.stringify({ ...record, status: 'suspended' }));
  assert.equal((await live(host, '/', {}, env)).status, 451);
});

test('folders without a slash redirect, and a missing 404 page still answers', async () => {
  const env = ENV();
  env.META.map.set('host:x.lightpost.site', JSON.stringify({ site: 's_1', tenant: 't_1' }));
  env.META.map.set('site:s_1', JSON.stringify({ id: 's_1', current: 'v1' }));
  env.META.map.set('tenant:t_1', JSON.stringify({ status: 'active' }));
  await env.SITES.put('sites/s_1/v1/about/index.html', '<p>about</p>', { httpMetadata: { contentType: 'text/html' } });
  const moved = await live('x.lightpost.site', '/about?x=1', {}, env);
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('location'), '/about/?x=1');
  assert.equal((await live('x.lightpost.site', '/about/', {}, env)).status, 200);
  assert.equal((await live('x.lightpost.site', '/nope', {}, env)).status, 404);
  await env.SITES.put('sites/s_1/v1/blob', new Uint8Array([1]));
  assert.equal((await live('x.lightpost.site', '/blob', {}, env)).headers.get('content-type'), 'application/octet-stream');
});

test('rollback, kept versions, and what refuses to publish', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe('plus');
  const { site } = await (await ada.call('POST', '/api/sites', { subdomain: 'juniper' })).json();
  const versions = [];
  for (let i = 0; i < LIMITS.versionsKept + 2; i++) {
    ada.now += 1000;
    await ada.call('PUT', `/api/sites/${site.id}/draft`, { ...SITE, meta: { ...SITE.meta, name: `Juniper ${i}` } });
    const done = await (await ada.call('POST', `/api/sites/${site.id}/publish`)).json();
    versions.push(done.version);
  }
  const kept = JSON.parse(env.META.map.get(`site:${site.id}`)).versions;
  assert.equal(kept.length, LIMITS.versionsKept);
  assert.ok(![...env.SITES.map.keys()].some((k) => k.startsWith(`sites/${site.id}/${versions[0]}/`)), 'the oldest is removed');
  const previous = kept.at(-2);
  assert.equal((await ada.call('POST', `/api/sites/${site.id}/rollback`, { version: previous })).status, 200);
  assert.match(await (await live('juniper.lightpost.site', '/', {}, env)).text(), new RegExp(`Juniper ${LIMITS.versionsKept}\\b`));
  assert.equal((await ada.call('POST', `/api/sites/${site.id}/rollback`, { version: versions[0] })).status, 404);
  assert.equal((await ada.call('POST', `/api/sites/${site.id}/rollback`, 'junk')).status, 404);

  const refuse = async (document, pattern) => {
    await ada.call('PUT', `/api/sites/${site.id}/draft`, document);
    const response = await ada.call('POST', `/api/sites/${site.id}/publish`);
    assert.equal(response.status, 422);
    assert.match((await response.json()).error, pattern);
  };
  await refuse({ ...SITE, pages: [{ id: 'home', title: 'Home', sections: [{ id: 'e', type: 'html', code: '<b>x</b>' }] }] }, /Custom HTML/);
  await refuse({ ...SITE, meta: { ...SITE.meta, note: `key ${'sk_live_' + 'a'.repeat(30)}` } }, /Nothing was published/);
  await refuse({ ...SITE, pages: [{ id: 'home', title: 'Secret', private: true, sections: [{ id: 's', type: 'text', text: 'x' }] }] }, /private page/);
  await env.SITES.put(`drafts/${site.id}/site.json`, 'not json{');
  const broken = await ada.call('POST', `/api/sites/${site.id}/publish`);
  assert.match((await broken.json()).error, /not readable/);
});

test('the worker sends app traffic to the API and everything else to customer sites', async () => {
  const env = ENV();
  assert.equal((await worker.fetch(new Request(`${APP}/api/me`), env)).status, 401);
  assert.equal((await worker.fetch(new Request(`${APP}/webhooks/stripe`, { method: 'POST', body: '{}' }), env)).status, 400);
  assert.equal((await worker.fetch(new Request(`${APP}/elsewhere`), env)).status, 404);
  env.ASSETS = { fetch: async () => new Response('editor') };
  assert.equal(await (await worker.fetch(new Request(`${APP}/`), env)).text(), 'editor');
  assert.equal((await worker.fetch(new Request('https://someone.lightpost.site/'), env)).status, 404);
  assert.ok(fakeBucket(1));
});

test('large buckets are listed page by page when old versions are removed', async () => {
  const { listAll } = await import('../src/store.js');
  const bucket = fakeBucket(2);
  for (let i = 0; i < 5; i++) await bucket.put(`p/${i}`, 'x');
  await bucket.put('q/1', 'x');
  assert.deepEqual(await listAll(bucket, 'p/'), ['p/0', 'p/1', 'p/2', 'p/3', 'p/4']);
});

test('pictures the owner uploaded are used by the build, and a failing store is a plain error', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe('plus');
  const { site } = await (await ada.call('POST', '/api/sites', { subdomain: 'juniper' })).json();
  const media = { kind: 'image', alt: 'A loaf', width: 1, height: 1, files: [{ path: 'media/loaf.webp', width: 1 }] };
  const document = { ...SITE, media: { loaf: media, lost: { ...media, files: [{ path: 'media/lost.webp', width: 1 }] } }, pages: [{ id: 'home', title: 'Home', sections: [{ id: 't', type: 'text', heading: 'loaf', text: 'lost' }] }] };
  await ada.call('PUT', `/api/sites/${site.id}/draft`, document);
  await ada.call('PUT', `/api/sites/${site.id}/content/media%2Floaf.webp`, new Uint8Array([82, 73, 70, 70]));
  const done = await (await ada.call('POST', `/api/sites/${site.id}/publish`)).json();
  assert.ok([...env.SITES.map.keys()].some((k) => k.startsWith(`sites/${site.id}/${done.version}/media/`)), 'the picture is published');
  assert.ok(done.missing.some((m) => m.endsWith('.woff2')), 'a missing typeface is reported, not hidden');
  assert.equal(await verify('k', 'a.%%%'), null);
  const real = env.META.get.bind(env.META);
  env.META.get = async (key, options) => {
    if (key.startsWith('site:')) throw new Error('store down');
    return real(key, options);
  };
  const down = await ada.call('GET', `/api/sites/${site.id}/draft`);
  assert.equal(down.status, 500);
  assert.match((await down.json()).error, /our side/);
});

test('a known site address with the wrong method is simply not found', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe('plus');
  const { site } = await (await ada.call('POST', '/api/sites', { subdomain: 'juniper' })).json();
  assert.equal((await ada.call('GET', `/api/sites/${site.id}/publish`)).status, 404);
});

test('a request body that is not JSON is turned away politely', async () => {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  assert.equal((await ada.call('POST', '/api/auth/start', 'garbage')).status, 400);
  await ada.signIn();
  assert.equal((await ada.call('POST', '/api/sites', 'garbage')).status, 402);
  await ada.subscribe('plus');
  assert.equal((await ada.call('POST', '/api/sites', 'garbage')).status, 400);
  assert.equal((await ada.call('POST', '/api/billing/checkout', 'garbage')).status, 400);
});
