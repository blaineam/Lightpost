import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { ROUTES } from '../../edge/worker.js';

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
