// A merge once left conflict markers in the Arabic and Hebrew wording files and nothing noticed.
// These checks read every translation and generated language file as plain text.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { buildLocales } from '../../scripts/build-locales.mjs';
import { ENGINE_ROOT } from '../../scripts/build.mjs';

const MARKER = /^(<{7}|={7}|>{7})(\s|$)/m;
const GENERATED = ['engine/locales-site.js', 'scripts/locales-helper.mjs'];

async function languageFiles() {
  const found = [...GENERATED];
  for (const dir of ['translations', 'translations/site', 'studio/locales']) {
    for (const name of await readdir(join(ENGINE_ROOT, dir))) if (name.endsWith('.json')) found.push(`${dir}/${name}`);
  }
  return found;
}

test('no translation or generated language file holds merge conflict markers', async () => {
  const files = await languageFiles();
  assert.ok(files.length >= 20, 'the language files were found');
  for (const file of files) assert.ok(!MARKER.test(await readFile(join(ENGINE_ROOT, file), 'utf8')), `${file} has a conflict marker`);
});

test('every translation and generated language file still parses', async () => {
  for (const file of await languageFiles()) {
    const text = await readFile(join(ENGINE_ROOT, file), 'utf8');
    if (file.endsWith('.json')) assert.doesNotThrow(() => JSON.parse(text), file);
    else await assert.doesNotReject(import(`../../${file}`), file);
  }
});

test('the checker really spots markers', () => {
  for (const line of ['<<<<<<< HEAD', '=======', '>>>>>>> 1234abc (Subject)']) assert.ok(MARKER.test(`"a": "b",\n${line}\n"c": "d"`), line);
  assert.ok(!MARKER.test('"=======": "a line of equals inside a word is fine",\n"x": "y"'));
});

test('every language, including Arabic and Hebrew, has every string and keeps its placeholders', async () => {
  const results = await buildLocales({ write: false, log: () => {} });
  assert.ok(results.length >= 10, 'all languages were checked');
  for (const { code, missing, broken } of results) {
    assert.deepEqual(missing, [], `${code} is missing strings`);
    assert.deepEqual(broken, [], `${code} has broken placeholders`);
  }
});
