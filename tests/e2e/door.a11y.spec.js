// The door check-in in the editor's guests and orders list: typing a ticket code and pressing Check in.
// Audited with axe, and driven by keyboard because it is used at a door, on a phone, in a hurry.
import { expect, test } from '@playwright/test';

import { auditEditor } from './a11y.mjs';

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

test('the door check-in: a wrong code, then a right one, by keyboard', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/app/studio/');
  await page.evaluate(async () => {
    const { eventsPanel } = await import('/app/studio/js/panels/events.js');
    const { normalizeSite } = await import('/app/engine/model.js');
    const site = normalizeSite({
      meta: { name: 'Rosa', language: 'en', description: 'x' },
      edge: { url: 'https://edge.example' },
      pages: [{ id: 'home', title: 'Home', sections: [{ type: 'eventtickets', id: 's_tix', types: [{ name: 'General' }] }] }],
    });
    const json = (status, body) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => '' });
    const fetch = async (address, init = {}) => {
      const path = new URL(address).pathname;
      if (path === '/admin/orders') return json(200, { items: [{ id: 1, name: 'Ann Lee', email: 'ann@example.com', type: 'general', quantity: 2, code: 'ABCD2345', status: 'paid', checked_in: 0 }] });
      if (path === '/admin/checkin') {
        const { code } = JSON.parse(init.body);
        return code === 'ABCD2345' ? json(200, { name: 'Ann Lee', checkedIn: 1, quantity: 2, already: 0 }) : json(404, { error: 'not_found' });
      }
      return json(200, { ok: true, items: [] });
    };
    const panel = eventsPanel({ site, env: { window, fetch } });
    const holder = document.createElement('div');
    holder.id = 'door-test';
    holder.style.cssText = 'padding:12px;width:100%';
    holder.append(panel);
    document.body.replaceChildren(holder);
    const key = panel.querySelector('input[type=password]');
    key.value = 'lp_test';
    key.dispatchEvent(new Event('input'));
    const press = () => [...panel.querySelectorAll('button')].find((b) => b.textContent === 'Show guests and orders').click();
    press();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  const door = page.locator('#door-test');
  await expect(door).toContainText('Code at the door');
  expect(await auditEditor(page), 'the list').toEqual([]);

  const code = door.getByLabel('Code at the door');
  await code.fill('WRONG123');
  await page.keyboard.press('Enter');
  // The answer is spoken (it is a status), and the field is still there to try again.
  await expect(door.getByRole('status').filter({ hasText: 'That code is not on the list.' })).toBeVisible();
  expect(await auditEditor(page), 'a wrong code').toEqual([]);
  await expect(code).toBeFocused();

  await code.fill('abcd-2345');
  await page.keyboard.press('Enter');
  await expect(door.getByRole('status').filter({ hasText: 'Ann Lee: 1 / 2' })).toBeVisible();
  expect(await auditEditor(page), 'checked in').toEqual([]);
  // The visitor at the door can go straight on to the next ticket.
  await expect(door.getByLabel('Code at the door')).toBeFocused();
  expect(problems).toEqual([]);
});
