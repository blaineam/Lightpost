// The few Cloudflare calls the Helper makes, with the owner's own token, from the
// owner's own computer. Nothing is sent anywhere but api.cloudflare.com.

const BASE = 'https://api.cloudflare.com/client/v4';
/** How long one call may take. Uploading a Worker is the biggest, and fits easily. */
const TIMEOUT = 60_000;

export class CloudflareError extends Error {
  constructor(message, { status = 0, code = '', detail = '' } = {}) {
    super(message);
    this.name = 'CloudflareError';
    this.status = status;
    this.code = code;
    // What Cloudflare itself said, in its own words, to be shown after the plain message.
    this.detail = detail;
  }
}

/**
 * Cloudflare's token page with the permissions the Helper needs already ticked. The domain
 * steps need zone, DNS and registrar; the edge Worker (`edge: true`) also needs to edit
 * Workers scripts and D1 databases, so that button asks for those on top.
 */
export function tokenUrl({ edge = false } = {}) {
  const groups = JSON.stringify([
    { key: 'zone', type: 'edit' }, { key: 'dns', type: 'edit' }, { key: 'registrar_domains', type: 'edit' },
    ...(edge ? [{ key: 'workers_scripts', type: 'edit' }, { key: 'd1', type: 'edit' }] : []),
  ]);
  return `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({ permissionGroupKeys: groups, name: 'Lightpost Helper' })}`;
}

const cents = (dollars) => Math.round(Number.parseFloat(dollars) * 100);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createCloudflare({ token, fetch = globalThis.fetch.bind(globalThis) }) {
  async function call(method, path, body) {
    let response;
    try {
      const upload = body instanceof FormData;
      response = await fetch(`${BASE}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body && !upload && { 'content-type': 'application/json' }) },
        ...(body && { body: upload ? body : JSON.stringify(body) }),
        // A call that never answers must not leave the Helper waiting for ever.
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new CloudflareError('Cloudflare took too long to answer. Try again in a moment.', { code: 'timeout' });
      throw new CloudflareError('Could not reach Cloudflare. Check your internet connection and try again.', { code: 'offline' });
    }
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.success !== false) return data.result;
    const first = data.errors?.[0];
    const said = String(first?.message ?? response.status);
    let message = 'Cloudflare could not do that.';
    let code = '';
    if (response.status === 401 || response.status === 400 && /token/i.test(said)) {
      message = 'Cloudflare did not accept the token. Make a new one with the button and paste it again.';
      code = 'auth';
    } else if (response.status === 403) {
      message = 'The token is not allowed to do that. It needs “Zone: Edit”, “DNS: Edit” and “Registrar Domains: Edit”.';
      code = 'permission';
    } else if (response.status === 429) {
      message = 'Cloudflare is asking for a short break. Wait a minute and try again.';
      code = 'busy';
    } else if (response.status >= 500) {
      message = 'Cloudflare is having trouble right now. Try again in a few minutes.';
      code = 'down';
    } else if (/limit|quota|maximum|too many|exceed/i.test(said)) {
      message = 'Your Cloudflare account has reached a limit. Remove something you no longer use there, or ask Cloudflare for more room, and try again.';
      code = 'limit';
    } else if (response.status === 404) {
      message = 'Cloudflare could not find what the Helper asked for. Check the name and try again.';
      code = 'missing';
    }
    throw new CloudflareError(message, { status: response.status, code, detail: said });
  }

  return {
    /** The zone for a domain this account manages, or null. */
    async zone(domain) {
      return (await call('GET', `/zones?name=${encodeURIComponent(domain)}`))[0] ?? null;
    },

    /** Accounts the token can see (usually one). */
    accounts() {
      return call('GET', '/accounts');
    },

    /** Add a domain bought elsewhere. Its name servers must then be changed at the registrar. */
    createZone(domain, accountId) {
      return call('POST', '/zones', { account: { id: accountId }, name: domain, type: 'full' });
    },

    records(zoneId) {
      return call('GET', `/zones/${zoneId}/dns_records?per_page=500`);
    },

    addRecord(zoneId, { type, name, content }) {
      return call('POST', `/zones/${zoneId}/dns_records`, { type, name, content, ttl: 1, proxied: false });
    },

    /**
     * Availability and the price of a year, in cents, for each name. Cloudflare sells
     * at what the registry charges, with nothing added. Premium names are left out.
     */
    async check(accountId, domains) {
      const result = await call('POST', `/accounts/${accountId}/registrar/domain-check`, { domains });
      return domains.map((domain) => {
        const found = result.domains?.find((d) => d.name === domain);
        if (!found?.registrable || found.tier === 'premium') return { domain, available: false };
        return { domain, available: true, cents: cents(found.pricing.registration_cost), currency: String(found.pricing.currency).toLowerCase() };
      });
    },

    /**
     * Buy a year in the owner's own name, with auto-renew on, charged to the card on
     * their Cloudflare account. A registration that needs a moment is followed for
     * about 20 seconds.
     */
    async register(accountId, domain, contact, wait = pause) {
      const base = `/accounts/${accountId}/registrar`;
      let work = await call('POST', `${base}/registrations`, {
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
      });
      for (let i = 0; i < 10 && work.state !== 'succeeded'; i++) {
        if (work.state === 'failed') throw new CloudflareError(work.error?.message ?? 'Cloudflare could not register the domain.', { code: 'failed' });
        if (work.state === 'action_required') throw new CloudflareError('Cloudflare needs more information to register this domain. Finish it in the Cloudflare dashboard.', { code: 'action' });
        await wait(2000);
        work = await call('GET', `${base}/registrations/${domain}/registration-status`);
      }
      return { pending: work.state !== 'succeeded' };
    },

    // ---- the edge Worker: a D1 database and a script --------------------------------

    /** The D1 database with this name, or null. */
    async database(accountId, name) {
      return (await call('GET', `/accounts/${accountId}/d1/database?name=${encodeURIComponent(name)}`)).find((d) => d.name === name) ?? null;
    },

    createDatabase(accountId, name) {
      return call('POST', `/accounts/${accountId}/d1/database`, { name });
    },

    /** One SQL statement; resolves with its rows. */
    async query(accountId, databaseId, sql, params = []) {
      const [first] = await call('POST', `/accounts/${accountId}/d1/database/${databaseId}/query`, { sql, params });
      return first?.results ?? [];
    },

    /** Names of the Workers in the account. */
    async workers(accountId) {
      return (await call('GET', `/accounts/${accountId}/workers/scripts`)).map((w) => w.id);
    },

    /** Upload a Worker (a module and its bindings) as one multipart request. */
    uploadWorker(accountId, name, { source, bindings, keepBindings = [] }) {
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ main_module: 'worker.js', compatibility_date: '2025-01-01', bindings, observability: { enabled: false }, ...(keepBindings.length && { keep_bindings: keepBindings }) })], { type: 'application/json' }));
      form.append('worker.js', new Blob([source], { type: 'application/javascript+module' }), 'worker.js');
      return call('PUT', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(name)}`, form);
    },

    /** The settings a Worker has now: plain ones with their values, secret ones by name only. */
    async workerBindings(accountId, name) {
      return (await call('GET', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(name)}/settings`))?.bindings;
    },

    /** When the Worker runs by itself (cron patterns); an empty list stops it. */
    async setSchedule(accountId, name, crons) {
      await call('PUT', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(name)}/schedules`, crons.map((cron) => ({ cron })));
    },

    /** The account's workers.dev name, or null before one is chosen. */
    async workersSubdomain(accountId) {
      try {
        return (await call('GET', `/accounts/${accountId}/workers/subdomain`)).subdomain ?? null;
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    },

    async setWorkersSubdomain(accountId, subdomain) {
      return (await call('PUT', `/accounts/${accountId}/workers/subdomain`, { subdomain })).subdomain;
    },

    /** Serve a Worker from its workers.dev address. */
    async enableWorkersDev(accountId, name) {
      await call('POST', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(name)}/subdomain`, { enabled: true });
    },

    /** Serve a Worker from an address on one of the owner's own domains. */
    async attachDomain(accountId, { hostname, service, zoneId }) {
      await call('PUT', `/accounts/${accountId}/workers/domains`, { hostname, service, zone_id: zoneId, environment: 'production' });
    },

    async removeRecord(zoneId, id) {
      await call('DELETE', `/zones/${zoneId}/dns_records/${id}`);
    },
  };
}
