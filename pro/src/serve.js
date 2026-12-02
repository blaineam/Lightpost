// The serving Worker: one program answers for every customer's site. It finds
// the site from the host name, checks the subscription, and streams the file.

import { cleanPath } from './publish.js';
import { isServing } from './plans.js';
import { getJson } from './store.js';

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000',
};

const page = (status, title, text, extra = {}) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><body style="font:18px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem"><h1>${title}</h1><p>${text}</p>`, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...extra },
  });

const cacheFor = (path) => (/^(assets|media)\//.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=60, must-revalidate');

export async function serve(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return page(405, 'Not allowed', 'This site only answers to reading.', { allow: 'GET, HEAD' });
  const url = new URL(request.url);
  const entry = await getJson(env.META, `host:${url.hostname.toLowerCase()}`, 30);
  if (!entry) return page(404, 'No site here', 'Nothing is published at this address.');
  // The www address goes to the plain one, so a site has a single home.
  if (entry.redirect) return new Response(null, { status: 301, headers: { location: `https://${entry.redirect}${url.pathname}${url.search}`, ...SECURITY } });
  const [site, tenant] = await Promise.all([getJson(env.META, `site:${entry.site}`, 30), getJson(env.META, `tenant:${entry.tenant}`, 30)]);
  if (!site?.current) return page(404, 'No site here', 'Nothing is published at this address.');
  if (site.status === 'suspended') return page(451, 'Site unavailable', 'This site has been taken down after a report. The owner has been told.');
  if (!isServing(tenant)) return page(402, 'This site is paused', 'The owner’s subscription has lapsed. The site and everything on it are kept, and it comes back as soon as the subscription is renewed.');

  let path;
  try {
    path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  } catch {
    return page(400, 'Bad address', 'That address is not valid.');
  }
  if (path && !path.endsWith('/') && !cleanPath(path)) return page(400, 'Bad address', 'That address is not valid.');
  const prefix = `sites/${site.id}/${site.current}/`;
  const fetchObject = (key) => env.SITES.get(prefix + key);
  let key = path === '' || path.endsWith('/') ? `${path}index.html` : path;
  let object = await fetchObject(key);
  let status = 200;
  if (!object && !path.endsWith('/') && path) {
    // A folder asked for without its closing slash goes to the slash, so relative links work.
    if (await fetchObject(`${path}/index.html`)) return new Response(null, { status: 301, headers: { location: `${url.pathname}/${url.search}`, ...SECURITY } });
  }
  if (!object) {
    object = await fetchObject('404.html');
    key = '404.html';
    status = 404;
    if (!object) return page(404, 'Not found', 'There is no page at this address.');
  }
  const headers = new Headers(SECURITY);
  headers.set('content-type', object.httpMetadata?.contentType ?? 'application/octet-stream');
  headers.set('cache-control', status === 200 ? cacheFor(key) : 'public, max-age=60');
  return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
}
