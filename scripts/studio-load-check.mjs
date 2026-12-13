// Does the live editor load, for a first visit and a returning one (service worker and IndexedDB already there)? Reports the time until the first screen
// and any errors, in each engine named by ENGINE (chromium, webkit, firefox). Container only: ENGINE=webkit scripts/funnel-guest.sh studio-load-check.mjs <out> [url]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as pw from '@playwright/test';

const OUT = process.argv[2] ?? 'out';
const URL_ = process.argv[3] || 'https://wemiller.com/tools/lightpost/studio/';
await mkdir(OUT, { recursive: true });
for (const engine of (process.env.ENGINE || 'chromium').split(',')) {
  const browser = await pw[engine].launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  for (const visit of ['first', 'returning', 'returning-again']) {
    const page = await ctx.newPage();
    const notes = [];
    page.on('pageerror', (e) => notes.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r) => notes.push(`failed: ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) notes.push(`http ${r.status()}: ${r.url()}`); });
    const started = Date.now();
    await page.goto(URL_, { waitUntil: 'commit' });
    const ok = await page.waitForSelector('.welcome, .topbar, .panel', { timeout: 30000 }).then(() => true, () => false);
    const text = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80);
    console.log(`== ${engine} ${visit}: ${ok ? 'loaded' : 'NOT loaded'} in ${Date.now() - started} ms: "${text}"`);
    for (const n of [...new Set(notes)].filter((n) => !/cloudflareinsights|__lightpost/.test(n)).slice(0, 8)) console.log('  ', n);
    if (!ok) await page.screenshot({ path: join(OUT, `studio-stuck-${engine}-${visit}.png`) });
    await page.waitForTimeout(3000);
    await page.close();
  }
  await browser.close();
}
process.exit(0);
