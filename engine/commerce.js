// Selling on a static site: the checkout lives at Stripe or PayPal, so the site
// never sees a card number and needs no server or secret key.

import { cleanUrl } from './safe.js';

const PROVIDERS = [
  { id: 'stripe', label: 'Stripe', hosts: ['buy.stripe.com', 'donate.stripe.com', 'book.stripe.com'] },
  { id: 'paypal', label: 'PayPal', hosts: ['paypal.com', 'www.paypal.com', 'paypal.me', 'www.paypal.me'] },
  { id: 'square', label: 'Square', hosts: ['square.link', 'checkout.square.site'] },
  { id: 'venmo', label: 'Venmo', hosts: ['venmo.com', 'www.venmo.com', 'account.venmo.com'] },
  { id: 'cashapp', label: 'Cash App', hosts: ['cash.app'] },
];

/** Describe a pasted checkout link. */
export function checkoutInfo(value) {
  const url = cleanUrl(value);
  if (!url || !url.startsWith('http')) return { ok: false, url: '', problem: value ? 'This is not a web link.' : '' };
  const u = new URL(url);
  const provider = PROVIDERS.find((p) => p.hosts.includes(u.hostname));
  const info = { ok: true, url, provider: provider?.id ?? 'other', label: provider?.label ?? u.hostname, problem: '' };
  if (u.protocol !== 'https:') return { ...info, ok: false, problem: 'Payment links must start with https://' };
  if (info.provider === 'stripe' && u.pathname.startsWith('/test_')) {
    info.problem = 'This is a Stripe TEST link. Customers cannot pay with it. Switch Stripe to live mode and copy the link again.';
  } else if (u.hostname === 'dashboard.stripe.com' || (info.provider === 'paypal' && /^\/(myaccount|signin|buttons)/.test(u.pathname))) {
    info.problem = 'This is your private dashboard page. Copy the shareable payment link instead.';
  } else if ((u.hostname === 'sandbox.paypal.com' || u.hostname.endsWith('.sandbox.paypal.com'))) {
    info.problem = 'This is a PayPal sandbox (test) link.';
  }
  return info;
}

export function formatPrice(value, currency = 'USD', language = 'en') {
  const text = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return text;
  try {
    return new Intl.NumberFormat(language, { style: 'currency', currency }).format(Number(text));
  } catch {
    return `${text} ${currency}`;
  }
}

/** Only plain decimal prices may be published as structured data. */
export function numericPrice(value) {
  const text = String(value ?? '').trim();
  return /^\d+(\.\d{1,2})?$/.test(text) ? text : null;
}
