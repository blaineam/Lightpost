// Plans and what each one allows. Prices live in Stripe; this file only holds
// the limits, so changing a price never needs a code change.

export const PLANS = {
  starter: { label: 'Starter', sites: 1, customHtml: false, forms: 1, requests: 100_000 },
  plus: { label: 'Plus', sites: 1, customHtml: false, forms: 5, requests: 1_000_000 },
  studio: { label: 'Studio', sites: 5, customHtml: false, forms: 25, requests: 5_000_000 },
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

// Second-level registries where the name you buy has three parts.
const COMPOUND = new Set(['co.uk', 'org.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.za', 'com.br', 'co.jp', 'co.in']);

/**
 * The domain a customer wants to buy, as the name itself ("juniper.com"), or ''
 * when it is not something that can be registered. A leading "www." and a web
 * address around it are ignored. Names with accents need converting to ASCII first.
 */
export function cleanDomain(input) {
  let name = String(input ?? '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  const labels = name.split('.');
  const tail = labels.slice(-2).join('.');
  const wanted = COMPOUND.has(tail) ? 3 : 2;
  if (labels.length !== wanted || name.length > 253) return '';
  if (!labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l) && !l.includes('--'))) return '';
  if (!/^[a-z]{2,24}$/.test(labels.at(-1))) return '';
  name = labels.join('.');
  return name;
}
