// The booking, RSVP, ticket and gift sections on a phone (375 px wide), in Chromium and WebKit (Safari's engine).
// The edge Worker is played by this test, so nothing leaves the machine.
import { expect, test } from '@playwright/test';

import { giftKeys } from '../../engine/events.js';


// Playwright's WebKit build sometimes never answers one of the page's requests; fetching on its behalf avoids that, as in the editor tests.
test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

const TOKEN = 'T'.repeat(43);
const EDGE = 'https://edge.example';
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

const LONG = 'Averyveryveryverylongnamewithnospacesatalltoseeifthepagecopes';
const AVAILABILITY = {
  title: 'Consultations', slot: 60, zone: 'UTC', resources: ['The Extraordinarily Long Room Name', 'Room B'],
  days: Array.from({ length: 14 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    slots: ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00'].map((time, n) => ({ time, left: n === 1 ? 0 : 1, rooms: [{ name: 'The Extraordinarily Long Room Name', left: n === 1 ? 0 : 1 }, { name: 'Room B', left: 1 }] })),
  })),
};
const [PAN, TRIP] = giftKeys({ items: [{ name: 'A very long named casserole dish set for the kitchen' }, { name: 'Group gift: a honeymoon trip to somewhere far away' }] });
const GIFTS = { items: [
  { key: PAN, wanted: 1, reserved: 0, purchased: 0, pledged: 0, left: 1 },
  { key: TRIP, group: true, wanted: 1, reserved: 0, purchased: 0, pledged: 4, left: 1 },
] };

/** Answers the edge calls a page makes; the booking, ticket and RSVP links of a returning guest are answered too. */
async function playEdge(page) {
  await page.route(`${EDGE}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const body = (data, status = 200) => route.fulfill({ status, headers: CORS, body: JSON.stringify(data) });
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' } });
    if (pathname.startsWith('/b/')) return pathname.endsWith(TOKEN) ? body({ title: 'Consultations', slot: 60, zone: 'UTC', resources: [], day: '2027-03-02', time: '09:00', resource: 'The Extraordinarily Long Room Name', name: 'Ann' }) : body(AVAILABILITY);
    if (pathname.startsWith('/rsvp/')) return body({ name: LONG, email: 'a-very-long-email-address-for-testing@example.com', attending: 'yes', party: [{ name: 'Ann', meal: 'Fish' }, { name: LONG, meal: 'Vegetarian' }], note: 'Hello', maxGuests: 3, meals: [] });
    if (pathname.startsWith('/tix/')) return pathname.endsWith(TOKEN) ? body({ ticket: 'General admission with a long name', quantity: 2, code: 'ABCD2345', status: 'unpaid', payUrl: 'https://pay.example/x' }) : body({ types: [{ key: 'general', name: 'General admission with a long name', price: '$20', free: false, left: 3, perOrder: 6 }, { key: 'vip', name: 'VIP', price: '$90', free: false, left: 0, perOrder: 2 }] });
    if (pathname.startsWith('/gift/')) return body(GIFTS);
    return body({ ok: true });
  });
}

/** Nothing may stick out past the phone's edge, and nothing may be cut off inside its own box. */
async function fits(page, where = 'main') {
  const bad = await page.evaluate((selector) => {
    const width = document.documentElement.clientWidth;
    const found = [];
    if (document.documentElement.scrollWidth > width) {
      found.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${width}`);
      // Say what is too wide, so a failure on another machine can be understood from its log.
      for (const el of document.querySelectorAll('body *')) {
        const box = el.getBoundingClientRect();
        if (box.right > width + 0.5 && !el.closest('.book__days, .hp')) found.push(`  wide: ${el.tagName.toLowerCase()}.${el.className} ${Math.round(box.left)}..${Math.round(box.right)}`);
      }
    }
    for (const el of document.querySelectorAll(`${selector} *`)) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || el.closest('[hidden], .hp, svg, .sr-only')) continue;
      // The strip of days scrolls on its own, by design.
      if (el.closest('.book__days') && el !== el.closest('.book__days')) continue;
      if (box.right > width + 0.5 || box.left < -1) found.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(box.left)}..${Math.round(box.right)}`);
      const style = getComputedStyle(el);
      // Text that overflows its own box without a way to scroll to it is cut off.
      // Only boxes that hold words themselves count: the engine counts a menu's own long option text in the box around it.
      const holdsWords = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
      if (holdsWords && el.scrollWidth > el.clientWidth + 1 && !/auto|scroll/.test(style.overflowX) && style.display !== 'inline' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) found.push(`cut off: ${el.tagName.toLowerCase()}.${el.className} ${el.scrollWidth} > ${el.clientWidth}`);
    }
    return found;
  }, where);
  expect(bad).toEqual([]);
}

// Two common phone widths: the usual one, and a narrow one.
for (const WIDTH of [375, 360]) {
  test.describe(`${WIDTH} px wide`, () => {
    test.use({ viewport: { width: WIDTH, height: 812 }, hasTouch: true });

    test('booking: days, times, rooms and the form fit a phone, and a held booking too', async ({ page }) => {
      await playEdge(page);
      await page.goto('/events/');
      const days = page.locator('.book__days button');
      await expect(days.first()).toBeVisible();
      await fits(page);
      await days.first().click();
      await expect(page.locator('.book__times button').nth(1)).toContainText('Full');
      await page.locator('.book__times button').first().click();
      await page.locator('select[name=resource]').selectOption({ index: 0 });
      await expect(page.locator('.book__form')).toBeVisible();
      await fits(page);
      // A full time offers the waiting list, which also fits.
      await page.locator('.book__times button').nth(1).click();
      await expect(page.locator('.book form.wait')).toBeVisible();
      await fits(page);
      // The day strip scrolls on its own instead of widening the page.
      expect(await days.evaluateAll((list) => list.length)).toBeGreaterThan(8);
      await page.goto(`/events/#manage=${TOKEN}`);
      await page.reload();
      await expect(page.locator('.book__chosen')).toBeVisible();
      await fits(page);
    });

    test('RSVP: the form and a personal link with long names fit a phone', async ({ page }) => {
      await playEdge(page);
      await page.goto(`/events/#rsvp=${TOKEN}`);
      await expect(page.locator('.rsvp input[name=name]')).toHaveValue(LONG);
      await expect(page.locator('.rsvp input[name=guest0]')).toBeVisible();
      await fits(page);
      await page.locator('.rsvp input[name=email]').scrollIntoViewIfNeeded();
      await page.goto('/events/');
      await fits(page);
    });

    test('tickets: the form, the sold-out waiting list and the ticket with its QR code fit a phone', async ({ page }) => {
      await playEdge(page);
      await page.goto('/events/');
      await expect(page.locator('.tix select[name=type]')).toBeVisible();
      await expect(page.locator('.tix form.wait')).toBeVisible();
      await fits(page);
      await page.goto(`/events/#ticket=${TOKEN}`);
      await page.reload();
      await expect(page.locator('.tix__qr svg')).toBeVisible();
      const picture = await page.locator('.tix__qr svg').boundingBox();
      // Big enough for a door camera, and small enough to fit.
      expect(picture.width).toBeGreaterThan(150);
      expect(picture.width).toBeLessThanOrEqual(375);
      await expect(page.locator('.tix__code')).toContainText('ABCD2345');
      await fits(page);
    });

    test('registry: ordinary and group gifts fit a phone, and a form opens inside the page', async ({ page }) => {
      await playEdge(page);
      await page.goto('/events/');
      await expect(page.locator('.gift__status').nth(1)).toContainText('4 chipping in');
      await fits(page);
      await page.getByRole('button', { name: /I will chip in/ }).click();
      await expect(page.locator('input[name=amount]')).toBeVisible();
      await fits(page);
    });

    test('the editor lists (door check-in, calendar address, waiting list) fit a phone', async ({ page, browserName }) => {
      await page.goto('/app/studio/');
      const where = await page.evaluate(async () => {
        const { eventsPanel } = await import('/app/studio/js/panels/events.js');
        const { normalizeSite } = await import('/app/engine/model.js');
        const long = 'Averyveryveryverylongnamewithnospacesatalltoseeifthepagecopes';
        const site = normalizeSite({
          meta: { name: 'Rosa', language: 'en', description: 'x' },
          edge: { url: 'https://edge.example' },
          pages: [{ id: 'home', title: 'Home', sections: [{ type: 'booking', id: 's_book', hours: 'Mon 9-12', zone: 'UTC' }, { type: 'eventtickets', id: 's_tix', types: [{ name: 'General' }] }] }],
        });
        const rows = {
          '/admin/calendar': { path: `/cal/s_book/${'a'.repeat(64)}.ics` },
          '/admin/waitlist': { items: [{ id: 1, kind: 'booking', cfg: 's_book', item: '2027-03-01|09:00', quantity: 1, name: long, email: `${long}@example.com`, at: 0, notified: 0 }] },
          '/admin/bookings': { items: [{ id: 1, day: '2027-03-01', time: '09:00', resource: long, name: long, email: `${long}@example.com`, phone: '555 0100 0100 0100', note: long, status: 'booked' }] },
          '/admin/orders': { items: [{ id: 1, name: long, email: `${long}@example.com`, type: 'general', quantity: 2, code: 'ABCD2345', status: 'unpaid', checked_in: 0 }] },
        };
        const fetch = async (address) => {
          const path = new URL(address).pathname;
          return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => rows[path] ?? { ok: true }, text: async () => '' };
        };
        const panel = eventsPanel({ site, env: { window, fetch } });
        const holder = document.createElement('div');
        holder.id = 'events-test';
        holder.style.cssText = 'padding:12px;width:100%';
        holder.append(panel);
        document.body.replaceChildren(holder);
        const key = panel.querySelector('input[type=password]');
        key.value = 'lp_test';
        key.dispatchEvent(new Event('input'));
        const press = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text).click();
        press('Show guests and orders');
        await new Promise((resolve) => setTimeout(resolve, 300));
        return panel.textContent.includes('Calendar address') ? 'booking' : 'none';
      });
      expect(where).toBe('booking');
      await page.evaluate(async () => {
        const select = document.querySelector('#events-test select');
        select.value = 'tickets/s_tix';
        select.dispatchEvent(new Event('change'));
        [...document.querySelectorAll('#events-test button')].find((b) => b.textContent === 'Show guests and orders').click();
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      await expect(page.locator('#events-test')).toContainText('Code at the door');
      // Either the camera button, or the plain words about typing the code (Safari has no QR reader in the browser).
      await expect(page.locator('#events-test')).toContainText(/Scan with the camera|cannot read QR codes with the camera/);
      await fits(page, '#events-test');
    });

    // The fonts on a phone, or on a computer without the usual ones, can be much wider than the ones on this page's test machine.
    // Wide letters everywhere show what a bad day looks like.
    test('everything still fits with very wide letters', async ({ page }) => {
      await playEdge(page);
      // The page's own rules forbid inline styles, so the wide letters are added as a sheet made by script.
      const wide = () => page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('* { font-family: "Courier New", monospace !important; letter-spacing: 0.04em !important; }');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
      await page.goto('/events/');
      await wide();
      await expect(page.locator('.book__days button').first()).toBeVisible();
      await expect(page.locator('.tix select[name=type]')).toBeVisible();
      await expect(page.locator('.gift__status').first()).toBeVisible();
      await fits(page);
      await page.locator('.book__days button').first().click();
      await page.locator('.book__times button').first().click();
      await fits(page);
      await page.goto(`/events/#rsvp=${TOKEN}`);
      await page.reload();
      await wide();
      await expect(page.locator('.rsvp input[name=name]')).toHaveValue(LONG);
      await fits(page);
      await page.goto(`/events/#manage=${TOKEN}`);
      await page.reload();
      await wide();
      await expect(page.locator('.book__chosen')).toBeVisible();
      await fits(page);
      await page.goto(`/events/#ticket=${TOKEN}`);
      await page.reload();
      await wide();
      await expect(page.locator('.tix__qr svg')).toBeVisible();
      await fits(page);
    });
  });
}
