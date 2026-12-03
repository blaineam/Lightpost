// Interactive and protective features in a real browser.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

function watch(page) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text());
  });
  return problems;
}

async function axe(page) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], iframes: false }));
  return result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('slideshows, countdown and catalog search work and stay accessible', async ({ page }) => {
  const problems = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/features/');
  const slider = page.locator('.slider').first();
  await expect(slider).toHaveClass(/is-ready/);
  await slider.getByRole('button', { name: 'Next slide' }).click();
  await expect(slider.getByRole('button', { name: 'Show slide 2' })).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.slider.is-fade .slider__play')).toHaveAttribute('aria-label', 'Play slideshow');
  await expect(page.locator('[data-countdown] [data-unit="d"]')).not.toHaveText('0');
  await page.getByRole('searchbox', { name: 'Search products' }).fill('mug');
  await expect(page.locator('.product:visible')).toHaveCount(1);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button', { name: 'Tops', exact: true }).click();
  await expect(page.locator('.product:visible')).toHaveCount(1);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('link', { name: 'Blue mug' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Blue mug');
  expect(await axe(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('a custom HTML embed runs sealed off, and not at all when opened directly', async ({ page }) => {
  await page.goto('/features/');
  const frame = page.frameLocator('iframe.html-embed');
  await page.locator('iframe.html-embed').scrollIntoViewIfNeeded();
  await expect(frame.locator('#w')).toHaveAttribute('data-blocked', 'yes');
  await expect(page.locator('body')).not.toHaveAttribute('data-hacked');
  const source = await page.locator('iframe.html-embed').getAttribute('src');
  await page.goto(`/features/${source}`);
  await expect(page.locator('#w')).toHaveCount(0);
});

test('a password page opens only with the password', async ({ page }) => {
  // Before the password: the photo is not published under any readable name.
  expect((await page.request.get('/features/media/family-reunion.png')).status()).toBe(404);
  const problems = watch(page);
  const response = await page.goto('/features/family/');
  const delivered = await response.text();
  expect(delivered).not.toContain('Secret plans');
  expect(delivered).not.toContain('Meet at the lake');
  expect(await axe(page)).toEqual([]);
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Open page' }).click();
  await expect(page.getByText('That password is not right.')).toBeVisible();
  await page.getByLabel('Password').fill('quiet river lantern');
  await page.getByRole('button', { name: 'Open page' }).click();
  await expect(page.getByText('Meet at the lake.')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toHaveClass(/is-ready/);
  expect(problems).toEqual([]);
  // After it: the photo is decrypted and really draws, within the page's policy.
  const photo = page.getByRole('img', { name: 'Everyone at the reunion' });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img) => img.naturalWidth)).toBe(320);
  expect(await photo.getAttribute('src')).toMatch(/^blob:/);
});

test('a paid download opens from its unlock link and leaves no trace in the address', async ({ page, request }) => {
  const problems = watch(page);
  const secret = await (await request.get('/features-key.txt')).text();
  const sealed = await (await request.get('/features/media/download.lock')).body();
  expect(sealed.toString('latin1')).not.toContain('the paid content');
  await page.goto(`/features/get/#key=${secret}`);
  const button = page.locator('.unlock__download');
  await expect(button).toBeVisible({ timeout: 20000 });
  expect(new URL(page.url()).hash).toBe('');
  const wait = page.waitForEvent('download');
  await button.click();
  const download = await wait;
  expect(download.suggestedFilename()).toBe('guide.txt');
  expect(await readFile(await download.path(), 'utf8')).toBe('the paid content');
  expect(problems).toEqual([]);
});

test('the résumé prints as a clean page with the private phone number', async ({ page, browserName }) => {
  // Check contrast on the settled page, not halfway through a fade-in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/features/resume/');
  await expect(page.locator('li.print-only')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('li.print-only').first()).toBeVisible();
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.site-footer')).toBeHidden();
  // Only Chromium can make a PDF from a page; the print layout above is checked on every engine.
  if (browserName !== 'chromium') return;
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
});

test('the offline copy works straight from a folder', async ({ page, request }) => {
  const folder = await (await request.get('/offline-path.txt')).text();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(pathToFileURL(`${folder}/index.html`).href);
  await expect(page.locator('.slider').first()).toHaveClass(/is-ready/);
  expect(await page.locator('body').evaluate((el) => getComputedStyle(el).margin)).toBe('0px');
  await page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name: 'Resume' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Cruz');
  expect(requests.every((url) => url.startsWith('file:') || url.startsWith('data:'))).toBe(true);
});

test('the editor reopens with no connection once it has been visited', async ({ page, context, browserName }) => {
  await page.goto('/app/studio/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  if (browserName === 'webkit') {
    // Playwright's WebKit cannot reload a page while offline (it stops with an internal error), so
    // check what the offline copy is made of: the saved editor must hold its page and its scripts.
    const saved = await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open(names.find((n) => n.startsWith('lightpost-editor')));
      const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
      return { page: keys.some((k) => k.endsWith('/studio/') || k.endsWith('/studio/index.html')), scripts: keys.filter((k) => k.endsWith('.js')).length };
    });
    expect(saved.page).toBe(true);
    expect(saved.scripts).toBeGreaterThan(20);
    return;
  }
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByText('Browse every starting point, including a blank page').click();
  await page.locator('[data-starter="blank"]').click();
  await expect(page.frameLocator('.stage iframe').locator('main')).toBeVisible();
  await context.setOffline(false);
});

test('the editor speaks other languages', async ({ page }) => {
  await page.goto('/app/studio/');
  for (const [code, words] of [['de', 'Website'], ['ja', 'サイト'], ['zh-Hans', '网站']]) {
    await page.locator('.languages').selectOption(code);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(words);
    await expect(page.locator('html')).toHaveAttribute('lang', code);
  }
});

test('business card artwork renders with embedded fonts and exports at print size', async ({ page }) => {
  await page.goto('/app/studio/');
  await page.getByText('Browse every starting point, including a blank page').click();
  await page.getByLabel('Name for your new site').fill('Rosa');
  await page.locator('[data-starter="restaurant"]').click();
  await page.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name: 'Cards' }).click();
  const front = page.getByRole('img', { name: 'Front of the card' });
  // The artwork is drawn at print size (the picture's own width), whatever size the page shows it at.
  await expect.poll(() => front.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await front.evaluate((img) => Number(/ width="(\d+)"/.exec(decodeURIComponent(img.src))[1]))).toBeGreaterThan(900);
  const wait = page.waitForEvent('download', { timeout: 60000 });
  await page.getByRole('button', { name: 'Download print PDF' }).click();
  const pdf = (await readFile(await (await wait).path())).toString('latin1');
  expect(pdf).toContain('/MediaBox [0 0 259.92 151.92]');
  expect(pdf).toContain('/TrimBox [3.96 3.96 255.96 147.96]');
});

test('start from a goal, look around a sample, then make it yours', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/app/studio/');
  await page.getByRole('button', { name: /^Get hired/ }).click();
  await page.getByLabel('What is it called?').fill('Jordan Avery');
  await page.getByRole('button', { name: 'Look around: Personal story and résumé' }).click();
  const sample = page.frameLocator('.lookframe');
  await expect(sample.getByRole('heading', { level: 1 })).toContainText('calm systems');
  await page.getByRole('dialog').getByRole('button', { name: 'Résumé', exact: true }).click();
  await expect(sample.getByRole('heading', { name: 'Jordan Avery' }).first()).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Use this design' }).click();
  const guide = page.locator('.guide');
  await expect(guide).toContainText('Make it yours: 1 of 7 done');
  await guide.getByText('All steps').click();
  await page.getByRole('button', { name: 'Take me there: Replace the sample words' }).click();
  await expect(page.getByLabel('Heading', { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test('tables stay inside a phone screen and pass the accessibility checks', async ({ page }) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/tables/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const scroller = page.locator('.data-scroll').first();
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(page.locator('.data-table.is-stacked thead')).toHaveCSS('position', 'absolute');
  await expect(page.locator('.data-table.is-stacked td[data-label]').first()).toBeVisible();
  expect(await axe(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('a page prints without menus or banners, in ink, with link addresses and repeating table headers', async ({ page }) => {
  await page.goto('/tables/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.banner')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('main p')).color)).toBe('rgb(17, 17, 17)');
  // Chrome and Safari resolve attr(href) to the address; Firefox reports the rule as written.
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('main a[href^="https://partner"]'), '::after').content)).toMatch(/https:\/\/partner\.example\.net\/offers|attr\(href\)/);
  await expect(page.locator('.data-scroll').first()).toHaveCSS('overflow-x', 'visible');
  await expect(page.locator('.data-table thead').first()).toHaveCSS('display', 'table-header-group');
  await expect(page.locator('.data-table tbody tr').first()).toHaveCSS('break-inside', 'avoid');
  // The stacked layout is a plain table on paper.
  await expect(page.locator('.data-table.is-stacked td').first()).toHaveCSS('display', 'table-cell');
  const pdf = await page.pdf?.({ format: 'A4' }).catch(() => null);
  if (pdf) expect(pdf.length).toBeGreaterThan(1000);
});

test('a sortable table sorts by a column and tells screen readers', async ({ page }) => {
  await page.goto('/tables/');
  const price = page.locator('.data-table').first().getByRole('button', { name: 'Monthly price' });
  await expect(page.locator('th[aria-sort=none]').first()).toBeAttached();
  await price.click();
  await expect(page.locator('th[aria-sort=ascending]')).toHaveText('Monthly price');
  await price.click();
  await expect(page.locator('.data-table').first().locator('tbody tr').first().locator('th')).toHaveText('Plan 60');
  expect(await axe(page)).toEqual([]);
});

test('every section type prints without sideways overflow, floating pieces or text clipped away', async ({ page }) => {
  await page.goto('/sink/');
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  const faults = await page.evaluate(() => {
    const found = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width + 1) found.push(`page is wider than the paper: ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('main *')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const name = `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`;
      if (['fixed', 'sticky'].includes(style.position)) found.push(`floats on paper: ${name}`);
      if (box.right > width + 2 && !el.closest('svg')) found.push(`runs off the paper: ${name}`);
      if (style.opacity === '0') found.push(`invisible on paper: ${name}`);
    }
    return [...new Set(found)].slice(0, 20);
  });
  expect(faults).toEqual([]);
  expect(await page.locator('main .section').count()).toBeGreaterThan(20);
});

test('a table can be searched, keeps its total last, and pins its first column', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/state-table/');
  const rows = page.locator('.data-table tbody tr');
  await expect(page.locator('[data-filter]')).toBeVisible();
  await page.getByLabel('Search this table').fill('plan 3');
  const shown = rows.locator('visible=true');
  await expect(shown.first().locator('th')).toHaveText('Plan 3');
  expect(await shown.count()).toBeLessThan(11);
  await page.getByLabel('Search this table').fill('nothing like this');
  await expect(page.locator('.table-filter__none')).toBeVisible();
  await page.getByLabel('Search this table').fill('');
  await page.locator('.data-table').getByRole('button', { name: 'Seats' }).click();
  await page.locator('.data-table').getByRole('button', { name: 'Seats' }).click();
  await expect(rows.first().locator('th')).toHaveText('Plan 11');
  await expect(page.locator('.data-table tfoot th')).toHaveText('Plan 12');
  // Sideways scrolling leaves the first column where it was.
  const first = page.locator('.data-table tbody tr').first().locator('th');
  const before = (await first.boundingBox()).x;
  await page.locator('.data-scroll').evaluate((el) => { el.scrollLeft = 300; });
  expect(Math.abs((await first.boundingBox()).x - before)).toBeLessThan(2);
  expect(await axe(page)).toEqual([]);
});
