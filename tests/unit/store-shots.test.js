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
