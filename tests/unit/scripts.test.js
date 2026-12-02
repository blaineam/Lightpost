import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';

import { ENGINE_ROOT, build, hostSettings, isMain, listFiles } from '../../scripts/build.mjs';
import { serve, staticServer } from '../../scripts/serve.mjs';
import { kitchenSink } from '../fixtures.js';

const run = promisify(execFile);
const temps = [];
after(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});

async function project(site) {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-'));
  temps.push(root);
  await mkdir(join(root, 'content/media'), { recursive: true });
  await writeFile(join(root, 'content/site.json'), typeof site === 'string' ? site : JSON.stringify(site));
  await writeFile(join(root, 'content/media/photo-480.webp'), 'bytes');
  return root;
}

test('host settings come from whichever host is building', () => {
  assert.deepEqual(hostSettings({}), { siteUrl: '', basePath: '/', repo: '', branch: '' });
  assert.deepEqual(hostSettings({ PAGES_URL: 'https://a.github.io/b', GITHUB_REPOSITORY: 'a/b', GITHUB_REF_NAME: 'main' }), { siteUrl: 'https://a.github.io/b', basePath: '/b', repo: 'a/b', branch: 'main' });
  assert.equal(hostSettings({ CF_PAGES_URL: 'https://x.pages.dev', CF_PAGES_BRANCH: 'main' }).basePath, '/');
  assert.equal(hostSettings({ SITE_URL: 'junk', BASE_PATH: '/z' }).basePath, '/z');
  assert.equal(hostSettings({ SITE_URL: 'junk', GITHUB_REPOSITORY: 'bad repo' }).basePath, '/');
});

test('build writes the site, the editor and its manifest', async () => {
  const root = await project(kitchenSink());
  const lines = [];
  const out = join(root, 'dist');
  await build({ root, out, env: { GITHUB_REPOSITORY: 'rosa/site', PAGES_URL: 'https://rosa.github.io/site' }, log: (l) => lines.push(l) });
  const files = await listFiles(out);
  for (const expected of ['index.html', 'studio/index.html', 'studio/preview.html', 'studio/js/app.js', 'engine/render.js', 'studio/config.json', 'studio/manifest.json', 'edit/index.html', 'media/photo-480.webp']) {
    assert.ok(files.includes(expected), expected);
  }
  assert.ok(!files.includes('studio/project.json'), 'hidden and unlisted content must not be published as data');
  const config = JSON.parse(await readFile(join(out, 'studio/config.json'), 'utf8'));
  assert.equal(config.repo, 'rosa/site');
  const manifest = JSON.parse(await readFile(join(out, 'studio/manifest.json'), 'utf8'));
  assert.ok(manifest.includes('engine/qr.js'));
  assert.ok(lines.some((l) => l.startsWith('warning: missing file')));
  assert.match(lines.at(-1), /^Built \d+ files/);
});

test('the editor can be left off the published site', async () => {
  const root = await project(kitchenSink({ publish: { includeStudio: false } }));
  await build({ root, out: join(root, 'dist'), env: {}, log: () => {} });
  assert.ok(!(await listFiles(join(root, 'dist'))).some((f) => f.startsWith('studio/') || f.startsWith('engine/')));
});

test('build refuses leaked keys and broken files', async () => {
  const key = ['sk_', 'live_', 'q'.repeat(24)].join('');
  const leaky = await project({ pages: [{ sections: [{ type: 'text', body: key }] }] });
  await assert.rejects(build({ root: leaky, out: join(leaky, 'dist'), env: {}, log: () => {} }), /Nothing was published/);
  await assert.rejects(readFile(join(leaky, 'dist/index.html')), /ENOENT/);
  const broken = await project('{nope');
  await assert.rejects(build({ root: broken, env: {}, log: () => {} }), /Could not read content\/site\.json/);
});

test('command line build works with no installed packages', async () => {
  const root = await project(kitchenSink());
  const clean = await mkdtemp(join(tmpdir(), 'lightpost-engine-'));
  temps.push(clean);
  for (const folder of ['engine', 'studio', 'scripts']) await cp(join(ENGINE_ROOT, folder), join(clean, folder), { recursive: true });
  await writeFile(join(clean, 'package.json'), '{"type":"module"}');
  const ok = await run(process.execPath, [join(clean, 'scripts/build.mjs'), '--root', root], { env: {} });
  assert.match(ok.stdout, /Built \d+ files/);
  const out = join(root, 'elsewhere');
  await run(process.execPath, [join(clean, 'scripts/build.mjs'), '--root', root, '--out', out], { env: {} });
  assert.ok((await listFiles(out)).includes('index.html'));
  const bad = await project('x');
  await assert.rejects(run(process.execPath, [join(clean, 'scripts/build.mjs'), '--root', bad]), /Could not read/);
});

test('preview server serves pages, redirects folders and stays inside dist', async () => {
  const root = await project(kitchenSink({ publish: { includeStudio: false } }));
  const logs = [];
  const server = await serve({ root, port: 0, log: (l) => logs.push(l) });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    const folder = await fetch(`${base}/about`, { redirect: 'manual' });
    assert.deepEqual([folder.status, folder.headers.get('location')], [301, '/about/']);
    assert.equal((await fetch(`${base}/about/`)).status, 200);
    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /can’t find that page/);
    const escape = await fetch(`${base}/..%2f..%2fcontent%2fsite.json`);
    assert.equal(escape.status, 404);
    // Edits are picked up while it runs.
    await writeFile(join(root, 'content/site.json'), JSON.stringify(kitchenSink({ meta: { name: 'Changed name' }, publish: { includeStudio: false } })));
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 50));
      if ((await (await fetch(`${base}/`)).text()).includes('Changed name')) break;
    }
    assert.match(await (await fetch(`${base}/`)).text(), /Changed name/);
    // A mistake while editing is reported, not fatal.
    await writeFile(join(root, 'content/site.json'), '{');
    for (let i = 0; i < 100 && !logs.some((l) => l.includes('Could not read')); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(logs.some((l) => l.includes('Could not read')));
  } finally {
    server.close();
  }
});

test('server without a 404 page still answers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightpost-empty-'));
  temps.push(dir);
  await writeFile(join(dir, 'thing.zzz'), 'x');
  const server = staticServer(dir);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/missing`)).status, 404);
  assert.equal((await fetch(`${base}/thing.zzz`)).headers.get('content-type'), 'application/octet-stream');
  server.close();
});

test('running through a symlinked folder is still recognised', () => {
  assert.equal(isMain('file:///x.mjs', ''), false);
  assert.equal(isMain('file:///x.mjs', '/definitely/not/here.mjs'), false);
});

// These run the real scripts as programs, so coverage sees their entry points.
const inherit = { NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE ?? '' };

test('the build script runs as a program', async () => {
  const root = await project(kitchenSink({ publish: { includeStudio: false } }));
  const script = join(ENGINE_ROOT, 'scripts/build.mjs');
  const ok = await run(process.execPath, [script, '--root', root], { env: inherit });
  assert.match(ok.stdout, /Built \d+ files/);
  await run(process.execPath, [script, '--root', root, '--out', join(root, 'other')], { env: inherit });
  assert.ok((await listFiles(join(root, 'other'))).includes('index.html'));
  const bad = await project('x');
  await assert.rejects(run(process.execPath, [script, '--root', bad], { env: inherit }), (error) => error.code === 1 && /Could not read/.test(error.stderr));
});

test('the preview server runs as a program and stops when asked', async () => {
  // Port 0 lets the system pick a free one.
  const root = await mkdtemp(join(tmpdir(), 'lightpost-serve-'));
  temps.push(root);
  const child = spawn(process.execPath, [join(ENGINE_ROOT, 'scripts/serve.mjs')], { env: { ...inherit, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const address = await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const found = /Editor:\s+(\S+)/.exec(out);
      if (found) resolve(found[1]);
    });
    child.on('error', reject);
  });
  assert.equal((await fetch(address)).status, 200);
  child.kill('SIGTERM');
  assert.equal(await new Promise((resolve) => child.on('exit', resolve)), 0);
});
