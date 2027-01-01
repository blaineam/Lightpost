// The editor's side of Lightpost Hosted: a passkey account and the plan, spoken to the Hosted service.
// Nothing here touches the owner's website; it only signs in and sends them to pay.
// Nothing is stored but the session token, on this device, and the owner can sign out to remove it.

/** The Hosted service. The editor lives at wemiller.com/tools/lightpost/ and calls it across origins. */
export const HOSTED_API = 'https://lightpost.wemiller.com';
/** What the plans cost, stated on our page before anyone is sent to pay. Must match the Licensing catalog. */
export const PRICES = { monthly: '$5.99', yearly: '$49.99' };
const TOKEN_KEY = 'hostedSession';

const toBytes = (text) => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export class HostedError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

/**
 * @param {{fetch: Function, db: {get: Function, set: Function}, window: object, api?: string, language?: () => string}} env
 */
export function createHosted({ fetch, db, window, api = HOSTED_API, language = () => 'en' }) {
  let session = null;
  const loaded = db.get(TOKEN_KEY).then((value) => { session = value || null; });

  async function call(path, { method = 'GET', body, auth = true } = {}) {
    await loaded;
    let response;
    try {
      response = await fetch(`${api}${path}`, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(auth && session && { authorization: `Bearer ${session}` }) }, ...(body && { body: JSON.stringify(body) }) });
    } catch { throw new HostedError('unreachable', 0); }
    const data = (await response.json().catch(() => null)) ?? {};
    if (!response.ok) {
      if (response.status === 401 && auth) await save(null);
      throw Object.assign(new HostedError(data.error ?? 'failed', response.status), { data });
    }
    return data;
  }
  /** Where the editor is, without a query or hash: where payment and identity checks return to. */
  const back = () => `${window.location.origin}${window.location.pathname}`;
  async function save(token) { session = token; await db.set(TOKEN_KEY, token); }

  const credentials = () => window.navigator.credentials;
  async function ask(make) {
    try { return await make(); } catch { throw new HostedError('passkey_cancelled', 0); }
  }

  /** Make a passkey on this device: for a new account, or (with the session sent along) one more for this account. */
  async function makePasskey(body, auth) {
    const { publicKey } = await call('/account/register/options', { method: 'POST', body, auth });
    const created = await ask(() => credentials().create({ publicKey: {
      ...publicKey,
      challenge: toBytes(publicKey.challenge),
      user: { ...publicKey.user, id: new TextEncoder().encode(publicKey.user.id) },
      excludeCredentials: (publicKey.excludeCredentials ?? []).map((c) => ({ ...c, id: toBytes(c.id) })),
    } }));
    return call('/account/register/verify', { method: 'POST', auth, body: { credential: { id: created.id, response: { clientDataJSON: toText(created.response.clientDataJSON), attestationObject: toText(created.response.attestationObject) } } } });
  }

  return {
    async signedIn() { await loaded; return Boolean(session); },

    /** A new account: a passkey made on this device. Returns the recovery code, shown once. */
    async signUp(invite = '', email = '') {
      const body = { ...(invite && { invite }), ...(email && { email, lang: language() }) };
      const done = await makePasskey(body, false);
      await save(done.session);
      return done.recovery_code;
    },

    async signIn() {
      const { publicKey } = await call('/account/login/options', { method: 'POST', body: {}, auth: false });
      const got = await ask(() => credentials().get({ publicKey: { ...publicKey, challenge: toBytes(publicKey.challenge) } }));
      const handle = got.response.userHandle ? new TextDecoder().decode(got.response.userHandle) : undefined;
      const done = await call('/account/login/verify', { method: 'POST', auth: false, body: { credential: { id: got.id, response: { clientDataJSON: toText(got.response.clientDataJSON), authenticatorData: toText(got.response.authenticatorData), signature: toText(got.response.signature), ...(handle && { userHandle: handle }) } } } });
      await save(done.session);
    },

    async signOut() {
      try { await call('/account/logout', { method: 'POST', body: {} }); } catch { /* the token is dropped either way */ }
      await save(null);
    },

    /** Sign in with the recovery code. Returns the next one, shown once. Every other session ends. */
    async recover(code) {
      const done = await call('/account/recover', { method: 'POST', body: { recovery_code: code }, auth: false });
      await save(done.session);
      return done.recovery_code;
    },
    /** End every session of this account, this one too. Unlike signOut, a failure is told: the others would still be open. */
    async signOutEverywhere() {
      await call('/account/logout/everywhere', { method: 'POST', body: {} });
      await save(null);
    },
    /** This account: its passkeys and its sites. */
    me: () => call('/account/me'),
    addPasskey: () => makePasskey({}, true),
    removePasskey: (id) => call(`/account/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' }),

    billing: () => call('/account/billing'),
    /** The address for notices: masked, and whether it has been confirmed. */
    notice: () => call('/account/email'),
    setNotice: (email) => call('/account/email', { method: 'POST', body: { email, lang: language() } }),
    removeNotice: () => call('/account/email', { method: 'DELETE' }),
    terms: (plan) => call(`/account/billing/terms?plan=${plan}&lang=${encodeURIComponent(language())}`),


    /**
     * Send the owner to pay. `shown` must be true: the page has shown the fee-and-trial note and the owner
     * confirmed they read it. The service refuses to start checkout otherwise.
     */
    async checkout(plan, shown) {
      const { url } = await call('/account/billing/checkout', { method: 'POST', body: { plan, lang: language(), accepted: shown === true, return_url: back() } });
      return url;
    },
    portal: async () => (await call('/account/billing/portal', { method: 'POST', body: { return_url: back() } })).url,
    identity: async () => (await call('/account/billing/identity', { method: 'POST', body: { return_url: back() } })).url,
  };
}
