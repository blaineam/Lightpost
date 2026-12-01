// site document + media bytes -> every file of the finished static website.
// Runs unchanged in Node (GitHub Actions, Cloudflare) and in the browser
// ("Download my website").

import { bestInk, ensureContrast } from './color.js';
import { buildCss, designFontFiles } from './css.js';
import { embedDocument } from './embed-frame.js';
import { mediaPaths, normalizeSite, pageView, productPages, usedMediaIds } from './model.js';
import { renderNotFound, renderPage, renderProduct } from './render.js';
import { runtimeScript } from './runtime.js';
import { searchIndex } from './search.js';
import { THEME_SCRIPT } from './runtime.js';
import { siteDictionary, siteText } from './site-text.js';
import { cheerConfig } from './cheer.js';
import { esc } from './safe.js';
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

  const locks = site.pages.some((p) => p.protected || p.sections.some((s) => s.type === 'unlock'));
  const cheer = cheerConfig(site.cheer, siteText(site.meta.language));
  const js = runtimeScript({ locks, strings: siteDictionary(site.meta.language), cheer });
  const jsPath = `assets/site.${await shortHash(js)}.js`;
  // Search words and the early theme note are written only when asked for.
  let searchPath = '';
  if (site.header.search) {
    const index = JSON.stringify(searchIndex(site));
    searchPath = `assets/search.${await shortHash(index)}.json`;
    files.set(searchPath, index);
  }
  let themePath = '';
  if (site.header.themeSwitch) {
    themePath = `assets/theme.${await shortHash(THEME_SCRIPT)}.js`;
    files.set(themePath, THEME_SCRIPT);
  }
  // Pages that share a style share a stylesheet.
  const sheets = new Map();
  for (const page of site.pages) {
    const css = buildCss(pageView(site, page));
    const path = `assets/site.${await shortHash(css)}.css`;
    sheets.set(page, path);
    files.set(path, css);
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
  const context = (prefix, sheet = cssPath) => ({
    asset: (path) => prefix + path,
    page: (page) => (page.slug ? `${prefix}${page.slug}/${index}` : `${prefix}${index}` || './'),
    product: (slug) => `${prefix}product/${slug}/${index}`,
    offline,
    cssHref: prefix + sheet,
    ...(extras.css && { customCssHref: prefix + extras.css }),
    ...(extras.js && { customJsHref: prefix + extras.js }),
    jsHref: prefix + jsPath,
    ...(searchPath && { searchHref: prefix + searchPath }),
    ...(themePath && { themeHref: prefix + themePath }),
    siteUrl: url,
  });

  for (const page of site.pages) {
    files.set(page.slug ? `${page.slug}/index.html` : 'index.html', renderPage(site, page, context(page.slug ? '../' : '', sheets.get(page))));
  }
  for (const page of site.pages) {
    if (page.protected) continue;
    for (const s of page.sections) if (s.type === 'html' && !s.hidden && s.code.trim()) files.set(`embeds/${s.id}.html`, embedDocument(s.code));
  }

  const products = productPages(site);
  for (const entry of products) {
    files.set(`product/${entry.slug}/index.html`, renderProduct(site, entry, context('../../', sheets.get(entry.page))));
  }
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
    const paths = [
      ...site.pages.filter((p) => !p.unlisted && !p.protected).map((p) => (p.slug ? `${p.slug}/` : '')),
      ...products.filter((p) => !p.page.unlisted && !p.page.protected).map((p) => `product/${p.slug}/`),
    ];
    const entries = paths.map((path) => `  <url><loc>${esc(url + path)}</loc></url>`).join('\n');
    files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`);
  }
  if (site.publish.indexNowKey && allow) {
    files.set(`${site.publish.indexNowKey}.txt`, site.publish.indexNowKey);
  }
  files.set('_headers', HEADERS_FILE);
  files.set('.nojekyll', '');
  if (site.publish.domain) files.set('CNAME', `${site.publish.domain}\n`);

  return { files, missing, site };
}
