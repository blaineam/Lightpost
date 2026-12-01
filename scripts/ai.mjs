#!/usr/bin/env node
// The command line an AI assistant (or anyone) uses to build a site with
// Pathlight. See AGENTS.md. No packages to install: only Node.js is needed.

import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';

import { STYLES, searchStyles } from '../engine/catalog.js';
import { GOALS, createFromDesign, sampleLeft } from '../engine/goals.js';
import { checkSite } from '../engine/health.js';
import { SECTIONS } from '../engine/schema.js';
import { normalizeSite, usedMediaIds, mediaPaths } from '../engine/model.js';
import { samplePath } from '../engine/samples.js';
import { findSecrets } from '../engine/secrets.js';
import { STARTERS, createStarter } from '../engine/starters.js';
import { cleanPhoto } from './photo.mjs';
import { isSiteLanguage, languageName } from '../engine/languages.js';
import { addDrafts, translatableStrings } from '../engine/translate.js';
import { reference } from './reference.mjs';
import { ENGINE_ROOT, isMain } from './build.mjs';

const HELP = `Build a website with Pathlight (read AGENTS.md first).

  node scripts/ai.mjs goals                      goals and their sample designs
  node scripts/ai.mjs start --goal ID --design ID --name "Name"
  node scripts/ai.mjs start --starter ID --name "Name"
  node scripts/ai.mjs photo PATH --id ID --alt "What it shows"
  node scripts/ai.mjs styles [words]             search the style library
  node scripts/ai.mjs reference                  every section and setting
  node scripts/ai.mjs translate CODE             the texts still to translate into a language (JSON)
  node scripts/ai.mjs translate CODE --apply FILE   add translations from a JSON file, marked as drafts
  node scripts/ai.mjs check                      find mistakes before building
  node scripts/ai.mjs tidy                       remove pictures nothing uses
  npm run build                                  make the website in dist/
  npm start                                      open the editor and preview

Add --force to "start" to replace a website that already has your work in it.`;

/** --key value pairs, and the words in between. */
export function parseArgs(argv) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) words.push(argv[i]);
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) flags[argv[i].slice(2)] = true;
    else flags[argv[i].slice(2)] = argv[++i];
  }
  return { flags, words };
}

const sitePath = (root) => join(root, 'content/site.json');

async function readSite(root) {
  try {
    return JSON.parse(await readFile(sitePath(root), 'utf8'));
  } catch (error) {
    throw new Error(`Could not read content/site.json: ${error.message}`);
  }
}

async function writeSite(root, site) {
  await mkdir(join(root, 'content/media'), { recursive: true });
  await writeFile(sitePath(root), `${JSON.stringify(site, null, 2)}\n`);
}

/** A site nobody has worked on yet: the one the template ships with. */
const untouched = (site) => site.meta?.name === 'My website' && !Object.keys(site.media ?? {}).length;

export async function startSite(root, { goal, design, starter, name, force }) {
  if (!name || name === true) throw new Error('Say what the website is called: --name "Name".');
  let site;
  if (starter) {
    if (!Object.hasOwn(STARTERS, starter)) throw new Error(`No starting point called “${starter}”. Choose one of: ${Object.keys(STARTERS).join(', ')}.`);
    site = createStarter(starter, name);
  } else {
    const wanted = GOALS.find((g) => g.id === goal);
    if (!wanted?.designs.some((d) => d.id === design)) throw new Error('Choose a --goal and a --design from “node scripts/ai.mjs goals”.');
    site = createFromDesign(goal, design, name);
  }
  const current = await readSite(root).catch(() => null);
  if (current && !untouched(current) && !force) throw new Error('content/site.json already has a website in it. Add --force only if the owner wants it replaced.');
  await writeSite(root, site);
  for (const media of Object.values(site.media)) {
    for (const file of media.files) await cp(join(ENGINE_ROOT, 'studio', samplePath(file.path)), join(root, 'content', file.path));
  }
  return site;
}

const LARGE = 500_000;

export async function addPhoto(root, from, { id, alt, decorative }) {
  const name = id && id !== true ? id : basename(String(from), extname(String(from))).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!from) throw new Error('Say which picture: node scripts/ai.mjs photo path/to/picture.jpg');
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name)) throw new Error('Give the picture a short --id using small letters, numbers and dashes.');
  if (!decorative && (!alt || alt === true)) throw new Error('Describe the picture with --alt "…", or add --decorative if it is only decoration.');
  const photo = cleanPhoto(new Uint8Array(await readFile(resolve(from))));
  const site = await readSite(root);
  const path = `media/${name}.${photo.ext}`;
  await mkdir(dirname(join(root, 'content', path)), { recursive: true });
  await writeFile(join(root, 'content', path), photo.bytes);
  site.media = { ...site.media, [name]: { kind: 'image', name: basename(from), alt: decorative ? '' : alt, decorative: Boolean(decorative), width: photo.width, height: photo.height, files: [{ path, width: photo.width, type: photo.type }] } };
  await writeSite(root, site);
  const warnings = [];
  if (photo.bytes.length > LARGE) warnings.push(`This picture is ${Math.round(photo.bytes.length / 1000)} KB. Ask for a smaller copy (about 1600 pixels wide), or add it in the editor, which makes small sizes by itself.`);
  return { id: name, width: photo.width, height: photo.height, warnings };
}

const show = (value) => JSON.stringify(value)?.slice(0, 60) ?? 'nothing';

/** Everything that was written but would silently be lost or altered. */
export function lostSettings(raw, clean, path = '', out = []) {
  if (Array.isArray(raw)) {
    if (!Array.isArray(clean)) {
      out.push(`${path}: is not a list here, so it was ignored.`);
      return out;
    }
    let kept = raw.map((item, i) => [item, i]);
    // Take unknown sections out first, so the rest still line up.
    if (path.endsWith('.sections')) {
      kept = kept.filter(([item, i]) => {
        const known = Object.hasOwn(SECTIONS, item?.type);
        if (!known) out.push(`${path}.${i}: there is no section called ${show(item?.type)}, so it was removed.`);
        return known;
      });
    }
    if (clean.length < kept.length) out.push(`${path}: ${kept.length - clean.length} item(s) were removed. Check types, limits and links.`);
    kept.slice(0, clean.length).forEach(([item, i], at) => lostSettings(item, clean[at], `${path}.${i}`, out));
  } else if (raw && typeof raw === 'object') {
    if (!clean || typeof clean !== 'object') out.push(`${path}: was ignored. Check its spelling and what it may contain.`);
    else if (Array.isArray(clean)) out.push(`${path}: must be a list, written in [ ].`);
    else {
      for (const [key, value] of Object.entries(raw)) {
        const here = path ? `${path}.${key}` : key;
        if (!(key in clean)) out.push(`${here}: there is no setting by this name, so it does nothing.`);
        else lostSettings(value, clean[key], here, out);
      }
    }
  } else if (raw !== clean && !(typeof raw === 'string' && typeof clean === 'string' && raw.trim().toLowerCase() === clean.toLowerCase())) {
    out.push(`${path}: ${show(raw)} is not allowed here and became ${show(clean)}.`);
  }
  return out;
}

/** Pictures the website no longer uses, listed or just lying in the folder. */
export async function unusedPictures(root, raw) {
  const site = normalizeSite(structuredClone(raw));
  const used = usedMediaIds(site);
  const entries = Object.keys(site.media).filter((id) => !used.has(id));
  const wanted = new Set(mediaPaths(site, used));
  const onDisk = await readdir(join(root, 'content/media')).catch(() => []);
  const files = onDisk.filter((name) => !name.startsWith('.')).map((name) => `media/${name}`).filter((path) => !wanted.has(path));
  return { entries, files };
}

/** Remove them, so nothing unwanted ends up in a public repository. */
export async function tidy(root) {
  const raw = await readSite(root);
  const unused = await unusedPictures(root, raw);
  for (const id of unused.entries) delete raw.media[id];
  for (const path of unused.files) await rm(join(root, 'content', path), { force: true });
  await writeSite(root, raw);
  return unused;
}

/**
 * For an AI assistant: the texts a language still needs, and a way to add them.
 * Added texts are marked as drafts for the owner to read over.
 */
export async function translateProject(root, code, flags = {}) {
  const raw = await readSite(root);
  const site = normalizeSite(structuredClone(raw));
  if (!isSiteLanguage(code)) throw new Error(`“${code}” is not a language Pathlight can publish in. See docs/ai/reference.md for the list.`);
  if (code === site.meta.language) throw new Error(`The site is already written in ${languageName(code)}. Set meta.language for the language the owner wrote it in.`);
  if (!flags.apply) {
    const done = site.translations[code] ?? {};
    const texts = translatableStrings(site).filter((x) => flags.all || !(done[x.key] ?? '').trim());
    return { language: code, name: languageName(code), from: site.meta.language, texts: texts.map((x) => ({ key: x.key, page: x.group, what: x.label, text: x.value, ...(done[x.key] && { translation: done[x.key] }) })) };
  }
  let given;
  try {
    given = JSON.parse(await readFile(flags.apply, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${flags.apply}: ${error.message}`);
  }
  // Either { key: text }, or the list this command printed with a translation added to each.
  const pairs = Array.isArray(given?.texts ?? given)
    ? (given.texts ?? given).map((x) => [x?.key, x?.translation])
    : Object.entries(given ?? {});
  const drafted = Object.fromEntries(pairs.filter(([k, v]) => typeof k === 'string' && typeof v === 'string'));
  raw.languages = [...new Set([...(Array.isArray(raw.languages) ? raw.languages : []), code])];
  const withLanguage = normalizeSite({ ...structuredClone(raw), languages: raw.languages });
  const added = addDrafts(withLanguage, code, drafted);
  if (flags.reviewed) withLanguage.drafts[code] = [];
  raw.translations = withLanguage.translations;
  raw.drafts = withLanguage.drafts;
  await writeSite(root, raw);
  return { language: code, added, skipped: pairs.length - added };
}

export async function checkProject(root) {
  const raw = await readSite(root);
  const clean = normalizeSite(structuredClone(raw));
  const errors = findSecrets(raw).map((kind) => `content/site.json holds what looks like a ${kind}. Remove it and revoke it.`);
  const warnings = [];
  errors.push(...lostSettings(raw, clean));
  const sizes = new Map();
  for (const path of mediaPaths(clean, usedMediaIds(clean))) {
    try {
      sizes.set(path, (await readFile(join(root, 'content', path))).length);
    } catch {
      errors.push(`content/${path} is missing. Add the picture with “node scripts/ai.mjs photo”.`);
    }
  }
  for (const problem of checkSite(clean, { sizes })) (problem.level === 'error' ? errors : warnings).push(problem.message);
  const samples = Object.entries(clean.media).filter(([id, m]) => m.sample && usedMediaIds(clean).has(id)).length;
  if (samples) warnings.push(`${samples} sample photo(s) are still in use. Replace them with the owner’s own before publishing, or ask whether to keep them.`);
  const words = sampleLeft(clean);
  if (words.length) warnings.push(`${words.length} sample sentence(s) are still on the site, for example: ${words.slice(0, 3).map((x) => `“${x.text}”`).join(' ')}`);
  const unused = await unusedPictures(root, raw);
  if (unused.entries.length || unused.files.length) warnings.push(`Pictures nothing uses are still in content/ (${Math.max(unused.entries.length, unused.files.length)}). Run “node scripts/ai.mjs tidy” if the owner does not want them kept.`);
  return { errors, warnings };
}

export async function run(argv, { root = ENGINE_ROOT, log = console.log } = {}) {
  const { flags, words } = parseArgs(argv);
  const [command, ...rest] = words;
  if (command === 'goals') {
    for (const g of GOALS) {
      log(`${g.id}: ${g.label}. ${g.note}`);
      for (const d of g.designs) log(`  --design ${d.id}  (${d.label}: ${d.note})`);
    }
    log(`Starting points for --starter: ${Object.entries(STARTERS).map(([id, s]) => `${id} (${s.label})`).join(', ')}`);
  } else if (command === 'start') {
    const site = await startSite(root, flags);
    log(`Started “${site.meta.name}” with sample words and photos. Now replace them with the owner’s own, then run: node scripts/ai.mjs check`);
  } else if (command === 'photo') {
    const added = await addPhoto(root, rest[0], flags);
    log(`Added “${added.id}” (${added.width} by ${added.height}). Use "${added.id}" in any image field.`);
    added.warnings.forEach((w) => log(`Warning: ${w}`));
  } else if (command === 'styles') {
    const found = searchStyles({ words: rest.join(' '), tag: '', mode: '' });
    for (const style of found.slice(0, 40)) log(style.id);
    log(`${found.length} of ${STYLES.length} styles match. Put one in design.theme.`);
  } else if (command === 'reference') {
    log(reference());
  } else if (command === 'tidy') {
    const gone = await tidy(root);
    log(`Removed ${gone.files.length} unused file(s) from content/media.`);
  } else if (command === 'translate') {
    const result = await translateProject(root, rest[0], flags);
    if (result.texts) {
      log(JSON.stringify(result, null, 2));
    } else {
      log(`Added ${result.added} text(s) to ${languageName(result.language)}${result.skipped ? `; skipped ${result.skipped} (unknown, empty or already translated)` : ''}.${flags.reviewed ? '' : ' They are marked as drafts: ask the owner to read them over in the editor (Settings, Languages) before publishing.'}`);
    }
  } else if (command === 'check') {
    const { errors, warnings } = await checkProject(root);
    errors.forEach((e) => log(`Error: ${e}`));
    warnings.forEach((w) => log(`Warning: ${w}`));
    log(errors.length ? `${errors.length} error(s) to fix.` : `No errors. ${warnings.length} warning(s).`);
    return errors.length ? 1 : 0;
  } else {
    log(HELP);
    return command && command !== 'help' ? 1 : 0;
  }
  return 0;
}

if (isMain(import.meta.url)) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
