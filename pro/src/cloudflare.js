// Cloudflare as registrar and edge. One account does everything:
//   registrar  search, price and register a domain (Registrar API, public beta)
//   edge       make the zone, attach the Worker to the apex and www as Workers
//              Custom Domains (DNS records and certificates are made by Cloudflare)
//
// Written from Cloudflare's published docs. The Registrar API is a beta and has
// no renew call, no transfer-code call and no sandbox, so renewals ride on
// auto-renew and transfer-out is a manual step (see pro/README.md).

const BASE = 'https://api.cloudflare.com/client/v4';

export class CloudflareError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(env, method, path, body, fetcher = fetch, headers = {}) {
  const response = await fetcher(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.CF_TOKEN}`, 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    const first = data.errors?.[0];
    throw new CloudflareError(first?.message ?? `Cloudflare answered ${response.status}`, response.status, first?.code);
  }
  return { result: data.result, status: response.status };
}

const cents = (dollars) => Math.round(Number.parseFloat(dollars) * 100);

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The Registrar API for one account. `wait` is replaceable so tests need not sleep. */
export function registrarFor(env, fetcher = fetch, wait = pause) {
  const account = `/accounts/${env.CF_ACCOUNT_ID}/registrar`;
  return {
    /** Real-time availability and what the registry charges for a year, in cents. */
    async check(domain) {
      const { result } = await call(env, 'POST', `${account}/domain-check`, { domains: [domain] }, fetcher);
      const found = result.domains?.find((d) => d.name === domain);
      if (!found?.registrable || found.tier === 'premium') return { available: false, reason: found?.reason ?? 'unavailable' };
      return { available: true, cost: cents(found.pricing.registration_cost), renewal: cents(found.pricing.renewal_cost), currency: String(found.pricing.currency).toLowerCase() };
    },

    /**
     * Register in the customer's name with auto-renew on. A registration that
     * needs a moment is followed for about 20 seconds; if it is still working,
     * it counts as started and `info` fills in the date later.
     */
    async register(domain, contact) {
      const body = {
        domain_name: domain,
        auto_renew: true,
        contacts: {
          registrant: {
            email: contact.email,
            phone: contact.phone,
            postal_info: {
              name: `${contact.firstName} ${contact.lastName}`.trim(),
              organization: contact.organization || undefined,
              address: { street: contact.street, city: contact.city, state: contact.state || undefined, postal_code: contact.postalCode, country_code: contact.country },
            },
          },
        },
      };
      const { result } = await call(env, 'POST', `${account}/registrations`, body, fetcher);
      let work = result;
      for (let i = 0; i < 10 && work.state !== 'succeeded'; i++) {
        if (work.state === 'failed') throw new CloudflareError(work.error?.message ?? 'Registration failed', 502, work.error?.code);
        if (work.state === 'action_required') throw new CloudflareError('The registry needs more information for this domain.', 422, 'action_required');
        await wait(2000);
        work = (await call(env, 'GET', `${account}/registrations/${domain}/registration-status`, undefined, fetcher)).result;
      }
      return { ref: domain, expires: work.context?.registration?.expires_at ?? null, pending: work.state !== 'succeeded' };
    },

    /** Current state of a registered domain. */
    async info(domain) {
      const { result } = await call(env, 'GET', `${account}/registrations/${domain}`, undefined, fetcher);
      return { status: result.status, expires: result.expires_at, autoRenew: result.auto_renew };
    },

    /** There is no renew call. Cloudflare renews on its own; this reports the date it now shows. */
    async renew(domain) {
      const info = await this.info(domain);
      if (!info.autoRenew) throw new CloudflareError('Auto-renew is off for this domain.', 409, 'auto_renew_off');
      return { expires: info.expires };
    },

    /** Best effort: the update call for auto-renew is not fully documented yet. */
    async setAutoRenew(domain, on) {
      await call(env, 'PATCH', `${account}/registrations/${domain}`, { auto_renew: on }, fetcher);
    },

    /** The transfer code can only be made in the dashboard today. */
    async authCode() {
      return null;
    },
  };
}

/** Zones and Worker attachment. */
export function edgeFor(env, fetcher = fetch) {
  const zoneFor = async (domain) => {
    try {
      const { result } = await call(env, 'POST', '/zones', { account: { id: env.CF_ACCOUNT_ID }, name: domain, type: 'full' }, fetcher);
      return result;
    } catch (error) {
      // Registering at Cloudflare already made it, or an earlier try did.
      const { result } = await call(env, 'GET', `/zones?name=${encodeURIComponent(domain)}&account.id=${env.CF_ACCOUNT_ID}`, undefined, fetcher);
      if (!result?.[0]) throw error;
      return result[0];
    }
  };
  return {
    /** Make the zone if needed and attach the Worker to the apex and www. Throws until the zone is active. */
    async addHostnames(domain) {
      const zone = await zoneFor(domain);
      if (zone.status !== 'active') throw new CloudflareError('The domain is still being set up at Cloudflare.', 409, 'zone_pending');
      for (const hostname of [domain, `www.${domain}`]) {
        await call(env, 'PUT', `/accounts/${env.CF_ACCOUNT_ID}/workers/domains`, { hostname, service: env.WORKER_NAME, zone_id: zone.id, environment: 'production' }, fetcher);
      }
    },

    /** 'active' once the Worker answers on the hostname with its certificate. */
    async status(hostname) {
      const { result } = await call(env, 'GET', `/accounts/${env.CF_ACCOUNT_ID}/workers/domains?hostname=${encodeURIComponent(hostname)}`, undefined, fetcher);
      const row = result?.[0];
      if (!row) return 'pending';
      return row.enabled !== false && row.cert_id ? 'active' : 'pending';
    },
  };
}
