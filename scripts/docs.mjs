#!/usr/bin/env node
// Builds the documentation site: plain HTML with search, a light and dark
// theme and a menu, plus plain-text copies for AI assistants (llms.txt,
// llms-full.txt and a .md file beside every page).
//
//   node scripts/docs.mjs [--out docs-site] [--base https://example.com/docs/] [--root folder] [--check]
//
// The pages are the guides in docs/ and reference pages made from the same
// definitions the editor uses. Nothing here needs a package.

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import { DOCS_CSS, DOCS_JS, THEME_JS } from './docs-assets.mjs';
import { escapeHtml, plain, render } from './docs-markdown.mjs';
import { GROUPS, GUIDES, pages as collectPages } from './docs-pages.mjs';
import { ENGINE_ROOT, isMain } from './build.mjs';

export const DEFAULT_BASE = 'https://wemiller.com/tools/pathlight/docs/';
const REPO = 'https://github.com/blaineam/pathlight/blob/main/';
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** From one page's folder to another page, as a relative address. */
const toPage = (from, to) => {
  const up = from ? '../'.repeat(from.split('/').length) : '';
  return `${up}${to}${to ? '/' : ''}` || './';
};

/**
 * Finds where a Markdown link goes. Written guides link to each other by file
 * name; generated pages link by page path. Returns {url, missing}.
 */
export function makeResolver(list, root = ENGINE_ROOT) {
  const byPath = new Map(list.map((p) => [p.path, p]));
  const byFile = new Map(GUIDES.map(([file, path]) => [basename(file), path]));
  byFile.set('reference.md', 'reference/site-file');
  return (target, from, mode = 'html') => {
    if (/^(https?:|mailto:|tel:|#|data:)/.test(target)) return { url: target };
    if (/^(llms\.txt|llms-full\.txt|sitemap\.xml)$/.test(target)) return { url: mode === 'md' ? target : `${from ? '../'.repeat(from.split('/').length) : './'}${target}` };
    const [file, fragment] = target.split('#');
    const tail = fragment ? `#${fragment}` : '';
    const name = file.replace(/^(\.\.?\/)+/, '').replace(/^docs\//, '').replace(/^ai\/reference\.md$/, 'reference.md');
    let path;
    if (file.endsWith('.md')) path = byPath.has(name.replace(/\.md$/, '')) ? name.replace(/\.md$/, '') : byFile.get(basename(file));
    else if (byPath.has(name.replace(/\/$/, ''))) path = name.replace(/\/$/, '');
    if (path !== undefined) return { url: mode === 'md' ? `${path}.md${tail}` : `${toPage(from, path)}${tail}` };
    const repoFile = file.replace(/^(\.\.?\/)+/, '');
    if (repoFile && existsSync(join(root, repoFile))) return { url: `${REPO}${repoFile}` };
    return { url: target, missing: true };
  };
}

const icon = {
  logo: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9.300 7 12 4.500 14.700 7z" fill="currentColor"/><rect x="9.500" y="7" width="5" height="5" rx="1" fill="currentColor"/><path d="M8.500 13.500h7M12 13.500V20M9.500 20h5" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" fill="none"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  theme: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  github: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"/></svg>',
};

/** One finished HTML page. */
function layout({ page, list, base, assets, headings, body, prev, next, link }) {
  const here = page.path;
  const root = here ? '../'.repeat(here.split('/').length) : './';
  const nav = GROUPS.map(([id, label]) => {
    const members = list.filter((p) => p.group === id && p.path);
    if (!members.length) return '';
    const item = (p) => `<li><a href="${toPage(here, p.path)}"${p.path === here ? ' aria-current="page"' : ''}>${escapeHtml(p.title)}</a></li>`;
    const top = members.filter((p) => !p.parent).map((p) => {
      const kids = members.filter((k) => k.parent === p.path);
      if (!kids.length) return item(p);
      const open = here === p.path || kids.some((k) => k.path === here);
      return `<li><details${open ? ' open' : ''}><summary><a href="${toPage(here, p.path)}"${p.path === here ? ' aria-current="page"' : ''}>${escapeHtml(p.title)}</a></summary><ul>${kids.map(item).join('')}</ul></details></li>`;
    });
    return `<section class="nav__group"><h2>${escapeHtml(label)}</h2><ul>${top.join('')}</ul></section>`;
  }).join('');
  const toc = headings.filter((h) => h.level === 2 || h.level === 3);
  const title = page.home ? 'Pathlight documentation' : `${plain(page.title)} · Pathlight docs`;
  const canonical = `${base}${page.path}${page.path ? '/' : ''}`;
  const crumbs = page.home ? '' : `<nav class="crumbs" aria-label="Breadcrumb"><a href="${root}">Docs</a><span aria-hidden="true">/</span><span>${escapeHtml(GROUPS.find(([id]) => id === page.group)?.[1] ?? '')}</span></nav>`;
  const edit = page.source ? `${REPO}${page.source}` : `${REPO}scripts/docs-pages.mjs`;
  const home = page.home;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(plain(page.summary))}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<link rel="alternate" type="text/markdown" href="${escapeHtml(`${base}${page.path || 'index'}.md`)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(plain(page.summary))}">
<meta property="og:type" content="article">
<meta name="color-scheme" content="light dark">
<script src="${root}assets/${assets.theme}"></script>
<link rel="stylesheet" href="${root}assets/${assets.css}">
</head>
<body data-root="${root}" data-search="${root}assets/${assets.search}">
<a class="skip" href="#main">Skip to the page</a>
<header class="top">
  <button class="top__menu" type="button" data-menu aria-label="Menu" aria-expanded="false" aria-controls="nav">${icon.menu}</button>
  <a class="top__brand" href="${root}">${icon.logo}<span>Pathlight <b>docs</b></span></a>
  <button class="top__search" type="button" data-search-open aria-label="Search the documentation">${icon.search}<span>Search</span><kbd>/</kbd></button>
  <a class="top__link" href="https://wemiller.com/tools/pathlight/" rel="noopener">Try the editor</a>
  <a class="top__icon" href="https://github.com/blaineam/pathlight" rel="noopener" aria-label="Pathlight on GitHub">${icon.github}</a>
  <button class="top__icon" type="button" data-theme aria-label="Switch between light and dark">${icon.theme}</button>
</header>
<div class="shell${home ? ' shell--home' : ''}">
  <nav class="nav" id="nav" aria-label="Documentation">${nav}</nav>
  <main id="main" class="doc">
    ${crumbs}
    ${home ? `<div class="hero"><p class="hero__eyebrow">Documentation</p><h1>Build a website you are proud of.</h1><p class="hero__lede">Everything about Pathlight, for people who have never made a website, people who like to see every setting, and AI assistants asked to build one.</p><div class="hero__actions"><a class="btn btn--primary" href="${toPage(here, 'start/quick-start')}">Quick start</a><a class="btn" href="${toPage(here, 'ai/build-with-ai')}">Build with AI</a><a class="btn" href="${toPage(here, 'reference/site-file')}">Reference</a></div></div>` : ''}
    <article class="prose">
      ${home ? body.replace(/^<h1[^>]*>.*?<\/h1>/, '') : `${body}`}
    </article>
    ${home ? '' : `<footer class="doc__foot">
      <p><a href="${escapeHtml(edit)}" rel="noopener">Edit this page on GitHub</a> · <a href="${root}${here || 'index'}.md">View as Markdown</a> · <a href="${root}llms.txt">llms.txt</a></p>
      <nav class="pager" aria-label="Previous and next">${prev ? `<a class="pager__prev" href="${toPage(here, prev.path)}"><small>Previous</small><span>${escapeHtml(prev.title)}</span></a>` : '<span></span>'}${next ? `<a class="pager__next" href="${toPage(here, next.path)}"><small>Next</small><span>${escapeHtml(next.title)}</span></a>` : '<span></span>'}</nav>
    </footer>`}
  </main>
  ${toc.length > 2 && !home ? `<aside class="toc" aria-label="On this page"><h2>On this page</h2><ul>${toc.map((h) => `<li class="toc__${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`).join('')}</ul></aside>` : '<span></span>'}
</div>
<footer class="site-foot"><p>Pathlight is free and open source (AGPL-3.0). <a href="https://github.com/blaineam/pathlight" rel="noopener">Source</a> · <a href="${root}llms.txt">For AI assistants</a></p></footer>
<dialog class="finder" data-finder aria-label="Search the documentation">
  <form method="dialog" data-finder-form>
    <label class="finder__label" for="finder-input">Search the documentation</label>
    <input id="finder-input" type="search" autocomplete="off" placeholder="Search…" data-finder-input>
    <ul class="finder__list" data-finder-list></ul>
    <p class="finder__status" role="status" data-finder-status></p>
    <button class="finder__close" type="button" data-finder-close>Close</button>
  </form>
</dialog>
<script src="${root}assets/${assets.js}" defer></script>
</body>
</html>
`;
}

/** The Markdown copy of a page, with links that work away from this site. */
function standalone(page, base, resolveLink) {
  const md = page.md.replace(/\]\(([^)\s]+)\)/g, (m, target) => `](${resolveLink(target, page.path, 'md').url.replace(/^(?!https?:|mailto:|tel:|#)(.*)$/, (u) => `${base}${u}`)})`);
  return `${md.replace(/\s+$/, '')}\n`;
}

/** The search index: every section of every page. */
function searchIndex(built) {
  const out = [];
  for (const { page, html, headings } of built) {
    const chunks = html.split(/(?=<h[23] id=)/);
    chunks.forEach((chunk, n) => {
      const id = /^<h[23] id="([^"]+)"/.exec(chunk)?.[1];
      const text = plain(chunk.replace(/^<h[23][^>]*>.*?<\/h[23]>/, ' ').replace(/<figure class="code"[^>]*>/g, ' ').replace(/<\/(p|li|tr|h\d|figure)>/g, ' '));
      const heading = n === 0 ? '' : headings.find((h) => h.id === id)?.text ?? '';
      if (!text) return;
      out.push({ p: plain(page.title), g: GROUPS.find(([g]) => g === page.group)?.[1] ?? '', h: heading, u: `${page.path}${page.path ? '/' : ''}${id ? `#${id}` : ''}`, x: text.slice(0, 700) });
    });
  }
  return out;
}

const lines = (list, base, extra = '') => GROUPS.map(([id, label]) => {
  const members = list.filter((p) => p.group === id && p.path);
  return members.length ? `## ${label}\n\n${members.map((p) => `- [${plain(p.title)}](${base}${p.path}.md): ${plain(p.summary)}`).join('\n')}` : '';
}).filter(Boolean).join('\n\n') + extra;

/**
 * Builds everything.
 * @returns {Promise<{files: string[], broken: {page: string, target: string}[], pages: number}>}
 */
export async function buildDocs({ out = join(ENGINE_ROOT, 'docs-site'), base = DEFAULT_BASE, root = ENGINE_ROOT } = {}) {
  const list = await collectPages(root);
  const resolveLink = makeResolver(list, root);
  const broken = [];
  const built = [];
  for (const page of list) {
    const headings = [];
    const html = render(page.md, {
      headings,
      link: (target) => {
        const found = resolveLink(target, page.path, 'html');
        if (found.missing) broken.push({ page: page.path || 'index', target });
        return found.url;
      },
    });
    built.push({ page, html, headings });
  }
  // Pages that appear in the order of the menu, for previous and next.
  const flat = list.filter((p) => p.path);
  const css = DOCS_CSS;
  const assets = { css: `docs.${hash(css)}.css`, js: `docs.${hash(DOCS_JS)}.js`, theme: `theme.${hash(THEME_JS)}.js`, search: '' };
  const index = searchIndex(built);
  const searchText = JSON.stringify(index);
  assets.search = `search.${hash(searchText)}.json`;

  await rm(out, { recursive: true, force: true });
  const files = [];
  const write = async (name, content) => {
    const file = join(out, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    files.push(name);
  };
  await write(`assets/${assets.css}`, css);
  await write(`assets/${assets.js}`, DOCS_JS);
  await write(`assets/${assets.theme}`, THEME_JS);
  await write(`assets/${assets.search}`, searchText);

  for (const { page, html, headings } of built) {
    const at = flat.findIndex((p) => p.path === page.path);
    const prev = at > 0 ? flat[at - 1] : null;
    const next = at >= 0 && at < flat.length - 1 ? flat[at + 1] : null;
    const doc = layout({ page, list, base, assets, headings, body: html, prev: page.home ? null : prev, next: page.home ? null : next });
    await write(page.path ? `${page.path}/index.html` : 'index.html', doc);
    const header = `<!-- ${plain(page.title)} · ${base}${page.path}${page.path ? '/' : ''} -->\n\n`;
    await write(`${page.path || 'index'}.md`, header + standalone(page, base, resolveLink));
  }

  const intro = 'Pathlight is a free, open-source (AGPL-3.0) website builder. One file, content/site.json, and the pictures in content/media/ become a fast, accessible static website that publishes to GitHub Pages, Cloudflare or Amazon S3. An AI assistant can build a whole site with it by following the rules in the first AI page below.';
  await write('llms.txt', `# Pathlight\n\n> ${intro}\n\nEvery page is Markdown. The whole documentation as one file: [llms-full.txt](${base}llms-full.txt).\n\n${lines(list, base)}\n\n## Optional\n\n- [Full documentation in one file](${base}llms-full.txt): every page, in order\n- [Source code](https://github.com/blaineam/pathlight): AGPL-3.0\n`);
  const full = list.filter((p) => p.path).map((p) => `# ${plain(p.title)}\n\nSource: ${base}${p.path}/\n\n${standalone(p, base, resolveLink).replace(/^# .*\n+/, '')}`).join('\n\n---\n\n');
  await write('llms-full.txt', `# Pathlight documentation\n\n> ${intro}\n\n---\n\n${full}`);
  await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map((p) => `  <url><loc>${base}${p.path}${p.path ? '/' : ''}</loc></url>`).join('\n')}\n</urlset>\n`);
  return { files, broken, pages: list.length, assets };
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const out = resolve(value('--out') ?? join(ENGINE_ROOT, 'docs-site'));
  const base = value('--base') ?? DEFAULT_BASE;
  const root = resolve(value('--root') ?? ENGINE_ROOT);
  const { broken, pages: count, files } = await buildDocs({ out, root, base: base.endsWith('/') ? base : `${base}/` });
  console.log(`${count} pages, ${files.length} files written to ${out}`);
  if (broken.length) {
    for (const b of broken) console.error(`Broken link on ${b.page}: ${b.target}`);
    if (args.includes('--check')) process.exit(1);
  }
}
