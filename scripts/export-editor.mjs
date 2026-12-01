#!/usr/bin/env node
// Copies just the editor (studio/ and engine/) into a folder, for hosting it on
// another website:  node scripts/export-editor.mjs path/to/folder

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { ENGINE_ROOT, isMain, listFiles } from './build.mjs';

// Relative imports, plus the page's own script, stylesheet and service worker.
const REFERENCES = [
  /(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"?]+\.m?js)\2/g,
  /(\b(?:src|href)=)(["'])((?!https?:|\/\/)[^"'?#]+\.(?:m?js|css))\2/g,
  /(\bserviceWorker\.register\()(['"])(sw\.js)\2/g,
];

/** Give every script and stylesheet reference the same `?v=` for this version. */
export function stamp(text, version) {
  return REFERENCES.reduce((out, pattern) => out.replace(pattern, (all, lead, quote, path) => `${lead}${quote}${path}?v=${version}${quote}`), text);
}

export async function exportEditor(out, root = ENGINE_ROOT) {
  const sources = [];
  const hash = createHash('sha256');
  for (const folder of ['studio', 'engine']) {
    for (const file of await listFiles(join(root, folder))) {
      const name = `${folder}/${file}`;
      const data = await readFile(join(root, name));
      sources.push([name, data]);
      hash.update(name).update(data);
    }
  }
  // Every module must get the same stamp, or the browser would load it twice.
  const version = hash.digest('hex').slice(0, 10);
  // Only these two folders are replaced; anything else in `out` is kept.
  for (const folder of ['studio', 'engine']) await rm(join(out, folder), { recursive: true, force: true });
  for (const [name, data] of sources) {
    await mkdir(dirname(join(out, name)), { recursive: true });
    let content = /\.(m?js|html)$/.test(name) ? stamp(data.toString('utf8'), version) : data;
    if (name === 'studio/sw.js') content = content.replace("const VERSION = '';", `const VERSION = '${version}';`);
    await writeFile(join(out, name), content);
  }
  const manifest = sources.map(([name]) => name);
  // Lets the editor work offline and include itself in website downloads.
  await writeFile(join(out, 'studio/manifest.json'), JSON.stringify(manifest));
  // A copy hosted on a website that is not the visitor's own: the editor will
  // not remember access tokens there unless asked.
  await writeFile(join(out, 'studio/config.json'), `${JSON.stringify({ shared: true, version })}\n`);
  return manifest;
}

if (isMain(import.meta.url)) {
  const target = process.argv[2];
  if (!target) {
    console.error('Say where to put the editor: node scripts/export-editor.mjs <folder>');
    process.exitCode = 1;
  } else {
    exportEditor(resolve(target)).then((files) => console.log(`Copied ${files.length} editor files.`));
  }
}
