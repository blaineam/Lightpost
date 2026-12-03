import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { createEdgeNet, reachEdge } from '../../scripts/helper-edge-net.mjs';
import { createRoutes, speak } from '../../scripts/helper-routes.mjs';
import { nodeFiles } from '../helpers.js';

const run = promisify(execFile);
const EDGE = 'https://edge.rosasbakery.com';
const text = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

/** A fake of the program's two commands: the owner says yes or no, and a server answers. */
function program({ allowed = true, down = false } = {}) {
  const calls = [];
  const invoke = async (command, args) => {
    calls.push([command, args]);
    if (command === 'edge_allow') {
      if (!allowed) throw 'declined';
      return args.address;
    }
    if (down) throw 'unreachable';
    if (args.path === '/admin/export/forms') return { status: 200, content_type: 'text/csv; charset=utf-8', body: 'a,b\r\n' };
    if (args.path === '/') return { status: 200, content_type: 'application/json', body: '{"name":"lightpost-edge","version":2}' };
    if (args.authorization !== 'Bearer lp_ok') return { status: 401, content_type: 'application/json', body: '{}' };
    return { status: 200, content_type: '', body: '{"ok":true}' };
  };
  return { invoke, calls };
}

test('the owner is asked in their own language before the Helper talks to a server of theirs', async () => {
  const { invoke, calls } = program();
  const net = createEdgeNet(invoke);
  await net.allow(EDGE, speak('de'));
  assert.equal(calls[0][0], 'edge_allow');
  assert.equal(calls[0][1].address, EDGE);
  assert.equal(calls[0][1].title, 'Dein Lightpost-Server');
  assert.equal(calls[0][1].allow, 'Erlauben');
  assert.match(calls[0][1].message, /\{0\}.*Lightpost-Server/);
  await assert.rejects(createEdgeNet(program({ allowed: false }).invoke).allow(EDGE, speak('de')), (e) => e.code === 'declined' && e.message === 'You did not allow the Helper to talk to that server.');
});

test('requests go through the program with only what the server needs, and come back as responses', async () => {
  const { invoke, calls } = program();
  const net = createEdgeNet(invoke);
  const csv = await net.fetch(`${EDGE}/admin/export/forms`, { method: 'GET', headers: { authorization: 'Bearer lp_ok', cookie: 'no' } });
  assert.equal(csv.status, 200);
  assert.equal(await csv.text(), 'a,b\r\n');
  assert.equal(csv.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.deepEqual(calls[0][1], { origin: EDGE, method: 'GET', path: '/admin/export/forms', authorization: 'Bearer lp_ok', body: null });
  const plain = await net.fetch(`${EDGE}/admin/tickets?status=all&limit=50`, { method: 'POST', headers: { authorization: 'Bearer lp_ok' }, body: '{"message":"Hi"}' });
  assert.deepEqual(await plain.json(), { ok: true });
  assert.equal(plain.headers.get('content-type'), 'text/plain;charset=UTF-8', 'a body with no stated type is plain text');
  assert.deepEqual(calls[1][1], { origin: EDGE, method: 'POST', path: '/admin/tickets?status=all&limit=50', authorization: 'Bearer lp_ok', body: '{"message":"Hi"}' });
  const bare = await net.fetch(`${EDGE}/admin/live`);
  assert.equal(bare.status, 401);
  assert.equal(calls[2][1].method, 'GET');
});

test('without the program the ordinary network is used, and an address that is not a server is left to the check', async () => {
  const plain = async () => new Response('x');
  assert.equal(await reachEdge({ net: null, fetch: plain, edgeUrl: EDGE, say: speak('en') }), plain);
  const { invoke, calls } = program();
  const net = createEdgeNet(invoke);
  assert.equal(await reachEdge({ net, fetch: plain, edgeUrl: EDGE, say: speak('en') }), net.fetch);
  assert.equal(calls.length, 1);
  await reachEdge({ net, fetch: plain, edgeUrl: 'nonsense', say: speak('en') });
  assert.equal(calls.length, 1, 'nothing to ask about');
});

test('route: the inbox and the check work on a name of the owner’s own once they allow it, and stop politely when they do not', async () => {
  const { invoke, calls } = program();
  const routes = createRoutes({ fetch: async () => { throw new Error('the window must not reach it'); }, files: nodeFiles, edgeSource: async () => 'x', edgeNet: createEdgeNet(invoke) });
  assert.deepEqual(await routes.edgeInbox({ edgeUrl: EDGE, adminKey: 'lp_ok', action: 'forms' }), { csv: 'a,b\r\n' });
  assert.equal((await routes.edgeTest({ edgeUrl: EDGE, adminKey: '' })).version, 2);
  assert.equal(calls.filter(([c]) => c === 'edge_allow').length, 2);
  const refused = createRoutes({ fetch: async () => { throw new Error('no'); }, files: nodeFiles, edgeSource: async () => 'x', edgeNet: createEdgeNet(program({ allowed: false }).invoke) });
  assert.equal((await refused.edgeInbox({ edgeUrl: EDGE, adminKey: 'lp_ok', action: 'forms', lang: 'fr' })).error, 'Vous n’avez pas autorisé l’Assistant à communiquer avec ce serveur.');
  assert.equal((await refused.edgeTest({ edgeUrl: EDGE, adminKey: 'x', lang: 'es' })).error, 'No permitiste que el Helper hable con ese servidor.');
  const down = createRoutes({ fetch: async () => { throw new Error('no'); }, files: nodeFiles, edgeSource: async () => 'x', edgeNet: createEdgeNet(program({ down: true }).invoke) });
  assert.equal((await down.edgeInbox({ edgeUrl: EDGE, adminKey: 'lp_ok', action: 'forms' })).error, 'Your server did not answer. Check the address.');
});

test('the program lets the Helper’s window use only these two commands for it, and no broad network access', async () => {
  const [main, build, caps] = await Promise.all([text('helper-app/src-tauri/src/main.rs'), text('helper-app/src-tauri/build.rs'), text('helper-app/src-tauri/capabilities/default.json')]);
  for (const name of ['edge_allow', 'edge_request']) {
    assert.match(build, new RegExp(`"${name}"`));
    assert.match(main, new RegExp(`async fn ${name}\\(`));
    assert.match(main, new RegExp(`^\\s+${name},$`, 'm'));
    assert.match(caps, new RegExp(`"allow-${name.replace('_', '-')}"`));
  }
  const allowed = JSON.parse(caps).permissions.find((p) => p.identifier === 'http:default').allow.map((x) => x.url);
  assert.deepEqual(allowed, ['https://api.cloudflare.com/*', 'https://api.github.com/*', 'https://cloudflare-dns.com/*']);
  // The request command never follows a redirect, only GET and POST, only a server that was allowed.
  assert.match(main, /redirect::Policy::none\(\)/);
  assert.match(main, /edge::safe_method\(&method\)/);
  assert.match(main, /contains\(&origin\)/);
});

test('the rules for which servers and paths are acceptable pass their own tests', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'edge-rs-'));
  try {
    const binary = join(dir, 'edge-test');
    try {
      await run('rustc', ['--edition', '2021', '--test', new URL('../../helper-app/src-tauri/src/edge.rs', import.meta.url).pathname, '-o', binary]);
    } catch (error) {
      if (error.code === 'ENOENT') return t.skip('no Rust compiler here');
      throw error;
    }
    const { stdout } = await run(binary);
    assert.match(stdout, /test result: ok\. 4 passed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
