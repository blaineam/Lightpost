// Captures the pictures the public pages show: real finished sites from the real starters (desktop and phone) and the real
// editor. Run it only inside a guest or container (never on the owner's computer); see scripts/funnel-guest.sh funnel-capture.mjs.
//   node scripts/funnel-capture.mjs <out-dir>
// Needs @playwright/test and a Chromium. Writes WebP files.

import { mkdir, writeFile, cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { chromium } from '@playwright/test';

import { samplePath } from '../engine/samples.js';
import { createStarter } from '../engine/starters.js';
import { ENGINE_ROOT, build } from './build.mjs';
import { staticServer } from './serve.mjs';
import { png } from '../tests/e2e/png.mjs';

const OUT = process.argv[2] ?? 'funnel-shots';
const SITES = [
  ['restaurant', 'The Copper Spoon'], ['portfolio', 'Mara Quill Studio'], ['business', 'Rosa’s Repairs'], ['shop', 'Fernhill Goods'],
  ['recipes', 'Sunday Table'], ['creator', 'Juno Makes'], ['event', 'Lantern Night'], ['album', 'Coastline'], ['links', 'Sam'],
];
const root = await mkdtemp(join(tmpdir(), 'lp-capture-'));
const www = join(root, 'www');
await mkdir(www, { recursive: true });
await mkdir(OUT, { recursive: true });

async function make(name, site, studio = false) {
  const project = join(root, 'projects', name);
  site.publish.includeStudio = studio;
  const paths = Object.values(site.media).flatMap((m) => m.files.map((f) => f.path));
  await mkdir(join(project, 'content/media'), { recursive: true });
  let hue = 0;
  for (const path of paths) {
    await mkdir(dirname(join(project, 'content', path)), { recursive: true });
    const sample = samplePath(path);
    if (sample) await cp(join(ENGINE_ROOT, 'studio', sample), join(project, 'content', path));
    else await writeFile(join(project, 'content', path), png(480, 320, (hue += 47)));
  }
  await writeFile(join(project, 'content/site.json'), JSON.stringify(site));
  await build({ root: project, out: join(www, name), env: { BASE_PATH: `/${name}/` }, log: () => {} });
}

for (const [id, title] of SITES) await make(id, createStarter(id, title));
await make('app', createStarter('blank'), true);
const server = staticServer(www);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const scratch = await (await browser.newContext()).newPage();
async function save(page, name, width = 900, quality = 0.8) {
  const jpg = await page.screenshot({ type: 'jpeg', quality: 95 });
  const b64 = await scratch.evaluate(async ([data, target, q]) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = target; c.height = Math.round(img.height * target / img.width);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', q).split(',')[1];
  }, [jpg.toString('base64'), width, quality]);
  const webp = Buffer.from(b64, 'base64');
  await writeFile(join(OUT, `${name}.webp`), webp);
  console.error(`${name}: ${webp.length} bytes webp`);
}

for (const [id] of SITES) {
  for (const [kind, viewport, mobile] of [['desktop', { width: 1280, height: 800 }, false], ['phone', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(`${base}/${id}/`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(600);
    await save(page, `site-${id}-${kind}`, kind === 'desktop' ? 760 : 360, 0.78);
    await ctx.close();
  }
}

// The editor: its first screen, then a site being made.
for (const [scheme, tag] of [['light', 'light'], ['dark', 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(`${base}/app/studio/`);
  await page.waitForTimeout(1200);
  await save(page, `editor-start-${tag}`, 900);
  await page.getByText('Browse every starting point, including a blank page').click();
  await page.waitForTimeout(500);
  await save(page, `editor-starters-${tag}`, 900);
  await page.getByLabel('Name for your new site').fill('Rosa’s Repairs');
  await page.locator('[data-starter="business"]').click();
  await page.frameLocator('.stage iframe').locator('main').waitFor();
  await page.waitForTimeout(1200);
  await save(page, `editor-editing-${tag}`, 1500, 0.76);
  await ctx.close();
}
await browser.close();
server.close();
