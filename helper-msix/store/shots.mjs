#!/usr/bin/env node
// Makes the Microsoft Store screenshots of the Helper: the Helper's own page in each language,
// with made-up data (a bakery that does not exist), 1920x1080.
//   node helper-app/prepare.mjs && node helper-msix/store/shots.mjs [outDir]
// Needs the Playwright browser of this repository (npx playwright install chromium).
// Nothing real is shown: the app's own page is loaded in a browser, and the outside services and
// the app's native commands are replaced by stand-ins.
import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSection, normalizeSite } from '../../engine/model.js';
import { MIGRATIONS } from '../../edge/migrations.js';
import { fakeGitHub, nodeFiles } from '../../tests/helpers.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(process.argv[2] ?? join(here, 'shots'));
// Store listing language → the browser language the Helper speaks.
const LANGUAGES = { 'en-us': ['en-US', 'en'], 'de-de': ['de-DE', 'de'], 'es-es': ['es-ES', 'es'], 'fr-fr': ['fr-FR', 'fr'], 'it-it': ['it-IT', 'it'], 'ja-jp': ['ja-JP', 'ja'], 'ko-kr': ['ko-KR', 'ko'], 'pt-br': ['pt-BR', 'pt-BR'], 'zh-hans': ['zh-CN', 'zh-Hans'] };
const WEB = resolve(here, '../../helper-app/web');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };

const json = (data) => new Response(JSON.stringify(data), { status: 200 });
const github = fakeGitHub({ site: {}, repo: 'rosa/rosas-bakery' });
const EDGE = 'https://rosas-bakery.lightpost-demo.workers.dev';
const standIn = async (url, init) => {
  const u = new URL(url);
  if (u.origin === EDGE) {
    // A made-up server of the made-up bakery: ready, with member mail through Resend.
    if (u.pathname === '/') return json({ name: 'lightpost-edge', version: '1.4.0' });
    if (u.pathname === '/admin/check') return json({ ok: true, version: '1.4.0', database: true, migrations: MIGRATIONS.map((m) => m.name), sites: 'https://rosasbakery.com', editors: 1, webhook: false, newsletter: '', keepDays: 90, mail: 'resend', mailDomain: 'rosasbakery.com', stripe: true, gumroad: false });
    return json({});
  }
  if (u.origin === 'https://api.github.com') return github.fetch(url, init);
  if (u.origin === 'https://cloudflare-dns.com' && u.searchParams.get('type') === 'TXT') {
    // The bakery's mail records: SPF and the signing record are in place, DMARC is not yet.
    const name = u.searchParams.get('name');
    const answers = { 'rosasbakery.com': ['"v=spf1 include:amazonses.com ~all"'], 'resend._domainkey.rosasbakery.com': ['"p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDemo"'] }[name] ?? [];
    return json({ Status: 0, Answer: answers.map((data) => ({ type: 16, data })) });
  }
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

// LIGHTPOST_CHROME: use an installed Chrome instead of Playwright's own download.
const browser = await chromium.launch(process.env.LIGHTPOST_CHROME ? { executablePath: process.env.LIGHTPOST_CHROME } : {});
// What the app's window has natively, as stand-ins: the network goes to the stand-in services above
// and the folder is read from disk.
const nativeStandIns = `
  window.__TAURI__ = {
    core: { invoke: async (command, args) => {
      if (command === 'folder_path') return args.input;
      // The owner's own server: the window's question is answered yes, and the request goes to the stand-in.
      if (command === 'edge_allow') return undefined;
      if (command === 'edge_request') { const r = await window.__net(args.origin + args.path, { method: args.method, body: args.body, headers: args.authorization ? { authorization: args.authorization } : {} }); return { status: r.status, body: r.body, content_type: 'application/json' }; }
      if (command === 'read_text') return window.__native('text', args.dir, args.rel);
      if (command === 'read_bytes') return Uint8Array.from(atob(await window.__native('bytes', args.dir, args.rel)), (c) => c.charCodeAt(0)).buffer;
      return undefined;
    } },
    http: { fetch: async (url, init = {}) => { const r = await window.__net(String(url), { method: init.method, body: init.body, headers: init.headers ?? {} }); return new Response(r.status === 204 ? null : r.body, { status: r.status }); } },
    dialog: { open: async () => null },
  };`;
try {
  for (const listing of Object.keys(LANGUAGES)) {
    await mkdir(join(out, listing), { recursive: true });
    // 1200x675 at 1.6 times the density: 1920x1080.
    const [locale, code] = LANGUAGES[listing];
    const context = await browser.newContext({ locale, viewport: { width: 1200, height: 675 }, deviceScaleFactor: 1.6, colorScheme: 'light' });
    const page = await context.newPage();
    await page.route('https://app.test/**', async (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      try {
        await route.fulfill({ body: await readFile(join(WEB, path)), contentType: TYPES[extname(path)] ?? 'application/octet-stream' });
      } catch {
        await route.fulfill({ status: 404, body: 'Not found' });
      }
    });
    await page.exposeFunction('__net', async (url, init) => {
      const response = await standIn(url, init);
      return { status: response.status, body: await response.text() };
    });
    await page.exposeFunction('__native', async (kind, dir, rel) => {
      const data = await (kind === 'text' ? nodeFiles.text(dir, rel) : nodeFiles.bytes(dir, rel));
      return kind === 'text' ? data : Buffer.from(data).toString('base64');
    });
    await page.addInitScript(nativeStandIns);
    const shot = async (name, scroll) => {
      await page.evaluate((y) => window.scrollTo(0, y), scroll);
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(out, listing, `${name}.jpg`), type: 'jpeg', quality: 88 });
    };
    // Where the section that holds a field begins: the last heading above it.
    const headingAbove = (selector) => page.evaluate((sel) => {
      const field = document.querySelector(sel);
      const heads = [...document.querySelectorAll('h2')].filter((h) => h.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING);
      return heads.at(-1).offsetTop - 20;
    }, selector);
    await page.goto(`https://app.test/helper.${code}.html`);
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
    await page.locator('#log .box').waitFor({ timeout: 15_000 }).catch(async (error) => {
      console.error(`The DNS guide did not appear. The page says: ${await page.locator('#log').innerText()}`);
      throw error;
    });
    await shot('3-dns', await page.evaluate(() => document.querySelector('#log').offsetTop - 10));

    await page.fill('#folder', folder);
    await page.click('#folderBuild');
    await page.locator('#folderLog a').waitFor({ timeout: 15_000 }).catch(async (error) => {
      console.error(`The folder preview did not appear. The page says: ${await page.locator('#folderLog').innerText()}`);
      throw error;
    });
    await page.evaluate((value) => { document.querySelector('#folder').value = value; }, '~/rosas-bakery');
    await shot('4-folder', await headingAbove('#folder'));

    // Check my server: a made-up server that is ready, with the mail records looked up.
    await page.fill('#inboxUrl', EDGE);
    await page.fill('#inboxKey', 'demo_admin_key_not_real');
    await page.click('#inboxTest');
    await page.locator('#inboxOut .good').nth(2).waitFor({ timeout: 15_000 }).catch(async (error) => {
      console.error(`The server check did not appear. The page says: ${await page.locator('#inboxOut').innerText()}`);
      throw error;
    });
    await shot('5-server', (await headingAbove('#inboxUrl')) + 300);
    await context.close();
  }
} finally {
  await browser.close();
  await rm(folder, { recursive: true, force: true });
}
console.log(`Screenshots are in ${out}`);
// The stand-in's long waits would keep the program open.
process.exit(0);
