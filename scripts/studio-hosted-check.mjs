// Opens the editor at its account-request link in a real browser and saves what a visitor sees, in light and dark, on a desktop and a
// phone, in the languages asked for. Container only: scripts/funnel-guest.sh studio-hosted-check.mjs <out> [langs]
// STUDIO_LOCAL=1 builds this checkout's editor and opens that; otherwise the live one (STUDIO_URL overrides).
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

import { createStarter } from '../engine/starters.js';
import { build } from './build.mjs';
import { staticServer } from './serve.mjs';

const OUT = process.argv[2] ?? 'out';
const LANGS = (process.argv[3] || 'en').split(',');
let URL_ = process.env.STUDIO_URL || 'https://wemiller.com/tools/lightpost/studio/#hosted';
if (process.env.STUDIO_LOCAL) {
  const root = await mkdtemp(join(tmpdir(), 'lp-studio-'));
  const site = createStarter('blank');
  site.publish.includeStudio = true;
  await mkdir(join(root, 'p/content'), { recursive: true });
  await writeFile(join(root, 'p/content/site.json'), JSON.stringify(site));
  await build({ root: join(root, 'p'), out: join(root, 'www/app'), env: { BASE_PATH: '/app/' }, log: () => {} });
  const server = staticServer(join(root, 'www'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  URL_ = `http://127.0.0.1:${server.address().port}/app/studio/#hosted`;
}
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
for (const lang of LANGS) for (const scheme of ['light', 'dark']) for (const [kind, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, locale: lang, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  await page.waitForSelector('.hosted', { timeout: 20000 }).catch(() => errors.push('no .hosted box'));
  await page.waitForTimeout(700);
  const sizes = await page.evaluate(() => [...document.querySelectorAll('.hosted input, .hosted button')].map((e) => `${e.tagName.toLowerCase()}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`).join(' '));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(lang, scheme, kind, 'overflow', overflow, 'errors', JSON.stringify(errors), sizes);
  await page.screenshot({ path: join(OUT, `studio-hosted-${lang}-${scheme}-${kind}.png`) });
  if (lang === 'en' && kind === 'desktop') {
    await page.getByLabel('Your email address').focus();
    await page.screenshot({ path: join(OUT, `studio-hosted-${lang}-${scheme}-${kind}-focus.png`), clip: { x: 0, y: 0, width: 900, height: 700 } });
  }
  await ctx.close();
}
await browser.close();
process.exit(0);
