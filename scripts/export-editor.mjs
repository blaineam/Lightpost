#!/usr/bin/env node
// Copies just the editor (studio/ and engine/) into a folder, for hosting it on
// another website:  node scripts/export-editor.mjs path/to/folder

import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { ENGINE_ROOT, isMain, listFiles } from './build.mjs';

export async function exportEditor(out, root = ENGINE_ROOT) {
  const manifest = [];
  for (const folder of ['studio', 'engine']) {
    // Only these two folders are replaced; anything else in `out` is kept.
    await rm(join(out, folder), { recursive: true, force: true });
    for (const file of await listFiles(join(root, folder))) {
      const name = `${folder}/${file}`;
      manifest.push(name);
      await mkdir(dirname(join(out, name)), { recursive: true });
      await copyFile(join(root, name), join(out, name));
    }
  }
  // Lets the editor work offline and include itself in website downloads.
  await writeFile(join(out, 'studio/manifest.json'), JSON.stringify(manifest));
  // A copy hosted on a website that is not the visitor's own: the editor will
  // not remember access tokens there unless asked.
  await writeFile(join(out, 'studio/config.json'), '{"shared":true}\n');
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
