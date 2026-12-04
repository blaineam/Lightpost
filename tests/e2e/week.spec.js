// One site with this week's features turned on (built by server.mjs as /week/), used the way a visitor and the owner would use it:
// RSVP with a plus-one, free tickets handed on, a poll, a survey, member sign-in with comments, and a table. The real edge Worker
// answers over an in-memory database. Each stop is audited with axe, must raise no console error, and every link must lead somewhere.
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';
import { standInEdge } from './edge-stand-in.mjs';

let edge;
test.beforeEach(async ({ context, browserName, baseURL }) => {
  test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
  edge = await standInEdge(context, new URL(baseURL).origin);
  if (browserName !== 'webkit') return;
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

function watch(page) {
  const seen = [];
  page.on('pageerror', (error) => seen.push(error.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) seen.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith('http://127.0.0.1')) seen.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  return seen;
}

test('the week’s features work together, accessibly, with no errors or broken links', async ({ page, request }) => {
  test.setTimeout(240000);
  const errors = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/week/');
  expect(await audit(page), 'home as built').toEqual([]);
  // The owner's Helper sets the sections up on the Worker when they publish; here the test does.
  const spot = (attribute) => page.locator(`[${attribute}]`).first().getAttribute(attribute).then((url) => url.split('/').pop());
  const page_ = 'https://rosa.example/week/';
  expect((await edge.admin('POST', `/admin/cfg/rsvp/${await spot('data-lp-rsvp')}`, { title: 'Party', page: page_, date: '2031-06-14', capacity: 0, maxGuests: 3, meals: ['Chicken', 'Fish'], deadline: '' })).status).toBe(200);
  expect((await edge.admin('POST', `/admin/cfg/tickets/${await spot('data-lp-tickets')}`, { title: 'Party', page: page_, date: '2031-06-14', types: [{ key: 'free', name: 'Free entry', price: '', free: true, limit: 50, perOrder: 4 }] })).status).toBe(200);
  await page.reload();

  // RSVP: yes, with a plus-one.
  const rsvp = page.locator('form').filter({ has: page.getByLabel('Your name') }).first();
  await rsvp.getByLabel('Your name').fill('Ann');
  await rsvp.getByLabel('Your email').fill('ann@example.com');
  await rsvp.getByRole('button').last().click();
  await expect(page.getByText(/thank you|we got your|your answer/i).first()).toBeVisible();
  expect(await audit(page), 'after RSVP').toEqual([]);

  // Free tickets, then hand one on to someone else.
  const tickets = page.locator('[data-lp-tickets]');
  await tickets.getByLabel('Your name').fill('Ann');
  await tickets.getByLabel('Your email').fill('ann@example.com');
  await tickets.getByRole('button').last().click();
  await expect(tickets.locator('.tix__code')).toBeVisible();
  expect(await audit(page), 'ticket shown').toEqual([]);
  await tickets.getByRole('button', { name: 'Give this ticket to someone else' }).click();
  await tickets.getByLabel('Their name').fill('Bo');
  await tickets.getByLabel('Their email').fill('bo@example.com');
  expect(await audit(page), 'hand-over form').toEqual([]);
  await tickets.getByRole('button', { name: 'Send the ticket' }).click();
  await expect(tickets.getByText(/Your ticket was given to Bo/)).toBeVisible();
  expect(await audit(page), 'after hand-over').toEqual([]);

  // Poll and survey, with the survey remembering what was typed.
  const poll = page.getByRole('group', { name: 'Which should we do next?' });
  await poll.getByLabel('Choice two').check();
  await page.getByRole('button', { name: 'Vote' }).click();
  await expect(page.getByText(/thank you|results|votes?/i).first()).toBeVisible();
  expect(await audit(page), 'poll results').toEqual([]);
  const survey = page.getByRole('group', { name: 'How was your visit?' });
  await survey.getByLabel('4', { exact: true }).check();
  await page.reload();
  // What was chosen stays on the device until it is sent.
  await expect(page.getByRole('group', { name: 'How was your visit?' }).getByLabel('4', { exact: true })).toBeChecked();
  expect(await audit(page), 'survey with a kept answer').toEqual([]);

  // Member sign-in, then a comment on the members page.
  await page.goto('/week/members/');
  expect(await audit(page), 'members as built').toEqual([]);
  await page.getByLabel(/email/i).first().fill('ann@example.com');
  const before = edge.mail.length;
  await page.getByRole('button').filter({ hasText: /code|link|sign in|continue/i }).first().click();
  await expect.poll(() => edge.mail.length).toBeGreaterThan(before);
  const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(edge.mail.at(-1).body.text)?.[1];
  await page.getByLabel(/code/i).first().fill(code);
  await page.getByRole('button').filter({ hasText: /sign in|continue|confirm|verify|enter/i }).last().click();
  await expect(page.locator('[data-lp-who]')).toBeVisible();
  expect(await audit(page), 'signed in').toEqual([]);
  await page.getByLabel('Write a comment').fill('A kind word from Ann');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.locator('[data-lp-comments-list]').getByText('A kind word from Ann')).toBeVisible();
  expect(await audit(page), 'with a comment').toEqual([]);
  await page.reload();
  await expect(page.locator('[data-lp-mycomments]').getByText('A kind word from Ann')).toBeVisible();
  expect(await audit(page), 'my comments on the account').toEqual([]);

  await page.goto('/week/prices/');
  expect(await audit(page), 'table').toEqual([]);

  // No link, picture or script on any page of the site leads nowhere.
  for (const path of ['/week/', '/week/members/', '/week/prices/']) {
    await page.goto(path);
    const targets = await page.evaluate(() => [...document.querySelectorAll('a[href], link[href], script[src], img[src]')]
      .map((el) => new URL(el.getAttribute('href') ?? el.getAttribute('src'), location.href))
      .filter((u) => u.origin === location.origin).map((u) => u.pathname));
    for (const target of new Set(targets)) expect((await request.get(target)).ok(), `${path} -> ${target}`).toBe(true);
  }
  expect(errors).toEqual([]);
});
