// Entry point for Cloudflare. The app host gets the control API (and the hosted
// editor from the static assets binding); every other host is a customer site.

import { handle } from './api.js';
import { renewDue, syncExpiry } from './domains.js';
import { services } from './services.js';
import { serve } from './serve.js';

export default {
  async fetch(request, env) {
    const host = new URL(request.url).hostname.toLowerCase();
    if (host !== env.APP_HOST) return serve(request, env);
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/') || path.startsWith('/webhooks/')) return handle(request, env);
    return env.ASSETS ? env.ASSETS.fetch(request) : handle(request, env);
  },

  /** Daily: charge for domains that renew soon, and note the ones that did. */
  async scheduled(event, env) {
    const svc = services(env);
    await syncExpiry(env, svc);
    await renewDue(env, svc);
  },
};
