#!/usr/bin/env node
// Remakes docs/img/poster.png from poster.html and the screenshots beside it.
// Needs Playwright (npm i) and Chrome; python3 + Pillow shrink the PNG.
//   node scripts/poster/build-poster.mjs
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'docs', 'img', 'poster.png');
const chrome = process.env.CHROME_PATH;
const browser = await chromium.launch(chrome ? { executablePath: chrome } : {});
const page = await browser.newPage({ viewport: { width: 1600, height: 800 } });
await page.goto(pathToFileURL(join(here, 'poster.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
// Photographs make big PNGs: reduce to 256 colours with dithering to stay light.
execFileSync('python3', ['-c', 'import sys;from PIL import Image;p=sys.argv[1];Image.open(p).convert("RGB").quantize(256,dither=Image.FLOYDSTEINBERG).save(p,optimize=True)', out]);
console.log('wrote', out);
