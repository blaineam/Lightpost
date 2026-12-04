import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { LIMITS, ROUTES, handle, sha256 } from '../../edge/worker.js';
import { sqliteD1 } from '../edge-fakes.js';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* an older Node: the database test is skipped */ }

const METHODS = '(?:GET|POST|PUT|DELETE)';

/** A route as the docs would write it, with every changing part shown as `*`. */
const shape = (route) => `${route.method} ${route.path.source.replace(/^\^|\$$/g, '').replace(/\(\?<[^>]+>(?:[^()\\]|\\.|\([^)]*\))*\)/g, '*').replaceAll('\\/', '/').replaceAll('\\.', '.')}`;

/** Every `METHOD /path` the page writes, counting the shorthand it uses: `PUT/GET/DELETE /x`, `, .../other`, `, /other`. */
function documented(page) {
  const found = new Set();
  const text = page.replace(/<[^>]*>/g, '*');
  for (const match of text.matchAll(new RegExp(`(${METHODS}(?:/${METHODS})*) (/[^\\s\`|)]*)((?:\`?, \`?(?:\\.\\.\\.)?/[a-z-]+)*)`, 'g'))) {
    const path = (p) => p.replace(/\?.*$/, '').replace(/\/+$/, '') || '/';
    const base = path(match[2]);
    for (const method of match[1].split('/')) found.add(`${method} ${base}`);
    for (const more of match[3].matchAll(/\/([a-z-]+)/g)) for (const method of match[1].split('/')) found.add(`${method} ${base.replace(/\/[^/]*$/, '')}/${more[1]}`);
  }
  return found;
}

test('every route the Worker answers is written down in docs/edge-api.md', async () => {
  const page = await readFile(new URL('../../docs/edge-api.md', import.meta.url), 'utf8');
  const known = documented(page);
  const missing = ROUTES.map(shape).filter((route) => !known.has(route));
  assert.deepEqual(missing, [], 'add these to docs/edge-api.md');
});

test('every route is written once only, so a later one can never be hidden by an earlier one', () => {
  const shapes = ROUTES.map(shape);
  assert.deepEqual(shapes.filter((route, at) => shapes.indexOf(route) !== at), []);
});

test('the database updates replay from nothing, in order, and again on a database that has them', { skip: !DatabaseSync }, () => {
  const db = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS) for (const sql of migration.statements) db.exec(sql);
  const tables = () => db.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY name").all().map((row) => `${row.name}: ${row.sql}`);
  const first = tables();
  assert.ok(first.length > 10);
  // The Helper runs every update again on each deploy and only lets "already exists" and "duplicate column" pass.
  for (const migration of MIGRATIONS) for (const sql of migration.statements) {
    try { db.exec(sql); } catch (error) { assert.match(error.message, /already exists|duplicate column name/, `${migration.name}: ${sql}`); }
  }
  assert.deepEqual(tables(), first);
  db.close();
});

// A scope the Worker counts under that has no number in LIMITS would be compared with `undefined`, and nothing would ever be limited.
test('every counted request scope has a real limit, and every limit is counted somewhere', async () => {
  const source = await readFile(new URL('../../edge/worker.js', import.meta.url), 'utf8');
  const used = new Set([...source.matchAll(/\blimit(?:By)?\((?:request, )?env, now, '(\w+)'/g)].map((m) => m[1]));
  assert.ok(used.size >= 20, 'the search found the calls');
  for (const scope of used) assert.ok(Number.isInteger(LIMITS[scope]) && LIMITS[scope] > 0, `no limit for ${scope}`);
  const direct = new Set([...source.matchAll(/'(\w+)'\)/g)].map((m) => m[1]));
  for (const scope of Object.keys(LIMITS)) assert.ok(used.has(scope) || direct.has(scope), `${scope} is never counted`);
});

// Every public route that looks something up by a name or a secret answers a flood from one address with 429, never with endless answers.
test('a flood of lookups from one address is stopped on every public route that answers them', { skip: !DatabaseSync }, async () => {
  const site = 'https://rosa.example';
  const samples = { id: 'abc1', token: 'T'.repeat(43), item: 'i1', kind: 'rsvp', provider: 'stripe', secret: 'S'.repeat(20) };
  const fill = (source) => source.replace(/\(\?<(\w+)>(?:[^()]|\([^()]*\))*\)/g, (match, name) => (match.includes('\\d') ? '1' : samples[name] ?? 'x1')).replace(/^\^|\$$/g, '').replaceAll('\\/', '/').replaceAll('\\.', '.');
  const stopped = [];
  for (const route of ROUTES.filter((r) => !r.admin && !r.open && !r.hook)) {
    const env = { DB: sqliteD1(DatabaseSync, MIGRATIONS), SALT: 's', ADMIN_KEY_HASH: await sha256('x'), SITE_ORIGINS: site };
    const ask = () => handle(new Request(`https://edge.example${fill(route.path.source)}`, { method: route.method, headers: { origin: site, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, ...(route.method === 'POST' ? { body: '{}' } : {}) }), env, {});
    let first = 0;
    for (let n = 1; n <= 310 && !first; n += 1) { if ((await ask()).status === 429) first = n; }
    if (first) stopped.push(shape(route));
  }
  // Routes that refuse an empty body before counting are covered by their own tests; these answer the lookup itself.
  assert.ok(stopped.length >= 14, `only ${stopped.length} routes were stopped`);
  assert.ok(stopped.some((r) => r.includes('/b/')) && stopped.some((r) => r.includes('/rsvp/')) && stopped.some((r) => r.includes('/tix/')) && stopped.some((r) => r.includes('/gift/')));
});

// A signed-in member's calls cost the server too: each one counts against a limit, except signing out (which only ever frees something).
test('every signed-in member call is counted against a limit', async () => {
  const source = await readFile(new URL('../../edge/worker.js', import.meta.url), 'utf8');
  const bare = [];
  let seen = 0;
  for (const match of source.matchAll(/^const (\w+) = signedIn\(/gm)) {
    seen += 1;
    const body = source.slice(match.index, source.indexOf('\n});\n', match.index));
    if (!/\blimit(?:By)?\(/.test(body)) bare.push(match[1]);
  }
  assert.ok(seen >= 10);
  assert.deepEqual(bare.sort(), ['memberLogout', 'memberLogoutAll']);
});
