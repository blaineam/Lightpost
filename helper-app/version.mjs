#!/usr/bin/env node
// Sets the app's version from a release tag like helper-v0.3.1, before it is built.
// Run: node helper-app/version.mjs helper-v0.3.1   (any other name leaves the version alone)

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const tag = process.argv[2] ?? '';
// A tester tag (helper-v0.3.1-rc.1) builds the version it is a candidate for.
const match = /^helper-v(\d+\.\d+\.\d+)(?:-(?:rc|beta)\.\d+)?$/.exec(tag);
if (!match) {
  console.log(`"${tag}" is not a release tag; the version stays as it is.`);
} else {
  const root = join(dirname(fileURLToPath(import.meta.url)), 'src-tauri');
  const config = JSON.parse(await readFile(join(root, 'tauri.conf.json'), 'utf8'));
  config.version = match[1];
  await writeFile(join(root, 'tauri.conf.json'), `${JSON.stringify(config, null, 2)}\n`);
  const cargo = await readFile(join(root, 'Cargo.toml'), 'utf8');
  await writeFile(join(root, 'Cargo.toml'), cargo.replace(/^version = ".*"$/m, `version = "${match[1]}"`));
  console.log(`Version ${match[1]}`);
}
