// The terms of service and acceptable-use page, served from the platform host: GET /terms (and /acceptable-use,
// which is the same page opened at its acceptable-use section). Who runs the service, how to reach them and the
// copyright agent come from OPERATOR_NAME, CONTACT_EMAIL, DMCA_AGENT and DMCA_ADDRESS (the agent's postal address, shown only with an agent); a line is left out when its setting is empty.

import { termsLanguage, termsPage } from '../engine/terms.js';

export function termsRoute(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  if (url.pathname === '/acceptable-use') return new Response(null, { status: 301, headers: { location: `/terms${url.search}#acceptable-use` } });
  const lang = termsLanguage(url.searchParams.get('lang'), request.headers.get('accept-language'));
  const html = termsPage(lang, { operator: env.OPERATOR_NAME, contact: env.CONTACT_EMAIL, copyrightAgent: env.DMCA_AGENT, copyrightAddress: env.DMCA_ADDRESS });
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'content-language': lang, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'", 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' } });
}
