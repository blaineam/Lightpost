import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { normalizeSite } from '../../engine/model.js';
import { initLanguage, runtimeScript } from '../../engine/runtime.js';

const site = (extra = {}) => ({
  meta: { name: 'Juniper', language: 'en' },
  languages: ['es', 'pt-BR', 'zh-Hant', 'nb'],
  pages: [{ id: 'home', title: 'Home', sections: [] }],
  ...extra,
});

/** The built home page, opened in a pretend browser that asks for these languages. */
async function visit(input, { languages = ['en-US'], referrer = '', url = 'https://example.net/', page = 'index.html', storage = true, navigated } = {}) {
  const { files } = await buildSite(input, { read: async () => null, siteUrl: 'https://example.net/' });
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => {
    if (/navigation/.test(error.message)) navigated?.push('went');
  });
  const dom = new JSDOM(files.get(page), { url, referrer: referrer || undefined, virtualConsole });
  const { window } = dom;
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
  if (!storage) {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('refused'); }, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('refused'); }, configurable: true });
  }
  return window;
}

test('a visitor whose device speaks another language is offered it, in that language', async () => {
  const window = await visit(site(), { languages: ['es-MX', 'en'] });
  initLanguage(window);
  const bar = window.document.querySelector('.lang-notice');
  assert.equal(bar.lang, 'es');
  assert.equal(bar.getAttribute('role'), 'region');
  assert.equal(bar.querySelector('p').textContent, 'Esta página también está disponible en Español');
  assert.equal(bar.querySelector('a').href, 'https://example.net/es/');
  assert.equal(bar.querySelector('a').textContent, 'Español');
  assert.equal(bar.querySelector('button').textContent, 'Quedarme aquí');
  // Staying remembers that, so nobody is asked again.
  bar.querySelector('button').click();
  assert.equal(window.document.querySelector('.lang-notice'), null);
  assert.equal(window.localStorage.getItem('pathlight-lang'), 'en');
  window.sessionStorage.clear();
  initLanguage(window);
  assert.equal(window.document.querySelector('.lang-notice'), null, 'an earlier choice wins over the device');
});

test('taking the offer remembers the choice, and the notice shows once a visit', async () => {
  const window = await visit(site(), { languages: ['es'] });
  initLanguage(window);
  initLanguage(window);
  assert.equal(window.document.querySelectorAll('.lang-notice').length, 1, 'once for the visit');
  window.document.querySelector('.lang-notice a').addEventListener('click', (e) => e.preventDefault());
  window.document.querySelector('.lang-notice a').click();
  assert.equal(window.localStorage.getItem('pathlight-lang'), 'es');
  // Choosing from the header menu is remembered too.
  const menu = (await visit(site(), { languages: ['en'] }));
  initLanguage(menu);
  const link = menu.document.querySelector('.langs a[hreflang="pt-BR"]');
  link.addEventListener('click', (e) => e.preventDefault());
  link.click();
  assert.equal(menu.localStorage.getItem('pathlight-lang'), 'pt-BR');
});

test('a remembered choice is offered even when the device says otherwise', async () => {
  const window = await visit(site(), { languages: ['en-US'] });
  window.localStorage.setItem('pathlight-lang', 'pt-BR');
  initLanguage(window);
  assert.equal(window.document.querySelector('.lang-notice a').getAttribute('hreflang'), 'pt-BR');
});

test('languages match by region, script and old tags, and the first one the site has is chosen', async () => {
  const wants = async (languages, expected) => {
    const window = await visit(site(), { languages });
    initLanguage(window);
    assert.equal(window.document.querySelector('.lang-notice a')?.getAttribute('hreflang') ?? null, expected, languages.join());
  };
  await wants(['pt-PT'], 'pt-BR');
  await wants(['pt'], 'pt-BR');
  await wants(['zh-TW'], 'zh-Hant');
  await wants(['zh-HK', 'en'], 'zh-Hant');
  await wants(['no'], 'nb');
  await wants(['nn-NO'], 'nb');
  await wants(['xx', 'fr', 'ES'], 'es');
  await wants(['en-GB'], null);
  await wants(['zh-CN'], null);
  await wants(['xx'], null);
  await wants([], null);
  // No list at all: the single language of the device.
  const window = await visit(site(), { languages: [] });
  Object.defineProperty(window.navigator, 'language', { value: 'es-AR', configurable: true });
  initLanguage(window);
  assert.equal(window.document.querySelector('.lang-notice a').getAttribute('hreflang'), 'es');
  // Already on the page for that language.
  const here = await visit(site(), { languages: ['es'], page: 'es/index.html', url: 'https://example.net/es/' });
  initLanguage(here);
  assert.equal(here.document.querySelector('.lang-notice'), null);
  // The site's own Chinese script variants stay apart.
  const hans = await visit(site({ languages: ['zh-Hans'] }), { languages: ['zh-SG'] });
  initLanguage(hans);
  assert.equal(hans.document.querySelector('.lang-notice a').getAttribute('hreflang'), 'zh-Hans');
  const bare = await visit(site({ languages: ['zh-Hans'] }), { languages: ['zh'] });
  initLanguage(bare);
  assert.equal(bare.document.querySelector('.lang-notice a').getAttribute('hreflang'), 'zh-Hans');
});

test('switching automatically happens once, for a first visit from elsewhere', async () => {
  const input = site({ languageAuto: 'switch' });
  const first = [];
  const window = await visit(input, { languages: ['es'], navigated: first });
  initLanguage(window);
  assert.equal(window.document.querySelector('.lang-notice'), null, 'no notice: it just goes');
  assert.deepEqual(first, ['went']);
  initLanguage(window);
  assert.deepEqual(first, ['went'], 'only once a visit');
  const inside = [];
  initLanguage(await visit(input, { languages: ['es'], referrer: 'https://example.net/about/', navigated: inside }));
  assert.deepEqual(inside, [], 'a visitor already on the site is left alone');
  const fine = [];
  initLanguage(await visit(input, { languages: ['en-US'], navigated: fine }));
  assert.deepEqual(fine, [], 'nothing to switch to');
  const outside = [];
  initLanguage(await visit(input, { languages: ['es'], referrer: 'https://news.example.org/story', navigated: outside }));
  assert.deepEqual(outside, ['went']);
});

test('it can be switched off, and a private window does not break it', async () => {
  const off = await visit(site({ languageAuto: 'off' }), { languages: ['es'] });
  assert.equal(off.document.querySelector('.langs').hasAttribute('data-auto'), false);
  initLanguage(off);
  assert.equal(off.document.querySelector('.lang-notice'), null);
  // Storage refused: the notice still shows, and choosing still works.
  const refused = await visit(site(), { languages: ['es'], storage: false });
  initLanguage(refused);
  assert.ok(refused.document.querySelector('.lang-notice'));
  refused.document.querySelector('.lang-notice button').click();
  assert.equal(refused.document.querySelector('.lang-notice'), null);
  // A site with one language has nothing to offer.
  const single = await visit(site({ languages: [] }), { languages: ['es'] });
  initLanguage(single);
  assert.equal(single.document.querySelector('.lang-notice'), null);
});

test('the script is only added to sites that have languages, and the setting is kept', async () => {
  assert.ok(!runtimeScript().includes('initLanguage'));
  assert.match(runtimeScript({ languages: true }), /initLanguage\(window\);/);
  const { files } = await buildSite(site(), { read: async () => null });
  const scripts = [...files].filter(([name]) => name.endsWith('.js') && name.startsWith('assets/site.')).map(([, text]) => text);
  assert.ok(scripts.length >= 3, 'languages with the same wording share a script');
  assert.ok(scripts.every((text) => text.includes('initLanguage')));
  const single = await buildSite(site({ languages: [] }), { read: async () => null });
  assert.ok([...single.files].filter(([name]) => name.startsWith('assets/site.') && name.endsWith('.js')).every(([, text]) => !text.includes('initLanguage')));
  assert.equal(normalizeSite(site()).languageAuto, 'ask');
  assert.equal(normalizeSite(site({ languageAuto: 'switch' })).languageAuto, 'switch');
  assert.equal(normalizeSite(site({ languageAuto: 'bogus' })).languageAuto, 'ask');
});
