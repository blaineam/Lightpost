import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

// The browser tests start from this server. It builds every starter, so a starter the build refuses (for example
// one with posts kept for members) breaks every browser run while the unit tests stay green.
test('the browser-test server builds every starter and starts listening', { timeout: 170_000 }, async () => {
  const port = 41_000 + Math.floor(Math.random() * 2000);
  const child = spawn(process.execPath, ['tests/e2e/server.mjs', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  let poll;
  const up = new Promise((resolve) => { poll = setInterval(() => { if (out.includes(`e2e sites on ${port}`)) resolve('up'); }, 200); });
  const result = await Promise.race([ended, up]);
  // Left running, the timer keeps the test process alive for ever when the server dies instead of starting.
  clearInterval(poll);
  child.kill();
  assert.equal(result, 'up', out.slice(-800));
});
