// Every section type on a page of its own (built by server.mjs), audited for WCAG 2.1 AA
// at phone and desktop width, light and dark, in Chrome and Safari's engine.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { SECTIONS } from '../../engine/schema.js';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

async function audit(page) {
  // Fades and slides that will end are allowed to end first; endless loops are left.
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]));
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  return result.violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

for (const type of Object.keys(SECTIONS)) {
  for (const mode of ['light', 'dark']) {
    test(`the “${type}” section is accessible (${mode})`, async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox does not launch on this machine');
      const problems = [];
      page.on('pageerror', (error) => problems.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/feature-${type}-${mode}/`);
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
    test.skip(browserName === 'firefox', 'Firefox does not launch on this machine');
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
