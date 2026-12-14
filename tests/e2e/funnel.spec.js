// The public pages of Lightpost Hosted in a real browser: every page in several languages, accessible, no script or
// blocked request, the comparison table scrolls on a narrow screen, and the start link leads to the editor.
// The real Hosted Worker answers (hosted-stand-in.mjs). Run it in the Hank guest or in CI:
// `npx playwright test funnel --project=chromium` (the Soren suite `hosted` runs it with the other Hosted tests).
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { HOSTED, standInHosted } from './hosted-stand-in.mjs';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const PAGES = ['/', '/features', '/pricing', '/compare', '/faq'];

async function audit(page) {
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
  await page.evaluate(axeSource);
  const result = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`));
  expect(result).toEqual([]);
}

test('every page, in English and Japanese, is accessible, script-free and free of errors', async ({ page, context, baseURL }) => {
  await standInHosted(context, baseURL);
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('requestfailed', (r) => problems.push(`failed ${r.url()}`));
  for (const lang of ['en', 'ja']) {
    for (const path of PAGES) {
      await page.goto(`${HOSTED}${path}?lang=${lang}`);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('main#main')).toHaveCount(1);
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        await audit(page);
      }
      // Every picture has a real description and its size, so nothing jumps as it loads.
      expect(await page.evaluate(() => [...document.images].filter((i) => i.alt.length < 10 || !i.width || !i.height).length)).toBe(0);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(await page.locator('script').count()).toBe(0);
    }
  }
  expect(problems).toEqual([]);
});

test('the landing page sells, the nav and language links work, and Start goes to the editor', async ({ page, context, baseURL }) => {
  await standInHosted(context, baseURL);
  await page.goto(HOSTED);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('You’re live');
  await expect(page.getByText('Paid features are completely optional')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page).toHaveURL(`${HOSTED}/pricing`);
  await expect(page.getByText('$49.99')).toBeVisible();
  await page.getByRole('link', { name: 'Deutsch' }).click();
  await expect(page).toHaveURL(`${HOSTED}/pricing?lang=de`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByRole('link', { name: 'Preise' }).first()).toBeVisible();
  const start = page.locator('main').getByRole('link', { name: /Konto anfragen|Website|starten/i }).first();
  await expect(start).toHaveAttribute('href', /wemiller\.com\/tools\/lightpost/);
  await expect(page.getByRole('link', { name: 'Zum Inhalt springen' }).or(page.locator('a.skip'))).toHaveCount(1);
});

test('on a phone-sized screen the comparison table scrolls inside its own box and the page does not', async ({ page, context, baseURL }) => {
  await standInHosted(context, baseURL);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${HOSTED}/compare`);
  const sizes = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, view: window.innerWidth, box: document.querySelector('.scroll').scrollWidth, boxView: document.querySelector('.scroll').clientWidth }));
  expect(sizes.page).toBeLessThanOrEqual(sizes.view);
  expect(sizes.box).toBeGreaterThan(sizes.boxView);
  for (const path of PAGES) {
    await page.goto(`${HOSTED}${path}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('the gallery, the editor pictures and the font load from the platform host itself, and a phone gets no sideways scroll', async ({ page, context, baseURL }) => {
  await standInHosted(context, baseURL);
  const hosts = new Set();
  const assets = [];
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  page.on('response', (r) => { if (new URL(r.url()).pathname.startsWith('/assets/')) assets.push({ path: new URL(r.url()).pathname, status: r.status(), type: r.headers()['content-type'] }); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(HOSTED);
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
  await page.waitForLoadState('networkidle');
  expect([...hosts]).toEqual([new URL(HOSTED).host]);
  // Every picture and the font came from /assets/ with a 200 and the right type (the browsers differ in when they say a font is "ready", so the answers are what is checked).
  expect(assets.length).toBeGreaterThan(3);
  expect(assets.every((a) => a.status === 200 && /^(image\/webp|font\/woff2)$/.test(a.type))).toBe(true);
  expect(assets.some((a) => a.type === 'font/woff2')).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
