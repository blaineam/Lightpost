// site document + media bytes -> every file of the finished static website.
// Runs unchanged in Node (GitHub Actions, Cloudflare) and in the browser
// ("Download my website").

import { bestInk, ensureContrast } from './color.js';
import { buildCss, designFontFiles } from './css.js';
import { embedDocument } from './embed-frame.js';
import { mediaPaths, normalizeSite, pageView, postPages, productPages, usedMediaIds } from './model.js';
import { postsFeed } from './feed.js';
import { renderBlogIndex, renderNotFound, renderPage, renderPost, renderProduct } from './render.js';
import { usesEvents } from './events.js';
import { PLAY_TYPES } from './play-schema.js';
import { RECIPE_TYPES } from './recipe-schema.js';
import { exposedMember } from './members.js';
import { runtimeScript } from './runtime.js';
import { searchIndex } from './search.js';
import { THEME_SCRIPT } from './runtime.js';
import { siteDictionary, siteText } from './site-text.js';
import { cheerConfig } from './cheer.js';
import { esc } from './safe.js';
import { isRtl, languageName } from './languages.js';
import { rtlCss } from './rtl.js';
import { localizeSite } from './translate.js';
import { buildPalette, resolveDesign } from './theme.js';

export async function shortHash(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function faviconSvg(site) {
  const design = resolveDesign(site);
  const palette = buildPalette(design);
  const bg = (palette.light ?? palette.dark).plain.buttonBg;
  const fg = ensureContrast(bestInk([bg]), bg, 4.5);
  const letter = [...(site.meta.name.trim() || 'P')][0].toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="32" y="44" font-family="system-ui,sans-serif" font-size="36" font-weight="700" text-anchor="middle" fill="${fg}">${esc(letter)}</text></svg>\n`;
}

/** Absolute public address of the site, ending in "/", or ''. */
export function publicUrl(site, fallback = '') {
  const raw = site.publish.domain ? `https://${site.publish.domain}/` : site.meta.url || fallback;
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) return '';
    url.search = '';
    url.hash = '';
    return url.href.endsWith('/') ? url.href : `${url.href}/`;
  } catch {
    return '';
  }
}

export const HEADERS_FILE = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/media/*
  Cache-Control: public, max-age=31536000, immutable
`;

/**
 * @param {object} input raw or normalised site document
 * @param {object} options
 * @param {(path: string) => Promise<Uint8Array|null>} options.read media loader
 * @param {(file: string) => Promise<Uint8Array|null>} [options.readFont] bundled
 *   typeface loader (files in engine/fonts)
 * @param {boolean} [options.offline] link straight to index.html so the site
 *   works when opened from a folder or USB stick
 * @param {string} [options.basePath] path the site is served from, for 404.html
 * @param {string} [options.siteUrl] fallback public URL from the host
 * @returns {Promise<{files: Map<string, string|Uint8Array>, missing: string[], site: object}>}
 */
export async function buildSite(input, { read, readFont = async () => null, basePath = '/', siteUrl = '', offline = false }) {
  const site = normalizeSite(input);
  const files = new Map();
  const missing = [];
  const url = publicUrl(site, siteUrl);
  const exposed = site.pages.find((p) => p.private && (!p.protected || p.sections.length));
  if (exposed) {
    throw new Error(`“${exposed.title}” is a private page but is not locked. Open it in the editor, set its password and save again. Nothing was published.`);
  }

  const hidden = exposedMember(site);
  if (hidden) {
    throw new Error(`“${hidden}” is members-only but is not yet kept on your server. Open it in the editor, send it to your server from the Members panel and save again. Nothing was published.`);
  }
  const members = site.pages.some((p) => p.sections.some((s) => ['account', 'memberlock', 'memberfiles', 'comments'].includes(s.type) || (s.type === 'posts' && s.comments)));
  const locks = site.pages.some((p) => p.protected || p.sections.some((s) => s.type === 'unlock'));
  const cheer = cheerConfig(site.cheer, siteText(site.meta.language));
  const events = usesEvents(site);
  const play = site.pages.some((p) => p.sections.some((s) => PLAY_TYPES.includes(s.type)));
  const recipes = site.pages.some((p) => p.sections.some((s) => RECIPE_TYPES.includes(s.type)));
  const js = runtimeScript({ locks, events, strings: siteDictionary(site.meta.language), cheer, languages: site.languages.length > 0, play, members, recipes });
  const jsPath = `assets/site.${await shortHash(js)}.js`;
  // Search words and the early theme note are written only when asked for.
  let searchPath = '';
  if (site.header.search) {
    const index = JSON.stringify(searchIndex(site));
    searchPath = `assets/search.${await shortHash(index)}.json`;
    files.set(searchPath, index);
  }
  // Each added language is its own copy of the site, with its own wording,
  // visitor script and search words. Locked pages are not translated.
  const variants = [{ code: '', site, jsPath, searchPath }];
  for (const code of site.languages) {
    const copy = localizeSite(site, code);
    const source = runtimeScript({ locks, events, strings: siteDictionary(code), cheer: cheerConfig(site.cheer, siteText(code)), languages: true, play, members, recipes });
    const own = { code, site: copy, jsPath: `assets/site.${await shortHash(source)}.js`, searchPath: '' };
    files.set(own.jsPath, source);
    if (site.header.search) {
      const rows = searchIndex(copy).map((row) => ({ ...row, u: `${code}/${row.u}` }));
      const index = JSON.stringify(rows);
      own.searchPath = `assets/search-${code}.${await shortHash(index)}.json`;
      files.set(own.searchPath, index);
    }
    variants.push(own);
  }
  let themePath = '';
  if (site.header.themeSwitch) {
    themePath = `assets/theme.${await shortHash(THEME_SCRIPT)}.js`;
    files.set(themePath, THEME_SCRIPT);
  }
  // Pages that share a style share a stylesheet.
  const sheets = new Map();
  // Right to left languages get a second sheet that only mirrors what must change.
  const mirrored = new Map();
  const needsRtl = variants.some((v) => isRtl(v.code || site.meta.language));
  for (const page of site.pages) {
    const css = buildCss(pageView(site, page));
    const path = `assets/site.${await shortHash(css)}.css`;
    sheets.set(page, path);
    files.set(path, css);
    if (needsRtl) {
      const flipped = rtlCss(css);
      const rtlPath = `assets/site.${await shortHash(flipped)}.rtl.css`;
      mirrored.set(path, rtlPath);
      files.set(rtlPath, flipped);
    }
  }
  const cssPath = sheets.get(site.pages[0]) ?? '';
  files.set(jsPath, js);
  // The owner's own additions, kept apart so the base styles stay intact.
  const extras = {};
  for (const [kind, source] of [['css', site.custom.css], ['js', site.custom.js]]) {
    if (!source.trim()) continue;
    extras[kind] = `assets/custom.${await shortHash(source)}.${kind}`;
    files.set(extras[kind], source);
  }

  // Pages sit at most one folder deep, so relative links work on any host,
  // in a project subfolder, or straight out of the downloaded zip.
  const index = offline ? 'index.html' : '';
  const published = postPages(site);
  // A feed needs full links, so it comes with the site's address.
  const feedHref = url && published.length && site.pages.some((p) => p.sections.some((x) => x.type === 'posts' && x.feed && !x.hidden)) ? 'feed.xml' : '';
  const where = (code, page) => `${code ? `${code}/` : ''}${page.slug ? `${page.slug}/` : ''}`;
  /** The same page in every language, for the switcher and for search engines. */
  const alternates = (page, prefix, current) => (variants.length > 1 && !page.protected
    ? variants.map((v) => ({ code: v.code || site.meta.language, name: languageName(v.code || site.meta.language), href: `${prefix}${where(v.code, page)}${index}` || './', url: url ? `${url}${where(v.code, page)}` : '', current: v.code === current }))
    : []);
  /** The same address in every language, for something that has one (a product, a post). */
  const entryAlternates = (dir, slug, prefix, current) => (variants.length > 1 ? variants.map((o) => ({ code: o.code || site.meta.language, name: languageName(o.code || site.meta.language), href: `${prefix}${o.code ? `${o.code}/` : ''}${dir}/${slug}/${index}`, url: url ? `${url}${o.code ? `${o.code}/` : ''}${dir}/${slug}/` : '', current: o.code === current })) : []);
  const context = (prefix, sheet = cssPath, v = variants[0], page = null, product = '', post = '') => ({
    asset: (path) => prefix + path,
    // A locked page has one version only, so every language links to that.
    page: (target) => `${prefix}${where(target.protected ? '' : v.code, target)}${index}` || './',
    product: (slug) => `${prefix}${v.code ? `${v.code}/` : ''}product/${slug}/${index}`,
    post: (slug) => `${prefix}${v.code ? `${v.code}/` : ''}post/${slug}/${index}`,
    blog: () => `${prefix}${v.code ? `${v.code}/` : ''}blog/${index}`,
    ...(feedHref && { feedHref: prefix + feedHref }),
    offline,
    cssHref: prefix + sheet,
    ...(mirrored.has(sheet) && { rtlHref: prefix + mirrored.get(sheet) }),
    ...(extras.css && { customCssHref: prefix + extras.css }),
    ...(extras.js && { customJsHref: prefix + extras.js }),
    jsHref: prefix + v.jsPath,
    ...(v.searchPath && { searchHref: prefix + v.searchPath }),
    ...(themePath && { themeHref: prefix + themePath }),
    siteUrl: url,
    ...(v.code && { langPrefix: `${v.code}/` }),
    ...(page && { alternates: alternates(page, prefix, v.code) }),
    ...(product && { alternates: entryAlternates('product', product, prefix, v.code) }),
    ...(post && { alternates: entryAlternates('post', post, prefix, v.code) }),
  });

  for (const v of variants) {
    for (const page of site.pages) {
      if (v.code && page.protected) continue;
      const here = v.site.pages.find((p) => p.id === page.id);
      const depth = (v.code ? 1 : 0) + (page.slug ? 1 : 0);
      const prefix = '../'.repeat(depth);
      files.set(`${where(v.code, page)}index.html`, renderPage(v.site, here, context(prefix, sheets.get(page), v, page)));
    }
  }
  for (const page of site.pages) {
    if (page.protected) continue;
    for (const s of page.sections) if (s.type === 'html' && !s.hidden && s.code.trim()) files.set(`embeds/${s.id}.html`, embedDocument(s.code));
  }

  const products = productPages(site);
  // Product pages exist in every language, at the address the product's own name gave it.
  for (const v of variants) {
    for (const entry of v.code ? productPages(v.site) : products) {
      const home = site.pages.find((p) => p.id === entry.page.id);
      files.set(`${v.code ? `${v.code}/` : ''}product/${entry.slug}/index.html`, renderProduct(v.site, entry, context(`../../${v.code ? '../' : ''}`, sheets.get(home), v, null, entry.slug)));
    }
  }
  // Posts have a page each, in every language, and one list of all of them.
  for (const v of variants) {
    const lang = v.code ? `${v.code}/` : '';
    const entries = v.code ? postPages(v.site) : published;
    for (const entry of entries) {
      const home = site.pages.find((p) => p.id === entry.page.id);
      files.set(`${lang}post/${entry.slug}/index.html`, renderPost(v.site, entry, context(`../../${v.code ? '../' : ''}`, sheets.get(home), v, null, '', entry.slug)));
    }
    if (entries.length) files.set(`${lang}blog/index.html`, renderBlogIndex(v.site, entries, context(`../${v.code ? '../' : ''}`, sheets.get(site.pages[0]), v)));
  }
  if (feedHref) files.set(feedHref, postsFeed(site, published.filter((p) => p.section.feed), url));
  const fonts = new Map(site.pages.flatMap((page) => designFontFiles(pageView(site, page))).map((font) => [font.file, font]));
  for (const font of fonts.values()) {
    const bytes = await readFont(font.file);
    if (bytes) files.set(`assets/fonts/${font.file}`, bytes);
    else missing.push(`fonts/${font.file}`);
  }

  // The 404 page can be served from any depth, so it needs absolute paths.
  const root = site.publish.domain ? '/' : `/${basePath.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
  files.set('404.html', renderNotFound(site, context(root)));

  for (const path of mediaPaths(site, usedMediaIds(site))) {
    const bytes = await read(path);
    if (bytes) files.set(path, bytes);
    else missing.push(path);
  }

  files.set('favicon.svg', faviconSvg(site));
  const allow = site.publish.searchEngines;
  const sitemap = url && allow;
  files.set('robots.txt', `User-agent: *\n${allow ? 'Allow: /' : 'Disallow: /'}\n${sitemap ? `Sitemap: ${url}sitemap.xml\n` : ''}`);
  if (sitemap) {
    const listed = site.pages.filter((p) => !p.unlisted && !p.protected && !p.access);
    const entry = (loc, links = '') => `  <url><loc>${esc(url + loc)}</loc>${links}</url>`;
    const pageEntries = listed.flatMap((p) => variants.map((v) => {
      const links = variants.length > 1 ? variants.map((o) => `<xhtml:link rel="alternate" hreflang="${esc(o.code || site.meta.language)}" href="${esc(url + where(o.code, p))}"/>`).join('') : '';
      return entry(where(v.code, p), links);
    }));
    const paths = products.filter((p) => !p.page.unlisted && !p.page.protected && !p.page.access).flatMap((p) => variants.map((v) => {
      const at = (o) => `${o.code ? `${o.code}/` : ''}product/${p.slug}/`;
      const links = variants.length > 1 ? variants.map((o) => `<xhtml:link rel="alternate" hreflang="${esc(o.code || site.meta.language)}" href="${esc(url + at(o))}"/>`).join('') : '';
      return entry(at(v), links);
    }));
    const postPaths = published.filter((p) => !p.page.unlisted && !p.page.protected && !p.page.access).flatMap((p) => variants.map((v) => {
      const at = (o) => `${o.code ? `${o.code}/` : ''}post/${p.slug}/`;
      const links = variants.length > 1 ? variants.map((o) => `<xhtml:link rel="alternate" hreflang="${esc(o.code || site.meta.language)}" href="${esc(url + at(o))}"/>`).join('') : '';
      return entry(at(v), links);
    }));
    const blogEntries = published.length ? variants.map((v) => entry(`${v.code ? `${v.code}/` : ''}blog/`)) : [];
    const spaces = variants.length > 1 ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
    files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${spaces}>\n${[...pageEntries, ...paths, ...postPaths, ...blogEntries].join('\n')}\n</urlset>\n`);
  }
  if (site.publish.indexNowKey && allow) {
    files.set(`${site.publish.indexNowKey}.txt`, site.publish.indexNowKey);
  }
  files.set('_headers', HEADERS_FILE);
  files.set('.nojekyll', '');
  if (site.publish.domain) files.set('CNAME', `${site.publish.domain}\n`);

  return { files, missing, site };
}
