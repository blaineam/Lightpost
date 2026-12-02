// An AI assistant builds with these, so they must be exact and safe.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { addPhoto, checkProject, lostSettings, parseArgs, run, startSite, tidy } from '../../scripts/ai.mjs';
import { build } from '../../scripts/build.mjs';
import { cleanPhoto } from '../../scripts/photo.mjs';
import { reference } from '../../scripts/reference.mjs';

const repo = new URL('../../', import.meta.url);
const folders = [];
after(() => Promise.all(folders.map((f) => rm(f, { recursive: true, force: true }))));

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-ai-'));
  folders.push(root);
  await mkdir(join(root, 'content/media'), { recursive: true });
  await cp(new URL('content/site.json', repo), join(root, 'content/site.json'));
  return root;
}
const read = async (root) => JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8'));
const say = () => {
  const lines = [];
  return { lines, log: (x) => lines.push(x), text: () => lines.join('\n') };
};

test('the reference matches the code', async () => {
  const saved = await readFile(new URL('docs/ai/reference.md', repo), 'utf8');
  assert.equal(saved, reference(), 'run: node scripts/reference.mjs --write');
});

test('the example in AGENTS.md is accepted word for word and builds', async () => {
  const agents = await readFile(new URL('AGENTS.md', repo), 'utf8');
  const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(agents)[1]);
  assert.deepEqual(lostSettings(example, normalizeSite(structuredClone(example))), []);
  const root = await project();
  await writeFile(join(root, 'content/site.json'), JSON.stringify(example));
  assert.deepEqual((await checkProject(root)).errors, []);
  await build({ root, out: join(root, 'dist'), env: {}, log: () => {} });
  assert.match(await readFile(join(root, 'dist/index.html'), 'utf8'), /Pots made/);
  for (const command of agents.match(/node scripts\/ai\.mjs \w+/g)) assert.match(command, /(goals|start|photo|check|tidy|styles|translate)$/);
});

test('starting a site brings its photos and will not overwrite real work', async () => {
  const root = await project();
  await assert.rejects(startSite(root, { goal: 'customers', design: 'restaurant-farmstand--terracotta' }), /--name/);
  await assert.rejects(startSite(root, { goal: 'customers', design: 'nope', name: 'N' }), /goals/);
  await assert.rejects(startSite(root, { starter: 'nope', name: 'N' }), /No starting point/);
  await startSite(root, { goal: 'customers', design: 'restaurant-farmstand--terracotta', name: 'Elm Café' });
  const site = await read(root);
  assert.equal(site.meta.name, 'Elm Café');
  const checked = await checkProject(root);
  assert.deepEqual(checked.errors, []);
  assert.ok(checked.warnings.some((w) => /sample photo/.test(w)) && checked.warnings.some((w) => /sample sentence/.test(w)));
  await assert.rejects(startSite(root, { starter: 'links', name: 'Other' }), /--force/);
  await startSite(root, { starter: 'links', name: 'Other', force: true });
  assert.equal((await read(root)).meta.name, 'Other');
  // A missing or broken file is simply started afresh.
  await rm(join(root, 'content/site.json'));
  await startSite(root, { starter: 'blank', name: 'Fresh' });
});

test('the check reports everything that would be quietly lost', async () => {
  const root = await project();
  await writeFile(join(root, 'content/site.json'), JSON.stringify({
    version: 1,
    meta: { name: 'N', tagline: 'x' },
    design: { theme: 'no-such-style', layout: 'wide' },
    brand: { colors: { primary: '#ABCDEF' } },
    social: { url: 'x' },
    pages: [{ title: 'Home', sections: [{ type: 'text', heading: 'a', colour: 'red' }, { type: 'carousel3d' }, { type: 'hero', layout: 'sideways', image: 'ghost' }] }],
    media: { ghost: { kind: 'image', alt: 'g', width: 1, height: 1, files: [{ path: 'media/ghost.webp', width: 1 }] } },
    token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
  }));
  const { errors } = await checkProject(root);
  const all = errors.join('\n');
  for (const part of [/looks like a/, /meta\.tagline: there is no setting/, /design\.theme: "no-such-style" is not allowed/, /design\.layout: "wide" is not allowed/, /social: must be a list/, /no section called "carousel3d"/, /colour: there is no setting/, /layout: "sideways" is not allowed/, /media\/ghost\.webp is missing/, /token: there is no setting/]) assert.match(all, part);
  assert.ok(!/primary/.test(all), 'letter case in a colour is not a loss');
  assert.deepEqual(lostSettings([1, 2], 'x', 'a'), ['a: is not a list here, so it was ignored.']);
  assert.deepEqual(lostSettings({ a: 1 }, 'x', 'b'), ['b: was ignored. Check its spelling and what it may contain.']);
  assert.deepEqual(lostSettings([1, 2], [1], 'c'), ['c: 1 item(s) were removed. Check types, limits and links.']);
  assert.deepEqual(lostSettings([null, 'x'], [], 'p.sections').length, 2);
  await writeFile(join(root, 'content/site.json'), '{ not json');
  await assert.rejects(checkProject(root), /Could not read/);
});

test('tidy removes only the pictures nothing uses', async () => {
  const root = await project();
  await startSite(root, { goal: 'customers', design: 'restaurant-farmstand--terracotta', name: 'N' });
  const before = await read(root);
  const hero = before.pages[0].sections[0].image;
  for (const page of before.pages) for (const s of page.sections) {
    if (s.type === 'media') s.image = '';
    if (s.type === 'gallery') s.items = [];
  }
  await writeFile(join(root, 'content/site.json'), JSON.stringify(before));
  await writeFile(join(root, 'content/media/stray.jpg'), 'x');
  await writeFile(join(root, 'content/media/.gitkeep'), '');
  assert.ok((await checkProject(root)).warnings.some((w) => /tidy/.test(w)));
  const gone = await tidy(root);
  assert.ok(gone.files.includes('media/stray.jpg') && gone.entries.length > 0);
  const after = await read(root);
  assert.deepEqual(Object.keys(after.media), [hero]);
  assert.ok(await readFile(join(root, 'content', after.media[hero].files[0].path)));
  await readFile(join(root, 'content/media/.gitkeep'));
  assert.deepEqual((await checkProject(root)).errors, []);
  assert.ok(!(await checkProject(root)).warnings.some((w) => /tidy/.test(w)));
  const out = say();
  assert.equal(await run(['tidy'], { root, log: out.log }), 0);
  assert.match(out.text(), /Removed 0/);
  await rm(join(root, 'content/media'), { recursive: true });
  assert.deepEqual((await tidy(root)).files, []);
});

/* ---------- pictures lose what cameras hide in them ---------- */

const bytes = (...parts) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const big = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const small = (n) => big(n).reverse();
const segment = (marker, body) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const exif = (orientation, little = false) => {
  const u16 = (n) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n) => (little ? small(n) : big(n));
  return [...bytes('Exif\0\0', little ? 'II' : 'MM'), ...u16(42), ...u32(8), ...u16(2), ...u16(0x010f), ...u16(2), ...u32(1), ...u32(0), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0, ...u32(0), ...bytes('SECRET-GPS')];
};
const jpegWith = (...extra) => bytes([0xff, 0xd8], segment(0xe0, [...bytes('JFIF\0')]), ...extra, segment(0xfe, [...bytes('SECRET-COMMENT')]), segment(0xc0, [8, 0, 30, 0, 40, 3]), [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
const has = (data, words) => Buffer.from(data).includes(words);

test('a JPEG keeps its picture and way up, and loses place and camera', () => {
  const out = cleanPhoto(jpegWith(segment(0xe1, exif(6)), segment(0xe1, [...bytes('http://ns.adobe.com/xap/1.0/\0SECRET-XMP')]), segment(0xe2, [...bytes('ICC_PROFILE\0KEEP-COLOUR')]), segment(0xed, [...bytes('SECRET-IPTC')])));
  assert.ok(!has(out.bytes, 'SECRET'));
  assert.ok(has(out.bytes, 'KEEP-COLOUR') && has(out.bytes, 'JFIF') && has(out.bytes, 'Exif'));
  assert.deepEqual([out.width, out.height, out.ext], [30, 40, 'jpg'], 'turned on its side');
  assert.equal(cleanPhoto(out.bytes).width, 30, 'the note about which way up survives');
  const upright = cleanPhoto(jpegWith(segment(0xe1, exif(1, true))));
  assert.ok(!has(upright.bytes, 'Exif') && upright.width === 40);
  assert.throws(() => cleanPhoto(bytes([0xff, 0xd8, 1, 2, 3, 4, 5])), /damaged/);
});

const chunk = (name, body) => [...big(body.length), ...bytes(name), ...body, 0, 0, 0, 0];
const riff = (name, body) => [...bytes(name), ...small(body.length), ...body, ...(body.length % 2 ? [0] : [])];
const webpFile = (...chunks) => {
  const body = [...bytes('WEBP'), ...chunks.flat()];
  return bytes('RIFF', small(body.length), body);
};

test('a JPEG with camera notes but no direction is treated as upright', () => {
  const noDirection = [...bytes('Exif\0\0', 'MM'), 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0];
  const out = cleanPhoto(jpegWith(segment(0xe1, noDirection)));
  assert.deepEqual([out.width, has(out.bytes, 'Exif')], [40, false]);
});

test('PNG and WebP lose their hidden notes too', () => {
  const png = cleanPhoto(bytes([0x89], 'PNG\r\n', [0x1a, 0x0a], chunk('IHDR', [...big(64), ...big(48), 8, 6, 0, 0, 0]), chunk('eXIf', [...bytes('SECRET')]), chunk('tEXt', [...bytes('SECRET')]), chunk('IDAT', [1, 2]), chunk('IEND', [])));
  assert.ok(!has(png.bytes, 'SECRET') && has(png.bytes, 'IDAT'));
  assert.deepEqual([png.width, png.height], [64, 48]);

  const extended = cleanPhoto(webpFile(riff('VP8X', [0x2c, 0, 0, 0, 99, 0, 0, 49, 0, 0]), riff('VP8 ', [0, 0, 0, 0, 0, 0, 100, 0, 50, 0]), riff('EXIF', [...bytes('SECRET!')]), riff('XMP ', [...bytes('SECRET')])));
  assert.ok(!has(extended.bytes, 'SECRET'));
  assert.deepEqual([extended.width, extended.height], [100, 50]);
  assert.equal(extended.bytes[20] & 0x0c, 0, 'flags no longer promise the removed notes');
  assert.equal(new DataView(extended.bytes.buffer).getUint32(4, true), extended.bytes.length - 8);

  assert.deepEqual([cleanPhoto(webpFile(riff('VP8 ', [0, 0, 0, 0, 0, 0, 20, 0, 10, 0]))).width], [20]);
  const bits = (30 - 1) | ((15 - 1) << 14);
  const lossless = cleanPhoto(webpFile(riff('VP8L', [0x2f, ...small(bits)])));
  assert.deepEqual([lossless.width, lossless.height], [30, 15]);
  assert.throws(() => cleanPhoto(bytes('GIF89a......')), /JPEG, PNG or WebP/);
});

test('adding a photo needs a description and records its size', async () => {
  const root = await project();
  const source = join(root, 'My Shop Front.jpg');
  await writeFile(source, jpegWith(segment(0xe1, exif(1))));
  await assert.rejects(addPhoto(root, '', {}), /which picture/i);
  await assert.rejects(addPhoto(root, source, {}), /--alt/);
  await assert.rejects(addPhoto(root, source, { alt: true }), /--alt/);
  await assert.rejects(addPhoto(root, source, { id: '../x', alt: 'a' }), /--id/);
  const added = await addPhoto(root, source, { alt: 'The shop front' });
  assert.deepEqual([added.id, added.width, added.warnings], ['my-shop-front', 40, []]);
  assert.ok(!has(await readFile(join(root, 'content/media/my-shop-front.jpg')), 'SECRET'));
  await writeFile(source, bytes([...jpegWith()], new Array(600_000).fill(0)));
  const large = await addPhoto(root, source, { id: 'texture', decorative: true });
  assert.match(large.warnings[0], /smaller copy/);
  const site = normalizeSite(await read(root));
  assert.equal(site.media.texture.decorative, true);
  assert.equal(site.media['my-shop-front'].alt, 'The shop front');
});

test('the command line explains itself and reports failure', async () => {
  const root = await project();
  assert.deepEqual(parseArgs(['photo', 'a.jpg', '--alt', 'x', '--decorative', '--force']), { words: ['photo', 'a.jpg'], flags: { alt: 'x', decorative: true, force: true } });
  const out = say();
  assert.equal(await run([], { root, log: out.log }), 0);
  assert.equal(await run(['help'], { root, log: out.log }), 0);
  assert.equal(await run(['wat'], { root, log: out.log }), 1);
  assert.equal(await run(['goals'], { root, log: out.log }), 0);
  assert.equal(await run(['styles', 'dark'], { root, log: out.log }), 0);
  assert.equal(await run(['reference'], { root, log: out.log }), 0);
  assert.equal(await run(['start', '--starter', 'business', '--name', 'N'], { root, log: out.log }), 0);
  const source = join(root, 'p.jpg');
  await writeFile(source, bytes([...jpegWith()], new Array(600_000).fill(0)));
  assert.equal(await run(['photo', source, '--alt', 'a'], { root, log: out.log }), 0);
  assert.equal(await run(['check'], { root, log: out.log }), 0);
  assert.match(out.text(), /960 styles match|styles match/);
  assert.match(out.text(), /Warning: This picture is/);
  assert.match(out.text(), /No errors/);
  await writeFile(join(root, 'content/site.json'), JSON.stringify({ nonsense: 1 }));
  assert.equal(await run(['check'], { root, log: out.log }), 1);
});

test('the scripts run on their own', () => {
  const node = (...args) => spawnSync(process.execPath, args, { cwd: new URL('../../', import.meta.url), encoding: 'utf8' });
  const help = node('scripts/ai.mjs', 'help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /AGENTS\.md/);
  const bad = node('scripts/ai.mjs', 'start');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--name/);
  assert.match(node('scripts/reference.mjs').stdout, /# Lightpost reference/);
  assert.equal(node('scripts/reference.mjs', '--write').status, 0);
});

test('an assistant can list the texts a language needs and add its drafts', async () => {
  const { translateProject } = await import('../../scripts/ai.mjs');
  const root = await project();
  await writeFile(join(root, 'content/site.json'), JSON.stringify({ meta: { name: 'Juniper', language: 'en' }, pages: [{ id: 'home', title: 'Home', sections: [{ type: 'hero', id: 's1', heading: 'Hello', text: 'Welcome', buttons: [] }] }] }));
  await assert.rejects(translateProject(root, 'klingon'), /not a language/);
  await assert.rejects(translateProject(root, 'en'), /already written in English/);
  const todo = await translateProject(root, 'es');
  assert.equal(todo.name, 'Español');
  assert.deepEqual(todo.texts.slice(0, 2), [{ key: 'page.home.title', page: 'Home', what: 'Page title', text: 'Home' }, { key: 's1.heading', page: 'Home', what: 'Welcome banner: Heading', text: 'Hello' }]);
  // Their answers, as the list the command printed with a translation on each, or as a plain object.
  const answers = join(root, 'es.json');
  await writeFile(answers, JSON.stringify({ texts: [{ key: 'page.home.title', translation: 'Inicio' }, { key: 's1.heading', translation: 'Hola' }, { key: 'nope', translation: 'x' }, { key: 's1.text' }, 7] }));
  const done = await translateProject(root, 'es', { apply: answers });
  assert.deepEqual([done.added, done.skipped], [2, 3]);
  const site = await read(root);
  assert.deepEqual(site.languages, ['es']);
  assert.deepEqual(site.translations.es, { 'page.home.title': 'Inicio', 's1.heading': 'Hola' });
  assert.deepEqual(site.drafts.es, ['page.home.title', 's1.heading']);
  // What is left, and everything with --all.
  assert.deepEqual((await translateProject(root, 'es')).texts.map((x) => x.key), ['s1.text']);
  assert.equal((await translateProject(root, 'es', { all: true })).texts.find((x) => x.key === 's1.heading').translation, 'Hola');
  // Existing work is not replaced; --reviewed says the owner has read the drafts.
  await writeFile(answers, JSON.stringify({ 's1.heading': 'Otra', 's1.text': 'Bienvenido' }));
  assert.equal((await translateProject(root, 'es', { apply: answers, reviewed: true })).added, 1);
  const after = await read(root);
  assert.equal(after.translations.es['s1.heading'], 'Hola');
  assert.deepEqual(after.drafts.es, []);
  await writeFile(answers, 'not json');
  await assert.rejects(translateProject(root, 'es', { apply: answers }), /Could not read/);
  await writeFile(answers, 'null');
  assert.equal((await translateProject(root, 'es', { apply: answers })).added, 0);
  // As a command.
  const lines = [];
  assert.equal(await run(['translate', 'fr'], { root, log: (x) => lines.push(x) }), 0);
  assert.equal(JSON.parse(lines[0]).language, 'fr');
  await writeFile(answers, JSON.stringify({ 's1.heading': 'Bonjour' }));
  lines.length = 0;
  await run(['translate', 'fr', '--apply', answers], { root, log: (x) => lines.push(x) });
  assert.match(lines[0], /^Added 1 text\(s\) to Français\. They are marked as drafts/);
  await writeFile(answers, JSON.stringify({ 's1.text': 'Bienvenue', 'zz': 'x' }));
  lines.length = 0;
  await run(['translate', 'fr', '--apply', answers, '--reviewed'], { root, log: (x) => lines.push(x) });
  assert.match(lines[0], /^Added 1 text\(s\) to Français; skipped 1 \(unknown, empty or already translated\)\.$/);
});
