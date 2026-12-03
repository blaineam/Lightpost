// What a visitor sees after they act: an opened menu, a wrong answer, results, an error message,
// a confirmation. Each is audited with axe and driven from the keyboard, because a page that is
// fine when it loads can still lose the visitor's place or hide a message from a screen reader.
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';
import { standInEdge } from './edge-stand-in.mjs';

let edge;
test.beforeEach(async ({ context, browserName, baseURL }) => {
  test.skip(browserName === 'firefox', 'Firefox does not launch on this machine, so these audits are written for Chrome and Safari only');
  edge = await standInEdge(context, new URL(baseURL).origin);
  if (browserName !== 'webkit') return;
  // Playwright's WebKit sometimes never sends one of many requests; fetching for it avoids that.
  await context.route(/^http:\/\/127\.0\.0\.1:/, async (route) => route.fulfill({ response: await route.fetch() }));
});

const quiet = (page) => page.emulateMedia({ reducedMotion: 'reduce' });
/** Focus must never be dropped onto the page itself: that is where a keyboard user loses their place. */
const focusKept = (page) => page.evaluate(() => document.activeElement && document.activeElement !== document.body);
const problems = (page) => {
  const seen = [];
  page.on('pageerror', (error) => seen.push(error.message));
  return seen;
};

test('an opened menu on a phone', async ({ page, browserName }) => {
  const errors = problems(page);
  await quiet(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/starter-business/');
  const menu = page.locator('.menu-toggle');
  const summary = menu.locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveJSProperty('open', true);
  await expect(menu.locator('nav a').first()).toBeVisible();
  expect(await audit(page), 'menu open').toEqual([]);
  // The first link is the next stop for the keyboard, and Escape puts the visitor back on the button.
  // (Safari's own setting decides whether Tab stops on links at all, so only the other engines are asked.)
  if (browserName !== 'webkit') {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.closest('.menu-toggle nav') !== null)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveJSProperty('open', false);
  await expect(summary).toBeFocused();
  expect(errors).toEqual([]);
});

test('a quiz: an answer chosen by keyboard, and the result', async ({ page }) => {
  const errors = problems(page);
  await quiet(page);
  await page.goto('/feature-quiz-light/');
  const check = page.getByRole('button', { name: 'Check my answers' });
  expect(await audit(page), 'before answering').toEqual([]);
  await page.getByRole('radio').last().focus();
  await page.keyboard.press('Space');
  await check.focus();
  await page.keyboard.press('Enter');
  const result = page.locator('.play__result');
  await expect(result).toBeVisible();
  // The result takes focus, so a screen reader reads the score and the keyboard continues from it.
  await expect(result).toBeFocused();
  expect(await audit(page), 'result').toEqual([]);
  await page.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(result).toBeHidden();
  expect(await focusKept(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('the recipe: cook mode, and a shopping list with items', async ({ page }) => {
  const errors = problems(page);
  await quiet(page);
  await page.goto('/feature-recipe-light/');
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await expect(page.locator('.shoplist li').first()).toBeVisible();
  expect(await audit(page), 'shopping list with items').toEqual([]);

  const cook = page.getByRole('button', { name: 'Cook mode' });
  await cook.focus();
  await page.keyboard.press('Enter');
  await expect(cook).toHaveAttribute('aria-pressed', 'true');
  expect(await audit(page), 'cook mode').toEqual([]);
  expect(await focusKept(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(cook).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('a table searched for something that is not there', async ({ page }) => {
  const errors = problems(page);
  await quiet(page);
  await page.goto('/state-table/');
  const search = page.getByRole('searchbox').or(page.getByRole('textbox')).first();
  await search.fill('zzzz nothing matches this');
  // The table says so, in words a screen reader announces, instead of simply going empty.
  await expect(page.locator('.table-filter__none')).toBeVisible();
  await expect(page.locator('[data-filter] [role=status]')).toHaveText('0 rows shown');
  await expect(page.locator('tbody tr:visible')).toHaveCount(0);
  expect(await audit(page), 'no matches').toEqual([]);
  expect(errors).toEqual([]);
});

test('a timed quiz: the clock running, then time is up', async ({ page }) => {
  const errors = problems(page);
  await quiet(page);
  // A clock the test moves, so thirty seconds take no time.
  await page.clock.install();
  await page.goto('/state-quiz-timed/');
  const clock = page.locator('[data-clock]');
  expect(await audit(page), 'before the clock starts').toEqual([]);
  // The clock starts with the first answer.
  await page.getByRole('radio').first().focus();
  await page.keyboard.press('Space');
  await expect(clock).toContainText('Time left: 0:30');
  expect(await audit(page), 'the clock running').toEqual([]);
  await page.clock.runFor(21_000);
  // At ten seconds the visitor is told, in words (the clock itself is not read out every second).
  await expect(page.locator('.play__live, [role=status]').filter({ hasText: 'Time left: 0:10' }).first()).toBeAttached();
  await page.clock.runFor(31_000);
  const result = page.locator('.play__result');
  await expect(result).toBeVisible();
  await expect(result).toContainText('Time is up.');
  await expect(result).toBeFocused();
  expect(await audit(page), 'time is up').toEqual([]);
  expect(errors).toEqual([]);
});

test.describe('on an edge Worker', () => {
  test('a poll: voting, then the results', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-poll-light/');
    await page.getByRole('radio').first().focus();
    await page.keyboard.press('Space');
    expect(await audit(page), 'a choice made').toEqual([]);
    await page.getByRole('button', { name: 'Vote' }).focus();
    await page.keyboard.press('Enter');
    const results = page.locator('.play__results');
    await expect(results).toBeVisible();
    await expect(results).toBeFocused();
    expect(await audit(page), 'results').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a survey: a required question left empty', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-survey-light/');
    await page.getByRole('button', { name: 'Next' }).focus();
    await page.keyboard.press('Enter');
    const problem = page.locator('.play__problem').first();
    await expect(problem).toBeVisible();
    expect(await problem.getAttribute('role')).toBe('alert');
    expect(await focusKept(page)).toBe(true);
    expect(await audit(page), 'after submitting empty').toEqual([]);
    await page.getByRole('radio').first().focus();
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Next' }).focus();
    await page.keyboard.press('Enter');
    expect(await audit(page), 'next question').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('sign in with an emailed code: the code step', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-account-light/');
    const email = page.getByLabel(/email/i).first();
    await email.fill('ann@example.com');
    await page.getByRole('button').filter({ hasText: /code|link|sign in|continue/i }).first().click();
    await expect(page.getByLabel(/code/i).first()).toBeVisible();
    expect(await audit(page), 'code step').toEqual([]);
    expect(await focusKept(page)).toBe(true);
    // The code arrives by email; typing it signs the member in and shows their account.
    await expect.poll(() => edge.mail.length).toBeGreaterThan(0);
    const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(edge.mail.at(-1).body.text)?.[1];
    expect(code, 'the emailed code').toBeTruthy();
    await page.getByLabel(/code/i).first().fill(code);
    await page.getByRole('button').filter({ hasText: /sign in|continue|confirm|verify|enter/i }).last().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.account__block, [data-account-signed-in]').first()).toBeVisible();
    // The sign-in form is gone, so focus is on the first line of the account.
    await expect(page.locator('[data-lp-who]')).toBeFocused();
    expect(await audit(page), 'signed in').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('subscriber posts: a free start with a paywall, and a post only for members', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/state-paywall/');
    expect(await audit(page), 'the list of posts').toEqual([]);
    await page.getByRole('link', { name: 'A post with a free start' }).first().click();
    // The teaser is public, and the way to read on is the next stop for the keyboard.
    await expect(page.getByText('The free start.')).toBeVisible();
    await expect(page.getByText('The rest is for subscribers.')).toHaveCount(0);
    await expect(page.locator('.paywall__note')).toBeVisible();
    expect(await audit(page), 'the paywall').toEqual([]);
    const subscribe = page.locator('.gate__actions').getByRole('link', { name: 'Subscribe' });
    await subscribe.focus();
    await expect(subscribe).toBeFocused();
    await page.goBack();
    await page.getByRole('link', { name: 'A whole post for members' }).first().click();
    await expect(page.getByText('Only for members.')).toHaveCount(0);
    await expect(page.locator('.member-gate')).toBeVisible();
    expect(await audit(page), 'a post only for members').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a member with the right plan reads the whole post; one without it is told', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/state-paywall/');
    // The owner's Worker holds the words after the break and knows who has which plan.
    const rest = await page.evaluate(() => document.querySelector('a[href*="free-start"]').getAttribute('href'));
    expect(rest).toBeTruthy();
    const postId = 'o-a-post-with-a-free-start';
    expect((await edge.admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'paid', label: 'Paid' }], siteName: 'Rosa' })).status).toBe(200);
    expect((await edge.admin('PUT', `/admin/members/content/${postId}`, { kind: 'post', title: 'A post with a free start', rule: { mode: 'tier', name: 'paid' }, html: '<p>The rest is for subscribers.</p>', meta: { url: '/state-paywall/post/a-post-with-a-free-start/', date: '2026-11-20' } })).status).toBe(200);
    expect((await edge.admin('POST', '/admin/members', { email: 'ann@example.com', name: 'Ann', tier: 'paid' })).status).toBe(201);
    expect((await edge.admin('POST', '/admin/members', { email: 'bo@example.com', name: 'Bo', tier: 'free' })).status).toBe(201);

    const signIn = async (address) => {
      await page.goto('/state-paywall/');
      await page.getByLabel(/email/i).first().fill(address);
      const before = edge.mail.length;
      await page.getByRole('button').filter({ hasText: /code|link|sign in|continue/i }).first().click();
      await expect.poll(() => edge.mail.length).toBeGreaterThan(before);
      const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(edge.mail.at(-1).body.text)?.[1];
      await page.getByLabel(/code/i).first().fill(code);
      await page.getByRole('button').filter({ hasText: /sign in|continue|confirm|verify|enter/i }).last().click();
      await expect(page.locator('[data-lp-who]')).toBeFocused();
      // The account page is still reading orders and subscriptions; leaving now would cancel those reads and the browser would log it.
      await page.waitForLoadState('networkidle');
    };

    await signIn('ann@example.com');
    await page.goto(new URL(rest, page.url()).href);
    await expect(page.getByText('The rest is for subscribers.')).toBeVisible();
    expect(await audit(page), 'the whole post, for a subscriber').toEqual([]);

    // Someone signed in without that plan sees why, not a blank.
    await page.evaluate(() => window.localStorage.clear());
    await signIn('bo@example.com');
    await page.goto(new URL(rest, page.url()).href);
    await expect(page.getByText('The rest is for subscribers.')).toHaveCount(0);
    await expect(page.locator('.member-gate, .paywall').first()).toBeVisible();
    expect(await audit(page), 'signed in without the plan').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('the whole account page on a phone: nothing spills sideways, buttons are big enough, and axe is quiet', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.setViewportSize({ width: 375, height: 740 });
    expect((await edge.admin('POST', '/admin/members/settings', { tiers: [{ id: 'free', label: 'Free' }, { id: 'paid', label: 'Paid' }], siteName: 'Rosa' })).status).toBe(200);
    expect((await edge.admin('POST', '/admin/members', { email: 'cy@example.com', name: 'Cy', tier: 'paid' })).status).toBe(201);
    await page.goto('/state-paywall/');
    await page.getByLabel(/email/i).first().fill('cy@example.com');
    const before = edge.mail.length;
    await page.getByRole('button').filter({ hasText: /code|link|sign in|continue/i }).first().click();
    await expect.poll(() => edge.mail.length).toBeGreaterThan(before);
    const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(edge.mail.at(-1).body.text)?.[1];
    await page.getByLabel(/code/i).first().fill(code);
    await page.getByRole('button').filter({ hasText: /sign in|continue|confirm|verify|enter/i }).last().click();
    await expect(page.locator('[data-lp-who]')).toBeFocused();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-lp-redeem]')).toBeVisible();
    expect(await audit(page), 'the signed-in account on a phone').toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling').toBe(true);
    const small = await page.evaluate(() => [...document.querySelectorAll('.account .btn, .account button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 36).map((b) => b.textContent.trim()));
    expect(small, 'buttons too small to tap').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a page locked to members: the prompt, signed out', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-memberlock-light/');
    await expect(page.locator('.member-gate')).toBeVisible();
    expect(await audit(page), 'locked').toEqual([]);
    expect(errors).toEqual([]);
  });
  /** The owner has set a section up on their Worker (in real life the Helper does this when they publish). */
  const configure = async (page, config, kind = page.url().match(/feature-(\w+)-/)?.[1]) => {
    const id = await page.locator('main > section').first().getAttribute('id');
    const done = await edge.admin('POST', `/admin/cfg/${kind}/${id}`, config);
    expect(done.status).toBe(200);
    await page.reload();
  };
  const everyDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((day) => [day, [['09:00', '17:00']]]));

  test('booking: a day, a time, the form, then the confirmation', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-booking-light/');
    await configure(page, { title: 'Consultations', zone: 'UTC', slot: 60, hours: everyDay, closed: [], capacity: 3, lead: 0, ahead: 30 });
    const day = page.locator('.book__days button').first();
    await day.focus();
    await page.keyboard.press('Enter');
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    const time = page.locator('.book__times button').first();
    await expect(time).toBeVisible();
    expect(await audit(page), 'times shown').toEqual([]);
    await time.focus();
    await page.keyboard.press('Enter');
    const form = page.locator('.book__form');
    await expect(form).toBeVisible();
    expect(await audit(page), 'the form').toEqual([]);
    await form.getByLabel('Your name').fill('Ann Lee');
    await form.getByLabel('Your email').fill('ann@example.com');
    await form.getByRole('button', { name: 'Book this time' }).focus();
    await page.keyboard.press('Enter');
    // The confirmation replaces the form, and takes focus so it is read out and the keyboard stays put.
    const done = page.locator('.book > .form__status');
    await expect(done).toContainText('confirmed');
    await expect(done).toBeFocused();
    expect(await audit(page), 'the confirmation').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('RSVP: the form, an empty name, then the confirmation', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-rsvp-light/');
    await configure(page, { title: 'Open day', capacity: 20, maxGuests: 3, meals: [], deadline: '' });
    expect(await audit(page), 'the form').toEqual([]);
    const form = page.locator('form.rsvp');
    const send = form.getByRole('button').last();
    await send.focus();
    await page.keyboard.press('Enter');
    // The browser stops the form and puts the visitor on the field that needs filling.
    await expect(form.getByLabel('Your name')).toBeFocused();
    expect(await audit(page), 'after sending empty').toEqual([]);
    await form.getByLabel('Your name').fill('Ann Lee');
    await form.getByLabel('Your email').fill('ann@example.com');
    await send.focus();
    await page.keyboard.press('Enter');
    await expect(form.locator('.form__status')).toContainText('We have your answer');
    // The button was switched off while sending, which drops focus in a browser; it must come back.
    await expect(send).toBeFocused();
    expect(await audit(page), 'the confirmation').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('tickets: the form, then the ticket with its QR code', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/feature-eventtickets-light/');
    await configure(page, { title: 'Gala', types: [{ key: 'ga', name: 'General', price: '$20', limit: 50, perOrder: 4 }, { key: 'kid', name: 'Child', free: true }] }, 'tickets');
    const form = page.locator('.tix form').first();
    await expect(form.locator('select[name=type]')).toBeVisible();
    expect(await audit(page), 'the form').toEqual([]);
    await form.getByLabel('Your name').fill('Ann Lee');
    await form.getByLabel('Your email').fill('ann@example.com');
    const send = form.locator('button[type=submit]');
    await send.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.tix__code')).toContainText('Your ticket code is');
    await expect(page.locator('.tix__qr svg')).toBeVisible();
    // The picture of the code has words for a screen reader, and focus is on the ticket, not nowhere.
    expect(await page.locator('.tix__qr svg').getAttribute('aria-label') ?? await page.locator('.tix__qr svg title').textContent()).toMatch(/ticket code/i);
    expect(await focusKept(page)).toBe(true);
    expect(await audit(page), 'the ticket').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('gift registry: reserving a gift and chipping in on a group gift', async ({ page }) => {
    const errors = problems(page);
    await quiet(page);
    await page.goto('/state-registry/');
    // The page knows its gifts by name; the owner's Worker is told the same names, one of them a group gift.
    const gifts = await page.evaluate(() => [...document.querySelectorAll('[data-gift]')].map((li) => ({ key: li.dataset.gift, name: li.querySelector('.gift__name').textContent })));
    await configure(page, { title: 'Our list', items: [{ ...gifts[0], price: '$40', wanted: 1 }, { ...gifts[1], group: true, wanted: 1 }] }, 'registry');
    const reserve = page.getByRole('button', { name: /Reserve this gift: Pan/ });
    await expect(reserve).toBeVisible();
    expect(await audit(page), 'the list').toEqual([]);
    await reserve.focus();
    await page.keyboard.press('Enter');
    // The button the visitor pressed is replaced by a form; focus must go into it.
    const form = page.locator('.gift__form').first();
    await expect(form).toBeVisible();
    await expect(form.locator('input').first()).toBeFocused();
    expect(await audit(page), 'the gift form').toEqual([]);
    await form.getByLabel('Your name').fill('Ann Lee');
    await form.getByLabel('Your email').fill('ann@example.com');
    await form.locator('button[type=submit]').focus();
    await page.keyboard.press('Enter');
    // The form is replaced by the gift's new state, and focus lands on it.
    await expect(page.locator('.gift__status').first()).toHaveText('Reserved');
    await expect(page.locator('.gift__status').first()).toBeFocused();
    expect(await audit(page), 'reserved').toEqual([]);

    await page.getByRole('button', { name: /I will chip in: Honeymoon fund/ }).click();
    await expect(page.locator('input[name=amount]')).toBeVisible();
    await expect(page.locator('.gift__form input').first()).toBeFocused();
    expect(await audit(page), 'the group gift form').toEqual([]);
    expect(errors).toEqual([]);
  });
});
