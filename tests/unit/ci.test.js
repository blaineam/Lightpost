// The browsers in GitHub's image must be the ones the tests were written for.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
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

test('dependency updates merge only from this repository, verified, at the commit that was checked', async () => {
  const workflows = new URL('../../.github/workflows/', import.meta.url);
  const text = await readFile(new URL('dependabot-automerge.yml', workflows), 'utf8');
  assert.match(text, /\non:\n  pull_request:\n/);
  assert.match(text, /github\.repository == 'blaineam\/lightpost' &&/);
  assert.match(text, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(text, /\.commit\.verification\.verified != true/);
  assert.match(text, /gh pr merge "\$PR" .*--match-head-commit "\$SHA"/);
  // No workflow picks a pull request by branch name, or runs with write access after another one.
  for (const name of await readdir(workflows)) {
    const workflow = await readFile(new URL(name, workflows), 'utf8');
    assert.doesNotMatch(workflow, /workflow_run:|pull_request_target:|gh pr list [^\n]*--head/, name);
    // Write access is given to the one job that needs it, never to a whole workflow.
    assert.doesNotMatch(/^permissions:.*\n(?: +.*\n)*/m.exec(workflow)?.[0] ?? '', /write/, name);
  }
});

test('the Helper keeps at least the fixed versions of the libraries that had advisories', async () => {
  const lock = await readFile(new URL('../../helper-app/src-tauri/Cargo.lock', import.meta.url), 'utf8');
  for (const [name, fixed] of [['serde_json', '1.0.157'], ['zbus', '5.19.3'], ['zvariant', '5.15.2']]) {
    const found = [...lock.matchAll(new RegExp(`name = "${name}"\\nversion = "([^"]+)"`, 'g'))].map((m) => m[1]);
    assert.ok(found.length && found.every((v) => v.localeCompare(fixed, 'en', { numeric: true }) >= 0), `${name} ${found}`);
  }
});
