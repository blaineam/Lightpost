#!/usr/bin/env node
// Brings a newer Lightpost into your copy. Used by .github/workflows/update.yml, which opens a
// pull request so you can read what changed and press Merge (or Close) yourself.
//   node scripts/update.mjs apply   --from <newer copy> [--to .]   copy the program, never content/
//   node scripts/update.mjs summary --old <CHANGELOG.old> --new <CHANGELOG.md> --from-version 1.0.0 --build ok|failed
//   node scripts/update.mjs latest                                  print the newest release tag

import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { latestVersion } from '../engine/updates.js';
import { isMain } from './build.mjs';

/** The program: replaced on every update. Your website lives in content/ and is never listed here. */
export const PROGRAM_FOLDERS = ['engine', 'studio', 'scripts', 'translations', 'docs', 'tests'];
export const PROGRAM_FILES = ['AGENTS.md', 'CLAUDE.md', 'LICENSE', 'LICENSING.md', 'SECURITY.md', 'CHANGELOG.md', 'package.json', 'package-lock.json', 'playwright.config.js'];

/** Split CHANGELOG.md into its "## Heading" sections. */
export function parseChangelog(text) {
  const sections = [];
  for (const line of String(text).split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) sections.push({ title: heading[1], lines: [] });
    else if (sections.length) sections.at(-1).lines.push(line);
  }
  return sections.map((s) => ({ title: s.title, body: s.lines.join('\n').trim() }));
}

/** The sections that are new, or that changed, since the old changelog. */
export function whatsNew(oldText, newText) {
  const before = new Map(parseChangelog(oldText).map((s) => [s.title, s.body]));
  return parseChangelog(newText).filter((s) => before.get(s.title) !== s.body);
}

const exists = (path, kind) => stat(path).then((s) => (kind === 'dir' ? s.isDirectory() : true), () => false);

/** Copy the program folders and files from `from` into `to`. Returns what it replaced. */
export async function applyUpdate({ from, to = '.' }) {
  const done = [];
  for (const folder of PROGRAM_FOLDERS) {
    if (!(await exists(join(from, folder), 'dir'))) continue;
    await rm(join(to, folder), { recursive: true, force: true });
    await cp(join(from, folder), join(to, folder), { recursive: true });
    done.push(`${folder}/`);
  }
  for (const file of PROGRAM_FILES) {
    if (!(await exists(join(from, file), 'file'))) continue;
    await mkdir(to, { recursive: true });
    await cp(join(from, file), join(to, file));
    done.push(file);
  }
  return done;
}

/** The pull request text, in plain words. */
export function summarize({ oldText = '', newText = '', fromVersion = '', toVersion = '', build = 'ok' }) {
  const news = whatsNew(oldText, newText);
  const lines = ['## What this update does', ''];
  lines.push(toVersion && fromVersion ? `This brings your copy of Lightpost from **${fromVersion}** to **${toVersion}**.` : 'This brings your copy of Lightpost up to date.');
  lines.push('It changes the program only. **Your own words, pictures and settings (the `content` folder) are not touched.**', '');
  if (news.length) {
    lines.push('## What is new', '');
    for (const section of news.slice(0, 8)) lines.push(`### ${section.title}`, '', section.body.split('\n').slice(0, 14).join('\n'), '');
    if (news.length > 8) lines.push(`…and ${news.length - 8} more. See CHANGELOG.md in this pull request.`, '');
  } else lines.push('No new features are described, so this is mostly small fixes.', '');
  lines.push('## Does your website still build?', '');
  lines.push(build === 'ok' ? '✅ Yes. We built your website with this update and it worked.' : '❌ **No.** Your website did not build with this update, so do not merge it yet. Open the “Update Lightpost” run in the Actions tab to see why, or ask for help at https://github.com/blaineam/lightpost/issues.', '');
  lines.push('## What to do', '', '- **Happy?** Press **Merge pull request**. Your website is published again automatically.', '- **Not now?** Press **Close pull request**. Nothing changes.', '');
  lines.push('## If something looks wrong afterwards', '', 'Open **Pull requests**, then **Closed**, then this update, and press **Revert**. GitHub makes a new pull request that puts the old version back. Merge it. Your content was never part of the update, so nothing you wrote is lost.');
  return lines.join('\n');
}

export async function main(argv, { log = console.log, fetch: fetchFn = globalThis.fetch } = {}) {
  const [command, ...rest] = argv;
  const flag = (name) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (command === 'apply') {
    if (!flag('from')) throw new Error('Say where the newer copy is: --from <folder>');
    const done = await applyUpdate({ from: resolve(flag('from')), to: resolve(flag('to') ?? '.') });
    log(`Updated ${done.join(', ')}. Your content folder was not touched.`);
    return done;
  }
  if (command === 'summary') {
    const read = async (name) => (flag(name) ? readFile(flag(name), 'utf8').catch(() => '') : '');
    const text = summarize({ oldText: await read('old'), newText: await read('new'), fromVersion: flag('from-version'), toVersion: flag('to-version'), build: flag('build') ?? 'ok' });
    log(text);
    return text;
  }
  if (command === 'latest') {
    const latest = await latestVersion(fetchFn);
    log(latest ? `v${latest.version}` : '');
    return latest;
  }
  throw new Error('Use: apply, summary or latest');
}

export function fail(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) main(process.argv.slice(2)).catch(fail);
