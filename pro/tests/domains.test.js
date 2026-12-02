import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handle } from '../src/api.js';
import { edgeFor, pause, registrarFor } from '../src/cloudflare.js';
import { cleanContact, priceFor, renewDue, syncExpiry } from '../src/domains.js';
import { paymentsFor } from '../src/stripe.js';
import worker from '../src/worker.js';
import { CONTACT, ENV, fakeNetwork, fakeServices } from './fakes.js';
import { person } from './person.js';

const DAY = 86_400_000;

async function subscriber(plan = 'plus') {
  const env = ENV();
  const ada = person(env, fakeNetwork());
  await ada.signIn();
  await ada.subscribe(plan);
  return ada;
}
const buy = (ada, domain = 'juniper.com', extra = {}) => ada.call('POST', '/api/sites', { domain, contact: CONTACT, ...extra });

test('searching shows what is free and what it costs, with our margin on top', async () => {
  const ada = await subscriber();
  ada.svc.state.taken.add('juniper.net');
  const { results } = await (await ada.call('POST', '/api/domains/search', { name: 'Juniper' })).json();
  const byName = Object.fromEntries(results.map((r) => [r.domain, r]));
  assert.equal(byName['juniper.com'].available, true);
  assert.equal(byName['juniper.com'].cents, priceFor(ada.env, 1099));
  assert.equal(priceFor(ada.env, 1000), 1150 + 300, '15% and a $3 minimum fee');
  assert.equal(byName['juniper.net'].available, false, 'taken at the registry');
  assert.equal(byName['juniper.io'].available, false);
  assert.equal(results[0].domain, 'juniper.com');
  const typed = await (await ada.call('POST', '/api/domains/search', { name: 'https://www.Juniper.org/' })).json();
  assert.equal(typed.results[0].domain, 'juniper.org');
  assert.equal((await ada.call('POST', '/api/domains/search', { name: '' })).status, 400);
  assert.equal((await ada.call('POST', '/api/domains/search', 'junk')).status, 400);
  // A name we already sold is never offered, even if the registry is slow to say so.
  await buy(ada);
  const again = await (await ada.call('POST', '/api/domains/search', { name: 'juniper.com' })).json();
  assert.equal(again.results[0].available, false);
  ada.svc.registrar.check = async () => {
    throw new Error('registry down');
  };
  const down = await (await ada.call('POST', '/api/domains/search', { name: 'other' })).json();
  assert.ok(down.results.every((r) => r.available === false && r.unknown));
});

test('buying a domain: charged once, registered in the owner’s name, then connected', async () => {
  const ada = await subscriber();
  const cents = priceFor(ada.env, 1099);
  const response = await buy(ada, 'Juniper.com', { name: 'Juniper Bakery', expectCents: cents });
  assert.equal(response.status, 201);
  const { site, cents: charged } = await response.json();
  assert.equal(charged, cents);
  assert.equal(site.domain, 'juniper.com');
  assert.equal(site.domainStatus, 'connecting');
  assert.deepEqual(ada.svc.log.charges.map((c) => [c.cents, c.currency, c.key.startsWith('domain-t_')]), [[cents, 'usd', true]]);
  assert.equal(ada.svc.log.registered[0].contact.email, 'ada@example.com', 'the owner is the registrant');
  assert.equal(ada.svc.log.registered[0].contact.country, 'US');
  assert.deepEqual(ada.svc.log.hostnames, ['juniper.com']);
  assert.deepEqual(ada.svc.log.refunds, []);
  const record = JSON.parse(ada.env.META.map.get('domain:juniper.com'));
  assert.equal(record.expires, '2027-12-01T00:00:00Z');
  assert.equal(record.autoRenew, true);

  // The certificate arrives: the check flips it to live, and stays there.
  const status = async () => (await (await ada.call('GET', `/api/sites/${site.id}/domain`)).json()).status;
  assert.equal(await status(), 'connecting');
  ada.svc.state.active.add('juniper.com');
  assert.equal(await status(), 'connecting', 'both addresses must be ready');
  ada.svc.state.active.add('www.juniper.com');
  assert.equal(await status(), 'live');
  assert.equal(await status(), 'live');
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).status, 'live');
});

test('a purchase is refused before any money moves when something is wrong', async () => {
  const ada = await subscriber();
  assert.equal((await buy(ada, 'not a domain')).status, 400);
  assert.equal((await ada.call('POST', '/api/sites', { domain: 'juniper.com', contact: { ...CONTACT, phone: '' } })).status, 400);
  assert.equal((await ada.call('POST', '/api/sites', { domain: 'juniper.com', contact: { ...CONTACT, country: 'USA' } })).status, 400);
  assert.equal((await ada.call('POST', '/api/sites', { domain: 'juniper.com', contact: { ...CONTACT, email: 'bad' } })).status, 400);
  ada.svc.state.taken.add('taken.com');
  assert.equal((await buy(ada, 'taken.com')).status, 409);
  assert.equal((await buy(ada, 'juniper.com', { expectCents: 1 })).status, 409, 'the price changed');
  assert.equal(ada.svc.log.charges.length, 0);
  assert.throws(() => cleanContact({}, ''), /needs: firstName/);
  assert.equal(cleanContact({ ...CONTACT, organization: 'Juniper LLC' }, 'a@b.co').organization, 'Juniper LLC');
});

test('a declined card holds nothing, and a registry failure refunds the charge', async () => {
  const ada = await subscriber();
  ada.svc.state.chargeFails = true;
  const declined = await buy(ada);
  assert.equal(declined.status, 402);
  assert.match((await declined.json()).error, /card declined/);
  assert.equal(ada.env.META.map.has('domain:juniper.com'), false, 'the name is released');
  ada.svc.state.chargeFails = false;
  ada.svc.state.registerFails = true;
  const failed = await buy(ada);
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /nothing was charged/);
  assert.deepEqual(ada.svc.log.refunds, ['pi_1']);
  assert.equal(ada.env.META.map.has('domain:juniper.com'), false);
  assert.equal((await (await ada.call('GET', '/api/me')).json()).sites.length, 0, 'no site was made');
  ada.svc.state.registerFails = false;
  assert.equal((await buy(ada)).status, 201, 'and the name can be tried again');
});

test('if connecting fails after buying, the domain is kept and a retry finishes it', async () => {
  const ada = await subscriber();
  ada.svc.state.zoneReady = false;
  const response = await buy(ada);
  assert.equal(response.status, 201);
  const made = await response.json();
  assert.equal(made.site.domainStatus, 'needs-retry');
  assert.match(made.warning, /domain is yours/);
  assert.equal(ada.svc.log.refunds.length, 0, 'they paid for a domain they own');
  const status = async () => (await (await ada.call('GET', `/api/sites/${made.site.id}/domain`)).json()).status;
  assert.equal(await status(), 'needs-retry', 'still being set up at Cloudflare');
  ada.svc.state.zoneReady = true;
  assert.equal(await status(), 'connecting', 'the next check finishes it');
  ada.svc.state.zoneReady = false;
  assert.equal((await ada.call('POST', `/api/sites/${made.site.id}/domain/retry`)).status, 500);
  ada.svc.state.zoneReady = true;
  assert.equal((await (await ada.call('POST', `/api/sites/${made.site.id}/domain/retry`)).json()).status, 'connecting');
});

test('the www address goes to the plain one, and a published site answers on its domain', async () => {
  const ada = await subscriber();
  const { site } = await (await buy(ada)).json();
  await ada.call('PUT', `/api/sites/${site.id}/draft`, { meta: { name: 'Juniper', language: 'en' }, pages: [{ id: 'home', title: 'Home', sections: [] }] });
  const published = await (await ada.call('POST', `/api/sites/${site.id}/publish`)).json();
  assert.equal(published.url, 'https://juniper.com/');
  const { serve } = await import('../src/serve.js');
  assert.equal((await serve(new Request('https://juniper.com/'), ada.env)).status, 200);
  const moved = await serve(new Request('https://www.juniper.com/about/?x=1'), ada.env);
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('location'), 'https://juniper.com/about/?x=1');
});

test('the transfer code is requested, not shown, and the first 60 days are explained', async () => {
  const ada = await subscriber();
  const { site } = await (await buy(ada)).json();
  const early = await (await ada.call('POST', `/api/sites/${site.id}/domain/transfer-code`)).json();
  assert.equal(early.queued, true);
  assert.equal(early.notBefore, site.created + 60 * DAY);
  assert.ok(ada.env.META.map.has('transfer:juniper.com'), 'staff see the request');
  ada.now += 61 * DAY;
  await ada.signIn();
  const later = await (await ada.call('POST', `/api/sites/${site.id}/domain/transfer-code`)).json();
  assert.equal(later.notBefore, null);
  ada.svc.registrar.authCode = async () => 'EPP-1234';
  assert.deepEqual(await (await ada.call('POST', `/api/sites/${site.id}/domain/transfer-code`)).json(), { code: 'EPP-1234' });
});

test('renewals: charged once about 30 days ahead, switched off when the owner lapses, back on when they return', async () => {
  const ada = await subscriber();
  await buy(ada);
  const svc = ada.svc;
  const expires = Date.parse('2027-12-01T00:00:00Z');
  assert.deepEqual(await renewDue(ada.env, svc, expires - 60 * DAY), [], 'too early');
  assert.deepEqual(await renewDue(ada.env, svc, expires - 20 * DAY), ['juniper.com']);
  assert.equal(svc.log.charges.at(-1).cents, priceFor(ada.env, 1199), 'renewal price, not the first-year price');
  assert.deepEqual(await renewDue(ada.env, svc, expires - 10 * DAY), [], 'not charged twice for the same expiry');
  // Cloudflare renews; the new date is picked up and the next year is billed later.
  svc.state.info = { status: 'active', expires: '2028-12-01T00:00:00Z', autoRenew: true };
  await syncExpiry(ada.env, svc);
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).expires, '2028-12-01T00:00:00Z');
  await syncExpiry(ada.env, svc);
  assert.deepEqual(await renewDue(ada.env, svc, expires + 5 * DAY), []);

  // The subscription lapses: stop Cloudflare from paying for it.
  const me = await (await ada.call('GET', '/api/me')).json();
  const tenantKey = `tenant:${me.tenant.id}`;
  const tenant = JSON.parse(ada.env.META.map.get(tenantKey));
  ada.env.META.map.set(tenantKey, JSON.stringify({ ...tenant, status: 'paused' }));
  const chargesBefore = svc.log.charges.length;
  await renewDue(ada.env, svc, expires + 360 * DAY);
  assert.deepEqual(svc.log.autoRenew, [['juniper.com', false]]);
  await renewDue(ada.env, svc, expires + 361 * DAY);
  assert.equal(svc.log.autoRenew.length, 1, 'only once');
  assert.equal(svc.log.charges.length, chargesBefore, 'a lapsed owner is never charged');
  ada.env.META.map.set(tenantKey, JSON.stringify({ ...tenant, status: 'active' }));
  await renewDue(ada.env, svc, expires + 362 * DAY);
  assert.deepEqual(svc.log.autoRenew.at(-1), ['juniper.com', true]);
});

test('renewal problems are recorded, not hidden', async () => {
  const ada = await subscriber();
  await buy(ada);
  const expires = Date.parse('2027-12-01T00:00:00Z');
  ada.svc.state.chargeFails = true;
  assert.deepEqual(await renewDue(ada.env, ada.svc, expires - 5 * DAY), []);
  const me = await (await ada.call('GET', '/api/me')).json();
  assert.equal(me.tenant.renewalProblem, 'juniper.com');
  ada.svc.state.chargeFails = false;
  ada.svc.registrar.check = async () => {
    throw new Error('down');
  };
  assert.deepEqual(await renewDue(ada.env, ada.svc, expires - 5 * DAY), ['juniper.com'], 'falls back to a typical price');
  ada.svc.registrar.setAutoRenew = async () => {
    throw new Error('not supported');
  };
  const key = `tenant:${me.tenant.id}`;
  ada.env.META.map.set(key, JSON.stringify({ ...JSON.parse(ada.env.META.map.get(key)), status: 'paused' }));
  await renewDue(ada.env, ada.svc, expires);
  const trail = [...ada.env.META.map.entries()].filter(([k]) => k.startsWith('audit:')).map(([, v]) => JSON.parse(v).kind);
  assert.ok(trail.includes('auto-renew-change-failed'), 'a failed switch-off is recorded');
  // Domains still being bought, or without a date, are skipped.
  ada.env.META.map.set('domain:half.com', JSON.stringify({ tenant: me.tenant.id, status: 'buying', expires: '2027-12-02T00:00:00Z' }));
  ada.env.META.map.set('domain:nodate.com', JSON.stringify({ tenant: me.tenant.id, status: 'registered' }));
  await syncExpiry(ada.env, ada.svc);
});

test('the daily job runs from the worker and charges a domain that renews soon', async () => {
  const ada = await subscriber();
  await buy(ada);
  const soon = new Date(Date.now() + 10 * DAY).toISOString();
  ada.env.META.map.set('domain:juniper.com', JSON.stringify({ ...JSON.parse(ada.env.META.map.get('domain:juniper.com')), expires: soon }));
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    asked.push(String(url));
    const u = String(url);
    const body = u.includes('domain-check') ? { success: true, result: { domains: [{ name: 'juniper.com', registrable: true, tier: 'standard', pricing: { currency: 'USD', registration_cost: '10.00', renewal_cost: '11.00' } }] } }
      : u.includes('payment_intents') ? { id: 'pi_job', status: 'succeeded' }
        : u.includes('subscriptions') ? { default_payment_method: 'pm_1' } : { success: true, result: {} };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try {
    await worker.scheduled({}, ada.env);
  } finally {
    globalThis.fetch = real;
  }
  assert.ok(asked.some((u) => u.includes('payment_intents')), 'the owner was charged');
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).paidThrough, soon);
});

// The adapters, with a pretend Cloudflare and Stripe on the other end.
const reply = (result, status = 200, success = true) => new Response(JSON.stringify({ success, result, errors: success ? [] : [{ code: 1001, message: result }] }), { status });

test('the Cloudflare registrar adapter speaks the documented calls', async () => {
  const seen = [];
  const env = ENV();
  const script = [];
  const registrar = registrarFor(env, async (url, init) => {
    seen.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    return script.shift()(url);
  }, async () => {});

  script.push(() => reply({ domains: [{ name: 'a.com', registrable: true, tier: 'standard', pricing: { currency: 'USD', registration_cost: '10.11', renewal_cost: '10.50' } }] }));
  assert.deepEqual(await registrar.check('a.com'), { available: true, cost: 1011, renewal: 1050, currency: 'usd' });
  assert.equal(seen[0].url, 'https://api.cloudflare.com/client/v4/accounts/acct/registrar/domain-check');
  assert.deepEqual(seen[0].body, { domains: ['a.com'] });
  assert.equal(seen[0].init.headers.authorization, 'Bearer cf_test');
  script.push(() => reply({ domains: [{ name: 'a.uk', registrable: false, reason: 'extension_not_supported_via_api' }] }));
  assert.deepEqual(await registrar.check('a.uk'), { available: false, reason: 'extension_not_supported_via_api' });
  script.push(() => reply({ domains: [{ name: 'a.com', registrable: true, tier: 'premium', pricing: { currency: 'USD', registration_cost: '999', renewal_cost: '999' } }] }));
  assert.equal((await registrar.check('a.com')).available, false, 'premium names are not sold');
  script.push(() => reply({ domains: [] }));
  assert.deepEqual(await registrar.check('a.com'), { available: false, reason: 'unavailable' });

  // Done at once.
  seen.length = 0;
  script.push(() => reply({ state: 'succeeded', context: { registration: { expires_at: '2027-12-01T00:00:00Z' } } }, 201));
  const done = await registrar.register('a.com', { ...CONTACT, email: 'ada@example.com', country: 'US', organization: '' });
  assert.deepEqual(done, { ref: 'a.com', expires: '2027-12-01T00:00:00Z', pending: false });
  assert.equal(seen[0].body.domain_name, 'a.com');
  assert.equal(seen[0].body.auto_renew, true);
  assert.deepEqual(seen[0].body.contacts.registrant.postal_info.address, { street: '1 Main St', city: 'Austin', state: 'TX', postal_code: '78701', country_code: 'US' });
  assert.equal(seen[0].body.contacts.registrant.postal_info.name, 'Ada Lovelace');

  // Takes a moment, then finishes.
  script.push(() => reply({ state: 'in_progress' }, 202), () => reply({ state: 'in_progress' }), () => reply({ state: 'succeeded', context: { registration: { expires_at: 'later' } } }));
  assert.equal((await registrar.register('a.com', { ...CONTACT, state: '' })).expires, 'later');
  // Still working after a long wait: counts as started.
  script.push(() => reply({ state: 'in_progress' }, 202), ...Array.from({ length: 10 }, () => () => reply({ state: 'in_progress' })));
  assert.deepEqual(await registrar.register('a.com', CONTACT), { ref: 'a.com', expires: null, pending: true });
  script.push(() => reply({ state: 'in_progress' }, 202), () => reply({ state: 'failed', error: { code: 'x', message: 'Registry refused' } }));
  await assert.rejects(registrar.register('a.com', CONTACT), /Registry refused/);
  script.push(() => reply({ state: 'in_progress' }, 202), () => reply({ state: 'failed' }));
  await assert.rejects(registrar.register('a.com', CONTACT), /Registration failed/);
  script.push(() => reply({ state: 'action_required' }, 202));
  await assert.rejects(registrar.register('a.com', CONTACT), /needs more information/);
  script.push(() => reply('Domain not available', 400, false));
  await assert.rejects(registrar.register('a.com', CONTACT), /Domain not available/);
  script.push(() => new Response('not json', { status: 502 }));
  await assert.rejects(registrar.register('a.com', CONTACT), /answered 502/);

  script.push(() => reply({ status: 'active', expires_at: '2027-12-01T00:00:00Z', auto_renew: true }));
  assert.deepEqual(await registrar.info('a.com'), { status: 'active', expires: '2027-12-01T00:00:00Z', autoRenew: true });
  script.push(() => reply({ status: 'active', expires_at: 'd', auto_renew: true }));
  assert.deepEqual(await registrar.renew('a.com'), { expires: 'd' });
  script.push(() => reply({ status: 'active', expires_at: 'd', auto_renew: false }));
  await assert.rejects(registrar.renew('a.com'), /Auto-renew is off/);
  script.push(() => reply({}));
  await registrar.setAutoRenew('a.com', false);
  assert.deepEqual(seen.at(-1).body, { auto_renew: false });
  assert.equal(seen.at(-1).init.method, 'PATCH');
  assert.equal(await registrar.authCode('a.com'), null);
});

test('the Cloudflare edge adapter makes the zone and attaches the Worker to both addresses', async () => {
  const seen = [];
  const script = [];
  const edge = edgeFor(ENV(), async (url, init) => {
    seen.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    return script.shift()(url);
  });
  script.push(() => reply({ id: 'z1', status: 'active' }), () => reply({}), () => reply({}));
  await edge.addHostnames('a.com');
  assert.deepEqual(seen[0], { url: 'https://api.cloudflare.com/client/v4/zones', method: 'POST', body: { account: { id: 'acct' }, name: 'a.com', type: 'full' } });
  assert.deepEqual(seen.slice(1).map((c) => c.body), [
    { hostname: 'a.com', service: 'lightpost-pro', zone_id: 'z1', environment: 'production' },
    { hostname: 'www.a.com', service: 'lightpost-pro', zone_id: 'z1', environment: 'production' },
  ]);
  assert.ok(seen[1].url.endsWith('/accounts/acct/workers/domains') && seen[1].method === 'PUT');
  // The zone already exists: use it. Not active yet: wait.
  script.push(() => reply('A zone with that name already exists', 400, false), () => reply([{ id: 'z2', status: 'pending' }]));
  await assert.rejects(edge.addHostnames('a.com'), /still being set up/);
  script.push(() => reply('Not allowed', 403, false), () => reply([]));
  await assert.rejects(edge.addHostnames('a.com'), /Not allowed/);

  script.push(() => reply([{ hostname: 'a.com', enabled: true, cert_id: 'c1' }]));
  assert.equal(await edge.status('a.com'), 'active');
  script.push(() => reply([{ hostname: 'a.com', enabled: true }]));
  assert.equal(await edge.status('a.com'), 'pending');
  script.push(() => reply([{ hostname: 'a.com', enabled: false, cert_id: 'c1' }]));
  assert.equal(await edge.status('a.com'), 'pending');
  script.push(() => reply([]));
  assert.equal(await edge.status('a.com'), 'pending');
});

test('the Stripe adapter charges the saved card off session and refunds', async () => {
  const seen = [];
  const answers = [];
  const pay = paymentsFor(ENV(), async (url, init) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(answers.shift()), { status: 200 });
  });
  const tenant = { id: 't_1', stripeCustomer: 'cus_1', stripeSub: 'sub_1' };
  answers.push({ default_payment_method: 'pm_sub' }, { id: 'pi_1', status: 'succeeded' });
  assert.deepEqual(await pay.charge(tenant, { cents: 1500, currency: 'usd', description: 'Domain a.com', key: 'k1' }), { id: 'pi_1' });
  const intent = seen.at(-1);
  assert.equal(intent.init.headers['idempotency-key'], 'k1');
  const sent = new URLSearchParams(intent.init.body);
  assert.deepEqual([sent.get('amount'), sent.get('payment_method'), sent.get('off_session'), sent.get('confirm'), sent.get('metadata[tenant]')], ['1500', 'pm_sub', 'true', 'true', 't_1']);
  // No card on the subscription: the customer's default, then any card.
  answers.push({}, { invoice_settings: { default_payment_method: 'pm_cust' } }, { id: 'pi_2', status: 'succeeded' });
  await pay.charge(tenant, { cents: 1, currency: 'usd', description: 'x', key: 'k2' });
  assert.equal(new URLSearchParams(seen.at(-1).init.body).get('payment_method'), 'pm_cust');
  answers.push({ invoice_settings: {} }, { data: [{ id: 'pm_any' }] }, { id: 'pi_3', status: 'succeeded' });
  await pay.charge({ ...tenant, stripeSub: '' }, { cents: 1, currency: 'usd', description: 'x', key: 'k3' });
  assert.equal(new URLSearchParams(seen.at(-1).init.body).get('payment_method'), 'pm_any');
  answers.push({ invoice_settings: {} }, { data: [] });
  await assert.rejects(pay.charge({ ...tenant, stripeSub: '' }, { cents: 1, currency: 'usd', description: 'x', key: 'k4' }), /no card on file/);
  answers.push({ default_payment_method: 'pm' }, { id: 'pi_5', status: 'requires_action' });
  await assert.rejects(pay.charge(tenant, { cents: 1, currency: 'usd', description: 'x', key: 'k5' }), /extra confirmation/);
  await assert.rejects(pay.charge({ id: 't' }, { cents: 1, currency: 'usd', description: 'x', key: 'k6' }), /no subscription/);
  answers.push({});
  await pay.refund('pi_1');
  assert.equal(new URLSearchParams(seen.at(-1).init.body).get('payment_intent'), 'pi_1');
});

test('a registration that was still finishing gets its expiry date on a later check', async () => {
  const ada = await subscriber();
  ada.svc.registrar.register = async (domain) => ({ ref: domain, expires: null, pending: true });
  const { site } = await (await buy(ada)).json();
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).expires, '');
  ada.svc.state.info = { status: 'registration_pending' };
  await ada.call('GET', `/api/sites/${site.id}/domain`);
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).expires, '', 'not known yet');
  ada.svc.state.info = null;
  await ada.call('GET', `/api/sites/${site.id}/domain`);
  assert.equal(JSON.parse(ada.env.META.map.get('domain:juniper.com')).expires, '2027-12-01T00:00:00Z');
  ada.svc.registrar.info = async () => {
    throw new Error('down');
  };
  ada.env.META.map.set('domain:juniper.com', JSON.stringify({ site: site.id, tenant: site.tenant, status: 'connecting', expires: '' }));
  assert.equal((await ada.call('GET', `/api/sites/${site.id}/domain`)).status, 200, 'a failing lookup does not break the check');
});

test('a lookup that fails while noting renewed dates is skipped, and polling can wait', async () => {
  const ada = await subscriber();
  await buy(ada);
  const key = 'domain:juniper.com';
  ada.env.META.map.set(key, JSON.stringify({ ...JSON.parse(ada.env.META.map.get(key)), paidThrough: '2027-12-01T00:00:00Z' }));
  ada.svc.registrar.info = async () => {
    throw new Error('down');
  };
  await syncExpiry(ada.env, ada.svc);

  const started = Date.now();
  await pause(5);
  assert.ok(Date.now() - started >= 4, 'the pause between status checks really waits');
});
