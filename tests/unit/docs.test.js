import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFile, cp, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { SECTIONS } from '../../engine/schema.js';
import { DEFAULT_BASE, buildDocs, makeResolver } from '../../scripts/docs.mjs';
import { escapeHtml, highlight, inline, plain, render, slugify } from '../../scripts/docs-markdown.mjs';
import { GROUPS, GUIDES, pages } from '../../scripts/docs-pages.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/* ---------- the Markdown reader ---------- */

test('headings get unique anchors and are reported', () => {
  const headings = [];
  const html = render('# Title\n\n## Same\n\n## Same\n\n### `Code` & more ###\n', { headings });
  assert.match(html, /<h1 id="title">Title<\/h1>/);
  assert.match(html, /<h2 id="same">Same<a class="anchor" href="#same"/);
  assert.match(html, /id="same-2"/);
  assert.deepEqual(headings.map((h) => h.id), ['title', 'same', 'same-2', 'code-and-more']);
  assert.equal(slugify('!!!'), 'section');
});

test('inline text: code, bold, italic, links, images and bare addresses', () => {
  const link = (url, kind) => (kind === 'image' ? `/img/${url}` : url.replace('.md', '/'));
  assert.equal(inline('**b** and *i* and `a < b`'), '<strong>b</strong> and <em>i</em> and <code>a &lt; b</code>');
  assert.match(inline('[x](page.md) ![alt](p.png)', link), /<a href="page\/">x<\/a> <img src="\/img\/p.png" alt="alt" loading="lazy">/);
  assert.match(inline('[ext](https://example.net/a?b=1&c=2)'), /href="https:\/\/example.net\/a\?b=1&amp;c=2" rel="noopener"/);
  assert.match(inline('see https://example.net/x.'), /<a href="https:\/\/example.net\/x" rel="noopener">https:\/\/example.net\/x<\/a>\./);
  assert.equal(inline('a * b * c'), 'a * b * c');
  assert.equal(plain('**Hi** [there](x) ![pic](y) `code` <b>'), 'Hi there pic code');
  assert.doesNotMatch(plain('a <<b>script>x <scr<b>ipt>'), /[<>]/, 'no tag is ever rebuilt');
});

test('lists nest, number, wrap and hold tasks', () => {
  const html = render('- one\n  more words\n  - inner\n- two\n\n1. first\n2. second\n\n- [x] done\n- [ ] todo');
  assert.match(html, /<ul><li>one more words<ul><li>inner<\/li><\/ul><\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<input type="checkbox" disabled checked> done/);
  assert.match(html, /<input type="checkbox" disabled> todo/);
  assert.match(render('- a\n\n- b'), /<li>a<\/li><li>b<\/li>/);
  assert.match(render('- a\n1. b'), /<\/ul>\n<ol>/);
});

test('tables line up, escape pipes and keep alignment', () => {
  const html = render('| A | B | C |\n|:--|:-:|--:|\n| 1 | `x\\|y` | 3 |\n| only |');
  assert.match(html, /<th style="text-align:center">B<\/th>/);
  assert.match(html, /<td style="text-align:right">3<\/td>/);
  assert.match(html, /<code>x\|y<\/code>/);
  assert.match(html, /<td>only<\/td><td style="text-align:center"><\/td>/);
});

test('code blocks are escaped, coloured and copyable', () => {
  const html = render('```json\n{ "a": "<b>", "n": 3, "t": true }\n```\n\n~~~bash\n# comment\nnode scripts/x.mjs --flag\n~~~\n\n```\nplain <x>\n```');
  assert.match(html, /<span class="k">&quot;a&quot;<\/span>/);
  assert.match(html, /<span class="s">&quot;&lt;b&gt;&quot;<\/span>/);
  assert.match(html, /<span class="n">3<\/span>/);
  assert.match(html, /<span class="c"># comment<\/span>/);
  assert.match(html, /<span class="k">node<\/span> scripts\/x.mjs <span class="n">--flag<\/span>/);
  assert.match(html, /plain &lt;x&gt;/);
  assert.equal((html.match(/data-copy/g) ?? []).length, 3);
  assert.match(highlight('// hi\nconst a = 1;', 'javascript'), /<span class="c">\/\/ hi<\/span>\n<span class="k">const<\/span>/);
  assert.equal(highlight('<x>', 'unknown'), '&lt;x&gt;');
});

test('quotes become notes, tips, warnings or plain quotes', () => {
  assert.match(render('> **Tip:** do this'), /callout--tip"><strong class="callout__title">Tip<\/strong><p>do this<\/p>/);
  assert.match(render('> **Warning** careful'), /callout--warn/);
  assert.match(render('> **Note:** a\n> b'), /callout--note.*<p>a b<\/p>/s);
  assert.match(render('> just words'), /callout--quote"><p>just words<\/p>/);
});

test('rules, our own blocks and paragraphs; raw markup in text is escaped', () => {
  assert.match(render('one\ntwo\n\n---\n\n<div class="x">ok</div>'), /<p>one two<\/p>\n<hr>\n<div class="x">ok<\/div>/);
  const hostile = render('<img src=x onerror=alert(1)> and [a](javascript:alert(1)) "quoted"');
  assert.ok(!hostile.includes('<img'));
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});

/* ---------- the pages ---------- */

test('every section has a page, every guide exists, and nothing says "design" in a path', async () => {
  const list = await pages(ROOT);
  const paths = list.map((p) => p.path);
  for (const type of Object.keys(SECTIONS)) assert.ok(paths.includes(`reference/sections/${type}`), type);
  for (const [, path] of GUIDES) assert.ok(paths.includes(path), path);
  assert.equal(new Set(paths).size, paths.length, 'no two pages share an address');
  assert.ok(paths.every((p) => !/design/i.test(p)), 'Cloudflare challenges addresses with that word');
  assert.ok(list.every((p) => GROUPS.some(([id]) => id === p.group) && p.title && p.summary && p.md.startsWith('#') === (p.path !== '' || true)));
  const changelog = list.find((p) => p.path === 'help/changelog');
  assert.equal(changelog.title, 'Changelog');
  assert.match(changelog.md, /^# Changelog/);
});

test('links resolve by page path, by guide file name, to repository files, and are flagged when they miss', async () => {
  const list = await pages(ROOT);
  const resolve = makeResolver(list, ROOT);
  assert.equal(resolve('reference/sections.md', 'start/quick-start').url, '../../reference/sections/');
  assert.equal(resolve('02-publish-with-github.md#token', 'help/faq').url, '../../publish/github-pages/#token');
  assert.equal(resolve('../AGENTS.md', 'help/faq').url, '../../ai/build-with-ai/');
  assert.equal(resolve('docs/ai/reference.md', '').url, 'reference/site-file/');
  assert.equal(resolve('reference/styles', 'a/b').url, '../../reference/styles/');
  assert.equal(resolve('package.json', 'a').url, 'https://github.com/blaineam/lightpost/blob/main/package.json');
  assert.equal(resolve('llms.txt', 'a/b').url, '../../llms.txt');
  assert.equal(resolve('llms.txt', 'a', 'md').url, 'llms.txt');
  assert.equal(resolve('nope.md', '').missing, true);
  assert.equal(resolve('mailto:a@b.c', '').url, 'mailto:a@b.c');
  assert.equal(resolve('#x', '').url, '#x');
  assert.equal(resolve('llms.txt', '').url, './llms.txt');
});

test('the documentation builds with no broken links, and every page is complete', async () => {
  const out = await mkdtemp(join(tmpdir(), 'docs-'));
  try {
    const { broken, files, pages: count } = await buildDocs({ out, base: 'https://example.net/docs/' });
    assert.deepEqual(broken, []);
    assert.ok(count > 50 && files.length > count);
    const list = await pages(ROOT);
    for (const page of list) {
      const html = await readFile(join(out, page.path, 'index.html'), 'utf8');
      assert.match(html, /<title>.+<\/title>/);
      assert.match(html, /<meta name="description" content=".+">/);
      assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `${page.path} has one h1`);
      assert.ok(!/design/i.test(page.path));
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, `${page.path} has unique ids`);
      const md = await readFile(join(out, `${page.path || 'index'}.md`), 'utf8');
      assert.ok(md.length > 100);
    }
    // Home, a nested reference page and a guide.
    const home = await readFile(join(out, 'index.html'), 'utf8');
    assert.match(home, /class="hero"/);
    assert.match(home, /href="\.\/assets\/docs\.[0-9a-f]{12}\.css"/);
    const hero = await readFile(join(out, 'reference/sections/hero/index.html'), 'utf8');
    assert.match(hero, /href="\.\.\/\.\.\/\.\.\/assets\/docs\./);
    assert.match(hero, /aria-current="page"/);
    assert.match(hero, /class="toc"/);
    assert.match(hero, /rel="canonical" href="https:\/\/example.net\/docs\/reference\/sections\/hero\/"/);
    assert.match(hero, /class="pager"/);
    // Plain-text copies for AI assistants use absolute addresses.
    const llms = await readFile(join(out, 'llms.txt'), 'utf8');
    assert.match(llms, /^# Lightpost\n\n> /);
    assert.match(llms, /\[Welcome banner \(hero\)\]\(https:\/\/example.net\/docs\/reference\/sections\/hero\.md\)/);
    const everything = await readFile(join(out, 'llms-full.txt'), 'utf8');
    assert.ok(everything.length > 100000);
    assert.ok(!/\]\((?!https?:|mailto:|tel:|#)/.test(everything), 'no relative links in the plain-text copy');
    const md = await readFile(join(out, 'build/holiday-cheer.md'), 'utf8');
    assert.match(md, /\]\(https:\/\/example.net\/docs\/reference\/holiday-occasions\.md\)/);
    assert.match(await readFile(join(out, 'sitemap.xml'), 'utf8'), /<loc>https:\/\/example.net\/docs\/build\/selling\/<\/loc>/);
    // The search data has words, headings and addresses, and no markup.
    const search = (await readdir(join(out, 'assets'))).find((f) => f.startsWith('search.'));
    const rows = JSON.parse(await readFile(join(out, 'assets', search), 'utf8'));
    assert.ok(rows.length > 300);
    assert.ok(rows.every((r) => r.p && r.u !== undefined && r.x && !/<|#$/.test(r.x)));
    assert.ok(rows.some((r) => r.h === 'Site-wide search' && r.u === 'build/visitor-tools/#site-wide-search'));
    assert.ok((await stat(join(out, 'assets', search))).size < 600000);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('the reference pages follow the program, not a copy of it', async () => {
  const list = await pages(ROOT);
  const text = (path) => list.find((p) => p.path === path).md;
  assert.match(text('reference/styles'), /Lightpost has 960 ready-made styles/);
  assert.match(text('reference/layouts'), /`opening`/);
  assert.match(text('reference/holiday-occasions'), /`halloween`/);
  assert.match(text('reference/languages'), /`pt-BR`/);
  assert.match(text('reference/icons-and-backgrounds'), /`dusk`/);
  assert.match(text('reference/site-file'), /"themeSwitch"/);
  assert.match(text('reference/common-settings'), /`bgColor`/);
  assert.match(text('reference/page-style-and-menu'), /`floatLabel`/);
  assert.match(text('reference/goals-and-starters'), /`blank`/);
  assert.match(text('reference/sections/products'), /payment link/);
  assert.match(text('reference/sections/faq'), /Inside `items`,\*\* each item has/);
  assert.match(text('reference/command-line'), /ai\.mjs check/);
  assert.match(text(''), /\[Quick start\]\(start\/quick-start\.md\)/);
});

test('the docs script runs as a program, and a broken link is reported, and --check fails on it', async () => {
  const out = await mkdtemp(join(tmpdir(), 'docs-cli-'));
  try {
    const run = (...args) => spawnSync(process.execPath, ['scripts/docs.mjs', ...args], { cwd: ROOT, encoding: 'utf8' });
    const done = run('--out', out, '--base', 'https://example.net/docs', '--check');
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /pages, \d+ files written/);
    assert.match(await readFile(join(out, 'llms.txt'), 'utf8'), /\]\(https:\/\/example\.net\/docs\/start\/quick-start\.md\)/);
    // A copy of the guides with one bad link.
    const copy = await mkdtemp(join(tmpdir(), 'docs-root-'));
    await cp(join(ROOT, 'docs'), join(copy, 'docs'), { recursive: true });
    await cp(join(ROOT, 'AGENTS.md'), join(copy, 'AGENTS.md'));
    await cp(join(ROOT, 'CHANGELOG.md'), join(copy, 'CHANGELOG.md'));
    await appendFile(join(copy, 'docs/11-troubleshooting.md'), '\n[gone](nowhere.md)\n');
    const lenient = run('--out', out, '--root', copy);
    assert.equal(lenient.status, 0);
    assert.match(lenient.stderr, /Broken link on help\/troubleshooting: nowhere\.md/);
    assert.equal(run('--out', out, '--root', copy, '--check').status, 1);
    await rm(copy, { recursive: true, force: true });
    assert.equal(DEFAULT_BASE, 'https://wemiller.com/tools/lightpost/docs/');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('the generated guides in docs/ all appear in the menu', async () => {
  const files = (await readdir(join(ROOT, 'docs'))).filter((f) => f.endsWith('.md'));
  const used = new Set(GUIDES.map(([file]) => file.replace(/^docs\//, '')));
  for (const file of files) assert.ok(used.has(file), `${file} is missing from GUIDES`);
});
