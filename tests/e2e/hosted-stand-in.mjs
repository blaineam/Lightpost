// The real Lightpost Hosted Worker (edge/hosted.js) over a real in-memory SQLite database, with a pretend
// Licensing service behind it, answering for the address the editor calls. A page's requests to it are
// routed here, so sign-up with a passkey, the fee note, payment, the trial and identity can be used for
// real in a browser test, with no network and no real money. The checkout and identity pages are stubs.
import { CONTROL_MIGRATIONS } from '../../edge/tenancy.js';
import hosted from '../../edge/hosted.js';
import { sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

export const HOSTED = 'https://lightpost.wemiller.com';
const LICENSING = 'https://licensing.example';
const PLATFORM = `pk_${'p'.repeat(43)}`;

/**
 * @param context  a Playwright browser context
 * @param origin   the editor's origin; must be http://localhost:<port> (a passkey cannot belong to an IP address)
 * @returns `phase(name)` to move the pretend account along ('none', 'trial', 'verified'), `calls` to the Licensing service, and `stop()`
 */
export async function standInHosted(context, origin) {
  const { DatabaseSync } = await import('node:sqlite');
  const state = { phase: 'none', calls: [], accounts: 0 };
  const env = {
    CONTROL: sqliteD1(DatabaseSync, CONTROL_MIGRATIONS),
    RP_ID: new URL(origin).hostname, ACCOUNT_ORIGINS: origin, PLATFORM_HOST: new URL(HOSTED).hostname,
    PLATFORM_KEY_HASH: await sha256(PLATFORM), LICENSING_URL: `${LICENSING}/`, LICENSING_KEY: 'stand-in-key',
    SIGNUP: 'open', S3_ENDPOINT: 'https://s3.example', S3_BUCKET: 'lp', S3_REGION: 'us-east-1', S3_KEY_ID: 'id', S3_SECRET: 'secret',
  };
  const reply = (status, data) => new Response(JSON.stringify(data), { status });
  const licensing = async (url, init) => {
    const u = new URL(url);
    const body = init?.body ? JSON.parse(init.body) : {};
    state.calls.push({ method: init?.method ?? 'GET', path: u.pathname, body });
    if (u.pathname === '/v1/accounts') { state.accounts += 1; return reply(200, { account_id: `acct_${state.accounts}` }); }
    if (u.pathname === '/v1/plans/lightpost') return reply(200, { plans: ['hosted-monthly', 'hosted-yearly'].map((plan) => ({ plan, trial: { days: 7, fee_cents: 200, currency: 'USD' } })) });
    if (u.pathname === '/v1/checkout') return body.disclosure ? reply(200, { url: `https://checkout.example/pay/${body.plan}`, session_id: 's1', account_id: body.account_id }) : reply(400, { error: 'disclosure_required' });
    if (u.pathname === '/v1/portal') return reply(200, { url: 'https://portal.example/manage' });
    if (u.pathname === '/v1/identity') return reply(200, { url: 'https://verify.example/start', status: 'pending', attempts: 1 });
    if (/\/entitlement$/.test(u.pathname)) {
      const identity = state.phase === 'verified' ? { status: 'verified', error_code: null, verified_at: 1, attempts: 1 } : { status: 'none', error_code: null, attempts: 0 };
      if (state.phase === 'none') return reply(200, { active: false, status: 'none', plan: null, expires_at: null, auto_renew: false, identity });
      return reply(200, { active: true, status: 'active', plan: 'hosted-yearly', expires_at: 4102444800, auto_renew: true, identity, ...(state.phase === 'trial' && { trial: { ends_at: 4102444800, fee_cents: 200 } }) });
    }
    return reply(404, {});
  };
  // The Worker asks the Licensing service with the global fetch; everything else goes on as usual.
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => (new URL(String(url)).origin === new URL(LICENSING).origin ? licensing(url, init) : real(url, init));
  await context.route(`${HOSTED}/**`, async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    const response = await hosted.fetch(new Request(request.url(), { method: request.method(), headers: { ...headers, 'cf-connecting-ip': '203.0.113.7' }, ...(request.postData() ? { body: request.postData() } : {}) }), env, {});
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  // Pages the editor sends people to: stubs that say where they are.
  for (const [host, label] of [['checkout.example', 'Checkout page'], ['verify.example', 'Identity page'], ['portal.example', 'Billing portal']]) {
    await context.route(`https://${host}/**`, (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>${label}</title><h1>${label}</h1>` }));
  }
  return { phase: (name) => { state.phase = name; }, calls: state.calls, stop: () => { globalThis.fetch = real; } };
}
