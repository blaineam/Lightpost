// The few Cloudflare calls the Helper makes, with the owner's own token, from the
// owner's own computer. Nothing is sent anywhere but api.cloudflare.com.

const BASE = 'https://api.cloudflare.com/client/v4';

export class CloudflareError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.name = 'CloudflareError';
    this.status = status;
    this.code = code;
  }
}

/** Cloudflare's token page with the two permissions the Helper needs already ticked. */
export function tokenUrl() {
  const groups = JSON.stringify([{ key: 'zone', type: 'edit' }, { key: 'dns', type: 'edit' }]);
  return `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({ permissionGroupKeys: groups, name: 'Lightpost Helper' })}`;
}

export function createCloudflare({ token, fetch = globalThis.fetch.bind(globalThis) }) {
  async function call(method, path, body) {
    let response;
    try {
      response = await fetch(`${BASE}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) },
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new CloudflareError('Could not reach Cloudflare. Check your internet connection and try again.', { code: 'offline' });
    }
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.success !== false) return data.result;
    const first = data.errors?.[0];
    let message = `Cloudflare said: ${first?.message ?? response.status}`;
    let code = '';
    if (response.status === 401 || response.status === 400 && /token/i.test(first?.message ?? '')) {
      message = 'Cloudflare did not accept the token. Make a new one with the button and paste it again.';
      code = 'auth';
    } else if (response.status === 403) {
      message = 'The token is not allowed to do that. It needs “Zone: Edit” and “DNS: Edit”.';
      code = 'permission';
    }
    throw new CloudflareError(message, { status: response.status, code });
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

    async removeRecord(zoneId, id) {
      await call('DELETE', `/zones/${zoneId}/dns_records/${id}`);
    },
  };
}
