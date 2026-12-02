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
  SITES_DOMAIN: 'lightpost.site',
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
