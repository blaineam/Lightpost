#!/usr/bin/env node
// After publishing, tell IndexNow (used by Bing and others) which pages changed.
// Does nothing unless you switched it on in the editor.

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { ENGINE_ROOT, isMain } from './build.mjs';

export async function notify({ root = ENGINE_ROOT, dist = join(root, 'dist'), fetch = globalThis.fetch, log = console.log } = {}) {
  const site = JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8'));
  const key = site.publish?.indexNowKey;
  let sitemap;
  try {
    sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
  } catch {
    sitemap = '';
  }
  const found = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replaceAll('&amp;', '&'));
  // Only https addresses on the first page's own host are ever sent.
  const host = URL.canParse(found[0] ?? '') ? new URL(found[0]).host : '';
  const urls = found.filter((u) => URL.canParse(u) && new URL(u).protocol === 'https:' && new URL(u).host === host);

  if (!/^[a-f0-9]{32}$/.test(key ?? '') || !urls.length) {
    log('IndexNow is off (no key, or no public address). Skipping.');
    return { sent: 0 };
  }
  const first = new URL(urls[0]);
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: first.host, key, keyLocation: new URL(`${key}.txt`, urls[0]).href, urlList: urls.slice(0, 10000) }),
  });
  // A failed notification must never fail a publish.
  log(response.ok ? `Told search engines about ${urls.length} page(s).` : `IndexNow answered ${response.status}; your website is still published.`);
  return { sent: response.ok ? urls.length : 0 };
}

if (isMain(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  notify(at > 0 ? { root: resolve(process.argv[at + 1]) } : {}).catch((error) => console.log(`IndexNow skipped: ${error.message}`));
}
