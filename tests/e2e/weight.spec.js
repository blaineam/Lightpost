// What each starter site weighs when a visitor opens it, on a phone and on a big screen: the page,
// its styles and scripts, its fonts and every picture it loads while scrolled to the bottom. The
// budgets sit a little above today's sizes, so a change that makes pages much heavier fails here
// and has to say why. (Sizes are as the test server sends them, before the host compresses text.)
import { expect, test } from '@playwright/test';

import { STARTERS } from '../../engine/starters.js';

const KB = 1024;
const BUDGET = {
  html: 40 * KB,
  css: 150 * KB,
  js: 90 * KB,
  font: 260 * KB,
  img: { 390: 400 * KB, 1440: 900 * KB },
  oneImage: { 390: 120 * KB, 1440: 300 * KB },
};

for (const id of Object.keys(STARTERS)) {
  for (const width of [390, 1440]) {
    test(`starter “${id}” stays light at ${width}px`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'sizes are the same in every engine');
      await page.setViewportSize({ width, height: 900 });
      const sizes = { document: 0, stylesheet: 0, script: 0, font: 0, image: 0 };
      let biggest = { name: '', bytes: 0 };
      const pending = [];
      page.on('response', (response) => {
        pending.push(response.body().then((body) => {
          const type = response.request().resourceType();
          if (type in sizes) sizes[type] += body.length;
          if (type === 'image' && body.length > biggest.bytes) biggest = { name: response.url().split('/').pop(), bytes: body.length };
        }, () => {}));
      });
      await page.goto(`/starter-${id}/`, { waitUntil: 'networkidle' });
      // Scroll to the bottom in steps, so pictures that load as they come into view are counted.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 500) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
      });
      await page.waitForLoadState('networkidle');
      await Promise.all(pending);
      expect(sizes.document, 'page').toBeLessThanOrEqual(BUDGET.html);
      expect(sizes.stylesheet, 'styles').toBeLessThanOrEqual(BUDGET.css);
      expect(sizes.script, 'scripts').toBeLessThanOrEqual(BUDGET.js);
      expect(sizes.font, 'fonts').toBeLessThanOrEqual(BUDGET.font);
      expect(sizes.image, 'pictures').toBeLessThanOrEqual(BUDGET.img[width]);
      expect(biggest.bytes, `the biggest picture (${biggest.name})`).toBeLessThanOrEqual(BUDGET.oneImage[width]);
      // A picture with no size set makes the page jump as it loads.
      const unsized = await page.evaluate(() => [...document.images].filter((img) => !(img.getAttribute('width') && img.getAttribute('height'))).map((img) => img.currentSrc.split('/').pop()));
      expect(unsized, 'pictures without a width and height').toEqual([]);
      // No picture is sent far bigger than it is shown (twice the width, for sharp screens).
      const oversized = await page.evaluate(() => [...document.images]
        .filter((img) => img.complete && img.clientWidth > 0 && img.naturalWidth > img.clientWidth * 2 * Math.max(1, window.devicePixelRatio) + 1)
        .map((img) => `${img.currentSrc.split('/').pop()} ${img.naturalWidth}px shown at ${img.clientWidth}px`));
      expect(oversized, 'pictures much bigger than they are shown').toEqual([]);
    });
  }
}
