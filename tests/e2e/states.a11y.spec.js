// What a visitor sees after they act: an opened menu, a wrong answer, results, an error message,
// a confirmation. Each is audited with axe and driven from the keyboard, because a page that is
// fine when it loads can still lose the visitor's place or hide a message from a screen reader.
import { expect, test } from '@playwright/test';

import { audit } from './a11y.mjs';
import { standInEdge } from './edge-stand-in.mjs';

let edge;
test.beforeEach(async ({ context, browserName, baseURL }) => {
  test.skip(browserName === 'firefox', 'Firefox does not launch on this machine');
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
    expect(errors).toEqual([]);
  });
  /** The owner has set a section up on their Worker (in real life the Helper does this when they publish). */
  const configure = async (page, config) => {
    const id = await page.locator('main > section').first().getAttribute('id');
    const kind = id && (await page.locator('main > section').first().getAttribute('class')).includes('booking') ? 'booking' : 'rsvp';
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
});
