// Visitor pages in Arabic and Hebrew: they read from the right, nothing is cut off or pushed past the
// edge, and the page passes the accessibility audit. Built by server.mjs (rtl-<language>-...).
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';

const PAGES = ['sink', 'business', 'restaurant', 'shop'];

test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

for (const language of ['ar', 'he']) {
  for (const id of PAGES) {
    test(`“${id}” in ${language} reads from the right`, async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
      const problems = [];
      page.on('pageerror', (error) => problems.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/rtl-${language}-${id}/`);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('html')).toHaveAttribute('lang', language);

      for (const width of [360, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const sideways = await page.evaluate(() => {
          const wide = document.documentElement.clientWidth;
          const out = [...document.querySelectorAll('body *')]
            .filter((el) => !el.closest('.shots--strip, .ribbon, .slider__track, .hero, .table-scroll, .sr-only, .hp, .skip, .bgfx, details:not([open]) > nav'))
            .filter((el) => !el.ownerSVGElement)
            .filter((el) => el.getBoundingClientRect().left < -1)
            .map((el) => `${el.tagName}.${el.className}`);
          return { scroll: document.documentElement.scrollWidth - wide, out: out.slice(0, 4) };
        });
        // In a right-to-left page the thing to fear is a box pushed past the LEFT edge, which can never be scrolled to.
        expect(sideways, `at ${width}px`).toEqual({ scroll: 0, out: [] });
      }

      await page.setViewportSize({ width: 1280, height: 900 });
      // The name of the site starts on the right, and the menu follows to its left.
      const order = await page.evaluate(() => {
        const brand = document.querySelector('.brand')?.getBoundingClientRect();
        const links = [...document.querySelectorAll('.nav a')].map((a) => a.getBoundingClientRect());
        return { brand: brand ? brand.left + brand.width / 2 : null, links: links.map((l) => l.left + l.width / 2), width: document.documentElement.clientWidth };
      });
      if (order.brand !== null && order.links.length) {
        expect(order.brand, 'the name of the site sits on the right half').toBeGreaterThan(order.width / 2);
        expect(Math.max(...order.links), 'the menu is to the left of the name').toBeLessThan(order.brand);
      }
      // Running text is aligned to the start (the right), never fixed to the left.
      const leftAligned = await page.evaluate(() => [...document.querySelectorAll('main p, main li, main h2, main h3')]
        .filter((el) => getComputedStyle(el).textAlign === 'left' && el.textContent.trim().length > 20)
        .map((el) => `${el.tagName}.${el.className}`).slice(0, 4));
      expect(leftAligned, 'text fixed to the left').toEqual([]);
      expect(await audit(page), 'accessibility').toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}
