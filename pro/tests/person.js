import { handle } from '../src/api.js';
import { randomId } from '../src/crypto.js';
import { fakeServices, stripeEvent } from './fakes.js';

export const APP = 'https://app.lightpost.test';

/** A person using the service: keeps the sign-in cookie between calls. */
export function person(env, net, email = 'ada@example.com') {
  let cookie = '';
  const api = {
    env,
    net,
    svc: fakeServices(),
    now: Date.now(),
    async call(method, path, body, headers = {}) {
      const init = { method, headers: { cookie, ...(method === 'GET' ? {} : { 'x-lightpost': '1' }), ...headers } };
      if (body !== undefined) init.body = typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body);
      const response = await handle(new Request(`${APP}${path}`, init), env, { fetch: net.fetcher, now: api.now, services: api.svc });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return response;
    },
    async signIn() {
      await api.call('POST', '/api/auth/start', { email });
      const mail = JSON.parse(net.calls.filter((c) => c.url.includes('resend')).at(-1).init.body);
      const link = mail.text.match(/https:\/\/\S+/)[0];
      return handle(new Request(link), env, { fetch: net.fetcher, now: api.now, services: api.svc }).then((r) => {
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

