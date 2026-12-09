#!/usr/bin/env node
// Build the website. No packages to install: only Node.js is needed.
//   node scripts/build.mjs [--out dist] [--root .]

import { realpathSync } from 'node:fs';
import { mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildSite, publicUrl } from '../engine/build.js';
import { EDIT_PAGE } from '../engine/editpage.js';
import { checkSite } from '../engine/health.js';
import { findSecrets } from '../engine/secrets.js';

export const ENGINE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(dir, path)));
    else if (!entry.name.startsWith('.')) out.push(path);
  }
  return out.sort();
}

/** Where the host says this site will live. */
export function hostSettings(env) {
  const repo = env.GITHUB_REPOSITORY || '';
  const siteUrl = env.SITE_URL || env.PAGES_URL || env.CF_PAGES_URL || '';
  let basePath = env.BASE_PATH ?? '';
  if (!basePath && siteUrl) {
    try {
      basePath = new URL(siteUrl).pathname;
    } catch {
      basePath = '';
    }
  }
  return {
    siteUrl,
    basePath: basePath || '/',
    repo: /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo : '',
    branch: env.GITHUB_REF_NAME || env.CF_PAGES_BRANCH || '',
  };
}

export async function build({ root = ENGINE_ROOT, out = join(root, 'dist'), env = process.env, log = console.log } = {}) {
  let raw;
  try {
    raw = JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8'));
  } catch (error) {
    throw new Error(`Could not read content/site.json: ${error.message}`);
  }
  // Refuse to publish a leaked key, however it got into the file.
  const secrets = findSecrets(raw);
  if (secrets.length) {
    throw new Error(`content/site.json contains what looks like a ${secrets.join(' and a ')}. Remove it and revoke that key. Nothing was published.`);
  }
  const host = hostSettings(env);
  const read = async (path) => {
    try {
      // A file that is really a link to somewhere outside content/ (a cloned template can hold
      // one) is never copied into the public site.
      const [real, base] = await Promise.all([realpath(join(root, 'content', path)), realpath(join(root, 'content'))]);
      if (!real.startsWith(base + sep)) return null;
      return new Uint8Array(await readFile(real));
    } catch {
      return null;
    }
  };
  const readFont = async (name) => new Uint8Array(await readFile(join(ENGINE_ROOT, 'engine/fonts', name)));
  const result = await buildSite(raw, { read, readFont, basePath: host.basePath, siteUrl: host.siteUrl, offline: env.OFFLINE === '1' });

  if (result.site.publish.includeStudio) {
    // The editor ships alongside the site, so it is available from any device.
    const manifest = [];
    for (const folder of ['studio', 'engine']) {
      for (const file of await listFiles(join(ENGINE_ROOT, folder))) {
        manifest.push(`${folder}/${file}`);
        result.files.set(`${folder}/${file}`, new Uint8Array(await readFile(join(ENGINE_ROOT, folder, file))));
      }
    }
    // The address people remember: /edit/ opens the editor. One copy of the editor, so it cannot drift.
    result.files.set('edit/index.html', EDIT_PAGE);
    // Lets "Download my website" include the editor too.
    result.files.set('studio/manifest.json', JSON.stringify(manifest));
    result.files.set('studio/config.json', `${JSON.stringify({ repo: host.repo, branch: host.branch, siteUrl: publicUrl(result.site, host.siteUrl) })}\n`);
  }

  await rm(out, { recursive: true, force: true });
  for (const [path, content] of result.files) {
    const target = join(out, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }

  for (const path of result.missing) log(`warning: missing file content/${path}`);
  for (const issue of checkSite(result.site)) log(`${issue.level}: ${issue.message}`);
  log(`Built ${result.files.size} files into ${out}`);
  return result;
}

/** True when this file is the program being run, even through a symlink. */
export function isMain(moduleUrl, argument = process.argv[1]) {
  if (!argument) return false;
  try {
    return moduleUrl === pathToFileURL(realpathSync(argument)).href;
  } catch {
    return false;
  }
}

if (isMain(import.meta.url)) {
  const flag = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? resolve(process.argv[i + 1]) : undefined;
  };
  const root = flag('root') ?? ENGINE_ROOT;
  build({ root, out: flag('out') ?? join(root, 'dist') }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
