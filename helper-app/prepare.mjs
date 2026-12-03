#!/usr/bin/env node
// Gathers what the app shows into two folders, before `cargo tauri build`:
//   helper-app/web/         the Helper's own window: its page in every language, the glue that
//                           answers the page, and the exact files that page imports
//   helper-app/web-editor/  the editor, built into the program for the editor window
// Run: node helper-app/prepare.mjs

import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exportEditor } from '../scripts/export-editor.mjs';
import { helperPage } from '../scripts/helper-page.mjs';
import { HELPER_LOCALES } from '../scripts/locales-helper.mjs';
import { createTranslator } from '../engine/i18n.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const WEB = join(HERE, 'web');
const EDITOR = join(HERE, 'web-editor');

/** Every module the given one imports, directly or not, as paths under the repository. */
async function closure(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const text = await readFile(entry, 'utf8');
  for (const [, spec] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+\.m?js)['"]/g)) {
    await closure(resolve(dirname(entry), spec), seen);
  }
  return seen;
}

await rm(WEB, { recursive: true, force: true });
await rm(EDITOR, { recursive: true, force: true });
await mkdir(WEB, { recursive: true });

// app.js builds the website with the engine's builder, so that comes along too.
const needed = await closure(join(ROOT, 'engine/build.js'), await closure(join(ROOT, 'scripts/helper-routes.mjs')));
for (const file of needed) {
  const target = join(WEB, relative(ROOT, file));
  await mkdir(dirname(target), { recursive: true });
  await cp(file, target);
}
// The site builder reads its fonts as files when it builds a website.
await cp(join(ROOT, 'engine/fonts'), join(WEB, 'engine/fonts'), { recursive: true });
// boot.js asks the page's own language module which language to open.
await mkdir(join(WEB, 'engine'), { recursive: true });
await cp(join(ROOT, 'engine/i18n.js'), join(WEB, 'engine/i18n.js'));
// The edge Worker is uploaded as text, so it travels as a file of its own.
await mkdir(join(WEB, 'edge'), { recursive: true });
await cp(join(ROOT, 'edge/worker.js'), join(WEB, 'edge/worker.js'));
for (const name of ['app.js', 'boot.js', 'index.html']) await cp(join(HERE, 'web-src', name), join(WEB, name));

const links = {
  template: 'https://github.com/blaineam/lightpost/generate',
  github: (await import('../studio/js/github.js')).tokenUrl(),
  cloudflare: (await import('../scripts/cloudflare.mjs')).tokenUrl(),
  cloudflareEdge: (await import('../scripts/cloudflare.mjs')).tokenUrl({ edge: true }),
  editor: 'lightpost:editor',
};
for (const lang of ['en', ...Object.keys(HELPER_LOCALES)]) {
  const say = createTranslator(HELPER_LOCALES[lang] ?? {});
  await writeFile(join(WEB, `helper.${lang}.html`), helperPage({ secret: '', nonce: '', links, say, lang, app: true }));
}

// The editor, with its files stamped and listed exactly as the Helper used to serve them.
await mkdir(EDITOR, { recursive: true });
await exportEditor(EDITOR);
const { version } = JSON.parse(await readFile(join(EDITOR, 'studio/config.json'), 'utf8'));
// A copy on the owner's own computer may remember their access token, like their own website does.
await writeFile(join(EDITOR, 'studio/config.json'), `${JSON.stringify({ version })}\n`);

const count = async (dir) => (await readdir(dir, { recursive: true })).length;
console.log(`Helper window: ${await count(WEB)} files. Editor: ${await count(EDITOR)} files.`);
