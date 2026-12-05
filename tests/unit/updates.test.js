// Updating Lightpost gracefully: what changed, the content folder left alone, old sites upgraded.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { MIGRATIONS, migrateSite } from '../../engine/migrations.js';
import { SCHEMA_VERSION, normalizeSite } from '../../engine/model.js';
import { isNewer, latestVersion, parseVersion, plainNotes } from '../../engine/updates.js';
import { VERSION } from '../../engine/version.js';
import { PROGRAM_FILES, PROGRAM_FOLDERS, applyUpdate, fail, main, parseChangelog, summarize, whatsNew } from '../../scripts/update.mjs';

const fixture = async (name) => JSON.parse(await readFile(new URL(`../fixtures/old-sites/${name}`, import.meta.url), 'utf8'));

test('the version in the editor is the version in package.json', async () => {
  assert.equal(VERSION, JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')).version);
});

test('versions compare the way people expect', () => {
  assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3]);
  assert.deepEqual(parseVersion('2.0'), [2, 0, 0]);
  assert.deepEqual(parseVersion('1.0.0-beta.1'), [1, 0, 0]);
  assert.equal(parseVersion('latest'), null);
  assert.equal(parseVersion(undefined), null);
  assert.ok(isNewer('1.0.1', '1.0.0'));
  assert.ok(isNewer('v1.1.0', '1.0.9'));
  assert.ok(isNewer('2.0.0', '1.9.9'));
  assert.ok(!isNewer('1.0.0', '1.0.0'));
  assert.ok(!isNewer('0.9.0', '1.0.0'));
  assert.ok(!isNewer('junk', '1.0.0'));
  assert.ok(!isNewer('1.0.0', 'junk'));
});

const reply = (body, ok = true) => ({ ok, json: async () => body });

test('the newest release is read from GitHub, then tags, and never throws', async () => {
  const asks = [];
  const fetchFn = (answers) => async (url, init) => {
    asks.push(url);
    assert.equal(init.headers.accept, 'application/vnd.github+json');
    const answer = answers[new URL(url).pathname.split('/').slice(4).join('/')];
    if (answer === 'throw') throw new Error('offline');
    return answer ?? reply(null, false);
  };
  assert.deepEqual(await latestVersion(fetchFn({ 'releases/latest': reply({ tag_name: 'v1.4.0', html_url: 'https://github.com/x/releases/tag/v1.4.0' }) })), { version: '1.4.0', url: 'https://github.com/x/releases/tag/v1.4.0' });
  assert.equal((await latestVersion(fetchFn({ 'releases/latest': reply({ tag_name: 'v1.4.0' }) }))).url, 'https://github.com/blaineam/lightpost/releases');
  const tags = reply([{ name: 'v1.0.0' }, { name: 'v1.10.0' }, { name: 'nightly' }, { name: 'v1.9.0' }, null]);
  assert.deepEqual(await latestVersion(fetchFn({ 'releases/latest': reply({ tag_name: 'garbage' }), 'tags': tags })), { version: '1.10.0', url: 'https://github.com/blaineam/lightpost/releases/tag/v1.10.0' });
  assert.equal((await latestVersion(fetchFn({ tags: reply([{ name: 'v1.0.0' }, { name: 'v1.1.0' }]) }))).version, '1.1.0');
  assert.equal(await latestVersion(fetchFn({ tags: reply({ message: 'nope' }) })), null);
  assert.equal(await latestVersion(fetchFn({ 'releases/latest': 'throw', tags: 'throw' })), null);
  assert.equal(await latestVersion(fetchFn({})), null);
});

test('the changelog is read in sections, and only what is new is shown', () => {
  const oldText = '# Changes\n\n## One\n\n- a\n\n## Two\n\n- b\n';
  const newText = '# Changes\n\n## Three\n\n- c\n\n## One\n\n- a\n\n## Two\n\n- b more\n';
  assert.deepEqual(parseChangelog(newText).map((s) => s.title), ['Three', 'One', 'Two']);
  assert.deepEqual(whatsNew(oldText, newText).map((s) => s.title), ['Three', 'Two']);
  assert.deepEqual(whatsNew('', ''), []);
});

test('the pull request explains itself, in plain words', () => {
  const text = summarize({ oldText: '## One\n\n- a', newText: '## New thing\n\n- shiny\n\n## One\n\n- a', fromVersion: '1.0.0', toVersion: '1.1.0' });
  assert.match(text, /from \*\*1\.0\.0\*\* to \*\*1\.1\.0\*\*/);
  assert.match(text, /not touched/);
  assert.match(text, /### New thing/);
  assert.doesNotMatch(text, /### One/);
  assert.match(text, /✅ Yes/);
  assert.match(text, /Revert/);
  assert.match(summarize({ build: 'failed' }), /do not merge it yet/);
  assert.match(summarize({}), /up to date.*mostly small fixes/s);
  const many = Array.from({ length: 10 }, (_, i) => `## Item ${i}\n\n- x`).join('\n\n');
  assert.match(summarize({ newText: many }), /and 2 more/);
});

test('applying an update replaces the program and never touches content', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-update-'));
  try {
    const mine = join(root, 'mine');
    const next = join(root, 'next');
    for (const dir of [mine, next]) {
      await mkdir(join(dir, 'engine'), { recursive: true });
      await mkdir(join(dir, 'content'), { recursive: true });
    }
    await writeFile(join(mine, 'engine/old-only.js'), 'old');
    await writeFile(join(mine, 'engine/shared.js'), 'old');
    await writeFile(join(mine, 'content/site.json'), '{"mine":true}');
    await writeFile(join(mine, 'LICENSE'), 'old');
    await writeFile(join(next, 'engine/shared.js'), 'new');
    await writeFile(join(next, 'content/site.json'), '{"theirs":true}');
    await writeFile(join(next, 'CHANGELOG.md'), 'new');
    await writeFile(join(next, 'stray.txt'), 'new');
    const lines = [];
    const done = await main(['apply', '--from', next, '--to', mine], { log: (l) => lines.push(l) });
    assert.deepEqual(done, ['engine/', 'CHANGELOG.md']);
    assert.equal(await readFile(join(mine, 'engine/shared.js'), 'utf8'), 'new');
    await assert.rejects(readFile(join(mine, 'engine/old-only.js')));
    assert.equal(await readFile(join(mine, 'content/site.json'), 'utf8'), '{"mine":true}');
    assert.equal(await readFile(join(mine, 'LICENSE'), 'utf8'), 'old', 'a file the newer copy lacks is left alone');
    await assert.rejects(readFile(join(mine, 'stray.txt')));
    assert.match(lines[0], /content folder was not touched/);
    // Into a folder that does not exist yet.
    assert.deepEqual(await applyUpdate({ from: next, to: join(root, 'fresh') }), ['engine/', 'CHANGELOG.md']);
    assert.ok(![...PROGRAM_FOLDERS, ...PROGRAM_FILES].some((x) => x.startsWith('content')));
  } finally {
    await rm(root, { recursive: true });
  }
});

test('the update program prints the summary and the newest release, and explains misuse', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-update-'));
  try {
    await writeFile(join(root, 'old.md'), '## A\n\n- a');
    await writeFile(join(root, 'new.md'), '## B\n\n- b\n\n## A\n\n- a');
    const lines = [];
    const log = (l) => lines.push(l);
    await main(['summary', '--old', join(root, 'old.md'), '--new', join(root, 'new.md'), '--from-version', '1.0.0', '--to-version', '1.1.0', '--build', 'ok'], { log });
    assert.match(lines[0], /### B/);
    await main(['summary', '--old', join(root, 'missing.md')], { log });
    assert.match(lines[1], /mostly small fixes/);
    await main(['latest'], { log, fetch: async () => reply({ tag_name: 'v2.0.0' }) });
    assert.equal(lines[2], 'v2.0.0');
    await main(['latest'], { log, fetch: async () => reply(null, false) });
    assert.equal(lines[3], '');
    await assert.rejects(main(['apply']), /Say where/);
    await assert.rejects(main(['nonsense']), /Use: apply, summary or latest/);
    const real = console.error;
    const seen = [];
    console.error = (m) => seen.push(m);
    const code = process.exitCode;
    fail(new Error('oops'));
    console.error = real;
    process.exitCode = code;
    assert.deepEqual(seen, ['oops']);
  } finally {
    await rm(root, { recursive: true });
  }
});

test('a site saved before versions existed is upgraded, and the original is untouched', async () => {
  const old = await fixture('v0-unversioned.json');
  const before = structuredClone(old);
  const site = normalizeSite(old);
  assert.deepEqual(old, before);
  assert.equal(site.version, SCHEMA_VERSION);
  assert.equal(site.meta.name, 'Rosa\'s Bakery');
  assert.equal(site.pages[0].sections[0].heading, 'Fresh *bread*');
  assert.deepEqual(normalizeSite(JSON.parse(JSON.stringify(site))), site);
  for (const bad of [null, [], 'x', { version: 'abc' }, { version: -4 }]) assert.equal(normalizeSite(bad).version, SCHEMA_VERSION);
});

test('a site with settings from a different Lightpost opens and keeps what it understands', async () => {
  const site = normalizeSite(await fixture('v1-with-future-fields.json'));
  assert.equal(site.meta.name, 'Tidewater');
  assert.equal(site.pages[0].sections[0].heading, 'Out on the *water*');
  assert.equal(site.someFutureSetting, undefined);
  assert.throws(() => normalizeSite({ version: SCHEMA_VERSION + 1 }), /newer version of Lightpost/);
});

test('migrations run in order, skip versions that need nothing, and never change their input', async () => {
  const steps = [
    { from: 0, to: 1, run: (s) => ({ ...s, meta: { name: s.title } }) },
    { from: 1, to: 2, run: (s) => ({ ...s, meta: { ...s.meta, name: `${s.meta.name}!` } }) },
    { from: 3, to: 4, run: () => undefined },
  ];
  const input = { title: 'Rosa' };
  assert.deepEqual(migrateSite(input, { steps, target: 2 }), { title: 'Rosa', meta: { name: 'Rosa!' }, version: 2 });
  assert.deepEqual(input, { title: 'Rosa' });
  // Version 2 needs no step to reach 3; 3 to 4 returns nothing, so the site is kept.
  assert.deepEqual(migrateSite({ version: 2, a: 1 }, { steps, target: 4 }), { version: 4, a: 1 });
  assert.equal(migrateSite({ version: 2 }, { steps, target: 2 }).version, 2);
  const newer = { version: 9 };
  assert.equal(migrateSite(newer, { steps, target: 2 }), newer);
  assert.equal(migrateSite(null, { steps, target: 2 }), null);
  assert.ok(MIGRATIONS.every((m) => m.to <= SCHEMA_VERSION && m.to > m.from));
});

test('release notes are cut down to a few plain lines', async () => {
  assert.deepEqual(plainNotes('# Big\n\n* **One** [a](http://x)\n1. Two\n> Three\nFull Changelog: x\nhttps://x.example/y\n- 4\n- 5\n- 6\n- 7'), ['Big', 'One a', 'Two', 'Three', '4', '5']);
  assert.deepEqual(plainNotes('x'.repeat(300), { lines: 1, width: 10 }), ['xxxxxxxxx…']);
  assert.deepEqual(plainNotes(undefined), []);
  const found = await latestVersion(async () => new Response(JSON.stringify({ tag_name: 'v2.0.0', body: '- Hello' }), { status: 200 }));
  assert.deepEqual(found.notes, ['Hello']);
});

test('tags are removed from release notes, nested or not', () => {
  assert.deepEqual(plainNotes('Fixed <b>bold</b> and <i><u>both</u></i> and <script>x</script>'), ['Fixed bold and both and x']);
});
