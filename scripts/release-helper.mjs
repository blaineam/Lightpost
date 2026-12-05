#!/usr/bin/env node
// One command to release the Lightpost Helper:
//   npm run release:helper -- <patch|minor|major|X.Y.Z> [--dry-run] [--yes]
//
// It checks that main is clean, up to date and green, works out the next version from the latest
// helper-v tag, writes the release notes from CHANGELOG.md, shows both, and (only after you say
// yes) creates and pushes the annotated tag helper-vX.Y.Z. The "Build Helper" workflow takes the
// version from that tag (helper-app/version.mjs) and uses the tag's text as the release notes, so
// no file needs a version bump here.
//
// Nothing here touches the network itself: git and gh are handed in as small runners, so the tests
// run it with stand-ins.

import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

import { isMain } from './build.mjs';

export class ReleaseError extends Error {}

const TAG = /^helper-v(\d+)\.(\d+)\.(\d+)$/;
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const numbers = (match) => match.slice(1, 4).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The newest helper-v tag in a list, or '' when there is none. */
export function latestTag(tags) {
  return tags
    .map((tag) => [tag, TAG.exec(tag)])
    .filter(([, match]) => match)
    .sort((a, b) => compare(numbers(b[1]), numbers(a[1])))[0]?.[0] ?? '';
}

/** The next version: patch, minor, major, or a version typed out in full, which must be newer. */
export function nextVersion(latest, request) {
  const current = latest ? numbers(TAG.exec(latest)) : [0, 0, 0];
  const [major, minor, patch] = current;
  if (request === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (request === 'minor') return `${major}.${minor + 1}.0`;
  if (request === 'major') return `${major + 1}.0.0`;
  const typed = VERSION.exec(request ?? '');
  if (!typed) throw new ReleaseError('Say what to release: patch, minor, major, or a version like 1.2.3.');
  if (compare(numbers(typed), current) <= 0) throw new ReleaseError(`Version ${request} is not newer than ${latest || 'the start'}.`);
  return request;
}

/** The CHANGELOG split into its `## ` sections, each with its heading and its text. */
export function sections(changelog) {
  return String(changelog ?? '')
    .split(/^## /m)
    .slice(1)
    .map((text) => ({ title: text.split('\n')[0].trim(), body: text.split('\n').slice(1).join('\n').trim() }));
}

/**
 * The release notes. An "Unreleased" section wins when there is one; otherwise every section that
 * is new since the previous release and speaks of the Helper.
 */
export function releaseNotes(changelog, previousChangelog = '') {
  const all = sections(changelog);
  const unreleased = all.filter((s) => /^unreleased$/i.test(s.title));
  const known = new Set(sections(previousChangelog).map((s) => s.title));
  const chosen = unreleased.length ? unreleased : all.filter((s) => !known.has(s.title) && /\bhelper\b/i.test(`${s.title}\n${s.body}`));
  return chosen.map((s) => `### ${/^unreleased$/i.test(s.title) ? 'Changes' : s.title}\n\n${s.body}`).join('\n\n');
}

/** Everything that must be true before a release; throws a plain sentence for the first thing that is not. */
export async function checkReady({ git, gh }) {
  const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (branch !== 'main') throw new ReleaseError(`Release from main, not ${branch}.`);
  if ((await git(['status', '--porcelain'])).trim()) throw new ReleaseError('There are changes that are not committed. Commit or put them away first.');
  await git(['fetch', 'origin', 'main', '--tags']);
  const head = (await git(['rev-parse', 'HEAD'])).trim();
  if (head !== (await git(['rev-parse', 'origin/main'])).trim()) throw new ReleaseError('Your main is not the same as origin/main. Pull (or push) first.');
  const runs = JSON.parse(await gh(['run', 'list', '--workflow', 'Tests', '--commit', head, '--limit', '1', '--json', 'status,conclusion']) || '[]');
  if (!runs.length) throw new ReleaseError('The tests have not run on this commit yet. Wait for them, then try again.');
  if (runs[0].status !== 'completed') throw new ReleaseError('The tests are still running on this commit. Wait for them, then try again.');
  if (runs[0].conclusion !== 'success') throw new ReleaseError('The tests did not pass on this commit, so it is not released.');
  return head;
}

/** Ask a yes or no question; only "y" or "yes" is a yes. */
export async function ask(question, { input = process.stdin, output = process.stdout } = {}) {
  const lines = createInterface({ input, output });
  try {
    return /^y(es)?$/i.test((await lines.question(question)).trim());
  } finally {
    lines.close();
  }
}

/** A runner for one program: give it the arguments, get the text it printed. */
export const runner = (program) => (args) => execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/**
 * @param {string[]} args  command line arguments after the script name
 * @param {{git: Function, gh: Function, confirm?: Function, log?: Function}} deps
 * @returns {Promise<'dry-run'|'declined'|'released'>}
 */
export async function release(args, { git, gh, confirm = ask, log = console.log }) {
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const unknown = [...flags].filter((f) => !['--dry-run', '--yes'].includes(f));
  if (unknown.length) throw new ReleaseError(`I do not know ${unknown[0]}. Use --dry-run or --yes.`);
  const [request] = args.filter((a) => !a.startsWith('--'));
  const dry = flags.has('--dry-run');

  const head = await checkReady({ git, gh });
  const previous = latestTag((await git(['tag', '--list', 'helper-v*'])).split('\n').map((t) => t.trim()));
  const version = nextVersion(previous, request);
  const tag = `helper-v${version}`;

  const changelog = await git(['show', 'HEAD:CHANGELOG.md']);
  let before = '';
  if (previous) {
    try {
      before = await git(['show', `${previous}:CHANGELOG.md`]);
    } catch {
      before = ''; // that release has no changelog to compare with, so every Helper entry counts
    }
  }
  const notes = releaseNotes(changelog, before) || 'No changes to the Helper are listed in CHANGELOG.md.';

  log(`Release ${tag} from ${head.slice(0, 7)} (the last release was ${previous || 'none'}).`);
  log('\nRelease notes:\n');
  log(notes);
  if (dry) {
    log(`\nDry run: nothing was created or pushed. Without --dry-run this would create the tag ${tag} and push it, which starts the build.`);
    return 'dry-run';
  }
  if (!flags.has('--yes') && !(await confirm(`\nCreate and push the tag ${tag}? This starts the release build. (y/N) `))) {
    log('Nothing was created or pushed.');
    return 'declined';
  }
  await git(['tag', '-a', tag, '-m', `Lightpost Helper ${version}\n\n${notes}`]);
  await git(['push', 'origin', tag]);
  log(`\nPushed ${tag}. Watch the "Build Helper" run on GitHub; the release appears when it finishes.`);
  return 'released';
}

export async function main(args = process.argv.slice(2), deps = { git: runner('git'), gh: runner('gh') }) {
  try {
    return await release(args, deps);
  } catch (error) {
    if (!(error instanceof ReleaseError)) throw error;
    (deps.err ?? console.error)(error.message);
    process.exitCode = 1;
    return 'refused';
  }
}

if (isMain(import.meta.url)) await main();
