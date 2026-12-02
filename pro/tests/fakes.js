// Pretend Cloudflare bindings and a pretend Stripe, so the service can be tried
// end to end with no account, no network and no cost.

import { hmacHex } from '../src/crypto.js';

export function fakeKv() {
  const map = new Map();
  return {
    map,
    async get(key, options) {
      if (!map.has(key)) return null;
      const value = map.get(key);
      return options?.type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) {
      map.set(key, String(value));
    },
    async delete(key) {
      map.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { keys: [...map.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

export function fakeBucket(pageSize = 1000) {
  const map = new Map();
  const wrap = (key) => {
    const entry = map.get(key);
    if (!entry) return null;
    return {
      key,
      httpMetadata: entry.meta,
      body: new Blob([entry.bytes]).stream(),
      text: async () => new TextDecoder().decode(entry.bytes),
      arrayBuffer: async () => entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength),
    };
  };
  return {
    map,
    async get(key) {
      return wrap(key);
    },
    async put(key, value, options = {}) {
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value instanceof ArrayBuffer ? new Uint8Array(value) : value;
      map.set(key, { bytes, meta: options.httpMetadata });
    },
    async delete(key) {
      map.delete(key);
    },
    async list({ prefix = '', cursor } = {}) {
      const all = [...map.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const slice = all.slice(start, start + pageSize);
      const truncated = start + pageSize < all.length;
      return { objects: slice.map((key) => ({ key })), truncated, cursor: truncated ? String(start + pageSize) : undefined };
    },
  };
}

export const ENV = () => ({
  META: fakeKv(),
  SITES: fakeBucket(),
  SECRET: 'test-secret-test-secret',
  APP_HOST: 'app.lightpost.test',
  CF_ACCOUNT_ID: 'acct',
  CF_TOKEN: 'cf_test',
  WORKER_NAME: 'lightpost-pro',
  STRIPE_SECRET: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  PRICES: JSON.stringify({ starter_month: 'price_s_m', plus_month: 'price_p_m', plus_year: 'price_p_y', studio_month: 'price_x_m' }),
  MAIL_KEY: 're_test',
  MAIL_FROM: 'Lightpost <hello@lightpost.test>',
});

/** A network that records what it was asked and answers like the real services. */
export function fakeNetwork() {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('api.resend.com')) return new Response('{}', { status: 200 });
    if (url.includes('checkout/sessions')) return new Response(JSON.stringify({ url: 'https://checkout.stripe.test/c/1' }), { status: 200 });
    if (url.includes('billing_portal')) return new Response(JSON.stringify({ url: 'https://billing.stripe.test/p/1' }), { status: 200 });
    return new Response(JSON.stringify({ error: { message: 'unexpected' } }), { status: 500 });
  };
  return { calls, fetcher };
}

/** A signed Stripe webhook request for the given event. */
export async function stripeEvent(env, event, { now = Date.now(), secret = env.STRIPE_WEBHOOK_SECRET } = {}) {
  const body = JSON.stringify(event);
  const t = Math.floor(now / 1000);
  const v1 = await hmacHex(secret, `${t}.${body}`);
  return new Request('https://app.lightpost.test/webhooks/stripe', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${v1}` } });
}

/** Pretend registrar, Cloudflare edge and card, with switches to make each fail. */
export function fakeServices() {
  const log = { registered: [], charges: [], refunds: [], hostnames: [], autoRenew: [] };
  const state = { taken: new Set(), price: 1099, chargeFails: false, registerFails: false, zoneReady: true, active: new Set(), expires: '2027-12-01T00:00:00Z', info: null };
  return {
    log,
    state,
    registrar: {
      async check(domain) {
        if (state.taken.has(domain) || domain.endsWith('.io')) return { available: false, reason: 'domain_unavailable' };
        return { available: true, cost: state.price, renewal: state.price + 100, currency: 'usd' };
      },
      async register(domain, contact) {
        if (state.registerFails) throw new Error('registry said no');
        log.registered.push({ domain, contact });
        return { ref: domain, expires: state.expires };
      },
      async info() {
        return state.info ?? { status: 'active', expires: state.expires, autoRenew: true };
      },
      async setAutoRenew(domain, on) {
        log.autoRenew.push([domain, on]);
      },
      async authCode() {
        return null;
      },
    },
    edge: {
      async addHostnames(domain) {
        if (!state.zoneReady) throw new Error('zone pending');
        log.hostnames.push(domain);
      },
      async status(hostname) {
        return state.active.has(hostname) ? 'active' : 'pending';
      },
    },
    payments: {
      async charge(tenant, details) {
        if (state.chargeFails) throw new Error('card declined');
        log.charges.push({ tenant: tenant.id, ...details });
        return { id: `pi_${log.charges.length}` };
      },
      async refund(id) {
        log.refunds.push(id);
      },
    },
  };
}

export const CONTACT = { firstName: 'Ada', lastName: 'Lovelace', phone: '+1.5551234567', street: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701', country: 'us' };
