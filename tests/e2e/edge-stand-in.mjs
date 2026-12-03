// The real edge Worker over a real (in-memory SQLite) database, answering for the address the
// feature pages are built with. A page's requests to it are routed here, so booking, polls,
// sign-in and the help desk can be used for real in a browser test without a network.
import { MIGRATIONS } from '../../edge/migrations.js';
import { handle, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

export const EDGE = 'https://edge.example.net';
export const ADMIN_KEY = `lp_${'k'.repeat(43)}`;

/**
 * Answer the page's calls to the stand-in edge.
 * @param context  a Playwright browser context
 * @param origin   the origin the page is served from (the Worker only answers its own sites)
 * @returns the owner's `admin(method, path, body)` call and the mail the Worker tried to send
 */
export async function standInEdge(context, origin) {
  const { DatabaseSync } = await import('node:sqlite');
  const env = {
    DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 'salt', ADMIN_KEY_HASH: await sha256(ADMIN_KEY), SITE_ORIGINS: origin,
    // Mail goes to a web address the test can read, instead of to anyone.
    MAIL_PROVIDER: 'webhook', MAIL_TARGET: 'https://mail.example/in',
  };
  const mail = [];
  const send = async (url, init) => {
    let body = init?.body ?? null;
    try { body = JSON.parse(body); } catch { /* not JSON: kept as it is */ }
    mail.push({ url, body });
    return new Response('{}');
  };
  let visitor = 0;
  const call = (request, extra = {}) => handle(request, env, {}, { fetch: send, ...extra });
  await context.route(`${EDGE}/**`, async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    const response = await call(new Request(request.url(), {
      method: request.method(),
      headers: { ...headers, 'cf-connecting-ip': `203.0.113.${(visitor += 1) % 250}` },
      ...(request.postData() ? { body: request.postData() } : {}),
    }));
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  const admin = async (method, path, body) => {
    const response = await call(new Request(`${EDGE}${path}`, {
      method,
      headers: { authorization: `Bearer ${ADMIN_KEY}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...(await response.json().catch(() => ({}))) };
  };
  return { admin, mail };
}
