import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FUNNEL_LOCALES, FUNNEL_PAGES, FUNNEL_TEXT, funnelPage } from '../../engine/funnel.js';
import { supportNote } from '../../engine/support-note.js';
import { funnelRoute, resetFunnelCache, trialFacts } from '../../edge/funnel.js';
import hosted from '../../edge/hosted.js';
import { PRICES } from '../../studio/js/hosted.js';

const FACTS = { monthly: '$5.99', yearly: '$49.99', days: '7', fee: '$2.00', storage: '5 GB', traffic: '100 GB' };
const OPTIONS = { facts: FACTS, editorUrl: 'https://wemiller.com/tools/lightpost/', origin: 'https://lightpost.example' };
const get = (path, headers = {}) => new Request(`https://lightpost.example${path}`, { headers });
const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('all nine languages have every text, with the same placeholders, and none is left in English by accident', () => {
  assert.equal(FUNNEL_LOCALES.length, 9);
  const keys = Object.keys(FUNNEL_TEXT.en);
  for (const lang of FUNNEL_LOCALES) {
    assert.deepEqual(Object.keys(FUNNEL_TEXT[lang]), keys, lang);
    for (const k of keys) {
      assert.ok(String(FUNNEL_TEXT[lang][k]).trim(), `${lang} ${k}`);
      assert.equal(placeholders(FUNNEL_TEXT[lang][k]), placeholders(FUNNEL_TEXT.en[k]), `${lang} ${k}`);
    }
    if (lang !== 'en') assert.ok(keys.filter((k) => FUNNEL_TEXT[lang][k] === FUNNEL_TEXT.en[k]).length < keys.length / 4, `${lang} looks untranslated`);
  }
});

test('every page in every language is a complete, script-free page with the facts filled in and the optional-support note', () => {
  for (const lang of FUNNEL_LOCALES) {
    for (const page of Object.values(FUNNEL_PAGES)) {
      const html = funnelPage(page, lang, OPTIONS);
      assert.match(html, new RegExp(`<html lang="${lang}">`), `${lang} ${page}`);
      assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `${lang} ${page}`);
      assert.ok(!/<script|javascript:|onclick=|<iframe|<form|https?:\/\/(?!wemiller\.com|lightpost\.example)/i.test(html), `${lang} ${page}`);
      for (const [, alt] of html.matchAll(/<img [^>]*alt="([^"]*)"/g)) assert.ok(alt.length > 10, `${lang} ${page} alt text`);
      assert.equal((html.match(/<img /g) ?? []).length, (html.match(/<img [^>]*width="\d+" height="\d+"/g) ?? []).length, `${lang} ${page} image sizes`);
      assert.match(html, /<a class="skip" href="#main">/);
      assert.match(html, /<main id="main">/);
      assert.ok(!/\{(monthly|yearly|days|fee|storage|traffic)\}/.test(html), `${lang} ${page}`);
      assert.ok(html.includes(supportNote(lang).replace(/&/g, '&amp;').replace(/</g, '&lt;')), `${lang} ${page} support note`);
      assert.ok(html.includes('href="https://wemiller.com/tools/lightpost/"'), `${lang} ${page} start link`);
      assert.match(html, /<nav class="main" aria-label="Main">/);
      assert.ok(!/yellow|gold|amber/i.test(html), `${lang} ${page}`);
    }
  }
});

test('the pages say what they should: prices and limits, the trial and its fee, an honest comparison that names others', () => {
  const pricing = funnelPage('pricing', 'en', OPTIONS);
  for (const text of ['$5.99', '$49.99', '5 GB', '100 GB', '7 days', '$2.00', 'not refunded', 'A domain name']) assert.ok(pricing.includes(text), text);
  assert.match(pricing, /Paid features are completely optional/);
  const compare = funnelPage('compare', 'en', OPTIONS);
  for (const text of ['Squarespace', 'Wix', 'WordPress.com', 'GitHub Pages', 'Netlify', 'Cloudflare Pages', 'Where the others are stronger', 'prices change']) assert.ok(compare.includes(text), text);
  assert.equal((compare.match(/<th scope="row">/g) ?? []).length, 8);
  assert.match(funnelPage('faq', 'en', OPTIONS), /<details class="q"><summary>Do I need Lightpost Hosted/);
  assert.equal((funnelPage('faq', 'en', OPTIONS).match(/<details class="q">/g) ?? []).length, 9);
  assert.equal((funnelPage('features', 'en', OPTIONS).match(/class="card"/g) ?? []).length, 8);
  assert.match(funnelPage('home', 'de', OPTIONS), /\$5\.99/);
});

test('language links: kept only when a language was asked for, alternates and a switcher for all nine, contact and terms links', () => {
  const plain = funnelPage('home', 'en', OPTIONS);
  assert.ok(plain.includes('href="/pricing"'));
  const chosen = funnelPage('home', 'ja', { ...OPTIONS, explicitLang: true, contact: 'hi@example.org' });
  assert.ok(chosen.includes('href="/pricing?lang=ja"'));
  assert.ok(chosen.includes('href="/terms?lang=ja"'));
  assert.ok(chosen.includes('mailto:hi@example.org'));
  assert.equal((chosen.match(/rel="alternate" hreflang=/g) ?? []).length, 10);
  assert.equal((chosen.match(/<a href="\/\?lang=[^"]+" lang=/g) ?? []).length, 9);
  assert.ok(!funnelPage('home', 'en', { facts: FACTS, editorUrl: 'x' }).includes('rel="alternate"'));
  assert.ok(funnelPage('home', 'xx', OPTIONS).includes('<html lang="en">'));
  assert.ok(funnelPage('home', 'en', { ...OPTIONS, editorUrl: 'https://e.example/?a="b"' }).includes('&quot;'));
});

test('the route serves the five pages with a strict policy, in the language asked for, and refuses the rest', async () => {
  resetFunnelCache();
  const env = {};
  const home = await funnelRoute(get('/', { 'accept-language': 'fr-CA,fr;q=0.9' }), env, new URL('https://lightpost.example/'));
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('content-language'), 'fr');
  assert.match(home.headers.get('content-security-policy'), /default-src 'none'; style-src 'unsafe-inline'/);
  assert.ok(!/script-src|unsafe-eval/.test(home.headers.get('content-security-policy')));
  assert.equal(home.headers.get('referrer-policy'), 'no-referrer');
  const body = await home.text();
  assert.match(body, /<html lang="fr">/);
  assert.ok(body.includes('$5.99'));
  const frPricing = await (await funnelRoute(get('/pricing?lang=fr'), env, new URL('https://lightpost.example/pricing?lang=fr'))).text();
  assert.ok(frPricing.includes('2,00') && frPricing.includes('Vos 7 premiers jours'));
  const chosen = await funnelRoute(get('/faq/?lang=ko', { 'accept-language': 'de' }), env, new URL('https://lightpost.example/faq/?lang=ko'));
  assert.equal(chosen.headers.get('content-language'), 'ko');
  const head = await funnelRoute(new Request('https://lightpost.example/pricing', { method: 'HEAD' }), { PRICE_MONTHLY: '€6', PRICE_YEARLY: '€50', STORAGE_LIMIT_BYTES: String(10 * 1024 ** 3) }, new URL('https://lightpost.example/pricing'));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await funnelRoute(get('/nope'), env, new URL('https://lightpost.example/nope'))).status, 404);
  const post = await funnelRoute(new Request('https://lightpost.example/', { method: 'POST' }), env, new URL('https://lightpost.example/'));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
  const custom = await (await funnelRoute(get('/pricing'), { PRICE_MONTHLY: '€6', PRICE_YEARLY: '€50', STORAGE_LIMIT_BYTES: String(10 * 1024 ** 3), EDITOR_URL: 'https://e.example/', CONTACT_EMAIL: 'c@example.org' }, new URL('https://lightpost.example/pricing'))).text();
  assert.ok(custom.includes('€6') && custom.includes('€50') && custom.includes('10 GB') && custom.includes('https://e.example/') && custom.includes('c@example.org'));
});

test('the trial facts come from the licensing catalog once, cached, and fall back to the settings and then the documented values', async () => {
  resetFunnelCache();
  let calls = 0;
  const catalog = async () => { calls++; return { cents: 300, currency: 'usd', days: 10 }; };
  const env = { LICENSING_URL: 'https://l.example', LICENSING_KEY: 'k' };
  assert.deepEqual(await trialFacts(env, 'en', 1000, undefined, catalog), { days: '10', fee: '$3.00' });
  assert.deepEqual(await trialFacts(env, 'en', 2000, undefined, catalog), { days: '10', fee: '$3.00' });
  assert.equal(calls, 1);
  assert.equal((await trialFacts(env, 'en', 1000 + 700000, undefined, async () => ({ cents: 100, currency: 'USD', days: 3 }))).days, '3');
  resetFunnelCache();
  assert.deepEqual(await trialFacts({ ...env, TRIAL_DAYS: '5', VERIFY_FEE: '$1.50' }, 'en', 1, undefined, async () => { throw new Error('down'); }), { days: '5', fee: '$1.50' });
  resetFunnelCache();
  assert.deepEqual(await trialFacts(env, 'en', 1, undefined, async () => null), { days: '7', fee: '$2.00' });
  assert.deepEqual(await trialFacts({}, 'en', 1), { days: '7', fee: '$2.00' });
  resetFunnelCache();
  assert.equal((await trialFacts(env, 'en', 1, undefined, async () => ({ cents: 250, currency: 'zz-bad', days: 7 }))).fee, '2.50 ZZ-BAD');
});

test('the configured prices are the editor prices, and the platform host serves the funnel next to the existing routes', async () => {
  const config = readFileSync(new URL('../../edge/wrangler.toml', import.meta.url), 'utf8');
  assert.equal(/^PRICE_MONTHLY = "(.+)"$/m.exec(config)[1], PRICES.monthly);
  assert.equal(/^PRICE_YEARLY = "(.+)"$/m.exec(config)[1], PRICES.yearly);
  const env = { PLATFORM_HOST: 'lightpost.example' };
  const root = await hosted.fetch(get('/'), env, {});
  assert.equal(root.status, 200);
  assert.match(await root.text(), /Lightpost Hosted/);
  assert.equal((await hosted.fetch(get('/terms'), env, {})).status, 200);
  assert.equal((await hosted.fetch(get('/compare/'), env, {})).status, 200);
});

test('a name in our own zone that is not this service goes straight to its normal origin; the service hosts and customers are served', async () => {
  const real = globalThis.fetch;
  const passed = [];
  globalThis.fetch = async (request) => { passed.push(new URL(request.url).hostname); return new Response('main site'); };
  try {
    const env = { OWN_ZONE: 'Example.org', PLATFORM_HOST: 'lightpost.example.org', CNAME_TARGET: 'sites.example.org' };
    for (const host of ['example.org', 'www.example.org', 'blog.example.org']) assert.equal(await (await hosted.fetch(new Request(`https://${host}/`), env, {})).text(), 'main site');
    assert.deepEqual(passed, ['example.org', 'www.example.org', 'blog.example.org']);
    assert.match(await (await hosted.fetch(new Request('https://lightpost.example.org/'), env, {})).text(), /Lightpost Hosted/);
    const before = passed.length;
    await hosted.fetch(new Request('https://sites.example.org/'), env, {}).catch(() => {});
    await hosted.fetch(new Request('https://notexample.org/'), { ...env, CONTROL: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }) } }, {}).catch(() => {});
    assert.equal(passed.length, before, 'sites.* and a lookalike name are not passed through');
  } finally { globalThis.fetch = real; }
});

test('while sign-up is by invitation every page in every language says so plainly, with no waiting list, and "open" brings the plain start button back', async () => {
  for (const lang of FUNNEL_LOCALES) {
    for (const page of Object.values(FUNNEL_PAGES)) {
      const html = funnelPage(page, lang, { ...OPTIONS, gate: 'invite' });
      assert.match(html, new RegExp(`<i><\/i>${FUNNEL_TEXT[lang].invite_badge}<\/p>`), `${lang} ${page}`);
      assert.ok(html.includes(FUNNEL_TEXT[lang].invite_have), `${lang} ${page}`);
      assert.ok(!html.includes(FUNNEL_TEXT[lang].nav_start) || FUNNEL_TEXT[lang].nav_start === FUNNEL_TEXT[lang].invite_have, `${lang} ${page}`);
    }
    assert.match(funnelPage('home', lang, { ...OPTIONS, gate: 'invite' }), new RegExp(`<a class="btn primary" href="[^"]+">${FUNNEL_TEXT[lang].invite_have}<svg`), lang);
    assert.ok(!funnelPage('home', lang, OPTIONS).includes(FUNNEL_TEXT[lang].invite_badge), lang);
  }
  assert.match(FUNNEL_TEXT.en.invite_text, /not keeping a waiting list/);
  const at = async (env) => (await funnelRoute(get('/'), env, new URL('https://lightpost.example/'))).text();
  assert.match(await at({ SIGNUP: 'invite' }), /Invite-only beta/);
  assert.doesNotMatch(await at({ SIGNUP: 'open' }), /Invite-only beta/);
});

test('approval-only pages say so in every language, name the request button, and promise no waiting list or timing', async () => {
  for (const lang of FUNNEL_LOCALES) {
    for (const page of Object.values(FUNNEL_PAGES)) {
      const html = funnelPage(page, lang, { ...OPTIONS, gate: 'approval' });
      assert.match(html, new RegExp(`<i><\/i>${FUNNEL_TEXT[lang].approve_badge}<\/p>`), `${lang} ${page}`);
      assert.ok(html.includes(FUNNEL_TEXT[lang].approve_have), `${lang} ${page}`);
      assert.ok(!html.includes(FUNNEL_TEXT[lang].invite_badge), `${lang} ${page}`);
    }
  }
  assert.match(FUNNEL_TEXT.en.approve_text, /cannot say how long/);
  assert.match(FUNNEL_TEXT.en.approve_text, /not keeping a waiting list/);
  const at = async (env) => (await funnelRoute(get('/'), env, new URL('https://lightpost.example/'))).text();
  assert.match(await at({}), /Approval-only beta/);
  assert.match(await at({ SIGNUP: 'invite' }), /Invite-only beta/);
  assert.doesNotMatch(await at({ SIGNUP: 'open' }), /only beta/);
});

test('the packed pictures and font match the files in engine/funnel-assets, and the assets route serves them for good', async () => {
  const { execFileSync } = await import('node:child_process');
  assert.doesNotThrow(() => execFileSync('node', ['scripts/funnel-assets.mjs', '--check'], { stdio: 'pipe' }));
  resetFunnelCache();
  const env = {};
  const href = funnelPage('home', 'en', OPTIONS).match(/href="(\/assets\/display-latin\.[^"]+\.woff2)"/)[1];
  const { assetRoute } = await import('../../edge/funnel.js');
  const res = assetRoute(get(href), new URL(`https://lightpost.example${href}`));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'font/woff2');
  assert.match(res.headers.get('cache-control'), /immutable/);
  assert.equal((await res.arrayBuffer()).byteLength, Number(res.headers.get('content-length')));
  assert.equal(assetRoute(get(href), new URL(`https://lightpost.example${href}`)).status, 200);
  assert.equal(assetRoute(new Request(`https://lightpost.example${href}`, { method: 'HEAD' }), new URL(`https://lightpost.example${href}`)).status, 200);
  assert.equal(assetRoute(get('/assets/nope.png'), new URL('https://lightpost.example/assets/nope.png')).status, 404);
  assert.equal(assetRoute(new Request('https://lightpost.example/assets/x', { method: 'POST' }), new URL('https://lightpost.example/assets/x')).status, 405);
  void env;
});

test('while sign-up is gated the request button opens the editor at its account request; when open it opens the start screen', () => {
  for (const gate of ['approval', 'invite']) {
    const html = funnelPage('home', 'en', { ...OPTIONS, gate });
    assert.ok(html.includes('class="btn primary" href="https://wemiller.com/tools/lightpost/#hosted"'), gate);
    assert.ok(html.includes('href="https://wemiller.com/tools/lightpost/"'), `${gate} footer link keeps the plain editor`);
  }
  assert.ok(!funnelPage('home', 'en', { ...OPTIONS, gate: '' }).includes('#hosted'));
});

test('the asset packer writes the module, and --check says so and exits 1 when the module is out of date', async () => {
  const { mkdtemp, mkdir, writeFile, readFile, cp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { run, check, pack } = await import('../../scripts/funnel-assets.mjs');
  const root = await mkdtemp(join(tmpdir(), 'funnel-assets-'));
  try {
    await mkdir(join(root, 'engine'), { recursive: true });
    await cp('engine/funnel-assets', join(root, 'engine/funnel-assets'), { recursive: true });
    const said = [];
    const io = { root, log: (m) => said.push(m), error: (m) => said.push(`error: ${m}`), exit: (code) => said.push(`exit ${code}`) };
    // Nothing written yet: out of date.
    await run(['--check'], io);
    assert.match(said.at(-2), /^error: engine\/funnel-assets\.generated\.js is out of date: run node scripts\/funnel-assets\.mjs$/);
    assert.equal(said.at(-1), 'exit 1');
    // Writing fixes it; checking again is silent.
    await run([], io);
    assert.match(said.at(-1), /^Wrote \d+ assets$/);
    assert.equal(await readFile(join(root, 'engine/funnel-assets.generated.js'), 'utf8'), await pack(root));
    const before = said.length;
    await run(['--check'], io);
    assert.equal(said.length, before);
    assert.equal(await check(join(root, 'engine/funnel-assets.generated.js'), 'something else'), 'engine/funnel-assets.generated.js is out of date: run node scripts/funnel-assets.mjs');
    await writeFile(join(root, 'engine/funnel-assets.generated.js'), 'stale');
    assert.notEqual(await check(join(root, 'engine/funnel-assets.generated.js'), await pack(root)), null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('robots.txt and sitemap.xml describe the public pages, and nothing else answers there', async () => {
  const { robotsRoute } = await import('../../edge/funnel.js');
  const url = (p) => new URL(`https://lightpost.example${p}`);
  const robots = robotsRoute(new Request('https://lightpost.example/robots.txt'), url('/robots.txt'));
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type'), /^text\/plain/);
  const text = await robots.text();
  assert.match(text, /Allow: \//);
  assert.match(text, /Disallow: \/platform\//);
  assert.match(text, /Sitemap: https:\/\/lightpost\.example\/sitemap\.xml/);
  const map = robotsRoute(new Request('https://lightpost.example/sitemap.xml'), url('/sitemap.xml'));
  assert.match(map.headers.get('content-type'), /^application\/xml/);
  const xml = await map.text();
  for (const path of ['/', '/features', '/pricing', '/compare', '/faq']) assert.ok(xml.includes(`<loc>https://lightpost.example${path}</loc>`), path);
  assert.equal(robotsRoute(new Request('https://lightpost.example/robots.txt', { method: 'HEAD' }), url('/robots.txt')).status, 200);
  assert.equal(robotsRoute(new Request('https://lightpost.example/robots.txt', { method: 'POST' }), url('/robots.txt')).status, 405);
});
