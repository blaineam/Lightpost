// Plans and what each one allows. Prices live in Stripe; this file only holds
// the limits, so changing a price never needs a code change.

export const PLANS = {
  starter: { label: 'Starter', sites: 1, customDomain: false, customHtml: false, forms: 1, requests: 100_000 },
  plus: { label: 'Plus', sites: 1, customDomain: true, customHtml: false, forms: 5, requests: 1_000_000 },
  studio: { label: 'Studio', sites: 5, customDomain: true, customHtml: false, forms: 25, requests: 5_000_000 },
};

/** Subscription states Stripe reports, grouped by what we do with the site. */
export function statusFromStripe(state) {
  if (state === 'active' || state === 'trialing') return 'active';
  // A failed card is retried for days; the site keeps working meanwhile.
  if (state === 'past_due') return 'past_due';
  return 'paused';
}

/** Whether a tenant may publish and have its sites served. */
export const isServing = (tenant) => tenant?.status === 'active' || tenant?.status === 'past_due';

/** The plan a Stripe price id belongs to, from the PRICES setting {"starter_month":"price_x",…}. */
export function planForPrice(prices, priceId) {
  for (const [key, id] of Object.entries(prices ?? {})) {
    if (id === priceId) return key.split('_')[0] in PLANS ? key.split('_')[0] : null;
  }
  return null;
}

const RESERVED = new Set(['www', 'app', 'api', 'admin', 'mail', 'status', 'help', 'support', 'billing', 'static', 'assets', 'cdn', 'docs', 'blog', 'login']);

/** A free subdomain name, or '' when it cannot be used. */
export function cleanSubdomain(name) {
  const slug = String(name ?? '').toLowerCase().trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) || slug.includes('--') || RESERVED.has(slug)) return '';
  return slug;
}
