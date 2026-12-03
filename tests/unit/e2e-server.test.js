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
  const result = await Promise.race([ended, new Promise((resolve) => { const t = setInterval(() => { if (out.includes(`e2e sites on ${port}`)) { clearInterval(t); resolve('up'); } }, 200); })]);
  child.kill();
  assert.equal(result, 'up', out.slice(-800));
});
