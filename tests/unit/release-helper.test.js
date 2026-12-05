import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';

import { ReleaseError, ask, checkReady, latestTag, main, nextVersion, release, releaseNotes, runner, sections } from '../../scripts/release-helper.mjs';

const CHANGELOG_NOW = `# Changes

## Helper shows the build

- After publishing, the Helper follows the build.

## A last day for a survey

- Surveys can close.

## Unrelated Store note for the Helper app

- The Helper listing names Check my server.

## Old Helper thing

- Already released.
`;
const CHANGELOG_THEN = '# Changes\n\n## Old Helper thing\n\n- Already released.\n';

/** A git stand-in that answers from a table and records every call. */
function fakes({ branch = 'main', dirty = '', head = 'a'.repeat(40), origin = head, tags = 'helper-v0.2.1\nhelper-v0.10.0\nhelper-v0.3.0\nnot-a-tag', runs = [{ status: 'completed', conclusion: 'success' }], changelog = CHANGELOG_NOW, then = CHANGELOG_THEN } = {}) {
  const calls = [];
  const git = async (args) => {
    calls.push(['git', ...args]);
    const key = args.join(' ');
    if (key === 'rev-parse --abbrev-ref HEAD') return `${branch}\n`;
    if (key === 'status --porcelain') return dirty;
    if (key === 'rev-parse HEAD') return `${head}\n`;
    if (key === 'rev-parse origin/main') return `${origin}\n`;
    if (key === 'tag --list helper-v*') return `${tags}\n`;
    if (key === 'show HEAD:CHANGELOG.md') return changelog;
    if (args[0] === 'show') {
      if (then === null) throw new Error('no such file');
      return then;
    }
    return '';
  };
  const gh = async (args) => {
    calls.push(['gh', ...args]);
    return JSON.stringify(runs);
  };
  return { git, gh, calls };
}

test('versions: the newest helper tag counts, and patch, minor, major or a typed version follow it', () => {
  assert.equal(latestTag(['helper-v0.2.1', 'helper-v0.10.0', 'helper-v0.3.0', 'v9.9.9', 'helper-v1.0']), 'helper-v0.10.0');
  assert.equal(latestTag([]), '');
  assert.equal(nextVersion('helper-v0.10.0', 'patch'), '0.10.1');
  assert.equal(nextVersion('helper-v0.10.4', 'minor'), '0.11.0');
  assert.equal(nextVersion('helper-v0.10.4', 'major'), '1.0.0');
  assert.equal(nextVersion('', 'patch'), '0.0.1');
  assert.equal(nextVersion('helper-v0.3.0', '0.4.2'), '0.4.2');
  assert.throws(() => nextVersion('helper-v0.3.0', '0.3.0'), /not newer/);
  assert.throws(() => nextVersion('helper-v0.3.0', '0.2.9'), /not newer/);
  assert.throws(() => nextVersion('', '0.0.0'), /start/);
  assert.throws(() => nextVersion('helper-v0.3.0', 'bigger'), /Say what to release/);
  assert.throws(() => nextVersion('helper-v0.3.0', undefined), ReleaseError);
});

test('notes: only new sections that speak of the Helper, or the Unreleased section when there is one', () => {
  assert.deepEqual(sections(CHANGELOG_THEN), [{ title: 'Old Helper thing', body: '- Already released.' }]);
  assert.deepEqual(sections(undefined), []);
  const notes = releaseNotes(CHANGELOG_NOW, CHANGELOG_THEN);
  assert.match(notes, /### Helper shows the build\n\n- After publishing/);
  assert.match(notes, /### Unrelated Store note for the Helper app/);
  assert.ok(!/last day for a survey/.test(notes), 'not about the Helper');
  assert.ok(!/Already released/.test(notes), 'already in the last release');
  assert.match(releaseNotes(CHANGELOG_NOW), /Already released/, 'with no earlier release every Helper entry counts');
  const unreleased = releaseNotes(`# Changes\n\n## Unreleased\n\n- Soon.\n\n${CHANGELOG_NOW.replace('# Changes\n', '')}`, CHANGELOG_THEN);
  assert.equal(unreleased, '### Changes\n\n- Soon.');
  assert.equal(releaseNotes('# Changes\n', ''), '');
});

test('checks: main, clean, level with origin, and a green Tests run on that very commit', async () => {
  const ok = fakes();
  assert.equal(await checkReady(ok), 'a'.repeat(40));
  assert.deepEqual(ok.calls.filter((c) => c[0] === 'gh').length, 1, 'one gh call');
  assert.ok(ok.calls.some((c) => c.join(' ') === `gh run list --workflow Tests --commit ${'a'.repeat(40)} --limit 1 --json status,conclusion`));
  await assert.rejects(checkReady(fakes({ branch: 'feature' })), /not feature/);
  await assert.rejects(checkReady(fakes({ dirty: ' M a.js\n' })), /not committed/);
  await assert.rejects(checkReady(fakes({ origin: 'b'.repeat(40) })), /origin\/main/);
  await assert.rejects(checkReady(fakes({ runs: [] })), /not run on this commit/);
  await assert.rejects(checkReady(fakes({ runs: [{ status: 'in_progress', conclusion: '' }] })), /still running/);
  await assert.rejects(checkReady(fakes({ runs: [{ status: 'completed', conclusion: 'failure' }] })), /did not pass/);
  const silent = fakes();
  silent.gh = async () => '';
  await assert.rejects(checkReady(silent), /not run on this commit/);
});

test('a dry run shows the version and notes and creates and pushes nothing', async () => {
  const f = fakes();
  const log = [];
  const confirmed = [];
  assert.equal(await release(['minor', '--dry-run'], { ...f, log: (t) => log.push(t), confirm: async () => confirmed.push(1) }), 'dry-run');
  const shown = log.join('\n');
  assert.match(shown, /Release helper-v0\.11\.0 from aaaaaaa \(the last release was helper-v0\.10\.0\)/);
  assert.match(shown, /### Helper shows the build/);
  assert.match(shown, /Dry run: nothing was created or pushed/);
  assert.deepEqual(confirmed, [], 'a dry run never asks');
  assert.ok(!f.calls.some((c) => c[0] === 'git' && (c[1] === 'push' || (c[1] === 'tag' && c[2] === '-a'))));
});

test('without --yes it asks first, and a no creates and pushes nothing', async () => {
  const f = fakes();
  const log = [];
  const questions = [];
  assert.equal(await release(['patch'], { ...f, log: (t) => log.push(t), confirm: async (q) => { questions.push(q); return false; } }), 'declined');
  assert.match(questions[0], /helper-v0\.10\.1/);
  assert.match(log.at(-1), /Nothing was created or pushed/);
  assert.ok(!f.calls.some((c) => c[0] === 'git' && c[1] === 'push'));
});

test('a yes creates the annotated tag with the notes and pushes only that tag', async () => {
  for (const args of [['0.11.0', '--yes'], ['0.11.0']]) {
    const f = fakes();
    const log = [];
    assert.equal(await release(args, { ...f, log: (t) => log.push(t), confirm: async () => true }), 'released');
    const tag = f.calls.find((c) => c[0] === 'git' && c[1] === 'tag' && c[2] === '-a');
    assert.deepEqual(tag.slice(3, 5), ['helper-v0.11.0', '-m']);
    assert.match(tag[5], /^Lightpost Helper 0\.11\.0\n\n### Helper shows the build/);
    const pushes = f.calls.filter((c) => c[0] === 'git' && c[1] === 'push');
    assert.deepEqual(pushes, [['git', 'push', 'origin', 'helper-v0.11.0']]);
    assert.match(log.at(-1), /Pushed helper-v0\.11\.0/);
  }
});

test('it refuses a version that is not newer, an unknown flag, and says so when the changelog has nothing about the Helper', async () => {
  await assert.rejects(release(['0.10.0'], fakes()), /not newer/);
  await assert.rejects(release(['patch', '--force'], fakes()), /--force/);
  const log = [];
  const quiet = fakes({ changelog: '# Changes\n\n## A last day for a survey\n\n- Surveys.\n', then: null });
  await release(['patch', '--dry-run'], { ...quiet, log: (t) => log.push(t) });
  assert.match(log.join('\n'), /No changes to the Helper are listed/);
  const first = fakes({ tags: '' });
  await release(['patch', '--dry-run'], { ...first, log: (t) => log.push(t) });
  assert.match(log.join('\n'), /Release helper-v0\.0\.1 from aaaaaaa \(the last release was none\)/);
});

test('main turns a refusal into a message and a failing exit code, and lets real errors through', async () => {
  const before = process.exitCode;
  const said = [];
  assert.equal(await main(['patch'], { ...fakes({ branch: 'feature' }), err: (m) => said.push(m) }), 'refused');
  assert.match(said[0], /not feature/);
  assert.equal(process.exitCode, 1);
  process.exitCode = before;
  await assert.rejects(main(['patch'], { git: async () => { throw new Error('git is missing'); }, gh: async () => '' }), /git is missing/);
  const f = fakes();
  assert.equal(await main(['patch', '--dry-run'], { ...f, log: () => {} }), 'dry-run');
  const quietly = console.error;
  console.error = (m) => said.push(m);
  try {
    assert.equal(await main(['patch'], { ...fakes({ branch: 'x' }) }), 'refused');
  } finally {
    console.error = quietly;
    process.exitCode = before;
  }
});

test('the real runner returns what a program printed, and asking accepts only a yes', async () => {
  assert.equal(runner('node')(['-p', '6*7']).trim(), '42');
  assert.throws(() => runner('node')(['-e', 'process.exit(3)']));
  for (const [typed, expected] of [['y', true], ['YES', true], ['', false], ['no', false], ['yesterday', false]]) {
    const input = new PassThrough();
    const output = new PassThrough();
    const answer = ask('Sure? ', { input, output });
    input.write(`${typed}\n`);
    assert.equal(await answer, expected, typed);
  }
});

test('the release workflow uses the tag’s notes and the repository still names the command', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflow = await readFile(new URL('../../.github/workflows/helper.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes('--notes-file ../notes.md'));
  assert.match(workflow, /git\/tags\//);
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts['release:helper'], 'node scripts/release-helper.mjs');
});
