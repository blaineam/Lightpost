// The Microsoft Store listing of the Helper: nine languages, each with a caption and a 1920x1080 picture for every screenshot.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const store = new URL('../../helper-msix/store/', import.meta.url);

/** Width and height of a JPEG, read from its header. */
function size(bytes) {
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) { at += 1; continue; }
    const marker = bytes[at + 1];
    if (marker === 0xc0 || marker === 0xc2) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return [0, 0];
}

test('every language has the same screenshots, each with a caption and the Store size', async () => {
  const languages = (await readdir(new URL('listings/', store))).map((f) => f.replace(/\.json$/, '')).sort();
  assert.equal(languages.length, 9);
  const headlines = JSON.parse(await readFile(new URL('headlines.json', store), 'utf8'));
  assert.deepEqual(Object.keys(headlines).sort(), languages);
  const names = Object.keys(headlines['en-us']).sort();
  assert.ok(names.length >= 4 && names.length <= 10, 'the Store takes up to ten');
  for (const language of languages) {
    assert.deepEqual(Object.keys(headlines[language]).sort(), names, `${language} captions`);
    for (const caption of Object.values(headlines[language])) assert.ok(caption.length > 5 && caption.length <= 200, `${language}: ${caption}`);
    const files = (await readdir(new URL(`shots/${language}/`, store))).filter((f) => f.endsWith('.jpg')).sort();
    assert.deepEqual(files, names.map((n) => `${n}.jpg`), `${language} pictures`);
    for (const file of files) assert.deepEqual(size(await readFile(new URL(`shots/${language}/${file}`, store))), [1920, 1080], `${language}/${file}`);
  }
});

test('the listings stay inside the Store’s limits and name what the screenshots show', async () => {
  const headlines = JSON.parse(await readFile(new URL('headlines.json', store), 'utf8'));
  for (const language of Object.keys(headlines)) {
    const listing = JSON.parse(await readFile(new URL(`listings/${language}.json`, store), 'utf8'));
    // The Store's own limits: title 256, short description 1000, description 10000, up to twenty features of 200.
    assert.ok(listing.title.length <= 256 && listing.short.length <= 1000 && listing.description.length <= 10000, language);
    assert.ok(listing.features.length <= 20 && listing.features.every((f) => f.length <= 200), language);
    // The caption of the server screenshot is also a feature and a line of the description, in the same words.
    assert.ok(listing.features.includes(headlines[language]['5-server']), `${language} feature`);
    assert.ok(listing.description.includes(`• ${headlines[language]['5-server']}`), `${language} description`);
    // The Helper is for this PC alone: no other platform is named.
    assert.doesNotMatch(JSON.stringify(listing), /\b(mac|macos|linux|ios|android|iphone)\b/i, language);
  }
});
