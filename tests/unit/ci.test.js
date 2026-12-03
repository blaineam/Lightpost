// The browsers in GitHub's image must be the ones the tests were written for.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('the test image matches the installed Playwright', async () => {
  const repo = new URL('../../', import.meta.url);
  const lock = JSON.parse(await readFile(new URL('package-lock.json', repo), 'utf8'));
  const workflow = await readFile(new URL('.github/workflows/ci.yml', repo), 'utf8');
  assert.equal(/mcr\.microsoft\.com\/playwright:v([\d.]+)-/.exec(workflow)[1], lock.packages['node_modules/@playwright/test'].version);
});

test('the test and code-scanning runs cancel older runs of the same branch, so one result is mailed', async () => {
  for (const name of ['ci.yml', 'codeql.yml']) {
    const text = await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8');
    assert.match(text, /concurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n  cancel-in-progress: true/, name);
  }
  // A release or an update must never be cut short.
  for (const name of ['helper.yml', 'update.yml']) {
    assert.doesNotMatch(await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8'), /cancel-in-progress: true/, name);
  }
});
