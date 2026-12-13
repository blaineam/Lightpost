// Renders the public pages of Lightpost Hosted (through the real route code, with the real headers) in a real browser, in light and
// dark, on a desktop and a phone, in the languages asked for, and saves full-page screenshots plus a few measurements. Run it only
// inside a guest or container (scripts/funnel-guest.sh funnel-review.mjs <out> [langs]); never on the owner's computer.

import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

import hosted from '../edge/hosted.js';

const OUT = process.argv[2] ?? 'review';
const LANGS = (process.argv[3] || 'en').split(',');
const ENV = { PLATFORM_HOST: '127.0.0.1', PRICE_MONTHLY: '$5.99', PRICE_YEARLY: '$49.99', SIGNUP: 'approval', CONTACT_EMAIL: 'policies@example.org', OPERATOR_NAME: 'Blaine Miller', DMCA_AGENT: 'Blaine Miller, policies@example.org', OWN_ZONE: 'example.invalid', CONTROL: { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({}), all: async () => ({ results: [] }) }) }) } };
const PAGES = ['/', '/features', '/pricing', '/compare', '/faq', '/terms', '/report'];

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const response = await hosted.fetch(new Request(url, { method: req.method, headers: req.headers }), ENV, { waitUntil() {} });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
// FUNNEL_BASE=https://lightpost.wemiller.com renders the live site instead of the local code.
const base = process.env.FUNNEL_BASE || `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const report = [];
for (const lang of LANGS) {
  for (const scheme of ['light', 'dark']) {
    for (const [kind, viewport, mobile] of [['desktop', { width: 1366, height: 860 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, colorScheme: scheme, reducedMotion: 'reduce', locale: lang });
      const page = await ctx.newPage();
      const problems = [];
      page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
      page.on('requestfailed', (r) => problems.push(`failed ${r.url()}`));
      for (const path of PAGES) {
        const response = await page.goto(`${base}${path}?lang=${lang}`);
        await page.waitForLoadState('networkidle');
        // Pictures below the fold load as a visitor scrolls: scroll the whole page once so the capture shows them.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); });
        await page.waitForFunction(() => [...document.images].every((i) => i.complete));
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const name = `${path === '/' ? 'home' : path.slice(1)}-${lang}-${scheme}-${kind}`;
        await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82, fullPage: true });
        report.push({ name, status: response.status(), overflow, problems: problems.splice(0) });
      }
      await ctx.close();
    }
  }
}
await browser.close();
server.close();
await writeFile(join(OUT, 'report.json'), JSON.stringify(report, null, 1));
