// The public pages of Lightpost Hosted, served from the platform host: GET/HEAD /, /features, /pricing, /compare, /faq.
// Prices come from PRICE_MONTHLY and PRICE_YEARLY, the trial and its verification fee from the licensing catalog
// (TRIAL_DAYS and VERIFY_FEE are only the fallback while the catalog cannot be reached), the limits from the quota settings.
// No scripts, strict CSP. The sign-up itself stays in the editor (EDITOR_URL).

import { signupMode } from './invites.js';
import { FUNNEL_FILES } from '../engine/funnel-assets.generated.js';
import { FUNNEL_PAGES, funnelLanguage, funnelPage } from '../engine/funnel.js';
import { planTrial } from './licensing.js';
import { limitsFor } from './quota.js';

const GiB = 1024 ** 3;
const gb = (bytes) => `${Math.round(bytes / GiB)} GB`;
const HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'", 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };

let remembered = { at: 0, value: null };

/** The trial days and verification fee: the licensing catalog (cached ten minutes), else the settings, else the plan's documented values. */
export async function trialFacts(env, lang, now = Date.now(), fetch = globalThis.fetch, call = planTrial) {
  let found = remembered.value && now - remembered.at < 600000 ? remembered.value : null;
  if (!found && env.LICENSING_URL && env.LICENSING_KEY) {
    try {
      found = await call(env, 'monthly', fetch);
      if (found) remembered = { at: now, value: found };
    } catch { /* fall back */ }
  }
  const days = found?.days ?? (Number(env.TRIAL_DAYS) || 7);
  const cents = found?.cents ?? (env.VERIFY_FEE ? Math.round(Number(String(env.VERIFY_FEE).replace(/[^0-9.]/g, '')) * 100) : 200);
  const currency = String(found?.currency ?? 'USD').toUpperCase();
  let fee;
  try { fee = new Intl.NumberFormat(lang, { style: 'currency', currency }).format(cents / 100); } catch { fee = `${(cents / 100).toFixed(2)} ${currency}`; }
  return { days: String(days), fee };
}

export const resetFunnelCache = () => { remembered = { at: 0, value: null }; };

export async function funnelRoute(request, env, url, now = Date.now(), fetch = globalThis.fetch) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const page = FUNNEL_PAGES[path];
  if (!page) return new Response('Not found', { status: 404 });
  const queryLang = url.searchParams.get('lang');
  const lang = funnelLanguage(queryLang, request.headers.get('accept-language'));
  const limits = limitsFor(env, '');
  const facts = { monthly: env.PRICE_MONTHLY ?? '$5.99', yearly: env.PRICE_YEARLY ?? '$49.99', storage: gb(limits.storage), traffic: gb(limits.traffic), ...(await trialFacts(env, lang, now, fetch)) };
  const html = funnelPage(page, lang, { facts, editorUrl: env.EDITOR_URL ?? 'https://wemiller.com/tools/lightpost/studio/', origin: url.origin, gate: signupMode(env) === 'open' ? '' : signupMode(env), explicitLang: Boolean(queryLang), contact: env.CONTACT_EMAIL ?? '' });
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: { ...HEADERS, 'content-language': lang, vary: 'accept-language' } });
}

const BY_NAME = new Map(Object.values(FUNNEL_FILES).map((f) => [f.name, f]));
const decoded = new Map();

/** GET/HEAD /assets/<hashed name>: the display font and the pictures, from the Worker itself. Cached for good (the name carries a hash). */
// robots.txt and sitemap.xml for the public pages (the platform host sells the product, so crawlers are welcome on the funnel only).
export function robotsRoute(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const headers = { 'content-type': url.pathname === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' };
  const origin = url.origin;
  const body = url.pathname === '/robots.txt'
    ? `User-agent: *\nAllow: /\nDisallow: /platform/\nDisallow: /approve/\nDisallow: /report\nSitemap: ${origin}/sitemap.xml\n`
    : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(FUNNEL_PAGES).map((path) => `<url><loc>${origin}${path}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
}

export function assetRoute(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const file = BY_NAME.get(decodeURIComponent(url.pathname.slice('/assets/'.length)));
  if (!file) return new Response('Not found', { status: 404 });
  if (!decoded.has(file.name)) decoded.set(file.name, Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)));
  return new Response(request.method === 'HEAD' ? null : decoded.get(file.name), { status: 200, headers: { 'content-type': file.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'content-length': String(decoded.get(file.name).length) } });
}
