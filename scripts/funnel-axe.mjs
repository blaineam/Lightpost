// Runs axe (WCAG 2 A and AA) over every public page, in light and dark, desktop and phone, and lists each violation with its element and colours.
// Container only: scripts/funnel-guest.sh funnel-axe.mjs <out> [langs]
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as pw from '@playwright/test';
const chromium = pw[process.env.ENGINE || 'chromium'];
import hosted from '../edge/hosted.js';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const LANGS = (process.argv[3] || 'en').split(',');
const ENV = { PLATFORM_HOST: '127.0.0.1', PRICE_MONTHLY: '$5.99', PRICE_YEARLY: '$49.99', SIGNUP: 'approval', CONTACT_EMAIL: 'policies@example.org', OPERATOR_NAME: 'Blaine Miller', DMCA_AGENT: 'Blaine Miller, policies@example.org', OWN_ZONE: 'example.invalid', CONTROL: { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({}), all: async () => ({ results: [] }) }) }) } };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const r = await hosted.fetch(new Request(url, { method: req.method, headers: req.headers }), ENV, { waitUntil() {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const out = [];
for (const lang of LANGS) for (const scheme of ['light', 'dark']) for (const width of [1366, 390]) {
  const page = await (await browser.newContext({ viewport: { width, height: 860 }, colorScheme: scheme, reducedMotion: 'reduce' })).newPage();
  for (const path of ['/', '/features', '/pricing', '/compare', '/faq', '/terms', '/report']) {
    await page.goto(`${base}${path}?lang=${lang}`);
    await page.evaluate(axeSource);
    const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.flatMap((v) => v.nodes.map((n) => ({ id: v.id, target: n.target.join(' '), why: (n.any[0]?.message || n.failureSummary || '').slice(0, 220) }))));
    for (const f of found) out.push(`${lang} ${scheme} ${width} ${path} ${f.id} ${f.target} :: ${f.why}`);
  }
}
await browser.close();
console.log(out.length ? [...new Set(out)].join('\n') : 'no violations');
await mkdir(process.argv[2] ?? 'axe', { recursive: true });
await writeFile(`${process.argv[2] ?? 'axe'}/axe.txt`, out.join('\n'));
process.exit(0);
