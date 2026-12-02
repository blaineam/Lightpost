// The outside services, built from the Worker's settings. Tests pass their own.

import { edgeFor, registrarFor } from './cloudflare.js';
import { paymentsFor } from './stripe.js';

export function services(env, fetcher = fetch) {
  return { registrar: registrarFor(env, fetcher), edge: edgeFor(env, fetcher), payments: paymentsFor(env, fetcher) };
}
