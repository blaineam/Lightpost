// A guest's ticket page and the hand-it-on form: audited with axe (light and dark, phone width) and driven by keyboard alone.
// The edge Worker is played by this test, so nothing leaves the machine.
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

const TOKEN = 'T'.repeat(43);
const EDGE = 'https://edge.example';
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

for (const mode of ['light', 'dark']) {
  test(`the ticket page and giving a ticket to someone else work by keyboard and pass axe (${mode})`, async ({ page }) => {
    const problems = [];
    const sent = [];
    page.on('pageerror', (error) => problems.push(error.message));
    await page.emulateMedia({ colorScheme: mode });
    await page.setViewportSize({ width: 375, height: 740 });
    await page.route(`${EDGE}/**`, async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' } });
      if (pathname.endsWith('/transfer')) {
        sent.push(request.postDataJSON());
        return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ ok: true }) });
      }
      // The page's other sections are not under test; they get an empty answer.
      if (!pathname.startsWith('/tix/')) return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ items: [], days: [], types: [], resources: [], party: [] }) });
      return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ ticket: 'General', quantity: 2, code: 'ABCD2345', status: 'unpaid', payUrl: 'https://pay.example/x' }) });
    });
    await page.goto(`/events/#ticket=${TOKEN}`);
    await page.reload();
    await expect(page.locator('.tix__qr svg')).toBeVisible();
    expect(await audit(page)).toEqual([]);

    // Tab reaches "Give this ticket to someone else" and Enter opens the form with the cursor in its first box.
    for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.textContent)) !== 'Give this ticket to someone else'; i += 1) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tix form input[name=name]')).toBeFocused();
    expect(await audit(page)).toEqual([]);

    // Fill and send with the keyboard only; the answer is announced and takes focus.
    await page.keyboard.type('Bo Ray');
    await page.keyboard.press('Tab');
    await page.keyboard.type('bo@example.com');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tix')).toContainText('given to Bo Ray');
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.tix') !== null)).toBe(true);
    expect(sent).toEqual([expect.objectContaining({ name: 'Bo Ray', email: 'bo@example.com', token: TOKEN })]);
    expect(await audit(page)).toEqual([]);
    expect(problems).toEqual([]);
  });
}
