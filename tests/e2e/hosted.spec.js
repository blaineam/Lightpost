// Lightpost Hosted in a real browser: the "Lightpost Hosted" box on the editor's Publish tab, from sign-up with a
// passkey through the fee note, the read-it tick, payment, the trial and the identity check. The real Hosted Worker
// answers over an in-memory database (hosted-stand-in.mjs) and a virtual authenticator plays the passkey.
//
// Runs in Chromium only: virtual authenticators are a Chrome DevTools feature. Run it in the Hank guest or in CI
// (`npx playwright test hosted --project=chromium`); the Soren suite `hosted` does exactly that.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

import { HOSTED, standInHosted } from './hosted-stand-in.mjs';

const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

test.skip(({ browserName }) => browserName !== 'chromium', 'virtual passkeys exist only in Chromium');
test.describe.configure({ mode: 'serial' });

// A passkey cannot belong to an IP address, so the editor is opened at localhost on the test server's port.
const editor = (baseURL) => `http://localhost:${new URL(baseURL).port}/app/studio/`;

async function passkey(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return cdp;
}

const publishTab = (page) => page.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name: 'Publish', exact: true }).click();

/** A new site in a fresh browser profile, then its Publish tab. */
async function openPublish(page, baseURL) {
  await page.goto(editor(baseURL));
  await page.getByText('Browse every starting point, including a blank page').click();
  await page.getByLabel('Name for your new site').fill('Rosa’s Repairs');
  await page.locator('[data-starter="business"]').click();
  await expect(page.frameLocator('.stage iframe').locator('main')).toBeVisible();
  await publishTab(page);
}

/** Coming back later (after paying elsewhere): the site and the passkey session are kept in the browser. */
async function backToPublish(page, baseURL) {
  await page.goto(editor(baseURL));
  await expect(page.frameLocator('.stage iframe').locator('main')).toBeVisible();
  await publishTab(page);
}

async function audit(page) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run({ exclude: [['iframe']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], iframes: false }));
  return result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

function watch(page) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // The editor's own CSP and a network failure both log as errors; the theme miniatures' sandbox message is expected.
    const expected = /Failed to load resource|Blocked script execution in 'about:srcdoc'/;
    if (message.type() === 'error' && !expected.test(message.text())) problems.push(message.text());
  });
  return problems;
}

test('sign up with a passkey, read the fee note, tick it, pay, then verify identity: every step works and nothing is blocked', async ({ page, context, baseURL }) => {
  const problems = watch(page);
  const blocked = [];
  page.on('requestfailed', (request) => { if (request.url().startsWith(HOSTED)) blocked.push(`${request.url()} ${request.failure()?.errorText}`); });
  const service = await standInHosted(context, new URL(editor(baseURL)).origin);
  try {
    await passkey(context, page);
    await openPublish(page, baseURL);
    const box = page.locator('.hosted');
    await expect(box.getByRole('heading', { name: 'Lightpost Hosted (optional)' })).toBeVisible();
    expect(await audit(page), 'signed out').toEqual([]);

    // Create the account: the recovery code is shown once and must be dismissed.
    await box.getByRole('button', { name: 'Request an account' }).click();
    await expect(box.getByRole('heading', { name: 'Your recovery code' })).toBeVisible();
    await expect(box.locator('code')).toHaveText(/^[a-z0-9]{5}(-[a-z0-9]{5}){3}$/i);
    await box.getByRole('button', { name: 'I saved it' }).click();

    // The plan choice: the fee note, the domain note and the optional-support note are all on the page, in words.
    await expect(box.getByRole('heading', { name: 'Choose a plan' })).toBeVisible();
    await expect(box).toContainText('$2.00 verification fee');
    await expect(box).toContainText('does not include a domain');
    await expect(box).toContainText('completely optional');
    const pay = box.getByRole('button', { name: 'Continue to payment' });
    await expect(pay).toBeDisabled();
    const terms = box.getByRole('link', { name: 'Terms of service and acceptable use' });
    await expect(terms).toHaveAttribute('href', `${HOSTED}/terms?lang=en`);
    await expect(terms).toHaveAttribute('target', '_blank');
    expect(await audit(page), 'plan choice').toEqual([]);

    // Nobody is sent to pay until the box is ticked; then payment opens with the disclosure sent along.
    await box.getByRole('checkbox', { name: /agree to the terms of service/ }).check();
    await expect(pay).toBeEnabled();
    await pay.click();
    await expect(page).toHaveURL(/^https:\/\/checkout\.example\/pay\/hosted-yearly$/);
    expect(service.calls.filter((c) => c.path === '/v1/checkout').at(-1).body.disclosure).toMatch(/\$2\.00 verification fee/);
    service.phase('trial');

    // Back in the editor (the passkey session is kept): the trial is waiting for the identity check.
    await backToPublish(page, baseURL);
    await expect(page.locator('.hosted')).toContainText('Your plan starts when you verify your identity');
    await page.locator('.hosted').getByRole('button', { name: 'Verify my identity' }).click();
    await expect(page).toHaveURL(/^https:\/\/verify\.example\/start$/);
    service.phase('verified');

    await backToPublish(page, baseURL);
    await expect(page.locator('.hosted')).toContainText('Your plan is active.');
    await page.locator('.hosted').getByRole('button', { name: 'Manage billing' }).click();
    await expect(page).toHaveURL(/^https:\/\/portal\.example\/manage$/);

    expect(blocked, 'requests to the Hosted service that the browser refused').toEqual([]);
    expect(problems).toEqual([]);
  } finally { service.stop(); }
});

test('a returning owner signs out and signs in again with the same passkey', async ({ page, context, baseURL }) => {
  const problems = watch(page);
  const service = await standInHosted(context, new URL(editor(baseURL)).origin);
  try {
    await passkey(context, page);
    await openPublish(page, baseURL);
    const box = () => page.locator('.hosted');
    await box().getByRole('button', { name: 'Request an account' }).click();
    await box().getByRole('button', { name: 'I saved it' }).click();
    await box().getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(box().getByRole('button', { name: 'Sign in' })).toBeVisible();

    await box().getByRole('button', { name: 'Sign in' }).click();
    await expect(box().getByRole('heading', { name: 'Choose a plan' })).toBeVisible();
    expect(problems).toEqual([]);
  } finally { service.stop(); }
});

test('the editor reaches the Hosted service when it is down: the box says so and the rest of the editor keeps working', async ({ page, context, baseURL }) => {
  const problems = watch(page);
  await context.route(`${HOSTED}/**`, (route) => route.abort('connectionrefused'));
  await openPublish(page, baseURL);
  const box = page.locator('.hosted');
  await expect(box.getByRole('heading', { name: 'Lightpost Hosted (optional)' })).toBeVisible();
  await box.getByRole('button', { name: 'Request an account' }).click();
  await expect(box.getByRole('alert')).toContainText('cannot be reached right now');
  // The free parts of the Publish tab are untouched.
  await expect(page.getByRole('button', { name: 'Download my website (.zip)' })).toBeVisible();
  expect(problems.filter((p) => !/ERR_CONNECTION_REFUSED|Failed to fetch/i.test(p))).toEqual([]);
});
