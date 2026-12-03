// The recipe blog starter in a real browser: scaling, units, cook mode, the shopping list and the
// index. Nothing here depends on one browser engine.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = '/starter-recipes';

async function axe(page) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], iframes: false }));
  return result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('a recipe scales, converts, and stays accessible', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(`${BASE}/seeded-loaf/`);
  const first = page.locator('.recipe__ingredients li').first();
  await expect(page.locator('[data-tools]')).toBeVisible();
  await expect(first).toContainText('500 g');
  await page.getByRole('spinbutton', { name: 'Servings' }).fill('24');
  await page.getByRole('spinbutton', { name: 'Servings' }).press('Tab');
  await expect(first).toContainText('1 kg');
  await expect(page.locator('.recipe__live')).toHaveText('Amounts changed for 24 servings.');
  await page.getByRole('button', { name: 'US', exact: true }).click();
  await expect(first).toContainText('lb');
  await page.getByRole('button', { name: 'As written' }).click();
  await expect(first).toContainText('1 kg');
  // Without scripts the recipe is still the whole page.
  expect(await axe(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('cook mode and the shopping list work across pages', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto(`${BASE}/seeded-loaf/`);
  await page.getByRole('button', { name: 'Cook mode' }).click();
  await expect(page.locator('.recipe')).toHaveClass(/is-cooking/);
  await page.locator('.recipe__tick').first().check();
  await expect(page.locator('.recipe__ingredients li').first()).toHaveClass(/is-done/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.recipe')).not.toHaveClass(/is-cooking/);
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await page.goto(`${BASE}/olive-bread/`);
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await page.goto(`${BASE}/shopping-list/`);
  const items = page.locator('.shoplist__items li');
  expect(await items.count()).toBeGreaterThan(8);
  await expect(page.locator('.shoplist__from li')).toHaveCount(2);
  await items.first().getByRole('checkbox').check();
  await page.reload();
  await expect(items.first().getByRole('checkbox')).toBeChecked();
  await page.getByRole('button', { name: 'Remove Olive bread' }).click();
  await expect(page.locator('.shoplist__from li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear list' }).click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
});

test('the index filters, and nothing spills sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${BASE}/recipes/`);
  await expect(page.locator('.recipe-card:visible')).toHaveCount(3);
  await page.getByLabel('Search recipes').fill('rosemary');
  await expect(page.locator('.recipe-card:visible')).toHaveCount(1);
  await expect(page.locator('.recipe-filter__count')).toHaveText('1 recipe shown');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.recipe-card:visible')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto(`${BASE}/seeded-loaf/`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page)).toEqual([]);
});

test('a recipe prints as one clean card', async ({ page }) => {
  await page.goto(`${BASE}/seeded-loaf/`);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-tools]')).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.recipe__ing')).toBeVisible();
  await expect(page.locator('.recipe__how')).toBeVisible();
});
