// Stripe, without its library: check a webhook's signature and make the few
// calls Pro needs (checkout page, billing portal).

import { hmacHex, same } from './crypto.js';

const TOLERANCE_SECONDS = 300;

/**
 * True when the Stripe-Signature header matches the body. Stripe signs
 * "<timestamp>.<body>" with the endpoint secret; old timestamps are refused so
 * a captured request cannot be replayed later.
 */
export async function verifyWebhook(body, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2));
  const stamp = Number(parts.t);
  if (!Number.isFinite(stamp) || Math.abs(now / 1000 - stamp) > TOLERANCE_SECONDS) return false;
  const expected = await hmacHex(secret, `${parts.t}.${body}`);
  // Several v1 values can be present while a secret is being rotated.
  return header.split(',').filter((p) => p.startsWith('v1=')).some((p) => same(p.slice(3), expected));
}

const form = (fields) => new URLSearchParams(fields).toString();

async function call(env, path, fields, fetcher = fetch) {
  const response = await fetcher(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: form(fields),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message ?? `Stripe answered ${response.status}`);
  return data;
}

/** A Checkout page for a subscription. Returns its address. */
export async function checkoutUrl(env, { tenant, email, price, returnUrl }, fetcher) {
  const fields = {
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    client_reference_id: tenant.id,
    'subscription_data[metadata][tenant]': tenant.id,
    success_url: `${returnUrl}?billing=done`,
    cancel_url: `${returnUrl}?billing=cancelled`,
    allow_promotion_codes: 'true',
    'automatic_tax[enabled]': 'true',
  };
  if (tenant.stripeCustomer) fields.customer = tenant.stripeCustomer;
  else fields.customer_email = email;
  return (await call(env, 'checkout/sessions', fields, fetcher)).url;
}

/** The page where a customer changes card, plan or cancels. */
export async function portalUrl(env, { customer, returnUrl }, fetcher) {
  return (await call(env, 'billing_portal/sessions', { customer, return_url: returnUrl }, fetcher)).url;
}
