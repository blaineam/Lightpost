// The photos that make the example websites look real.
import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import { test } from 'node:test';

import { GOALS, createFromDesign, guideSteps } from '../../engine/goals.js';
import { MEDIA_PATH, normalizeSite, usedMediaIds } from '../../engine/model.js';
import { PHOTO_SETS, SAMPLE_PHOTOS, addSamplePhotos, sampleMedia, samplePath } from '../../engine/samples.js';
import { createStarter } from '../../engine/starters.js';

const folder = new URL('../../studio/samples/', import.meta.url);

test('every sample photo ships in two small sizes, with a description and a source', async () => {
  const files = (await readdir(folder)).filter((x) => x.endsWith('.webp'));
  assert.equal(files.length, Object.keys(SAMPLE_PHOTOS).length * 2);
  let total = 0;
  for (const name of Object.keys(SAMPLE_PHOTOS)) {
    const media = sampleMedia(name);
    assert.ok(media.alt.length > 10, name);
    for (const file of media.files) {
      assert.ok(MEDIA_PATH.test(file.path), file.path);
      const { size } = await stat(new URL(samplePath(file.path).replace('samples/', ''), folder));
      assert.ok(size < 200_000, `${file.path} is ${size} bytes`);
      total += size;
    }
  }
  assert.ok(total < 4_000_000, `${total} bytes in all`);
  const credits = await (await import('node:fs/promises')).readFile(new URL('CREDITS.md', folder), 'utf8');
  for (const name of Object.keys(SAMPLE_PHOTOS)) assert.ok(credits.includes(`\`${name}.webp\``), name);
});

test('only real samples resolve to a file', () => {
  assert.equal(samplePath('media/sample-cafe-1.webp'), 'samples/cafe-1.webp');
  assert.equal(samplePath('media/sample-cafe-1-s.webp'), 'samples/cafe-1-s.webp');
  for (const path of ['media/photo.webp', 'media/sample-cafe-9.webp', 'media/sample-nope-1.webp', '../x', '']) assert.equal(samplePath(path), '', path);
  assert.ok(Object.values(PHOTO_SETS).flat().every((name) => SAMPLE_PHOTOS[name]));
});

test('sample photos fill empty frames and never replace a chosen picture', () => {
  const site = createStarter('portfolio', 'N');
  const gallery = site.pages[0].sections.find((s) => s.type === 'gallery');
  assert.equal(gallery.items.length, 8);
  assert.ok(gallery.items.every((x) => x.image.startsWith('sample-portfolio-') && x.caption));
  assert.equal(createStarter('restaurant').pages[0].sections.find((s) => s.type === 'gallery').items.length, 5);
  const hero = site.pages[0].sections[0];
  hero.image = 'mine';
  addSamplePhotos(site, 'cafe');
  assert.equal(hero.image, 'mine');
  assert.deepEqual(createStarter('blank').media, {});
  assert.deepEqual(createStarter('no-such-starter').media, {});
  assert.deepEqual(createStarter('links').media, {});
});

test('every design’s photos survive cleaning, and do not count as the owner’s own', () => {
  for (const goal of GOALS) {
    for (const design of goal.designs) {
      const site = createFromDesign(goal.id, design.id, 'N');
      const clean = normalizeSite(structuredClone(site));
      assert.deepEqual(Object.keys(clean.media).sort(), Object.keys(site.media).sort(), design.id);
      assert.ok(Object.keys(clean.media).every((id) => clean.media[id].sample && usedMediaIds(clean).has(id)), design.id);
      assert.equal(guideSteps(clean).find((s) => s.id === 'photos').done, false, design.id);
    }
  }
  const cafe = createFromDesign('customers', 'restaurant-farmstand--terracotta', 'N');
  cafe.media.own = { ...sampleMedia('cafe-1'), sample: false };
  cafe.pages[0].sections[0].image = 'own';
  assert.equal(guideSteps(normalizeSite(cafe)).find((s) => s.id === 'photos').done, true);
});
