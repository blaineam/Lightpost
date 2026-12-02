#!/usr/bin/env node
// Makes the Microsoft Store screenshots of the Helper: the Helper's own page in each language,
// with made-up data (a bakery that does not exist), 1920x1080.
//   node helper-msix/store/shots.mjs [outDir]
// Needs the Playwright browser of this repository (npx playwright install chromium).
// Nothing real is shown: the outside services are replaced by stand-ins.
import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSection, normalizeSite } from '../../engine/model.js';
import { createHelper } from '../../scripts/helper.mjs';
import { fakeGitHub } from '../../tests/helpers.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(process.argv[2] ?? join(here, 'shots'));
// Store listing language → the browser language the Helper speaks.
const LANGUAGES = { 'en-us': 'en-US', 'de-de': 'de-DE', 'es-es': 'es-ES', 'fr-fr': 'fr-FR', 'it-it': 'it-IT', 'ja-jp': 'ja-JP', 'ko-kr': 'ko-KR', 'pt-br': 'pt-BR', 'zh-hans': 'zh-CN' };

const json = (data) => new Response(JSON.stringify(data), { status: 200 });
const github = fakeGitHub({ site: {}, repo: 'rosa/rosas-bakery' });
const standIn = async (url, init) => {
  const u = new URL(url);
  if (u.origin === 'https://api.github.com') return github.fetch(url, init);
  if (u.origin === 'https://cloudflare-dns.com') {
    // The domain is at GoDaddy and has no website records yet.
    return json(u.searchParams.get('type') === 'NS' ? { Answer: [{ data: 'ns17.domaincontrol.com.' }] } : { Status: 0 });
  }
  if (u.pathname.endsWith('/accounts')) return json({ success: true, result: [{ id: 'a1' }] });
  if (u.pathname.endsWith('/domain-check')) {
    const price = { 'rosasbakery.com': '10.44', 'rosasbakery.org': '9.93', 'rosasbakery.dev': '12.20' };
    const domains = JSON.parse(init.body).domains.map((name) => (price[name] ? { name, registrable: true, pricing: { registration_cost: price[name], currency: 'USD' } } : { name, registrable: false }));
    return json({ success: true, result: { domains } });
  }
  return json({ success: true, result: [] });
};

const folder = await mkdtemp(join(tmpdir(), 'lightpost-shots-'));
await mkdir(join(folder, 'content'), { recursive: true });
const home = createSection('hero', { heading: 'Fresh bread, every morning', text: 'Baked from scratch on Elm Street since 2009.', buttons: [{ label: 'Visit us', href: '#hours' }] });
await writeFile(join(folder, 'content/site.json'), JSON.stringify(normalizeSite({
  meta: { name: 'Rosa’s Bakery', description: 'A neighbourhood bakery on Elm Street.' },
  pages: [{ title: 'Home', sections: [home, { ...createSection('text', { heading: 'Hours', body: 'Open every day from 7 until 3.' }), anchor: 'hours' }] }],
})));

// The record check waits a long while, so the guide stays on screen.
const helper = createHelper({ fetch: standIn, wait: () => new Promise((resolve) => setTimeout(resolve, 600_000)) });
const base = await helper.listen();
const browser = await chromium.launch();
try {
  for (const [listing, locale] of Object.entries(LANGUAGES)) {
    await mkdir(join(out, listing), { recursive: true });
    // 1200x675 at 1.6 times the density: 1920x1080.
    const context = await browser.newContext({ locale, viewport: { width: 1200, height: 675 }, deviceScaleFactor: 1.6, colorScheme: 'light' });
    const page = await context.newPage();
    const shot = async (name, scroll) => {
      await page.evaluate((y) => window.scrollTo(0, y), scroll);
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(out, listing, `${name}.jpg`), type: 'jpeg', quality: 88 });
    };
    await page.goto(base);
    await page.fill('#repo', 'rosa/rosas-bakery');
    await page.fill('#gh', 'github_pat_demo_not_real');
    await page.fill('#cf1', 'cloudflare_demo_not_real');
    await page.fill('#want', 'rosasbakery');
    await page.click('#search');
    await page.locator('#results input[type=radio]:not([disabled])').first().waitFor();
    await shot('1-find', await page.evaluate(() => document.querySelector('h2').offsetTop - 20));
    await page.locator('#results input[type=radio]:not([disabled])').first().check();
    for (const [id, value] of Object.entries({ firstName: 'Rosa', lastName: 'Diaz', email: 'rosa@example.com', phone: '+1.5555550123', street: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701', country: 'US' })) await page.fill(`#${id}`, value);
    await shot('2-owner', await page.evaluate(() => document.querySelector('#contact').offsetTop - 30));

    // A domain from another company: the Helper explains each step and checks.
    await page.check('input[name=mode][value=have]');
    await page.fill('#domain', 'rosasbakery.com');
    await page.click('#go');
    await page.locator('#log .box').waitFor();
    await shot('3-dns', await page.evaluate(() => document.querySelector('#log').offsetTop - 10));

    await page.fill('#folder', folder);
    await page.click('#folderBuild');
    await page.locator('#folderLog a').waitFor();
    await page.evaluate((value) => { document.querySelector('#folder').value = value; }, '~/rosas-bakery');
    await shot('4-folder', await page.evaluate(() => document.querySelector('#folder').closest('body').scrollHeight));
    await context.close();
  }
} finally {
  await browser.close();
  await helper.close();
  await rm(folder, { recursive: true, force: true });
}
console.log(`Screenshots are in ${out}`);
// The stand-in's long waits would keep the program open.
process.exit(0);
