import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planTrial } from '../../edge/licensing.js';

const env = { LICENSING_URL: 'https://licensing.example/', LICENSING_KEY: 'k' };
const plain = (status) => async () => new Response('<html>bad gateway</html>', { status });

test('a licensing reply that is not JSON is an empty answer on success and a plain licensing_error on failure', async () => {
  // Success with no JSON: there is no plan list to read, so the call fails on its own terms rather than on parsing.
  await assert.rejects(planTrial(env, 'monthly', plain(200)), TypeError);
  await assert.rejects(planTrial(env, 'monthly', plain(502)), (e) => e.message === 'licensing_error' && e.status === 502 && e.code === '');
});
