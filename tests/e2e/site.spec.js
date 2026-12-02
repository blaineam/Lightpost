// The published website in a real browser.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { FAMILIES } from '../../engine/catalog.js';
import { STARTERS } from '../../engine/starters.js';
import { THEMES } from '../../engine/theme.js';
import { qrSvg } from '../../engine/qr.js';
import { faintText } from './faint-text.mjs';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

/** Fails the test on script errors or Content-Security-Policy violations. */
function watch(page) {
  const problems = [];
  const outside = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    const text = message.text();
    // The fake media files cannot be played; that is expected.
    if (message.type() === 'error' && !/media resource|Failed to load resource/.test(text)) problems.push(text);
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', ''].includes(url.hostname) && url.protocol !== 'data:') outside.push(request.url());
  });
  return { problems, outside };
}

async function axe(page) {
  // Fades and slides that will end are allowed to end first, so a slow machine
  // is not judged halfway through one. Endless loops (snow, twinkling) are left.
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]));
  // evaluate() is not subject to the page's Content-Security-Policy.
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  return result.violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

const overflow = (page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')]
      .filter((el) => !el.closest('.shots--strip, .ribbon, .slider__track, .hero, .table-scroll, .sr-only, .hp, .skip, .bgfx, details:not([open]) > nav'))
      // Shapes inside a drawing are clipped by it; the <svg> itself is checked.
      .filter((el) => !el.ownerSVGElement)
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .map((el) => `${el.tagName}.${el.className}`);
    return { scroll: document.documentElement.scrollWidth - width, wide: wide.slice(0, 4) };
  });

for (const theme of Object.keys(THEMES)) {
  for (const mode of ['light', 'dark']) {
    test(`accessibility: ${theme} ${mode} theme with awkward brand colours`, async ({ page }) => {
      const seen = watch(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/theme-${theme}-${mode}/`);
      expect(await axe(page)).toEqual([]);
      await page.setViewportSize({ width: 360, height: 740 });
      expect(await axe(page)).toEqual([]);
      expect(seen.problems).toEqual([]);
    });
  }
}

for (const id of Object.keys(STARTERS)) {
  test(`starter “${id}” is accessible and never scrolls sideways`, async ({ page }) => {
    const seen = watch(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/starter-${id}/`);
    const links = await page.locator('.nav a').evaluateAll((all) => all.map((a) => a.href));
    for (const url of links.length ? links : [page.url()]) {
      await page.goto(url);
      for (const width of [320, 390, 768, 1024, 1440, 2200]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `${url} at ${width}px`).toEqual({ scroll: 0, wide: [] });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      expect(await axe(page), url).toEqual([]);
    }
    expect(seen.problems).toEqual([]);
    expect(seen.outside).toEqual([]);
  });
}

test('a page with every section: no third-party requests until play is pressed', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/sink/');
  await page.waitForLoadState('networkidle');
  expect(seen.outside).toEqual([]);
  expect(seen.problems).toEqual([]);
  expect(await page.locator('iframe').count()).toBe(0);
  await page.route(/youtube-nocookie/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }));
  await page.locator('.embed__play').first().click();
  await expect(page.locator('iframe[title="Our film"]')).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  expect(seen.outside.every((u) => u.startsWith('https://www.youtube-nocookie.com/'))).toBe(true);
  expect(seen.problems).toEqual([]);
});

test('photo viewer works by mouse and keyboard and returns focus', async ({ page }) => {
  await page.goto('/sink/');
  const first = page.locator('a.zoom').first();
  await first.scrollIntoViewIfNeeded();
  await first.focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('dialog.lightbox');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.lightbox__count')).toHaveText('1 / 3');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('.lightbox__caption')).toHaveText('Two');
  await dialog.getByRole('button', { name: 'Next photo' }).click();
  await expect(dialog.locator('.lightbox__count')).toHaveText('3 / 3');
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(first).toBeFocused();
});

test('content reveals on scroll and is all visible afterwards', async ({ page }) => {
  await page.goto('/sink/');
  const last = page.locator('.faq [data-reveal]').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveCSS('opacity', '1');
});

test('reduced motion turns animation off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/sink/');
  await expect(page.locator('.faq [data-reveal]').last()).toHaveCSS('opacity', '1');
  await expect(page.locator('.hero__copy > *').first()).toHaveCSS('animation-name', 'none');
});

test('without JavaScript everything is readable and linked', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/sink/');
  await expect(page.locator('.faq [data-reveal]').last()).toHaveCSS('opacity', '1');
  await expect(page.locator('.embed__play').first()).toHaveAttribute('href', /^https:\/\/(www\.)?youtube\.com\/watch/);
  await expect(page.locator('a.zoom').first()).toHaveAttribute('href', /media\/photo-1600/);
  await context.close();
});

test('phone menu, skip link and the not-found page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/sink/');
  await page.keyboard.press('Tab');
  await expect(page.locator('a.skip')).toBeFocused();
  await expect(page.locator('a.skip')).toBeInViewport();
  const menu = page.locator('.menu-toggle');
  await menu.locator('summary').click();
  await expect(menu.getByRole('link', { name: 'About' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open');
  await menu.locator('summary').click();
  await menu.getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveURL(/\/sink\/about\/$/);
  // 404.html must find its stylesheet from any depth.
  await page.goto('/sink/404.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('We can’t find that page');
  await expect(page.locator('link[rel=stylesheet]')).toHaveAttribute('href', /^\/sink\/assets\//);
  expect(await axe(page)).toEqual([]);
});

test('every styled QR code scans once drawn by a real browser', async ({ page }) => {
  await page.goto('/ready.txt');
  await page.addScriptTag({ url: '/jsqr.js' });
  const text = 'https://rosa.example.net/menu?table=12';
  const logo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 200;
    const g = canvas.getContext('2d');
    g.fillStyle = '#c2410c';
    g.fillRect(0, 0, 200, 200);
    return canvas.toDataURL('image/png');
  });
  for (const style of ['square', 'rounded', 'dots']) {
    for (const options of [{}, { logo }, { foreground: '#ffd400', background: '#202020', caption: 'Scan for our menu' }, { foreground: '#2457d6', background: '#fff8e7', logo }]) {
      const markup = qrSvg(text, { style, ...options, size: 600 });
      const decoded = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const g = canvas.getContext('2d');
        g.drawImage(image, 0, 0);
        const data = g.getImageData(0, 0, canvas.width, canvas.height);
        return window.jsQR(data.data, canvas.width, canvas.height)?.data ?? null;
      }, markup);
      expect(decoded, `${style} ${Object.keys(options).join('+') || 'plain'}`).toBe(text);
    }
  }
});

for (const family of Object.keys(FAMILIES)) {
  test(`layout family “${family}” is accessible and fits phones and desktops`, async ({ page }) => {
    const seen = watch(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/family-${family}/`);
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await overflow(page), `${family} at ${width}px`).toEqual({ scroll: 0, wide: [] });
      expect(await axe(page), `${family} at ${width}px`).toEqual([]);
      expect(await faintText(page), `${family} at ${width}px`).toEqual([]);
    }
    expect(seen.problems).toEqual([]);
    expect(seen.outside).toEqual([]);
  });
}

test('every background design is readable, and the video can be paused', async ({ page }) => {
  const seen = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/backgrounds/');
  expect(await axe(page)).toEqual([]);
  // Asked for less motion: the video waits to be started.
  const play = page.getByRole('button', { name: 'Play background video' });
  await expect(play).toBeVisible();
  await play.click();
  await expect(page.getByRole('button', { name: 'Pause background video' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await overflow(page)).toEqual({ scroll: 0, wide: [] });
  expect(seen.problems).toEqual([]);
  expect(seen.outside).toEqual([]);
});

test('tabs and the year-by-year history work by keyboard', async ({ page }) => {
  await page.goto('/backgrounds/');
  await page.getByRole('tab', { name: 'For homes' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'For work' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('At work.')).toBeVisible();
  await expect(page.getByText('At home.')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Older' })).toBeHidden();
  await page.getByText('2025').click();
  await expect(page.getByRole('heading', { name: 'Older' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test('holiday cheer decorates without taking over, and visitors can switch it off', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/seasons/');
  await expect(page.locator('.cheer__sky b').first()).toBeAttached();
  await expect(page.getByRole('complementary', { name: 'Happy holidays!' })).toBeVisible();
  // The decorations never take a click meant for the page.
  expect(await page.locator('.cheer__art').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Turn off decorations' }).click();
  await expect(page.locator('.cheer')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.cheer')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('with less motion, nothing drifts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/seasons/');
  await expect(page.locator('.cheer__garland')).toBeAttached();
  await expect(page.locator('.cheer__sky')).toHaveCount(0);
});

test('a page can have its own style, menu and quiet', async ({ page }) => {
  await page.goto('/seasons/');
  const first = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto('/seasons/contact/');
  await expect(page.locator('.site-header')).toContainText('Night Menu');
  await expect(page.locator('.cheer')).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(first);
  expect(await axe(page)).toEqual([]);
});

for (const mode of ['light', 'dark']) {
  test(`the finer design features are readable and work, ${mode}`, async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/fine-${mode}/`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width} wide`).toBeLessThanOrEqual(0);
      expect(await axe(page), `${width} wide`).toEqual([]);
      expect(await faintText(page), `${width} wide`).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/fine-${mode}/`);
    const header = page.locator('.site-header');
    await expect(header).not.toHaveClass(/is-stuck/);
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await expect(header).toHaveClass(/is-stuck/);
    expect(await axe(page), 'solid header').toEqual([]);
    await expect(page.getByRole('heading', { name: '2025' })).toBeHidden();
    await page.getByText('Show earlier').click();
    await expect(page.getByRole('heading', { name: '2025' })).toBeVisible();
    await page.getByText('Entry 1', { exact: true }).click();
    await expect(page.getByText('The longer story.')).toBeVisible();
    await expect(page.locator('.shot:visible')).toHaveCount(8);
    await page.getByRole('button', { name: 'Show all photographs' }).click();
    await expect(page.locator('.shot:visible')).toHaveCount(10);
    expect(errors).toEqual([]);
  });
}

test('visitors can switch light and dark, and search the site', async ({ page }) => {
  await page.goto('/fine-light/');
  const back = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const start = await back();
  const toggle = page.getByRole('button', { name: /Switch to (dark|light) theme/ });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAccessibleName('Switch to dark theme');
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  await toggle.click();
  expect(await back()).not.toBe(start);
  await expect(toggle).toHaveAccessibleName('Switch to light theme');
  // Buttons fade between colours; look once they have settled.
  await page.waitForTimeout(900);
  expect(await axe(page), 'after switching').toEqual([]);
  expect(await faintText(page), 'after switching').toEqual([]);
  // Words over a photograph keep their own colours, whichever theme is chosen.
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.hero__title')).color)).toBe('rgb(255, 255, 255)');
  // The choice is remembered, and applied before the page is drawn.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Search this site' });
  await expect(box).toBeVisible();
  await box.getByRole('searchbox').fill('Project 2');
  await expect(box.getByRole('link', { name: /Work/ })).toBeVisible();
  expect(await axe(page), 'search open').toEqual([]);
  await box.getByRole('searchbox').fill('zzzzz');
  await expect(box.getByText('Nothing matches. Try another word.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await box.getByRole('searchbox').fill('Entry 3');
  await box.getByRole('link').first().click();
  await expect(page).toHaveURL(/#history/);
});
