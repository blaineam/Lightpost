import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MEDIA_PATH, RESERVED_SLUGS, createPage, createSection, mediaPaths, newId, normalizeSite, uniqueSlug, usedMediaIds } from '../../engine/model.js';
import { SECTIONS, cleanFields, fieldDefault } from '../../engine/schema.js';
import { STARTERS, createStarter } from '../../engine/starters.js';

test('every section type has a usable definition and sample', () => {
  for (const [type, def] of Object.entries(SECTIONS)) {
    assert.ok(def.label && def.description && def.icon, type);
    const section = createSection(type);
    for (const field of def.fields) assert.ok(field.key in section, `${type}.${field.key}`);
    // Cleaning an already-clean section changes nothing.
    assert.deepEqual(cleanFields(def.fields, section), cleanFields(def.fields, cleanFields(def.fields, section)));
  }
  assert.equal(createSection('cta').tone, 'brand');
  assert.equal(createSection('contact').anchor, 'contact');
  assert.throws(() => createSection('nope'), /Unknown section/);
  assert.match(newId(), /^id_[0-9a-f]{10}$/);
});

test('cleanFields coerces junk into the expected shapes', () => {
  const fields = SECTIONS.gallery.fields;
  const out = cleanFields(fields, { heading: 12, layout: 'spiral', columns: 4, lightbox: 'yes', items: [null, { caption: { a: 1 } }] });
  assert.equal(out.heading, '12');
  assert.equal(out.layout, 'masonry');
  assert.equal(out.columns, '4');
  assert.equal(out.lightbox, true);
  assert.deepEqual(out.items, [{ image: '', caption: '', category: '' }, { image: '', caption: '', category: '' }]);
  assert.deepEqual(cleanFields(fields, 'junk').items, []);
  assert.equal(cleanFields(SECTIONS.stats.fields, { items: Array(20).fill({}) }).items.length, 6);
  assert.equal(fieldDefault({ type: 'toggle' }), false);
});

test('normalizeSite survives hostile and empty input', () => {
  for (const input of [undefined, null, 5, 'x', [], {}]) {
    const site = normalizeSite(input);
    assert.equal(site.pages.length, 1);
    assert.equal(site.pages[0].slug, '');
  }
  const site = normalizeSite({
    meta: { language: '"><script>', businessType: 'Nuke', socialImage: '../x' },
    brand: { colors: { primary: 'red;} body{', accent: '#abc' } },
    design: { theme: '__proto__', motion: 'x' },
    commerce: { currency: 'usd' },
    publish: { domain: ' HTTPS://Www.Rosa.com/path ' },
    social: [null, { url: 'x' }],
    pages: [
      { title: 'Home', slug: 'ignored', sections: [{ type: 'constructor' }, { type: 'text', id: '"bad', tone: 'neon', anchor: 'My Anchor', hidden: 'yes' }, null] },
      { title: 'Studio' }, { title: 'About' }, { title: 'About' }, { slug: '../../etc' }, {},
    ],
  });
  assert.equal(site.meta.language, 'en');
  assert.equal(site.meta.businessType, '');
  assert.equal(site.brand.colors.primary, '');
  assert.equal(site.brand.colors.accent, '#aabbcc');
  assert.equal(site.design.theme, 'daylight');
  assert.equal(site.commerce.currency, 'USD');
  assert.equal(site.publish.domain, 'www.rosa.com');
  const [section] = site.pages[0].sections;
  assert.equal(site.pages[0].sections.length, 1);
  assert.match(section.id, /^s_/);
  assert.deepEqual([section.tone, section.anchor, section.hidden], ['plain', 'my-anchor', false]);
  assert.deepEqual(site.pages.map((p) => p.slug), ['', 'studio-page', 'about', 'about-2', 'etc', 'page']);
  assert.throws(() => normalizeSite({ version: 99 }), /newer version/);
});

test('normalizing twice is stable for every starter', () => {
  for (const id of Object.keys(STARTERS)) {
    const site = createStarter(id, `  My ${id}  `);
    assert.equal(site.meta.name, `My ${id}`);
    assert.deepEqual(normalizeSite(JSON.parse(JSON.stringify(site))), site, id);
    // Buttons that point at pages point at real ones.
    for (const url of JSON.stringify(site).match(/page:[\w-]+/g) ?? []) {
      assert.ok(site.pages.some((p) => `page:${p.id}` === url), url);
    }
  }
  assert.equal(createStarter('nope', ' ').meta.name, 'My website');
});

test('reserved and duplicate page addresses are avoided', () => {
  for (const reserved of RESERVED_SLUGS) assert.equal(uniqueSlug(reserved, []), `${reserved}-page`);
  assert.equal(uniqueSlug('Shop', ['shop', 'shop-2']), 'shop-3');
  assert.equal(createPage('Our Story').slug, 'our-story');
});

test('media entries are restricted to safe files under media/', () => {
  for (const bad of ['media/../x.png', '../x.png', 'media/a/b.png', 'media/x.svg', 'media/x.html', 'media/X.PNG', 'media/.hidden.png', '/media/x.png', 'content/media/x.png']) {
    assert.ok(!MEDIA_PATH.test(bad), bad);
  }
  const site = normalizeSite({
    media: {
      good: { kind: 'image', inks: ['#000', 'junk'], width: -4, files: [{ path: 'media/b.webp', width: 900 }, { path: 'media/a.webp', width: 400 }, { path: 'media/evil.html' }, null] },
      'bad id!': { files: [{ path: 'media/a.webp' }] },
      empty: { files: [] },
      weird: { kind: 'virus', files: [{ path: 'media/c.pdf' }] },
    },
  });
  assert.deepEqual(Object.keys(site.media), ['good', 'weird']);
  assert.deepEqual(site.media.good.files.map((f) => f.width), [400, 900]);
  assert.deepEqual(site.media.good.inks, ['#000000']);
  assert.equal(site.media.good.width, 0);
  assert.equal(site.media.weird.kind, 'file');
});

test('usage tracking finds media wherever it is referenced', () => {
  const site = normalizeSite({
    meta: { socialImage: 'a' },
    brand: { logo: 'b' },
    pages: [{ sections: [{ type: 'gallery', items: [{ image: 'c' }] }] }],
    media: Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, { files: [{ path: `media/${id}.webp` }] }])),
  });
  assert.deepEqual([...usedMediaIds(site)].sort(), ['a', 'b', 'c']);
  assert.equal(mediaPaths(site).length, 4);
  assert.deepEqual(mediaPaths(site, ['a', 'missing']), ['media/a.webp']);
});
