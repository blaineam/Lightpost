// The editor in real browsers: canvas, IndexedDB, CSP, downloads and a stand-in
// GitHub reached through the browser's own fetch.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { createStarter } from '../../engine/starters.js';
import { createZip, readZip } from '../../engine/zip.js';
import { fakeGitHub } from '../helpers.js';
import { png } from './png.mjs';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

// Playwright's WebKit build sometimes never sends one of many module requests
// (a bare page of 40 empty modules stalls the same way). Fetching on its behalf
// avoids that bug without changing what the editor does.
test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

function watch(page) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // Playwright's trace recorder tries to run a script inside the script-free
    // theme miniatures; the sandbox refusing it is the intended behaviour.
    const expected = /Failed to load resource|Blocked script execution in 'about:srcdoc'/;
    if (message.type() === 'error' && !expected.test(message.text())) problems.push(message.text());
  });
  return problems;
}

async function start(page, starter = 'business', name = 'Rosa’s Repairs') {
  await page.goto('/app/studio/');
  await page.getByText('Browse every starting point, including a blank page').click();
  await page.getByLabel('Name for your new site').fill(name);
  await page.locator(`[data-starter="${starter}"]`).click();
  await expect(page.frameLocator('.stage iframe').locator('main')).toBeVisible();
}

async function audit(page) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run({ exclude: [['iframe']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], iframes: false }));
  return result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

const tab = (page, name) => page.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name, exact: true }).click();

test('build a site: type on the page, add photos, and keep it after reload', async ({ page }) => {
  const problems = watch(page);
  await start(page);
  const preview = page.frameLocator('.stage iframe');
  const headline = preview.locator('h1[data-edit]');
  await headline.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('We fix it right');
  await expect(headline).toHaveText('We fix it right');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Heading', exact: true })).toHaveText('We fix it right');

  await tab(page, 'Photos');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Add photos' }).click();
  await (await chooser).setFiles([{ name: 'Front Door.png', mimeType: 'image/png', buffer: png(1800, 1200, 40) }]);
  const thumb = page.locator('.asset img');
  await expect(thumb).toHaveCount(1);
  await expect.poll(() => thumb.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByLabel('Description of Front Door.png').fill('Our front door');

  await page.waitForTimeout(700);
  await page.reload();
  await expect(preview.locator('h1')).toHaveText('We fix it right');
  await tab(page, 'Photos');
  await expect(page.getByLabel('Description of Front Door.png')).toHaveValue('Our front door');
  expect(problems).toEqual([]);
});

test('watermark a photo in a real browser, then take it off', async ({ page }) => {
  const problems = watch(page);
  await start(page);
  await tab(page, 'Photos');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Add photos' }).click();
  await (await chooser).setFiles([{ name: 'Shop.png', mimeType: 'image/png', buffer: png(1800, 1200, 40) }]);
  const mine = page.locator('.asset', { hasText: 'Shop.png' });
  await expect(mine.locator('img')).toHaveCount(1);

  await page.getByRole('button', { name: 'Watermark Shop.png' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Watermark', { exact: true }).selectOption({ label: 'Words, like your name or ©' });
  await dialog.getByLabel('Words', { exact: true }).fill('© Rosa');
  await expect(dialog.getByRole('img', { name: 'Preview of the photo with your watermark' })).toBeVisible();
  if (test.info().project.name === 'chromium') expect(await audit(page)).toEqual([]);
  // The other modes and the selling part, with the same accessibility audit.
  if (test.info().project.name === 'chromium') {
    await dialog.getByLabel('Where', { exact: true }).selectOption('tile');
    expect(await audit(page), 'repeated mark').toEqual([]);
    await dialog.getByLabel('Watermark', { exact: true }).selectOption({ label: 'No watermark (take it off)' });
    expect(await audit(page), 'no watermark').toEqual([]);
    await dialog.getByLabel('Watermark', { exact: true }).selectOption({ label: 'Words, like your name or ©' });
  }
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(mine.getByText('Watermarked', { exact: true })).toBeVisible();
  if (test.info().project.name === 'chromium') {
    await page.getByRole('button', { name: 'Watermark Shop.png' }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Sell the unwatermarked photo' })).toBeVisible();
    expect(await audit(page), 'selling part').toEqual([]);
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  }
  const thumb = mine.locator('img');
  await expect.poll(() => thumb.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Watermark Shop.png' }).click();
  await page.getByRole('dialog').getByLabel('Watermark', { exact: true }).selectOption({ label: 'No watermark (take it off)' });
  await page.getByRole('dialog').getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(mine.getByText('Watermarked', { exact: true })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the photo helper fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await start(page);
  await tab(page, 'Photos');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Add photos' }).click();
  await (await chooser).setFiles([{ name: 'Phone.png', mimeType: 'image/png', buffer: png(1200, 800, 40) }]);
  await expect(page.locator('.asset', { hasText: 'Phone.png' }).locator('img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Watermark Phone.png' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Watermark', { exact: true }).selectOption({ label: 'Words, like your name or ©' });
  await dialog.getByLabel('Words', { exact: true }).fill('© Rosa');
  await dialog.getByLabel('Where', { exact: true }).selectOption('tile');
  const apply = dialog.getByRole('button', { name: 'Apply', exact: true });
  await apply.scrollIntoViewIfNeeded();
  await expect(apply).toBeVisible();
  const sideways = await page.evaluate(() => {
    const box = document.querySelector('dialog[open]').getBoundingClientRect();
    return { page: document.documentElement.scrollWidth - window.innerWidth, left: box.left, right: box.right - window.innerWidth };
  });
  expect(sideways.page).toBeLessThanOrEqual(0);
  expect(sideways.left).toBeGreaterThanOrEqual(0);
  expect(sideways.right).toBeLessThanOrEqual(0);
  const preview = await dialog.getByRole('img', { name: 'Preview of the photo with your watermark' }).boundingBox();
  expect(preview.width).toBeLessThanOrEqual(375);
});

test('phone, tablet and desktop previews are truly responsive', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 950 });
  await start(page);
  const preview = page.frameLocator('.stage iframe');
  await page.getByRole('button', { name: 'Phone' }).click();
  await expect(preview.locator('.menu-toggle')).toBeVisible();
  await expect(preview.locator('.nav')).toBeHidden();
  await page.getByRole('button', { name: 'Desktop' }).click();
  await expect(preview.locator('.nav')).toBeVisible();
  await expect(preview.locator('.menu-toggle')).toBeHidden();
});

test('the editor itself is accessible on every tab', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'one engine is enough for the audit');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/app/studio/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await audit(page)).toEqual([]);
  await start(page);
  for (const name of ['Pages', 'Design', 'Brand', 'Photos', 'QR code', 'Settings', 'Publish']) {
    await tab(page, name);
    expect(await audit(page), name).toEqual([]);
  }
  await tab(page, 'Pages');
  await page.locator('.sections__open').first().click();
  expect(await audit(page), 'section form').toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  expect(await audit(page), 'dark').toEqual([]);
});

test('the editor works on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await start(page, 'links', '@rosa');
  await expect(page.getByRole('button', { name: '+ Add a section' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('.stage iframe').locator('.linktree__title')).toBeVisible();
  await expect(page.locator('.panel')).toBeHidden();
});

test('download the finished website and a backup', async ({ page }) => {
  await start(page, 'shop', 'Corner Shop');
  await tab(page, 'Publish');
  const site = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my website (.zip)' }).click();
  const download = await site;
  expect(download.suggestedFilename()).toBe('corner-shop-website.zip');
  const files = await readZip(new Uint8Array(await readFile(await download.path())));
  for (const name of ['index.html', 'shop/index.html', '404.html', 'studio/index.html', 'engine/render.js']) {
    expect(files.has(name), name).toBe(true);
  }
  expect(files.has('studio/project.json')).toBe(false);
  const backup = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up my whole site' }).click();
  expect((await backup).suggestedFilename()).toBe('corner-shop-backup.zip');
});

test('“Try it” runs the real visitor behaviour inside the editor', async ({ page }) => {
  const problems = watch(page);
  await start(page, 'business');
  await page.getByRole('button', { name: 'Try it' }).click();
  const preview = page.frameLocator('.stage iframe');
  await expect(preview.locator('body')).toHaveClass(/reveal-ready/);
  await expect(preview.locator('[data-section]')).toHaveCount(0);
  await preview.getByRole('link', { name: 'Contact', exact: true }).first().click();
  await expect(preview.getByRole('heading', { name: 'Let’s talk' })).toBeVisible();
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(preview.locator('[data-section]').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test.describe('publishing', () => {
  // Playwright cannot intercept requests from a page a service worker controls
  // (in WebKit, even ones the worker leaves alone), so the stand-in GitHub
  // would be skipped. Offline use has its own test.
  test.use({ serviceWorkers: 'block' });

  test('connect to GitHub and publish from the browser', async ({ page }) => {
    const problems = watch(page);
    const server = fakeGitHub({ site: createStarter('business', 'Old name') });
    server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://github.com/run' }]];
    await page.route('https://api.github.com/**', async (route) => {
      const request = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const { authorization } = await request.allHeaders();
      const response = await server.fetch(request.url(), { method: request.method(), body: request.postData() ?? undefined, headers: { Authorization: authorization } });
      return route.fulfill({ status: response.status, headers: cors, contentType: 'application/json', body: await response.text() });
    });
    await start(page);
    await tab(page, 'Publish');
    await page.getByLabel('Your website’s repository').fill('rosa/site');
    await page.getByLabel('Access token').fill(['github', 'pat', 'E2ETEST'].join('_'));
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByRole('button', { name: 'What I have here' }).click();
    await page.getByRole('button', { name: 'Publish my website' }).click();
    await page.getByRole('button', { name: 'Publish now' }).click();
    await expect(page.getByText('Your website is live.').first()).toBeVisible({ timeout: 20000 });
    expect(JSON.parse(server.read('content/site.json')).meta.name).toBe('Rosa’s Repairs');
    expect(problems).toEqual([]);
  });

  test('the publish review and the history dialog fit a phone screen', async ({ page }) => {
    const server = fakeGitHub({ site: createStarter('business', 'Old name') });
    server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://github.com/run' }]];
    await page.route('https://api.github.com/**', async (route) => {
      const request = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const { authorization } = await request.allHeaders();
      const response = await server.fetch(request.url(), { method: request.method(), body: request.postData() ?? undefined, headers: { Authorization: authorization } });
      return route.fulfill({ status: response.status, headers: cors, contentType: 'application/json', body: await response.text() });
    });
    await page.setViewportSize({ width: 375, height: 700 });
    await start(page);
    await tab(page, 'Publish');
    await page.getByLabel('Your website’s repository').fill('rosa/site');
    await page.getByLabel('Access token').fill(['github', 'pat', 'E2ETEST'].join('_'));
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByRole('button', { name: 'What I have here' }).click();
    // Nothing in a dialog may be wider than the screen or stick out of it.
    const cutOff = () => page.evaluate(() => {
      const dialog = document.querySelector('dialog[open]');
      const bad = [];
      if (document.documentElement.scrollWidth > window.innerWidth) bad.push('the page scrolls sideways');
      if (!dialog) return ['no dialog'];
      if (dialog.scrollWidth > dialog.clientWidth + 1) bad.push(`the dialog scrolls sideways (${dialog.scrollWidth} > ${dialog.clientWidth})`);
      for (const el of dialog.querySelectorAll('*')) {
        const box = el.getBoundingClientRect();
        if (box.width && (box.left < -1 || box.right > window.innerWidth + 1)) bad.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(box.left)}..${Math.round(box.right)}`);
      }
      return bad.slice(0, 6);
    });
    await page.getByRole('button', { name: 'Publish my website' }).click();
    await expect(page.getByRole('button', { name: 'Publish now' })).toBeVisible();
    expect(await cutOff()).toEqual([]);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByLabel('Draft name').fill('Idea');
    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.getByRole('button', { name: 'See earlier versions and drafts' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await cutOff()).toEqual([]);
    // Two things picked and compared: the result must fit too.
    await expect(page.locator('.pick input').nth(1)).toBeVisible();
    await page.locator('.pick input').nth(0).check();
    await page.locator('.pick input').nth(1).check();
    await page.getByRole('button', { name: 'Compare the two I picked' }).click();
    await expect(page.locator('.compare-two')).toBeVisible();
    expect(await cutOff()).toEqual([]);
    await page.locator('.pick input').nth(0).uncheck();
    await page.locator('.pick input').nth(1).uncheck();
    // Open everything a version can show (outline, comparison, page list): all of it must still fit.
    const open = page.locator('.versions > li:has(.revision .row button)').first();
    await expect(open).toBeVisible();
    for (const at of [0, 1, 2]) await open.locator('.revision .row button').nth(at).click();
    await expect(open.locator('.pages li').first()).toBeVisible();
    expect(await cutOff()).toEqual([]);
    // Checking a backup file shows its contents and how it differs.
    await page.getByRole('button', { name: 'Close' }).last().click();
    const other = createStarter('blank', 'Another site with a rather long name to test wrapping on phones');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Check a backup file' }).click();
    await (await chooser).setFiles([{ name: 'other.zip', mimeType: 'application/zip', buffer: Buffer.from(createZip(new Map([['content/site.json', JSON.stringify(other)]]))) }]);
    await expect(page.locator('.backup-check')).toBeVisible();
    expect(await cutOff()).toEqual([]);
  });

  // The same three screens in every editor language, at phone width. Long German words and
  // wide Japanese or Korean buttons are where text gets cut off.
  const LANGUAGES = ['de', 'fr', 'pt-BR', 'es', 'it', 'ja', 'ko', 'zh-Hans'];
  for (const code of LANGUAGES) {
    test(`the photo helper, publish review and history fit a phone in ${code}`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'layout is the same in every engine; one is enough for every language');
      const words = JSON.parse(await readFile(new URL(`../../studio/locales/${code}.json`, import.meta.url), 'utf8'));
      const tr = (text, ...slots) => (words[text] ?? text).replace(/\{(\d)\}/g, (_, i) => slots[i]);
      const server = fakeGitHub({ site: createStarter('business', 'Old name') });
      server.runs = [[{ name: 'Publish website', status: 'completed', conclusion: 'success', html_url: 'https://github.com/run' }]];
      await page.route('https://api.github.com/**', async (route) => {
        const request = route.request();
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const { authorization } = await request.allHeaders();
        const response = await server.fetch(request.url(), { method: request.method(), body: request.postData() ?? undefined, headers: { Authorization: authorization } });
        return route.fulfill({ status: response.status, headers: cors, contentType: 'application/json', body: await response.text() });
      });
      await page.setViewportSize({ width: 375, height: 700 });
      await start(page);
      await page.getByLabel('Editor language').selectOption(code);
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      const go = (name) => page.getByRole('navigation', { name: tr('Editor sections') }).getByRole('button', { name: tr(name), exact: true }).click();
      // Text that is wider than its box, or a box wider than the screen.
      const cutOff = () => page.evaluate(() => {
        const bad = [];
        if (document.documentElement.scrollWidth > window.innerWidth) bad.push('the page scrolls sideways');
        const dialog = document.querySelector('dialog[open]');
        if (!dialog) return ['no dialog'];
        if (dialog.scrollWidth > dialog.clientWidth + 1) bad.push(`the dialog scrolls sideways (${dialog.scrollWidth} > ${dialog.clientWidth})`);
        for (const el of dialog.querySelectorAll('*')) {
          const box = el.getBoundingClientRect();
          if (!box.width) continue;
          const label = `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent || '').trim().slice(0, 30)}"`;
          if (box.left < -1 || box.right > window.innerWidth + 1) bad.push(`off screen: ${label}`);
          const style = getComputedStyle(el);
          if (/hidden|clip/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'CANVAS') bad.push(`cut off: ${label}`);
        }
        return bad.slice(0, 6);
      });

      await go('Photos');
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: tr('+ Add photos') }).click();
      await (await chooser).setFiles([{ name: 'Lang.png', mimeType: 'image/png', buffer: png(1200, 800, 40) }]);
      const mine = page.locator('.asset', { hasText: 'Lang.png' });
      await expect(mine.locator('img')).toHaveCount(1);
      await mine.getByRole('button', { name: tr('Watermark {0}', 'Lang.png') }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(tr('Watermark'), { exact: true }).selectOption({ label: tr('Words, like your name or ©') });
      await dialog.getByLabel(tr('Where'), { exact: true }).selectOption('tile');
      await expect(dialog.getByLabel(tr('Repeated mark'), { exact: true })).toBeVisible();
      expect(await cutOff(), 'photo helper').toEqual([]);
      await dialog.getByRole('button', { name: tr('Close'), exact: true }).click();

      await go('Publish');
      await page.getByLabel(tr('Your website’s repository')).fill('rosa/site');
      await page.getByLabel(tr('Access token')).fill(['github', 'pat', 'E2ETEST'].join('_'));
      await page.getByRole('button', { name: tr('Connect'), exact: true }).click();
      await page.getByRole('button', { name: tr('What I have here') }).click();
      await page.getByRole('button', { name: tr('Publish my website') }).click();
      await expect(page.getByRole('button', { name: tr('Publish now') })).toBeVisible();
      expect(await cutOff(), 'publish review').toEqual([]);
      await page.getByRole('dialog').getByRole('button', { name: tr('Close'), exact: true }).click();
      await page.getByRole('button', { name: tr('See earlier versions and drafts') }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await cutOff(), 'history').toEqual([]);
      const open = page.locator('.versions li').first();
      await expect(open).toBeVisible();
      for (const at of [0, 1, 2]) await open.locator('.revision .row button').nth(at).click();
      await expect(open.locator('.pages li').first()).toBeVisible();
      expect(await cutOff(), 'history, everything open').toEqual([]);
    });
  }
});

test('theme miniatures are sandboxed and contain no scripts', async ({ page }) => {
  await page.goto('/app/studio/');
  await page.getByText('Browse every starting point, including a blank page').click();
  const frames = page.locator('iframe.thumbframe');
  await expect.poll(() => frames.count()).toBeGreaterThan(8);
  for (const frame of await frames.all()) {
    await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(await frame.getAttribute('srcdoc')).not.toMatch(/<script/i);
  }
});

test('hostile text stays text, in the editor and on the page', async ({ page }) => {
  const problems = watch(page);
  const dialogs = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    d.dismiss();
  });
  const evil = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
  await start(page, 'blank', evil);
  await tab(page, 'Pages');
  await page.locator('.sections__open').first().click();
  await page.getByLabel('Heading', { exact: true }).fill(evil);
  await expect(page.frameLocator('.stage iframe').locator('h1')).toHaveText(evil);
  await expect(page.frameLocator('.stage iframe').locator('main img, script')).toHaveCount(0);
  expect(dialogs).toEqual([]);
  expect(problems).toEqual([]);
});

test('format text right on the page', async ({ page }) => {
  const problems = watch(page);
  await start(page);
  const preview = page.frameLocator('.stage iframe');
  const text = preview.locator('[data-rich]').first();
  await text.click();
  const bar = page.locator('.floatbar');
  await expect(bar).toBeVisible();
  // Select the first word of the paragraph, the way a double-click would.
  const word = await text.evaluate((el) => {
    const node = el.ownerDocument.createTreeWalker(el, 4).nextNode();
    const first = node.nodeValue.split(' ')[0];
    const range = el.ownerDocument.createRange();
    range.setStart(node, 0);
    range.setEnd(node, first.length);
    const selection = el.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return first;
  });
  const bold = bar.getByRole('button', { name: 'Bold' });
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await expect(text.locator('strong')).toHaveText(word);
  await bar.getByRole('button', { name: 'Centre' }).click();
  await expect(text.locator('.t-center')).toHaveCount(1);
  await tab(page, 'Design');
  await expect(bar).toBeHidden();
  await expect(preview.locator('[data-rich] strong').first()).toHaveText(word);
  expect(problems).toEqual([]);
});

