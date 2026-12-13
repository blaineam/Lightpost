// Writes the control database's steps (edge/tenancy.js) as the numbered .sql files `wrangler d1 migrations apply`
// reads from edge/d1/. The list in tenancy.js is the one truth; a test fails if the files drift from it.
//
//   node scripts/hosted-migrations.mjs            write or refresh edge/d1/*.sql
//   node scripts/hosted-migrations.mjs --check    exit 1 if they differ

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONTROL_MIGRATIONS } from '../edge/tenancy.js';
import { ENGINE_ROOT, isMain } from './build.mjs';

export const sqlFor = (migration) => `-- ${migration.name}: generated from edge/tenancy.js by scripts/hosted-migrations.mjs. Edit the JavaScript, not this file.\n${migration.statements.map((s) => `${s};`).join('\n')}\n`;

/** Files that are missing, changed or left over, as names. Empty means up to date. */
export async function drift(root = ENGINE_ROOT) {
  const dir = join(root, 'edge/d1');
  const have = await readdir(dir).catch(() => []);
  const wanted = CONTROL_MIGRATIONS.map((m) => `${m.name}.sql`);
  const wrong = [];
  for (const m of CONTROL_MIGRATIONS) if ((await readFile(join(dir, `${m.name}.sql`), 'utf8').catch(() => null)) !== sqlFor(m)) wrong.push(`${m.name}.sql`);
  return [...wrong, ...have.filter((f) => f.endsWith('.sql') && !wanted.includes(f))];
}

export async function main(args = process.argv.slice(2), root = ENGINE_ROOT, log = console.log) {
  if (args.includes('--check')) {
    const bad = await drift(root);
    if (bad.length) { log(`Out of date: ${bad.join(', ')}. Run node scripts/hosted-migrations.mjs`); return 1; }
    log('The migration files match edge/tenancy.js.');
    return 0;
  }
  await mkdir(join(root, 'edge/d1'), { recursive: true });
  for (const m of CONTROL_MIGRATIONS) await writeFile(join(root, `edge/d1/${m.name}.sql`), sqlFor(m));
  log(`Wrote ${CONTROL_MIGRATIONS.length} files to edge/d1/.`);
  return 0;
}

if (isMain(import.meta.url)) process.exitCode = await main();
