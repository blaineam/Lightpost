// Opens the live editor at its account-request link in a real browser (run only in a container: scripts/funnel-guest.sh studio-hosted-check.mjs <out>) and saves what a visitor sees.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { tmpdir } from 'node:os';
import { mkdtemp, writeFile } from 'node:fs/promises';

import { createStarter } from '../engine/starters.js';
import { build } from './build.mjs';
import { staticServer } from './serve.mjs';

const OUT = process.argv[2] ?? 'out';
// STUDIO_LOCAL=1 builds this checkout's editor and opens that; otherwise the live one.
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
for (const scheme of ['light', 'dark']) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  await page.waitForSelector('.hosted', { timeout: 20000 }).catch(() => errors.push('no .hosted box'));
  await page.waitForTimeout(800);
  console.log(scheme, 'box:', await page.locator('.hosted').count(), 'title:', await page.locator('.hosted h3').first().textContent().catch(() => null), 'errors:', JSON.stringify(errors));
  await page.screenshot({ path: join(OUT, `studio-hosted-${scheme}.png`) });
}
await browser.close();
process.exit(0);
