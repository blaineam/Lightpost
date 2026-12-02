// Photos and files on a password page are encrypted along with its words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import { unlocker } from '../../engine/lock.js';
import { createSection, mediaPaths, normalizeSite, usedMediaIds } from '../../engine/model.js';
import { openMedia, openPage, privateMedia, sealPage, sealSite } from '../../engine/private.js';
import { initLocks } from '../../engine/runtime.js';

const PASSWORD = 'quiet river lantern';
const text = (value) => new TextEncoder().encode(value);
const readable = (bytes) => Buffer.from(bytes).toString('latin1');
const entry = (name, path, extra = {}) => ({ kind: 'image', name, alt: `A picture of ${name}`, files: [{ path, width: 40, type: 'image/webp' }], ...extra });

function setup() {
  const site = normalizeSite({
    meta: { name: 'Family' },
    brand: { logo: 'logo' },
    media: {
      logo: entry('logo', 'media/logo.webp'),
      secret: entry('grandma-birthday', 'media/grandma-birthday-1.webp'),
      clip: { kind: 'video', name: 'party', files: [{ path: 'media/party.mp4', width: 0, type: 'video/mp4' }] },
      shared: entry('garden', 'media/garden.webp'),
    },
    pages: [
      { sections: [createSection('media', {})] },
      { title: 'Album', private: true, sections: [createSection('media', { image: 'secret' }), createSection('video', { file: 'clip' }), createSection('media', { image: 'shared' })] },
    ],
  });
  site.pages[0].sections = [createSection('media', { image: 'shared' })];
  const disk = new Map(Object.values(site.media).flatMap((m) => m.files).map((f) => [f.path, text(`PLAIN ${f.path}`)]));
  const io = { read: async (path) => disk.get(path) ?? null, write: async (path, bytes) => void disk.set(path, bytes) };
  return { site, disk, io };
}

test('only media the public site never shows is treated as private', () => {
  const { site } = setup();
  assert.deepEqual(privateMedia(site, site.pages[1]).sort(), ['clip', 'secret']);
});

test('locking removes the readable photos from the saved and published site', async () => {
  const { site, io, disk } = setup();
  const sealed = await sealSite(site, new Map([[site.pages[1].id, PASSWORD]]), new Map(), io);
  const saved = JSON.stringify(sealed);
  for (const secret of ['grandma', 'party.mp4', 'A picture of grandma-birthday']) assert.ok(!saved.includes(secret), secret);
  assert.deepEqual(Object.keys(sealed.media).sort(), ['logo', 'shared']);
  const record = sealed.pages[1].protected;
  assert.equal(record.assets.length, 2);
  for (const path of record.assets) assert.ok(!readable(disk.get(path)).includes('PLAIN'), 'the copy is ciphertext');
  assert.deepEqual(record.media, ['shared']);
  assert.ok(record.assets.every((p) => mediaPaths(sealed, usedMediaIds(sealed)).includes(p)));
  assert.deepEqual(normalizeSite(JSON.parse(saved)), sealed, 'survives a round trip');

  const { files, missing } = await buildSite(sealed, io);
  assert.deepEqual(missing.filter((m) => !m.startsWith('fonts/')), []);
  assert.ok(!files.has('media/grandma-birthday-1.webp') && !files.has('media/party.mp4'));
  assert.ok(files.has('media/garden.webp') && files.has(record.assets[0]));
  for (const [name, body] of files) {
    const content = typeof body === 'string' ? body : readable(body);
    assert.ok(!content.includes('grandma') && !content.includes('PLAIN media/party'), name);
  }
  const page = files.get('album/index.html').replaceAll('&#39;', "'");
  assert.match(page, /img-src 'self' data: blob:/);
  assert.match(page, /media-src 'self' blob:/);
  assert.match(page, /connect-src 'self'/);
  assert.doesNotMatch(files.get('index.html'), /blob:/, 'other pages are not loosened');
});

test('the password brings the photos back, for editing and for visitors', async () => {
  const { site, io, disk } = setup();
  const original = disk.get('media/grandma-birthday-1.webp');
  const sealed = await sealSite(site, new Map([[site.pages[1].id, PASSWORD]]), new Map(), io);
  disk.delete('media/grandma-birthday-1.webp');
  disk.delete('media/party.mp4');
  const page = sealed.pages[1];
  assert.equal((await openPage(page, PASSWORD)).length, 3);
  const media = await openMedia(page, PASSWORD, io);
  assert.deepEqual(Object.keys(media).sort(), ['clip', 'secret']);
  assert.equal(media.secret.alt, 'A picture of grandma-birthday');
  assert.deepEqual(disk.get('media/grandma-birthday-1.webp'), original);
  await assert.rejects(openMedia(page, 'not the password at all', io), /not right/);

  // The visitor's browser: decrypt the page, then each of its files.
  const { files } = await buildSite(sealed, io);
  const dom = new JSDOM(files.get('album/index.html'), { url: 'https://family.example.net/album/' });
  const { window } = dom;
  const made = [];
  window.URL.createObjectURL = (blob) => `blob:opened-${made.push(blob)}`;
  window.fetch = async (url) => {
    const found = disk.get(url.replace(/^(\.\.\/)+/, ''));
    return found ? new Response(found) : new Response('', { status: 404 });
  };
  initLocks(window, unlocker, () => {});
  const gate = window.document.querySelector('[data-gate]');
  gate.querySelector('input').value = PASSWORD;
  gate.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  for (let i = 0; i < 400 && made.length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(made.length, 2);
  const shown = window.document.querySelector('main').innerHTML;
  assert.match(shown, /blob:opened-/);
  assert.doesNotMatch(shown, /plk-asset/);
  assert.deepEqual(made.map((b) => b.type).sort(), ['image/webp', 'video/mp4']);
});

test('a missing file stops the save rather than leaving it readable or lost', async () => {
  const { site, io, disk } = setup();
  disk.delete('media/party.mp4');
  await assert.rejects(sealSite(site, new Map([[site.pages[1].id, PASSWORD]]), new Map(), io), /cannot be locked safely/);
  await assert.rejects(sealPage(site, site.pages[1], PASSWORD), /cannot be locked safely/);
});

test('a damaged or missing locked file is reported', async () => {
  const { site, io, disk } = setup();
  const sealed = await sealSite(site, new Map([[site.pages[1].id, PASSWORD]]), new Map(), io);
  const [first] = sealed.pages[1].protected.assets;
  const bytes = disk.get(first);
  disk.set(first, bytes.map((b, i) => (i === bytes.length - 1 ? b ^ 1 : b)));
  await assert.rejects(openMedia(sealed.pages[1], PASSWORD, io), /could not be opened/);
  disk.delete(first);
  await assert.rejects(openMedia(sealed.pages[1], PASSWORD, io), /missing on this device/);
});

test('pages locked by the older version are flagged until saved again', async () => {
  const old = { salt: 'c2FsdA', data: 'ZGF0YQ', html: 'aHRtbA', media: ['logo'], frames: [], forms: [] };
  const site = normalizeSite({ media: { logo: entry('x', 'media/x.webp') }, pages: [{ sections: [] }, { title: 'Old', private: true, protected: old, sections: [] }] });
  assert.ok(checkSite(site).some((i) => /not encrypted yet/.test(i.message)));
  assert.deepEqual(await openMedia(site.pages[1], PASSWORD, {}), {});
});
