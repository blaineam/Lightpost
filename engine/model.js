// The site document: creation, clean-up and the few operations on it.

import { isHex, normalizeHex } from './color.js';
import { ACCESS_MODES, MENU_FIELDS, SECTIONS, STYLE_FIELDS, cleanFields } from './schema.js';
import { cleanUrl, slugify } from './safe.js';
import { cleanLayout } from './layouts.js';
import { cleanMark } from './watermark.js';
import { cleanCheer } from './cheer.js';
import { isSiteLanguage } from './languages.js';
import { migrateSite } from './migrations.js';
import { EYEBROWS, FONT_PAIRS, HEADLINE_SIZES, TONES, findTheme } from './theme.js';

export const SCHEMA_VERSION = 1;

/** Folder names the build owns, so pages may not use them. */
export const RESERVED_SLUGS = ['studio', 'engine', 'assets', 'media', 'product', 'embeds', '404'];

export function newId(prefix = 'id') {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const hexOrEmpty = (v) => (isHex(v) ? normalizeHex(v) : '');
const safeId = (v) => (/^[\w-]{1,64}$/.test(str(v)) ? v : '');

export function createSection(type, data = {}) {
  const def = SECTIONS[type];
  if (!def) throw new Error(`Unknown section type: ${type}`);
  return {
    id: newId('s'),
    type,
    tone: type === 'cta' ? 'brand' : 'plain',
    anchor: type === 'contact' ? 'contact' : '',
    hidden: false,
    ...cleanFields(STYLE_FIELDS, data),
    ...cleanFields(def.fields, { ...structuredClone(def.sample), ...data }),
  };
}

function cleanSection(raw) {
  const data = obj(raw);
  const def = Object.hasOwn(SECTIONS, data.type) ? SECTIONS[data.type] : null;
  if (!def) return null;
  return {
    id: safeId(data.id) || newId('s'),
    type: data.type,
    tone: oneOf(data.tone, TONES, 'plain'),
    anchor: data.anchor ? slugify(data.anchor, '') : '',
    hidden: data.hidden === true,
    ...cleanFields(STYLE_FIELDS, data),
    ...cleanFields(def.fields, data),
  };
}

export function uniqueSlug(wanted, taken) {
  let base = slugify(wanted);
  if (RESERVED_SLUGS.includes(base)) base = `${base}-page`;
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
}

export function createPage(title, sections = []) {
  return { id: newId('p'), title, slug: slugify(title), seoTitle: '', description: '', inNav: true, focus: false, unlisted: false, private: false, protected: null, look: null, menu: blankPageMenu(), noCheer: false, access: '', accessName: '', sections };
}

const B64 = /^[\w-]+$/;

/** Accepts the code alone or the whole <meta> tag a search console shows. */
export function verificationCode(value) {
  const text = str(value).trim();
  const code = /content=["']([^"']+)["']/i.exec(text)?.[1] ?? text;
  return /^[\w=+/.-]{8,128}$/.test(code) ? code : '';
}

/** Small line, headline size and heading colour, chosen over any style. */
const typeChoices = (from) => ({
  eyebrow: oneOf(from.eyebrow, ['', ...Object.keys(EYEBROWS)], ''),
  type: oneOf(from.type, ['', ...Object.keys(HEADLINE_SIZES)], ''),
  titles: oneOf(from.titles, ['', 'accent'], ''),
  light: oneOf(from.light, ['', 'none'], ''),
  buttonSize: oneOf(from.buttonSize, ['', 'compact'], ''),
  social: oneOf(from.social, ['', 'round', 'filled', 'plain'], ''),
});

/** Extra languages, and the translated texts for each. The site's own language is never in the list. */
function cleanLanguages(s, meta) {
  const own = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(str(meta.language)) ? meta.language : 'en';
  const languages = [...new Set(arr(s.languages).filter((c) => isSiteLanguage(c) && c !== own))].slice(0, 12);
  const given = obj(s.translations);
  const translations = {};
  const drafts = {};
  for (const code of languages) {
    translations[code] = {};
    for (const [key, value] of Object.entries(obj(given[code]))) {
      if (/^[\w:.-]{1,200}$/.test(key) && typeof value === 'string' && value.length <= 20000) translations[code][key] = value;
    }
  }
  // Machine drafts nobody has read yet: only texts that exist.
  for (const code of languages) {
    drafts[code] = [...new Set(arr(obj(s.drafts)[code]))].filter((key) => typeof key === 'string' && (translations[code][key] ?? '').trim());
  }
  return { languages, translations, drafts, languageAuto: oneOf(s.languageAuto, ['ask', 'switch', 'off'], 'ask') };
}

/** A page that dresses differently from the rest of the site, or null. */
export function cleanLook(raw) {
  const look = obj(raw);
  if (!findTheme(look.theme)) return null;
  const colors = obj(look.colors);
  return {
    theme: look.theme,
    layout: cleanLayout(look.layout),
    mode: oneOf(look.mode, ['', 'light', 'dark', 'auto'], ''),
    fonts: Object.hasOwn(FONT_PAIRS, look.fonts) ? look.fonts : '',
    corners: oneOf(look.corners, ['', 'sharp', 'soft', 'round'], ''),
    buttons: oneOf(look.buttons, ['', 'solid', 'outline', 'soft'], ''),
    motion: oneOf(look.motion, ['', 'none', 'subtle', 'lively'], ''),
    ...typeChoices(look),
    colors: { primary: hexOrEmpty(colors.primary), accent: hexOrEmpty(colors.accent), background: hexOrEmpty(colors.background) },
  };
}

const cleanLinks = (list) => arr(list).slice(0, 60).map((x) => ({ label: str(obj(x).label), href: str(obj(x).href) }));

/** A page's own menu and footer, for a product or project with its own front door. */
export function cleanPageMenu(raw) {
  const m = obj(raw);
  return {
    name: str(m.name).slice(0, 120),
    logo: safeId(m.logo),
    links: cleanLinks(m.links),
    ctaLabel: str(m.ctaLabel).slice(0, 80),
    ctaHref: str(m.ctaHref),
    tools: m.tools === true,
    floatLabel: str(m.floatLabel).slice(0, 80),
    floatHref: str(m.floatHref),
    floatStyle: oneOf(m.floatStyle, ['primary', 'soft'], 'primary'),
    footerText: str(m.footerText).slice(0, 400),
    footerLinks: cleanLinks(m.footerLinks),
  };
}

export const blankPageMenu = () => cleanPageMenu({});
export const hasPageMenu = (menu) => Boolean(menu && (menu.name || menu.logo || menu.links.length || menu.ctaLabel));

/** The site as one page wears it: its own style where it has one. */
export function pageView(site, page) {
  const look = page?.look;
  if (!look) return site;
  const { colors, ...design } = look;
  return { ...site, brand: { ...site.brand, colors }, design: { ...site.design, ...design } };
}

/**
 * A password-protected page keeps its content only as ciphertext. The few things
 * listed in the clear are what the build needs to publish it.
 */
function cleanProtected(raw) {
  const p = obj(raw);
  if (![p.salt, p.data, p.html].every((v) => typeof v === 'string' && B64.test(v))) return null;
  return {
    salt: p.salt,
    data: p.data,
    html: p.html,
    media: arr(p.media).filter((id) => safeId(id)),
    ...(typeof p.vault === 'string' && B64.test(p.vault) && { vault: p.vault }),
    // The encrypted copies of the page's own photos and files.
    ...(Array.isArray(p.assets) && { assets: p.assets.filter((x) => typeof x === 'string' && x.endsWith('.lock') && MEDIA_PATH.test(x)) }),
    frames: arr(p.frames).filter((x) => /^https:\/\/[a-z0-9.-]+$/i.test(x)),
    forms: arr(p.forms).filter((x) => /^https:\/\/[a-z0-9.:-]+$/i.test(x)),
  };
}

/** Hosts an advanced user has allowed their own code to talk to. */
export function customDomains(text) {
  return [...new Set(String(text ?? '').split(/[\s,]+/).map((x) => x.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/.*$/, '')))]
    .filter((x) => /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x))
    .slice(0, 20);
}

/** Media entries only ever point at files we created under media/. */
export const MEDIA_PATH = /^media\/[a-z0-9][a-z0-9._-]{0,120}\.(avif|webp|jpg|jpeg|png|gif|ico|mp4|webm|mp3|m4a|ogg|wav|woff2|woff|ttf|otf|pdf|zip|epub|txt|csv|lock)$/;

/** Who took a stock photo, so the website can say so. */
function cleanCredit(raw) {
  const credit = obj(raw);
  const name = str(credit.name).slice(0, 120);
  const url = str(credit.url).startsWith('https://') ? cleanUrl(str(credit.url)) : '';
  return name && url ? { name, url, source: 'Pexels' } : null;
}

export function cleanMedia(raw) {
  const out = {};
  for (const [id, entry] of Object.entries(obj(raw))) {
    const e = obj(entry);
    const files = arr(e.files)
      .map((x) => ({
        path: str(obj(x).path),
        width: Math.max(0, Math.round(Number(obj(x).width) || 0)),
        type: str(obj(x).type),
      }))
      .filter((x) => MEDIA_PATH.test(x.path))
      .sort((a, b) => a.width - b.width);
    if (!safeId(id) || !files.length) continue;
    out[id] = {
      kind: oneOf(e.kind, ['image', 'video', 'audio', 'font', 'file', 'locked'], 'file'),
      // Public, random value used to derive a locked download's key.
      ...(/^[\w-]{16,64}$/.test(str(e.salt)) && { salt: e.salt }),
      name: str(e.name),
      alt: str(e.alt),
      decorative: e.decorative === true,
      // One of the example photos that ship with Lightpost.
      ...(e.sample === true && { sample: true }),
      width: Math.max(0, Math.round(Number(e.width) || 0)),
      height: Math.max(0, Math.round(Number(e.height) || 0)),
      // Main colours of see-through artwork, used to keep logos visible.
      inks: arr(e.inks).map(hexOrEmpty).filter(Boolean).slice(0, 6),
      ...(cleanCredit(e.credit) && { credit: cleanCredit(e.credit) }),
      // Kept only on this device: the untouched picture a watermark can be taken off again from.
      ...(e.kind === 'image' && MEDIA_PATH.test(str(e.source)) && { source: e.source }),
      ...(e.kind === 'image' && cleanMark(e.mark) && { mark: cleanMark(e.mark) }),
      // The locked download that sells this photo's full version.
      ...(e.kind === 'image' && safeId(str(e.original)) && { original: e.original }),
      files,
    };
  }
  return out;
}

export function normalizeSite(input) {
  const s = obj(migrateSite(input, { target: SCHEMA_VERSION }));
  if (Number(s.version) > SCHEMA_VERSION) {
    throw new Error('This site was saved by a newer version of Lightpost. Update Lightpost, then try again.');
  }
  const meta = obj(s.meta);
  const brand = obj(s.brand);
  const colors = obj(brand.colors);
  const design = obj(s.design);
  const header = obj(s.header);
  const footer = obj(s.footer);
  const publish = obj(s.publish);
  const banner = obj(s.banner);

  const slugs = [];
  const pages = arr(s.pages).map((raw, index) => {
    const p = obj(raw);
    const title = str(p.title) || (index ? 'Page' : 'Home');
    // The first page is always the home page and lives at the site root.
    const slug = index === 0 ? '' : uniqueSlug(str(p.slug) || title, slugs);
    slugs.push(slug);
    return {
      id: safeId(p.id) || newId('p'),
      title,
      slug,
      seoTitle: str(p.seoTitle),
      description: str(p.description),
      inNav: p.inNav !== false,
      // A focused landing page drops the menu so visitors see one clear action.
      focus: p.focus === true,
      // Unlisted: reachable by its address only (not in menus or search).
      unlisted: p.unlisted === true,
      // `private` survives even if the sealed record is missing, so the build
      // can refuse to publish rather than publish readable text.
      private: p.private === true || cleanProtected(p.protected) !== null,
      protected: cleanProtected(p.protected),
      look: cleanLook(p.look),
      noCheer: p.noCheer === true,
      // Who may see the page: everyone, or members (see engine/members.js).
      access: oneOf(p.access, ACCESS_MODES.map(([v]) => v), ''),
      accessName: accessNames(p.accessName),
      // A locked page keeps its words sealed, so it cannot carry a menu of its own.
      menu: p.private === true || cleanProtected(p.protected) !== null ? blankPageMenu() : cleanPageMenu(p.menu),
      sections: arr(p.sections).map(cleanSection).filter(Boolean),
    };
  });
  if (!pages.length) pages.push({ ...createPage('Home', [createSection('hero')]), slug: '' });

  return {
    version: SCHEMA_VERSION,
    meta: {
      name: str(meta.name, 'My website'),
      description: str(meta.description),
      language: /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(str(meta.language)) ? meta.language : 'en',
      url: str(meta.url),
      socialImage: safeId(meta.socialImage),
      businessType: oneOf(meta.businessType, ['', 'LocalBusiness', 'Restaurant', 'Organization', 'Person'], ''),
    },
    brand: {
      logo: safeId(brand.logo),
      showName: brand.showName !== false,
      colors: {
        primary: hexOrEmpty(colors.primary),
        accent: hexOrEmpty(colors.accent),
        background: hexOrEmpty(colors.background),
      },
      headingFont: safeId(brand.headingFont),
      bodyFont: safeId(brand.bodyFont),
    },
    design: {
      theme: findTheme(design.theme) ? design.theme : 'daylight',
      // Structural choices made by hand, on top of the style's own.
      layout: cleanLayout(design.layout),
      mode: oneOf(design.mode, ['', 'light', 'dark', 'auto'], ''),
      fonts: Object.hasOwn(FONT_PAIRS, design.fonts) ? design.fonts : '',
      corners: oneOf(design.corners, ['', 'sharp', 'soft', 'round'], ''),
      buttons: oneOf(design.buttons, ['', 'solid', 'outline', 'soft'], ''),
      art: oneOf(design.art, ['', 'off'], ''),
      artSeed: Math.max(0, Math.min(9999, Math.round(Number(design.artSeed) || 0))),
      motion: oneOf(design.motion, ['', 'none', 'subtle', 'lively'], ''),
      ...typeChoices(design),
    },
    header: {
      // '' follows the theme.
      style: oneOf(header.style, ['', 'bar', 'pill', 'centered', 'clear', 'none'], ''),
      sticky: header.sticky !== false,
      // Visitor tools: a light and dark switch, and a search box.
      themeSwitch: header.themeSwitch === true,
      search: header.search === true,
      searchPill: header.searchPill === true,
      ctaLabel: str(header.ctaLabel),
      ctaHref: str(header.ctaHref),
      backLabel: str(header.backLabel),
      backHref: str(header.backHref),
    },
    menu: cleanFields(MENU_FIELDS, s.menu),
    banner: { text: str(banner.text), href: str(banner.href) },
    cheer: cleanCheer(s.cheer),
    actionBar: { text: str(obj(s.actionBar).text), label: str(obj(s.actionBar).label), href: str(obj(s.actionBar).href) },
    analytics: {
      provider: oneOf(obj(s.analytics).provider, ['', 'cloudflare', 'goatcounter'], ''),
      // Only the characters these services use, so nothing else can reach the page.
      code: /^[A-Za-z0-9-]{1,64}$/.test(str(obj(s.analytics).code).trim()) ? s.analytics.code.trim() : '',
    },
    // The owner's own edge Worker (forms, sign-ups, visit counts, help desk): only a secure origin is kept.
    edge: { url: edgeOrigin(obj(s.edge).url), adminUrl: edgeOrigin(obj(s.edge).adminUrl), count: obj(s.edge).count === true },
    members: cleanMembers(s.members),
    footer: {
      text: str(footer.text),
      showCredit: footer.showCredit === true,
      showSocial: footer.showSocial !== false,
      links: arr(footer.links).slice(0, 60).map((x) => ({ label: str(obj(x).label), href: str(obj(x).href) })),
    },
    social: arr(s.social).map((x) => ({ url: str(obj(x).url) })),
    ...cleanLanguages(s, meta),
    commerce: { currency: /^[A-Z]{3}$/.test(str(obj(s.commerce).currency)) ? s.commerce.currency : 'USD' },
    publish: {
      includeStudio: publish.includeStudio !== false,
      domain: str(publish.domain).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
      searchEngines: publish.searchEngines !== false,
      googleVerification: verificationCode(publish.googleVerification),
      bingVerification: verificationCode(publish.bingVerification),
      // A public key (not a secret) that lets the publish step notify search engines.
      indexNowKey: /^[a-f0-9]{32}$/.test(str(publish.indexNowKey)) ? publish.indexNowKey : '',
    },
    custom: {
      css: str(obj(s.custom).css).slice(0, 200000),
      js: str(obj(s.custom).js).slice(0, 200000),
      domains: str(obj(s.custom).domains).slice(0, 2000),
    },
    // Which goal the owner started from, and the sample words not yet replaced.
    guide: {
      goal: /^[a-z]{1,20}$/.test(str(obj(s.guide).goal)) ? s.guide.goal : '',
      sample: arr(obj(s.guide).sample).filter((x) => typeof x === 'string').slice(0, 200),
    },
    pages,
    media: cleanMedia(s.media),
  };
}

/** Ids of every media entry the site actually uses. */
export function usedMediaIds(site) {
  const used = new Set();
  const visit = (value) => {
    if (typeof value === 'string') {
      const id = value.startsWith('download:') ? value.slice(9) : value;
      if (Object.hasOwn(site.media, id)) used.add(id);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(visit);
    }
  };
  visit({ meta: site.meta, brand: site.brand, pages: site.pages, links: [site.header, site.footer, site.actionBar, site.banner], menu: site.menu });
  // Sealed pages cannot be searched, so they list their media openly.
  for (const page of site.pages) for (const id of page.protected?.media ?? []) if (Object.hasOwn(site.media, id)) used.add(id);
  return used;
}

export function mediaPaths(site, ids = Object.keys(site.media)) {
  const listed = [...ids].flatMap((id) => site.media[id]?.files.map((x) => x.path) ?? []);
  const locked = (site.pages ?? []).flatMap((page) => page.protected?.assets ?? []);
  return [...new Set([...listed, ...locked])];
}

/** Every product that gets a page of its own, with its unique address. */
export function productPages(site) {
  const taken = new Set();
  const out = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.type !== 'products' || !section.detailPages || section.hidden || page.protected) continue;
      section.items.forEach((item, index) => {
        if (!item.name.trim()) return;
        // A translated copy carries the address its original had, so a product keeps one address in every language.
        const base = item.slug || slugify(item.name, 'item');
        let slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
        taken.add(slug);
        out.push({ slug, item, index, section, page });
      });
    }
  }
  return out;
}

/** A date typed as year-month-day, or '' when it is not one. */
export const postDay = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '').trim()) ? String(value).trim() : '');

/** The comma-separated tags of a post, trimmed, without repeats. */
export const postTags = (item) => [...new Set(String(item.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean))];

/**
 * Every post with its unique address, newest first. Posts without a date come after the dated ones, in
 * the order they were written. Drafts and posts dated after `today` are left out unless `drafts` is set
 * (the editor shows them all). A post keeps its address whether or not it is published yet.
 */
export function postPages(site, { today = new Date().toISOString().slice(0, 10), drafts = false } = {}) {
  const taken = new Set();
  const out = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.type !== 'posts' || section.hidden || page.protected) continue;
      section.items.forEach((item, index) => {
        if (!item.title.trim()) return;
        // A translated copy carries the address its original had, so a post keeps one address in every language.
        const base = item.slug || slugify(item.title, 'post');
        let slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
        taken.add(slug);
        const day = postDay(item.date);
        if (!drafts && (item.draft || (day && day > today))) return;
        out.push({ slug, item, index, section, page, day });
      });
    }
  }
  const dated = out.filter((p) => p.day).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  return [...dated, ...out.filter((p) => !p.day)];
}

/** Level, group or product names: lower-case letters, digits and dashes, separated by commas. */
export function accessNames(value) {
  return str(value).toLowerCase().split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9][a-z0-9-]{0,29}$/.test(x)).slice(0, 10).join(',');
}

/** The members area's levels (in order, lowest first), each with the owner's own payment link for it. */
function cleanMembers(raw) {
  const m = obj(raw);
  const seen = new Set();
  const tiers = arr(m.tiers).map((t) => ({ id: accessNames(obj(t).id).split(',')[0] ?? '', label: str(obj(t).label).trim().slice(0, 60), url: /^https:\/\/[^\s"<>]{1,500}$/.test(str(obj(t).url).trim()) ? t.url.trim() : '' }))
    .filter((t) => t.id && !seen.has(t.id) && seen.add(t.id)).map((t) => ({ ...t, label: t.label || t.id })).slice(0, 20);
  return { tiers, signup: m.signup !== false };
}

/** The origin of an edge Worker address (https only), or ''. */
export function edgeOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return url.protocol === 'https:' && !url.username ? url.origin : '';
  } catch {
    return '';
  }
}
