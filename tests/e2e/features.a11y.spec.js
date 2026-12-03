// Every section type on a page of its own (built by server.mjs), audited for WCAG 2.1 AA
// at phone and desktop width, light and dark, in Chrome and Safari's engine.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';

import { SECTIONS } from '../../engine/schema.js';
import { standInEdge } from './edge-stand-in.mjs';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

for (const type of Object.keys(SECTIONS)) {
  for (const mode of ['light', 'dark']) {
    test(`the “${type}” section is accessible (${mode})`, async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
      const problems = [];
      page.on('pageerror', (error) => problems.push(error.message));
      await standInEdge(page.context(), new URL(page.url() === 'about:blank' ? test.info().project.use.baseURL : page.url()).origin);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/feature-${type}-${mode}/`);
      // A section that draws nothing would pass any audit, so make sure there is something to audit.
      const drawn = await page.evaluate(() => [...document.querySelectorAll('main > section')].filter((el) => el.querySelector('.wrap, form, button, input, ul, p')).length);
      expect(drawn, 'the section draws something').toBeGreaterThan(0);
      // The "dark" pages really are dark (a dark page is a different set of colours, and its contrast is checked below).
      const dark = await page.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g).map(Number);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.35;
      });
      expect(dark, `the page is ${mode}`).toBe(mode === 'dark');
      expect(await audit(page), 'desktop').toEqual([]);
      await page.setViewportSize({ width: 360, height: 740 });
      expect(await audit(page), 'phone').toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

// The editor's own form for each section type, as it appears after adding one to a page.
async function editorAudit(page) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run({ exclude: [['iframe']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], iframes: false }));
  return result.violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const [type, def] of Object.entries(SECTIONS)) {
  test(`the editor form for the “${type}” section is accessible`, async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/app/studio/');
    await page.getByText('Browse every starting point, including a blank page').click();
    await page.getByLabel('Name for your new site').fill('Audit');
    await page.locator('[data-starter="blank"]').click();
    await expect(page.frameLocator('.stage iframe').locator('main')).toBeVisible();
    await page.getByRole('button', { name: '+ Add a section' }).click();
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${def.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // The form for the new section is open, so there is something to audit.
    await expect(page.locator('.panel')).toContainText(def.label);
    await expect(page.locator('.panel :is(input, select, textarea, button):visible').nth(2)).toBeVisible();
    expect(await editorAudit(page), type).toEqual([]);
    expect(problems).toEqual([]);
  });
}
