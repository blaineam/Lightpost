// site document -> HTML. Pure functions, shared by the editor preview and the
// published build, which is what makes the editor truly WYSIWYG.

import { artwork } from './art.js';
import { checkoutInfo, formatPrice, numericPrice } from './commerce.js';
import { bulletsOf } from './resume-coach.js';
import { parseAudio, parseVideo } from './embeds.js';
import { describeLink, icon } from './icons.js';
import { backgroundLayer } from './backdrops.js';
import { layoutClasses } from './layouts.js';
import { blankPageMenu, customDomains, hasPageMenu, pageView, postPages, postTags, productPages, usedMediaIds } from './model.js';
import { pageDescription, pageTitle, plainMarkdown, trimTo } from './seo.js';
import { inline, markdown } from './markdown.js';
import { alignments, parseTable } from './table.js';
import { eventSections } from './render-events.js';
import { cleanUrl, esc, isExternal, plainText, safeJson } from './safe.js';
import { isRtl } from './languages.js';
import { rtlCss } from './rtl.js';
import { PLAY_TYPES, renderPlay } from './play.js';
import { recipeData, renderRecipe, renderRecipeIndex, renderRecipeList } from './recipe.js';
import { publicBody, splitPaywall } from './paywall.js';
import { siteText } from './site-text.js';
import { buildPalette, resolveDesign } from './theme.js';

/**
 * @typedef {object} Context
 * @property {(path: string) => string} asset   URL for a built or media file
 * @property {(page: object) => string} page    URL for a page
 * @property {string} [cssHref]
 * @property {string} [jsHref]
 * @property {string} [inlineCss]  preview only
 * @property {boolean} [editing]   adds hooks for click-to-edit
 * @property {string} [siteUrl]    absolute public URL ending in "/"
 */

/** Escape a headline and turn *starred words* into highlights. */
export function accented(value) {
  return esc(value).replace(/\*([^*\n]+)\*/g, '<em class="hl">$1</em>').replace(/\n/g, '<br>');
}

function helpers(site, page, ctx) {
  const design = resolveDesign(site);
  const palette = buildPalette(design);
  const t = siteText(site.meta.language);
  const frames = new Set();
  const formHosts = new Set();
  // Where an edge form or help desk talks to, so the page may connect there.
  const edge = { url: site.edge?.url ?? '', used: false };
  // Members-only content arrives as photos kept in memory, so those pages may show them.
  const members = { blobs: false };
  const accountHref = () => {
    const home = site.pages.find((p) => p.sections.some((x) => x.type === 'account'));
    return home ? ctx.page(home) : '';
  };
  // Sections that decrypt a download; their pages get no third-party scripts.
  const locks = new Set();

  const anchorHome = (anchor) => {
    if (page.sections.some((s) => !s.hidden && s.anchor === anchor)) return null;
    return site.pages.find((p) => p.sections.some((s) => !s.hidden && s.anchor === anchor));
  };

  /** Resolve anything typed in a link box to a final href. */
  const href = (value) => {
    const url = cleanUrl(value);
    if (url.startsWith('download:')) {
      const file = site.media[url.slice(9)]?.files.at(-1);
      return file ? ctx.asset(file.path) : '';
    }
    if (url.startsWith('page:')) {
      const [id, hash] = url.slice(5).split('#');
      const target = site.pages.find((p) => p.id === id);
      return target ? ctx.page(target) + (hash ? `#${hash}` : '') : '';
    }
    if (url.startsWith('#') && url.length > 1) {
      const target = anchorHome(url.slice(1));
      return target ? ctx.page(target) + url : url;
    }
    return url;
  };

  /** Click counting for funnels, only when the owner turned it on. */
  const counted = (label) =>
    site.analytics.provider === 'goatcounter' && site.analytics.code && !ctx.editing
      ? ` data-goatcounter-click="${esc(`${page.slug || 'home'}: ${plainText(label)}`)}"`
      : '';

  const anchorTag = (value, cls, inner, extra = '') => {
    const url = href(value);
    if (!url) return `<span class="${cls}"${extra}>${inner}</span>`;
    const rel = isExternal(url) ? ' rel="noopener"' : '';
    const save = cleanUrl(value).startsWith('download:') ? ' download' : '';
    return `<a class="${cls}" href="${esc(url)}"${rel}${save}${extra}>${inner}</a>`;
  };

  /** Brand artwork for a spot that has no photo. */
  const art = (key, cls = 'art') => {
    if (design.artOff) return '';
    const tones = palette.light ?? palette.dark;
    return artwork({
      seed: `${site.meta.name}|${design.artSeed}|${key}`,
      style: design.art,
      colors: design.colors,
      background: tones.plain.bg,
      id: `art-${String(key).replace(/[^\w-]/g, '-')}`,
      cls,
    });
  };

  /** A headline: *starred* words are highlighted, and still editable in place. */
  const title = (tag, cls, path, value, placeholder = '') => {
    if (!value && !ctx.editing) return '';
    const hooks = ctx.editing ? ` data-edit="${esc(path)}" data-raw="${esc(value)}" data-placeholder="${esc(placeholder)}"` : '';
    return `<${tag} class="${cls}"${hooks}>${accented(value)}</${tag}>`;
  };

  /** A text element that can be edited in place. Empty ones vanish when published. */
  const field = (tag, cls, path, value, placeholder = '') => {
    if (!value && !ctx.editing) return '';
    const hooks = ctx.editing ? ` data-edit="${esc(path)}" data-placeholder="${esc(placeholder)}"` : '';
    const body = esc(value).replace(/\n/g, '<br>');
    return `<${tag}${cls ? ` class="${cls}"` : ''}${hooks}>${body}</${tag}>`;
  };

  const rich = (cls, path, value) => {
    if (!value && !ctx.editing) return '';
    const hooks = ctx.editing ? ` data-rich="${esc(path)}" data-md="${esc(value)}" data-placeholder="Text"` : '';
    return `<div class="${cls}"${hooks}>${markdown(value, (u) => href(u) || '#')}</div>`;
  };

  const image = (id, { sizes = '100vw', cls = '', eager = false, alt } = {}) => {
    const m = site.media[id];
    if (!m || m.kind !== 'image') return '';
    const files = m.files;
    const largest = files[files.length - 1];
    const sized = files.filter((x) => x.width);
    const srcset = sized.length > 1 ? ` srcset="${sized.map((x) => `${esc(ctx.asset(x.path))} ${x.width}w`).join(', ')}" sizes="${sizes}"` : '';
    const dims = m.width && m.height ? ` width="${m.width}" height="${m.height}"` : '';
    const label = alt ?? (m.decorative ? '' : m.alt);
    const load = eager ? ' fetchpriority="high"' : ' loading="lazy"';
    return `<img${cls ? ` class="${cls}"` : ''} src="${esc(ctx.asset(largest.path))}"${srcset}${dims} alt="${esc(label)}"${load} decoding="async">`;
  };

  const mediaUrl = (id) => {
    const m = site.media[id];
    return m ? ctx.asset(m.files[m.files.length - 1].path) : '';
  };

  /** Third-party players load only after the visitor asks for them. */
  const facade = (embed, { title, poster, height }) => {
    frames.add(embed.origin);
    const style = height ? `embed embed--audio embed--h${height}` : `embed${embed.portrait ? ' embed--portrait' : ''}`;
    const label = t('Play on this page (loads from {0})', embed.provider);
    return `<div class="${style}" data-embed="${esc(embed.src)}" data-title="${esc(title || t('{0} player', embed.provider))}">${poster ? image(poster, { cls: 'embed__poster', sizes: '(min-width: 900px) 880px, 100vw', alt: '' }) : ''}<a class="embed__play" href="${esc(embed.page)}" rel="noopener">${icon('play', 'embed__icon')}<span>${esc(title || label)}</span><small>${esc(label)}</small></a></div>`;
  };

  return { site, page, ctx, design, palette, t, frames, formHosts, edge, members, accountHref, locks, href, anchorTag, counted, art, title, field, rich, image, mediaUrl, facade };
}

function buttonRow(h, base, buttons) {
  const items = buttons
    .map((b, i) => {
      if (!b.label) return '';
      const cls = { secondary: 'btn btn--ghost', link: 'textlink' }[b.style] ?? 'btn';
      return h.anchorTag(b.href, cls, h.field('span', '', `${base}.buttons.${i}.label`, b.label), h.counted(b.label));
    })
    .join('');
  return items ? `<div class="actions">${items}</div>` : '';
}

function sectionHead(h, s) {
  const above = s.type === 'cards' ? h.field('p', 'eyebrow', `${s.id}.eyebrow`, s.eyebrow, 'Small line (optional)') : '';
  const title = h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading');
  const head = title ? `${above}${title}` : '';
  const intro = 'intro' in s ? h.field('p', 'section__intro', `${s.id}.intro`, s.intro, 'Introduction (optional)') : '';
  return head || intro ? `<header class="section__head">${head}${intro}</header>` : '';
}

const hasTitle = (s) => Boolean(s.heading);

/** A drawn device around a screenshot. */
function device(kind, picture) {
  if (!kind) return `<div class="frame">${picture}</div>`;
  return `<div class="device device--${kind}"><div class="device__screen">${picture}</div></div>`;
}

function iconMark(h, id, shape = 'app') {
  return h.image(id, { cls: `appicon appicon--${shape}`, sizes: '120px', eager: true });
}

/** A year-month-day date written out in the site's language. */
function formatDay(day, language) {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  } catch {
    return day;
  }
}

const postSummary = (item) => item.summary.trim() || trimTo(plainMarkdown(publicBody(item.body)), 160);

/** The date and author line of a post. */
function postMeta(h, entry) {
  const { item, day, section } = entry;
  if (!section.dates) return '';
  const parts = [day ? `<time datetime="${esc(day)}">${esc(formatDay(day, h.site.meta.language))}</time>` : '', item.author.trim() ? `<span>${esc(h.t('By {0}', item.author.trim()))}</span>` : ''].filter(Boolean);
  return parts.length ? `<p class="post__meta">${parts.join('<span aria-hidden="true"> · </span>')}</p>` : '';
}

/** One post in a list. */
function postCard(h, entry) {
  const { item, slug, section, index } = entry;
  const base = `${section.id}.items.${index}`;
  const editing = Boolean(h.ctx.editing);
  const page = editing ? '' : h.ctx.post(slug);
  const picture = h.image(item.image, { cls: 'post__img', sizes: '(min-width: 960px) 33vw, 100vw' });
  const media = picture ? `<div class="post__media">${picture}</div>` : '';
  const name = h.field('h3', 'post__title', `${base}.title`, item.title, 'Post title');
  const tags = postTags(item);
  const draft = editing && (item.draft || entry.day > new Date().toISOString().slice(0, 10)) ? '<p class="badge">Draft: not published yet</p>' : '';
  return `<li class="post" data-reveal>${page && media ? `<a class="post__cover" href="${esc(page)}" tabindex="-1" aria-hidden="true">${media}</a>` : media}<div class="post__body">${draft}${postMeta(h, entry)}${page ? `<a class="post__link" href="${esc(page)}">${name}</a>` : name}<p class="post__summary">${esc(postSummary(item))}</p>${tags.length ? `<ul class="post__tags" aria-label="${esc(h.t('Tags'))}">${tags.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div></li>`;
}

/** Search and category buttons for a list; shown only once scripts can run them. */
function filterTools(t, id, categories, search) {
  const box = search ? `<label class="sr-only" for="${id}-search">${esc(t(search))}</label><input id="${id}-search" class="catalog__search" type="search" placeholder="${esc(t(search))}">` : '';
  const chips = categories.length > 1
    ? `<div class="catalog__chips" role="group" aria-label="${esc(t('Category'))}">${['', ...categories].map((c) => `<button type="button" class="chip" data-filter="${esc(c)}" aria-pressed="${c === ''}">${esc(c || t('All'))}</button>`).join('')}</div>`
    : '';
  return box || chips ? `<div class="catalog__tools" data-catalog hidden>${box}${chips}<p class="catalog__status" role="status"></p></div>` : '';
}

/** Buy buttons for a product: one link, a set of choices, or "Sold out". */
function buyControls(h, item) {
  const label = item.buttonLabel || h.t('Buy now');
  const buy = (url, text) => {
    const info = checkoutInfo(url);
    return info.ok ? `<a class="btn" href="${esc(info.url)}" rel="noopener"${h.counted(`${text} ${item.name}`)}>${esc(text)}<span class="sr-only">: ${esc(item.name)}</span></a>` : '';
  };
  if (item.soldOut) return `<p class="soldout">${esc(h.t('Sold out'))}</p>`;
  if (!item.options.length) return buy(item.url, label);
  return `<ul class="choices" aria-label="${esc(h.t('Choices for {0}', item.name))}">${item.options.map((o) => `<li>${buy(o.url, o.label || label)}</li>`).join('')}</ul>`;
}

/** "2027-06-14 17:00" plus an optional offset, as an ISO date-time, or ''. */
export function countdownTarget(date, zone = '') {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(date ?? '').trim());
  if (!m) return '';
  const [, y, mo, d, hh = '0', mm = '00'] = m;
  const iso = `${y}-${mo}-${d}T${hh.padStart(2, '0')}:${mm}:00`;
  const check = new Date(`${iso}Z`);
  // Rejects impossible dates such as 30 February.
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 19) !== iso) return '';
  return `${iso}${/^[+-]\d{2}:\d{2}$/.test(zone) ? zone : ''}`;
}

/** Something worth copying: a code, an address, a command. */
function copyBox(h, s) {
  if (!s.copyText) return '';
  const label = s.copyLabel || s.copyNote ? `<span class="copybox__words">${s.copyLabel ? `<strong>${esc(s.copyLabel)}</strong>` : ''}${s.copyNote ? `<small>${esc(s.copyNote)}</small>` : ''}</span>` : '';
  return `<div class="copybox">${label}<span class="copybox__line"><code>${esc(s.copyText)}</code><button type="button" class="chip" data-copy hidden>${esc(h.t('Copy'))}</button></span></div>`;
}

const RENDER = {
  // Recipes, the recipe index and the shopping list (engine/recipe.js).
  recipe: (h, s, o) => renderRecipe(h, s, o),
  recipeindex: (h, s) => renderRecipeIndex(h, s, sectionHead(h, s)),
  recipelist: (h, s) => renderRecipeList(h, s, sectionHead(h, s)),
  // Polls, quizzes, surveys, calculators and games (engine/play.js).
  ...Object.fromEntries(PLAY_TYPES.map((type) => [type, (h, s) => renderPlay(h, s, sectionHead(h, s))])),
  hero(h, s, { first }) {
    const has = Boolean(h.site.media[s.image]);
    // Words with links or bold become formatted text; plain ones stay a line.
    const words = /\]\(|\*/.test(s.text) ? h.rich('hero__text rich', `${s.id}.text`, s.text) : h.field('p', 'hero__text', `${s.id}.text`, s.text, 'Supporting sentence');
    const jumps = s.jumps.filter((x) => x.label && h.href(x.href)).map((x) => `<li>${h.anchorTag(x.href, '', esc(x.label), h.counted(x.label))}</li>`).join('');
    const facts = s.facts.map((x, i) => (x.value || x.label ? `<li>${h.field('strong', '', `${s.id}.facts.${i}.value`, x.value, 'Number')}${h.field('span', '', `${s.id}.facts.${i}.label`, x.label, 'What it counts')}</li>` : '')).join('');
    const extras = `${jumps ? `<ul class="hero__jumps">${jumps}</ul>` : ''}${facts ? `<ul class="hero__facts">${facts}</ul>` : ''}`;
    const copy = `<div class="hero__copy">${iconMark(h, s.icon, s.iconShape)}${h.field('p', 'hero__hello', `${s.id}.greeting`, s.greeting, 'Handwritten hello (optional)')}${h.field('p', 'eyebrow', `${s.id}.eyebrow`, s.eyebrow, 'Small line (optional)')}${h.title(first ? 'h1' : 'h2', 'hero__title', `${s.id}.heading`, s.heading, 'Big headline')}${words}${buttonRow(h, s.id, s.buttons)}${extras}</div>`;
    if (s.layout === 'cover' || s.layout === 'glass') {
      const picture = has ? h.image(s.image, { cls: 'bg__img', eager: first }) : (h.site.media[s.bgImage] ? '' : h.art(s.id, 'bg__img art'));
      const under = picture || h.image(s.bgImage, { cls: 'bg__img', eager: first, alt: '' });
      const low = s.low && s.layout === 'cover';
      if (under) return { cls: `hero hero--${s.layout}${low ? ' hero--low' : ''}`, backdrop: under, html: `<div class="wrap${low ? ' wrap--wide' : ''}">${copy}</div>` };
    }
    if (s.layout === 'fade') {
      const picture = has ? h.image(s.image, { cls: 'hero__fadeimg', eager: first, sizes: '(min-width: 900px) 62vw, 100vw' }) : h.art(s.id, 'hero__fadeimg art');
      return { cls: `hero hero--fade${picture ? '' : ' hero--noimage'}`, html: `${picture ? `<div class="hero__fade">${picture}</div>` : ''}<div class="wrap wrap--wide">${copy}</div>` };
    }
    const layout = s.layout === 'cover' || s.layout === 'glass' ? 'center' : s.layout;
    let picture = '';
    if (layout !== 'simple') {
      picture = h.image(s.image, { cls: 'hero__img', eager: first, sizes: layout === 'split' ? '(min-width: 860px) 50vw, 100vw' : '(min-width: 1120px) 1100px, 100vw' });
      // Layouts built around a picture get artwork until there is one.
      if (!picture && (layout === 'split' || layout === 'editorial')) picture = h.art(s.id);
    }
    const framed = picture && s.frame && has;
    const media = picture ? `<div class="hero__media${framed ? ' hero__media--device' : ''}">${device(framed ? s.frame : '', picture)}${framed ? '' : '<span class="frame__deco" aria-hidden="true"></span>'}</div>` : '';
    return { cls: `hero hero--${layout}${picture ? '' : ' hero--noimage'}${s.peek && picture ? ' hero--peek' : ''}`, html: `<div class="wrap${layout === 'editorial' ? ' wrap--wide' : ''}">${copy}${media}</div>` };
  },

  text(h, s) {
    return { cls: `prose prose--${s.align2}`, html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${h.rich('rich', `${s.id}.body`, s.body)}</div>` };
  },

  media(h, s) {
    const own = h.image(s.image, { sizes: '(min-width: 860px) 50vw, 100vw' });
    const picture = own || h.art(s.id);
    const framed = s.frame && own;
    const words = `<div class="split__copy" data-reveal>${h.field('p', 'eyebrow', `${s.id}.eyebrow`, s.eyebrow, 'Small line (optional)')}${h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading')}${h.rich('rich', `${s.id}.body`, s.body)}${buttonRow(h, s.id, s.buttons)}</div>`;
    return { cls: `media${s.boxed ? ' media--boxed' : ''}`, html: `<div class="wrap"><div class="split split--${s.side}${picture ? '' : ' split--solo'}">${picture ? `<figure class="split__media shape-${s.shape}${framed ? ' split__media--device' : ''}" data-reveal>${device(framed ? s.frame : '', picture)}${framed ? '' : '<span class="frame__deco" aria-hidden="true"></span>'}${h.field('figcaption', 'split__caption', `${s.id}.caption`, s.caption, 'Caption (optional)')}</figure>` : ''}${words}</div></div>` };
  },

  tabs(h, s) {
    // Without JavaScript the panels simply follow one another.
    const panels = s.items
      .map((x, i) => {
        const base = `${s.id}.items.${i}`;
        const picture = h.image(x.image, { cls: 'tab__img', sizes: '(min-width: 900px) 480px, 100vw' });
        return `<div class="tab${picture ? ' tab--pictured' : ''}" id="${s.id}-panel-${i}"><div class="tab__words">${h.field('h3', 'tab__title', `${base}.title`, x.title, 'Tab name')}${h.rich('rich', `${base}.text`, x.text)}</div>${picture ? `<div class="tab__media">${picture}</div>` : ''}</div>`;
      })
      .join('');
    return { cls: 'tabbed', html: `<div class="wrap">${sectionHead(h, s)}<div class="tabs-box"${h.ctx.editing ? '' : ' data-tabs'}>${panels}</div></div>` };
  },
  gallery(h, s) {
    const items = s.items
      .map((item, i) => {
        const m = h.site.media[item.image];
        if (!m) return '';
        const pic = h.image(item.image, { sizes: `(min-width: 960px) ${Math.round(100 / Number(s.columns))}vw, (min-width: 640px) 50vw, 100vw` });
        // The link needs a name whenever the picture inside it is silent.
        const label = m.alt && !m.decorative ? '' : ` aria-label="${esc(h.t('Open photo {0}', i + 1))}${item.caption ? `: ${esc(item.caption)}` : ''}"`;
        const body = s.lightbox ? `<a class="zoom" href="${esc(h.mediaUrl(item.image))}" data-lightbox="${s.id}" data-caption="${esc(item.caption)}"${label}>${pic}</a>` : pic;
        const tagged = s.filters ? ` data-item data-category="${esc(item.category.trim())}" data-search=""` : '';
        const extra = s.first && i >= Number(s.first) ? ' shot--extra' : '';
        const caption = s.captions ? h.field('figcaption', '', `${s.id}.items.${i}.caption`, item.caption, 'Caption (optional)') : '';
        return `<li class="shot${extra}"${tagged} data-reveal><figure>${body}${caption}</figure></li>`;
      })
      .join('');
    // While editing, an empty gallery previews its layout with artwork.
    const ghosts = !items && h.ctx.editing
      ? [0, 1, 2, 3, 4, 5].map((i) => `<li class="shot shot--ghost"><figure>${h.art(`${s.id}-${i}`)}</figure></li>`).join('')
      : '';
    const empty = !items && h.ctx.editing ? '<p class="empty empty--note">Add photos in the panel. These placeholders are not published.</p>' : '';
    const strip = s.layout === 'strip' ? ` tabindex="0" aria-label="${esc(h.t('Scrollable photos'))}"` : '';
    const filters = s.filters ? filterTools(h.t, s.id, [...new Set(s.items.map((x) => x.category.trim()).filter(Boolean))], '') : '';
    const tools = `${filters}${galleryTools(h, s, items)}`;
    // Shown by the script, which is also what does the hiding.
    const capped = s.first && s.items.length > Number(s.first) && !h.ctx.editing;
    const showAll = capped ? `<button type="button" class="btn btn--ghost btn--small" data-show-all="${s.id}" hidden>${esc(h.t('Show all photographs'))}</button>` : '';
    const under = showAll || s.buttons.some((x) => x.label) ? `<div class="gallery-under">${showAll}${buttonRow(h, s.id, s.buttons)}</div>` : '';
    return { cls: `gallery${s.filterStyle === 'segmented' ? ' gallery--segmented' : ''}`, html: `<div class="wrap wrap--wide">${sectionHead(h, s)}${tools ? `<div class="gallery-bar">${tools}</div>` : ''}${empty}<ul class="shots shots--${s.layout} cols-${s.columns}" data-gallery="${s.id}"${strip}>${items || ghosts}</ul>${under}</div>` };
  },

  cards(h, s) {
    const items = s.items
      .map((item, i) => {
        const base = `${s.id}.items.${i}`;
        const compact = ['apps', 'tiles', 'rows', 'strip', 'showcase', 'quicklinks', 'facts'].includes(s.style);
        const picture = h.image(item.image, { sizes: compact ? '120px' : '(min-width: 960px) 33vw, 100vw', cls: compact ? 'appicon appicon--app' : 'card__img' });
        const glyph = item.emoji ? `<span class="card__emoji" aria-hidden="true">${esc(item.emoji)}</span>` : item.icon && s.style !== 'numbered' ? `<span class="card__icon">${icon(item.icon)}</span>` : '';
        const mark = picture || glyph;
        const number = s.style === 'numbered' ? `<span class="card__number" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>` : '';
        const more = item.href && item.linkLabel ? h.anchorTag(item.href, 'card__link', `${esc(item.linkLabel)}${s.style === 'showcase' ? '<span class="card__arrow" aria-hidden="true"> &rarr;</span>' : ''}`, h.counted(item.linkLabel)) : '';
        if (['rows', 'strip', 'quicklinks', 'facts'].includes(s.style)) {
          const words = `<span class="card__words">${h.field('strong', 'card__title', `${base}.title`, item.title, 'Title')}${h.field('span', 'card__text', `${base}.text`, item.text, 'Text')}</span>`;
          const inside = `${mark}${words}`;
          return `<li class="card" data-reveal>${item.href ? h.anchorTag(item.href, 'card__row', inside, h.counted(item.title)) : `<span class="card__row">${inside}</span>`}</li>`;
        }
        const tags = item.tags.split(',').map((t) => t.trim()).filter(Boolean);
        const chips = tags.length ? `<ul class="tags" aria-label="Tags">${tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
        // The showcase borrows each picture's own colours for a soft glow.
        const tint = s.style === 'showcase' && picture ? `<span class="card__tint" aria-hidden="true">${h.image(item.image, { sizes: '96px', cls: '', alt: '' })}</span>` : '';
        return `<li class="card" data-reveal>${tint}${number}${mark}${h.field(hasTitle(s) ? 'h3' : 'h2', 'card__title', `${base}.title`, item.title, 'Title')}${h.field('p', 'card__text', `${base}.text`, item.text, 'Text')}${chips}${more}</li>`;
      })
      .join('');
    const grid = s.style === 'strip' ? 'badgeline' : `grid cols-${s.columns}`;
    return { cls: `cards cards--${s.style}`, html: `<div class="wrap">${sectionHead(h, s)}<ul class="${grid}">${items}</ul>${buttonRow(h, s.id, s.buttons)}</div>` };
  },

  links(h, s, { first }) {
    const items = s.items
      .map((item, i) => {
        if (!item.label && !h.ctx.editing) return '';
        const url = h.href(item.href);
        const art = item.icon || (url ? describeLink(url).icon : 'link');
        const body = `<span class="linkrow__icon">${icon(art)}</span><span class="linkrow__body">${h.field('span', 'linkrow__label', `${s.id}.items.${i}.label`, item.label, 'Link title')}${h.field('span', 'linkrow__note', `${s.id}.items.${i}.note`, item.note, 'Second line (optional)')}</span>`;
        return `<li data-reveal>${h.anchorTag(item.href, `linkrow${item.featured ? ' linkrow--featured' : ''}`, body, h.counted(item.label))}</li>`;
      })
      .join('');
    const photo = h.image(s.avatar, { cls: 'avatar', sizes: '160px', eager: first }) || h.art(`${s.id}-face`, 'avatar art');
    const avatar = photo ? `<div class="avatar-ring">${photo}</div>` : '';
    return { cls: `linktree linktree--${s.style}`, html: `<div class="wrap ${s.style === 'tiles' ? 'wrap--narrow' : 'wrap--tiny'}">${avatar}${h.title(first ? 'h1' : 'h2', 'linktree__title', `${s.id}.heading`, s.heading, 'Your name')}${h.field('p', 'linktree__bio', `${s.id}.text`, s.text, 'Short bio')}<ul class="linklist">${items}</ul>${s.showSocial ? socialLinks(h.site) : ''}</div>` };
  },

  products(h, s) {
    const { currency } = h.site.commerce;
    const detail = new Map(
      productPages(h.site)
        .filter((p) => p.section.id === s.id)
        .map((p) => [p.index, p.slug]),
    );
    const categories = [...new Set(s.items.map((x) => x.category.trim()).filter(Boolean))];
    const items = s.items
      .map((item, i) => {
        const base = `${s.id}.items.${i}`;
        const actions = buyControls(h, item);
        const page = detail.has(i) && !h.ctx.editing ? h.ctx.product(detail.get(i)) : '';
        const price = formatPrice(item.price, currency, h.site.meta.language);
        const priceHooks = h.ctx.editing ? ` data-focus="${base}.price"` : '';
        const picture = h.image(item.image, { cls: 'product__img', sizes: '(min-width: 960px) 33vw, 100vw' }) || h.art(`${s.id}-${i}`, 'product__img art');
        const media = picture ? `<div class="product__media">${picture}</div>` : '';
        const name = h.field(hasTitle(s) ? 'h3' : 'h2', 'product__name', `${base}.name`, item.name, 'Product name');
        const search = s.filters ? ` data-item data-category="${esc(item.category.trim())}" data-search="${esc(`${item.name} ${item.category} ${item.description}`.toLowerCase())}"` : '';
        return `<li class="product${item.soldOut ? ' product--soldout' : ''}"${search} data-reveal>${page && media ? `<a class="product__cover" href="${esc(page)}" tabindex="-1" aria-hidden="true">${media}</a>` : media}<div class="product__body">${item.badge ? `<p class="badge">${esc(item.badge)}</p>` : ''}${page ? `<a class="product__link" href="${esc(page)}">${name}</a>` : name}${price ? `<p class="product__price"${priceHooks}>${esc(price)}</p>` : ''}${h.field('p', 'product__desc', `${base}.description`, item.description, 'Description')}${actions}</div></li>`;
      })
      .join('');
    const paid = s.items.some((x) => [x.url, ...x.options.map((o) => o.url)].some((u) => checkoutInfo(u).ok));
    // Filtering needs scripts, so the controls stay hidden until they can work.
    const filters = s.filters ? filterTools(h.t, s.id, categories, 'Search products') : '';
    return { cls: 'shop', html: `<div class="wrap">${sectionHead(h, s)}${filters}<ul class="grid cols-${s.columns}">${items}</ul>${h.field('p', 'smallprint', `${s.id}.note`, s.note, 'Small print (optional)')}${paid ? `<p class="smallprint">${esc(h.t('Payments are completed on the payment provider’s secure page.'))}</p>` : ''}</div>` };
  },

  posts(h, s) {
    const editing = Boolean(h.ctx.editing);
    const all = postPages(h.site, { drafts: editing }).filter((p) => p.section.id === s.id);
    const shown = s.show === 'all' || editing ? all : all.slice(0, Number(s.show));
    const items = shown.map((entry) => postCard(h, entry)).join('');
    const more = all.length > shown.length && !editing ? `<p class="posts__more"><a class="btn btn--ghost" href="${esc(h.ctx.blog())}">${esc(h.t('All posts'))}</a></p>` : '';
    const empty = !items && editing ? '<p class="empty">Add your first post in the panel.</p>' : '';
    return { cls: 'posts', html: `<div class="wrap">${sectionHead(h, s)}<ul class="grid ${s.layout === 'list' ? 'cols-1 posts--list' : 'cols-3'}">${items}</ul>${empty}${more}</div>` };
  },

  video(h, s) {
    const embed = parseVideo(s.url);
    const m = h.site.media[s.file];
    let player = '';
    if (embed) player = h.facade(embed, { title: s.title, poster: s.poster });
    else if (m?.kind === 'video') {
      const poster = h.site.media[s.poster] ? ` poster="${esc(h.mediaUrl(s.poster))}"` : '';
      player = `<video class="player" controls playsinline preload="metadata" src="${esc(h.mediaUrl(s.file))}"${poster} aria-label="${esc(s.title || s.heading || 'Video')}"></video>`;
    } else if (h.ctx.editing) player = '<p class="empty">Paste a YouTube or Vimeo link in the panel.</p>';
    return { cls: 'video', html: `<div class="wrap">${sectionHead(h, s)}${player}${h.field('p', 'caption', `${s.id}.caption`, s.caption, 'Caption (optional)')}</div>` };
  },

  audio(h, s) {
    const embed = parseAudio(s.url);
    const m = h.site.media[s.file];
    let player = '';
    if (embed) player = h.facade(embed, { title: s.caption || s.heading, height: embed.height });
    else if (m?.kind === 'audio') player = `<audio class="player" controls preload="metadata" src="${esc(h.mediaUrl(s.file))}" aria-label="${esc(s.caption || s.heading || 'Audio')}"></audio>`;
    else if (h.ctx.editing) player = '<p class="empty">Paste a Spotify or SoundCloud link, or upload audio.</p>';
    return { cls: 'audio', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${player}${h.field('p', 'caption', `${s.id}.caption`, s.caption, 'Caption (optional)')}</div>` };
  },

  quotes(h, s) {
    const items = s.items
      .map((q, i) => {
        const base = `${s.id}.items.${i}`;
        return `<li class="quote" data-reveal><figure>${h.field('blockquote', '', `${base}.quote`, q.quote, 'What they said')}<figcaption>${h.image(q.image, { cls: 'quote__face', sizes: '56px', alt: '' })}<span>${h.field('strong', '', `${base}.name`, q.name, 'Name')}${h.field('span', 'quote__detail', `${base}.detail`, q.detail, 'Role or town')}</span></figcaption></figure></li>`;
      })
      .join('');
    return { cls: 'quotes', html: `<div class="wrap">${sectionHead(h, s)}<ul class="grid cols-${Math.min(3, Math.max(1, s.items.length))}">${items}</ul></div>` };
  },

  menu(h, s) {
    const { currency, language } = { currency: h.site.commerce.currency, language: h.site.meta.language };
    const groups = s.groups
      .map((group, g) => {
        const base = `${s.id}.groups.${g}`;
        const rows = group.items
          .map((x, i) => `<li class="entry"><div class="entry__line">${h.field('span', 'entry__name', `${base}.items.${i}.name`, x.name, 'Name')}<span class="entry__dots" aria-hidden="true"></span><span class="entry__price">${esc(formatPrice(x.price, currency, language))}</span></div>${h.field('p', 'entry__desc', `${base}.items.${i}.description`, x.description, 'Description (optional)')}</li>`)
          .join('');
        return `<div class="menu__group" data-reveal>${h.field(hasTitle(s) ? 'h3' : 'h2', 'menu__title', `${base}.title`, group.title, 'Group name')}<ul>${rows}</ul></div>`;
      })
      .join('');
    return { cls: 'menu', html: `<div class="wrap">${sectionHead(h, s)}<div class="menu__groups">${groups}</div>${h.field('p', 'smallprint', `${s.id}.note`, s.note, 'Small print (optional)')}</div>` };
  },

  social(h, s) {
    const items = s.items
      .map((x) => {
        const url = cleanUrl(x.url);
        if (!url || url.startsWith('page:') || url.startsWith('#')) return '';
        const info = describeLink(url);
        const name = x.name || info.label;
        return `<li data-reveal><a href="${esc(url)}" rel="me noopener" aria-label="${esc(name)}">${icon(info.icon)}${s.style === 'cards' ? `<span>${esc(name)}</span>` : ''}</a></li>`;
      })
      .join('');
    return { cls: `socials socials--${s.style}`, html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${items ? `<ul class="social social--big">${items}</ul>` : ''}</div>` };
  },

  stats(h, s) {
    const items = s.items.map((x, i) => `<li data-reveal>${h.field('span', 'stat__value', `${s.id}.items.${i}.value`, x.value, '10+')}${h.field('span', 'stat__label', `${s.id}.items.${i}.label`, x.label, 'What it means')}</li>`).join('');
    return { cls: `stats stats--${s.style}`, html: `<div class="wrap">${sectionHead(h, s)}<ul class="statrow">${items}</ul></div>` };
  },

  logos(h, s) {
    const items = s.items
      .map((x) => {
        const m = h.site.media[x.image];
        if (!m && !x.name) return '';
        const art = m ? h.image(x.image, { cls: `logo-img ${plateClass(h.site, x.image)}`, sizes: '180px', alt: x.name || m.alt }) : `<span>${esc(x.name)}</span>`;
        return `<li>${x.href ? h.anchorTag(x.href, 'logo-link', art) : art}</li>`;
      })
      .join('');
    return { cls: 'logos', html: `<div class="wrap">${sectionHead(h, s)}<ul class="logorow">${items}</ul></div>` };
  },

  faq(h, s) {
    const items = s.items
      .map((x, i) => `<details class="qa" data-reveal${h.ctx.editing ? ' open' : ''}><summary>${h.field('span', '', `${s.id}.items.${i}.question`, x.question, 'Question')}</summary>${h.rich('rich', `${s.id}.items.${i}.answer`, x.answer)}</details>`)
      .join('');
    return { cls: `faq${s.style === 'compact' ? ' faq--compact' : ''}`, html: `<div class="wrap wrap--narrow">${h.field('p', 'eyebrow section__kicker', `${s.id}.eyebrow`, s.eyebrow, 'Small line (optional)')}${sectionHead(h, s)}${items}${buttonRow(h, s.id, s.buttons)}</div>` };
  },

  contact(h, s) {
    const rows = [];
    const row = (name, inner) => rows.push(`<li>${icon(name)}<div>${inner}</div></li>`);
    const email = cleanUrl(s.email);
    if (email.startsWith('mailto:')) row('email', `<a href="${esc(email)}">${h.field('span', '', `${s.id}.email`, s.email)}</a>`);
    if (s.phone) row('phone', `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${h.field('span', '', `${s.id}.phone`, s.phone)}</a>`);
    if (s.address) {
      const place = encodeURIComponent(s.address.replace(/\n/g, ', '));
      const own = cleanUrl(s.mapLink);
      const ways = own
        ? `<a href="${esc(own)}" rel="noopener">${esc(h.t('Get directions'))}</a>`
        : `<span class="maplinks"><a href="https://www.google.com/maps/search/?api=1&amp;query=${place}" rel="noopener">${esc(h.t('Google Maps'))}</a><a href="https://maps.apple.com/?q=${place}" rel="noopener">${esc(h.t('Apple Maps'))}</a><a href="https://www.openstreetmap.org/search?query=${place}" rel="noopener">${esc(h.t('OpenStreetMap'))}</a></span>`;
      row('pin', `<address>${h.field('span', '', `${s.id}.address`, s.address)}</address>${ways}`);
    }
    if (s.hours.length) {
      row('clock', `<dl class="hours">${s.hours.map((x) => `<div><dt>${esc(x.days)}</dt><dd>${esc(x.times)}</dd></div>`).join('')}</dl>`);
    }
    const action = cleanUrl(s.formAction);
    let form = '';
    if (s.layout !== 'buttons' && s.useEdge && (h.edge.url || h.ctx.editing)) {
      h.edge.used = Boolean(h.edge.url);
      const fieldId = (name) => `${s.id}-${name}`;
      const notice = h.edge.url ? '' : '<p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this form.</p>';
      form = h.edge.url || h.ctx.editing ? `<form class="form" data-edge-form="${esc(`${h.edge.url}/f/${edgeId(s.id)}`)}" data-edge-sent="${esc(h.t('Thank you. Your message was sent.'))}"><label for="${fieldId('name')}">${esc(h.t('Your name'))}</label><input id="${fieldId('name')}" name="Name" autocomplete="name" required><label for="${fieldId('email')}">${esc(h.t('Your email'))}</label><input id="${fieldId('email')}" name="Email" type="email" autocomplete="email" required><label for="${fieldId('message')}">${esc(h.t('Message'))}</label><textarea id="${fieldId('message')}" name="Message" rows="5" required></textarea><div class="hp" aria-hidden="true"><label for="${fieldId('company')}">${esc(h.t('Leave empty'))}</label><input id="${fieldId('company')}" name="_hp" tabindex="-1" autocomplete="off"></div><button class="btn" type="submit">${esc(s.formButton || h.t('Send message'))}</button><p class="form__status" role="status" aria-live="polite"></p>${notice}</form>` : '';
    } else if (s.layout !== 'buttons' && action.startsWith('https://')) {
      h.formHosts.add(new URL(action).origin);
      const fieldId = (name) => `${s.id}-${name}`;
      form = `<form class="form" action="${esc(action)}" method="post"><label for="${fieldId('name')}">${esc(h.t('Your name'))}</label><input id="${fieldId('name')}" name="name" autocomplete="name" required><label for="${fieldId('email')}">${esc(h.t('Your email'))}</label><input id="${fieldId('email')}" name="email" type="email" autocomplete="email" required><label for="${fieldId('message')}">${esc(h.t('Message'))}</label><textarea id="${fieldId('message')}" name="message" rows="5" required></textarea><div class="hp" aria-hidden="true"><label for="${fieldId('company')}">${esc(h.t('Leave empty'))}</label><input id="${fieldId('company')}" name="_gotcha" tabindex="-1" autocomplete="off"></div><button class="btn" type="submit">${esc(s.formButton || h.t('Send message'))}</button></form>`;
    }
    // No form service: let the visitor's own email app write the message.
    const address = email.startsWith('mailto:') ? email.slice(7).split('?')[0] : '';
    if (!form && !(s.useEdge && h.edge.url) && s.mailForm && s.layout !== 'buttons' && address) {
      const fieldId = (name) => `${s.id}-${name}`;
      form = `<form class="form" action="mailto:${esc(address)}" method="get" enctype="text/plain" data-mailto="${esc(address)}"><input type="hidden" name="subject" value="${esc(h.t('Message from your website'))}"><label for="${fieldId('name')}">${esc(h.t('Your name'))}</label><input id="${fieldId('name')}" name="name" autocomplete="name" required><label for="${fieldId('email')}">${esc(h.t('Your email'))}</label><input id="${fieldId('email')}" name="email" type="email" autocomplete="email" required><label for="${fieldId('message')}">${esc(h.t('Message'))}</label><textarea id="${fieldId('message')}" name="body" rows="5" required></textarea><button class="btn" type="submit">${esc(s.formButton || h.t('Send message'))}</button><p class="form__note">${esc(h.t('This opens your email app, ready to send.'))}</p></form>`;
      h.formHosts.add('mailto:');
    }
    const spot = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(s.mapPosition ?? '');
    let map = '';
    if (spot && Math.abs(spot[1]) <= 90 && Math.abs(spot[2]) <= 180) {
      const lat = Number(spot[1]);
      const lng = Number(spot[2]);
      const box = [lng - 0.008, lat - 0.005, lng + 0.008, lat + 0.005].map((n) => n.toFixed(5)).join(',');
      h.frames.add('https://www.openstreetmap.org');
      const src = `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat},${lng}`;
      const page = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
      map = `<div class="contact__map"><div class="embed embed--map" data-embed="${esc(src)}" data-title="${esc(h.t('Map'))}"><a class="embed__play" href="${esc(page)}" rel="noopener">${icon('pin', 'embed__icon')}<span>${esc(h.t('Show the map'))}</span><small>${esc(h.t('Loads from {0}', 'OpenStreetMap'))}</small></a></div></div>`;
    }
    return { cls: `contact contact--${s.layout}`, html: `<div class="wrap"><div class="contact__grid${form && s.layout === 'split' ? '' : ' contact__grid--solo'}"><div>${h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading')}${h.field('p', 'section__intro', `${s.id}.text`, s.text, 'Invitation')}<ul class="contact__list">${rows.join('')}</ul></div>${form}</div>${map}</div>` };
  },

  unlock(h, s) {
    const m = h.site.media[s.good];
    const good = m?.kind === 'locked' ? m : null;
    const price = formatPrice(s.price, h.site.commerce.currency, h.site.meta.language);
    const info = checkoutInfo(s.buyUrl);
    const buy = info.ok ? `<a class="btn" href="${esc(info.url)}" rel="noopener"${h.counted(`Buy ${good?.name ?? ''}`)}>${esc(s.buttonLabel || h.t('Buy now'))}</a>` : '';
    const picture = h.image(s.image, { cls: 'unlock__img', sizes: '(min-width: 860px) 40vw, 100vw' }) || h.art(`${s.id}-cover`, 'unlock__img art');
    let box = '';
    if (good) {
      h.locks.add(s.id);
      const id = (name) => `${s.id}-${name}`;
      box = `<div class="unlock__box" data-unlock="${esc(h.mediaUrl(s.good))}" data-product="${esc(s.good)}" data-name="${esc(good.name)}"><details class="unlock__details"><summary>${icon('download')}<span>${esc(h.t('Already bought it? Unlock here'))}</span></summary><form class="form unlock__form" novalidate><p class="unlock__intro">${esc(h.t('Open the unlock link you were sent, or enter your personal code.'))}</p><label for="${id('email')}">${esc(h.t('Email you bought it with'))}</label><input id="${id('email')}" name="email" type="email" autocomplete="email"><label for="${id('code')}">${esc(h.t('Your code'))}</label><textarea id="${id('code')}" name="code" rows="3" autocapitalize="off" spellcheck="false"></textarea><button class="btn" type="submit">${esc(h.t('Unlock'))}</button></form><p class="unlock__status" role="status"></p><p class="unlock__result" hidden><a class="btn unlock__download">${esc(h.t('Save your file'))}</a></p><noscript><p>${esc(h.t('Unlocking needs JavaScript.'))}</p></noscript></details></div>`;
    } else if (h.ctx.editing) box = '<p class="empty">Choose the file to protect in the panel.</p>';
    return { cls: 'digital', html: `<div class="wrap"><div class="unlock__grid" data-reveal><div class="unlock__media">${picture}</div><div>${h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading')}${h.field('p', 'section__intro', `${s.id}.text`, s.text, 'What buyers get')}${price ? `<p class="plan__price"><span>${esc(price)}</span></p>` : ''}${buy ? `<div class="actions">${buy}</div>` : ''}${box}</div></div></div>` };
  },

  html(h, s) {
    const head = sectionHead(h, s);
    let body = '';
    if (h.ctx.editing || h.ctx.inlineCss) {
      // Never executed in the editor: only a stand-in is shown.
      body = `<div class="empty html-placeholder"><p><strong>Custom HTML embed</strong></p><p>${s.code.trim() ? 'It is not run in the editor. Publish to see it.' : 'Paste your embed code in the panel.'}</p></div>`;
    } else if (s.code.trim() && !h.page.protected) {
      h.frames.add("'self'");
      body = `<iframe class="html-embed html-embed--${s.size}" src="${esc(h.ctx.asset(`embeds/${s.id}.html`))}" title="${esc(s.title || plainText(s.heading) || 'Embedded content')}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    }
    return { cls: 'custom-html', html: `<div class="wrap">${head}${body}</div>` };
  },

  resume(h, s, { first }) {
    const id = s.id;
    const line = (value) => esc(value.trim());
    const list = (text) => {
      const points = bulletsOf(text);
      return points.length ? `<ul>${points.map((p) => `<li>${inline(p, (u) => h.href(u) || '#')}</li>`).join('')}</ul>` : '';
    };
    const dates = (a, b) => [a, b].map((x) => x.trim()).filter(Boolean).join(' – ');
    const block = (title, body) => (body ? `<section class="cv__block"><h2>${esc(h.t(title))}</h2>${body}</section>` : '');
    const entry = (title, where, when, body) => `<div class="cv__entry" data-reveal><div class="cv__row"><h3>${title}</h3>${when ? `<p class="cv__dates">${line(when)}</p>` : ''}</div>${where ? `<p class="cv__where">${where}</p>` : ''}${body}</div>`;

    const contacts = [];
    if (s.location) contacts.push(`<li>${line(s.location)}</li>`);
    const email = cleanUrl(s.email);
    if (email.startsWith('mailto:')) contacts.push(`<li><a href="${esc(email)}">${line(s.email)}</a></li>`);
    if (s.phone) {
      // "print-only" keeps a number out of sight on the web but in the PDF.
      contacts.push(`<li${s.privateContact ? ' class="print-only"' : ''}><a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${line(s.phone)}</a></li>`);
    }
    for (const l of s.links) {
      const url = h.href(l.url);
      if (url) contacts.push(`<li><a href="${esc(url)}" rel="noopener">${line(l.label || describeLink(url).label)}<span class="print-only"> (${esc(url.replace(/^https?:\/\/(www\.)?|^mailto:/, '').replace(/\/$/, ''))})</span></a></li>`);
    }
    const photo = h.image(s.photo, { cls: 'cv__photo', sizes: '140px', eager: first });
    const save = s.downloadButton ? `<p class="cv__save" data-print hidden><button type="button" class="btn">${esc(h.t('Save as PDF'))}</button></p>` : '';
    const head = `<header class="cv__head">${photo}<div>${h.field(first ? 'h1' : 'h2', 'cv__name', `${id}.name`, s.name, 'Your name')}${h.field('p', 'cv__headline', `${id}.headline`, s.headline, 'Headline')}<ul class="cv__contact">${contacts.join('')}</ul></div>${save}</header>`;
    const summary = block('Summary', s.summary || h.ctx.editing ? h.field('p', '', `${id}.summary`, s.summary, 'Summary') : '');
    const experience = block('Experience', s.experience.filter((x) => x.role || x.company).map((x) => entry(line(x.role || x.company), [x.role ? x.company : '', x.location].filter(Boolean).map(line).join(' · '), dates(x.start, x.end), list(x.bullets))).join(''));
    const projects = block('Projects', s.projects.filter((x) => x.name).map((x) => {
      const url = h.href(x.url);
      return entry(url ? `<a href="${esc(url)}" rel="noopener">${line(x.name)}</a>` : line(x.name), '', '', `${x.description ? `<p>${line(x.description)}</p>` : ''}${list(x.bullets)}`);
    }).join(''));
    const education = block('Education', s.education.filter((x) => x.school || x.degree).map((x) => entry(line(x.degree || x.school), x.degree ? line(x.school) : '', x.dates, x.details ? `<p>${line(x.details)}</p>` : '')).join(''));
    const skills = block('Skills', s.skills.filter((x) => x.items.trim()).map((x) => `<div class="cv__skills">${x.group ? `<h3>${line(x.group)}</h3>` : ''}<ul>${x.items.split(',').map((y) => y.trim()).filter(Boolean).map((y) => `<li>${esc(y)}</li>`).join('')}</ul></div>`).join(''));
    const extras = block('Certificates and awards', s.extras.length ? `<ul class="cv__extras">${s.extras.filter((x) => x.title).map((x) => `<li><strong>${line(x.title)}</strong>${x.detail ? ` — ${line(x.detail)}` : ''}</li>`).join('')}</ul>` : '');
    return { cls: `resume resume--${s.paper}`, html: `<div class="wrap wrap--narrow"><article class="cv">${head}${summary}${experience}${projects}${education}${skills}${extras}</article></div>` };
  },

  table(h, s) {
    const columns = s.columns.split('\n').map((c) => c.trim()).filter(Boolean).slice(0, 5);
    const best = Number(s.highlight);
    const answer = (value) => {
      const word = value.trim().toLowerCase();
      if (word === 'yes') return `<span class="tick" aria-hidden="true">&#10003;</span><span class="sr-only">${esc(h.t('Yes'))}</span>`;
      if (word === 'no') return `<span class="cross" aria-hidden="true">&#10005;</span><span class="sr-only">${esc(h.t('No'))}</span>`;
      return value.trim() ? esc(value.trim()) : `<span class="sr-only">${esc(h.t('Not stated'))}</span>&ndash;`;
    };
    const cls = (i) => (i + 1 === best ? ' class="is-best"' : '');
    const rows = s.items
      .map((row) => {
        const values = row.values.split('|');
        return `<tr><th scope="row">${inline(row.label)}</th>${columns.map((_, i) => `<td${cls(i)}>${answer(values[i] ?? '')}</td>`).join('')}</tr>`;
      })
      .join('');
    const table = columns.length
      ? `<div class="table-scroll" tabindex="0" role="region" aria-label="${esc(plainText(s.heading) || h.t('Comparison'))}"><table class="compare-table"><thead><tr><td></td>${columns.map((c, i) => `<th scope="col"${cls(i)}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
      : '';
    return { cls: 'comparison', html: `<div class="wrap">${sectionHead(h, s)}${table}${h.field('p', 'smallprint', `${s.id}.note`, s.note, 'Small print (optional)')}</div>` };
  },

  datatable(h, s) {
    const rows = parseTable(s.data);
    const head = s.header ? rows[0] : null;
    const all = s.header ? rows.slice(1) : rows;
    const foot = s.totals && all.length > 1 ? all.at(-1) : null;
    const body = foot ? all.slice(0, -1) : all;
    const width = rows[0]?.length ?? 0;
    const align = alignments(s.align, body, width).map((a) => ({ left: 'start', right: 'end', center: 'center' })[a]);
    const cls = (i) => ` class="t-${align[i]}"`;
    const cell = (value, i, attr = '') => `<td${cls(i)}${attr}>${inline(value)}</td>`;
    const labelled = (i) => (head?.[i] ? ` data-label="${esc(plainText(head[i]))}"` : '');
    const rowHead = (value, i) => `<th scope="row"${cls(i)}>${inline(value)}</th>`;
    const caption = s.caption ? `<caption>${esc(plainText(s.caption))}</caption>` : '';
    const thead = head ? `<thead><tr>${head.map((x, i) => `<th scope="col"${cls(i)}>${inline(x)}</th>`).join('')}</tr></thead>` : '';
    const tbody = body
      .map((row) => `<tr>${row.map((x, i) => (s.rowHeads && i === 0 ? rowHead(x, i) : cell(x, i, labelled(i)))).join('')}</tr>`)
      .join('');
    const tfoot = foot ? `<tfoot><tr>${foot.map((x, i) => (i === 0 ? rowHead(x, i) : cell(x, i, labelled(i)))).join('')}</tr></tfoot>` : '';
    const label = s.caption || plainText(s.heading) || h.t('Table');
    const table = width
      ? `<div class="table-scroll data-scroll" tabindex="0" role="region" aria-label="${esc(plainText(label))}"><table class="data-table${s.sortable && head ? ' is-sortable' : ''}${s.striped ? ' is-striped' : ''}${s.pinFirst && s.phone !== 'stack' ? ' is-pinned' : ''}${s.phone === 'stack' ? ' is-stacked' : ''}"${s.sortable && head ? ' data-sort' : ''}>${caption}${thead}<tbody>${tbody}</tbody>${tfoot}</table></div>`
      : '';
    const finder = width && s.filterable && body.length > 1
      ? `<div class="table-filter" data-filter hidden><label>${esc(h.t('Search this table'))}<input type="search" autocomplete="off"></label><p class="table-filter__none" hidden>${esc(h.t('No rows match.'))}</p><p class="sr-only" role="status" data-count="${esc(h.t('{n} rows shown'))}"></p></div>`
      : '';
    return { cls: 'datatable', html: `<div class="wrap">${sectionHead(h, s)}${finder}${table}${h.field('p', 'smallprint', `${s.id}.note`, s.note, 'Small print (optional)')}</div>` };
  },

  ...eventSections({ sectionHead }),

  slideshow(h, s) {
    const slides = s.items.filter((x) => h.ctx.editing || x.image || x.title || x.text);
    const total = slides.length;
    const items = slides
      .map((x, i) => {
        const base = `${s.id}.items.${s.items.indexOf(x)}`;
        const picture = h.image(x.image, { cls: 'slide__img', sizes: s.style === 'carousel' ? '(min-width: 960px) 33vw, 85vw' : '100vw' }) || h.art(`${s.id}-${i}`, 'slide__img art');
        const button = x.href && x.linkLabel ? h.anchorTag(x.href, 'btn', esc(x.linkLabel), h.counted(x.linkLabel)) : '';
        const heading = h.title(s.heading ? 'h3' : 'h2', 'slide__title', `${base}.title`, x.title, 'Slide title');
        const text = h.field('p', 'slide__text', `${base}.text`, x.text, 'Words (optional)');
        const words = heading || text || button ? `<div class="slide__body">${heading}${text}${button ? `<div class="actions">${button}</div>` : ''}</div>` : '';
        return `<div class="slide${words ? ' slide--words' : ''}" role="group" aria-roledescription="slide" aria-label="${esc(h.t('{0} of {1}', i + 1, total))}"><div class="slide__media">${picture}</div>${words}</div>`;
      })
      .join('');
    const fade = s.transition === 'fade' && s.style !== 'carousel' ? 'fade' : 'slide';
    const auto = s.autoplay && !h.ctx.editing ? ` data-autoplay="${s.seconds}"` : '';
    const controls = total > 1
      ? `<div class="slider__controls">${s.autoplay ? `<button type="button" class="slider__play" aria-label="${esc(h.t('Pause slideshow'))}"></button>` : ''}<button type="button" class="slider__prev" aria-label="${esc(h.t('Previous slide'))}">&#8249;</button><div class="slider__dots"></div><button type="button" class="slider__next" aria-label="${esc(h.t('Next slide'))}">&#8250;</button></div>`
      : '';
    const body = total
      ? `<div class="slider slider--${s.style} ratio-${s.ratio}" data-slider data-transition="${fade}"${auto}><div class="slider__track" tabindex="0" role="group" aria-roledescription="carousel" aria-label="${esc(plainText(s.heading) || h.t('Slideshow'))}">${items}</div>${controls}</div>`
      : '';
    const head = sectionHead(h, s);
    return { cls: `slideshow slideshow--${s.style}${head ? '' : ' slideshow--bare'}`, html: `${head ? `<div class="wrap">${head}</div>` : ''}<div class="${s.style === 'full' ? 'bleed' : 'wrap wrap--wide'}">${body}</div>` };
  },

  compare(h, s) {
    const side = (id, label, kind) => {
      const picture = h.image(id, { cls: 'compare__img', sizes: '(min-width: 1000px) 960px, 100vw' }) || (h.ctx.editing ? h.art(`${s.id}-${kind}`, 'compare__img art') : '');
      return picture ? `<figure class="compare__item compare__item--${kind}">${picture}<figcaption>${esc(label)}</figcaption></figure>` : '';
    };
    const after = side(s.after, s.afterLabel || h.t('After'), 'after');
    const before = side(s.before, s.beforeLabel || h.t('Before'), 'before');
    const body = after && before
      ? `<div class="compare" data-compare data-reveal>${after}${before}<span class="compare__line" aria-hidden="true"></span><input class="compare__range" type="range" min="0" max="100" value="50" aria-label="${esc(h.t('Slide to compare the two photos'))}"></div>`
      : '';
    return { cls: 'comparing', html: `<div class="wrap">${sectionHead(h, s)}${body}${h.field('p', 'caption', `${s.id}.caption`, s.caption, 'Caption (optional)')}</div>` };
  },

  plans(h, s) {
    const { currency } = h.site.commerce;
    const items = s.items
      .map((x, i) => {
        const base = `${s.id}.items.${i}`;
        const features = x.features.split('\n').map((f) => f.trim()).filter(Boolean);
        const price = formatPrice(x.price, currency, h.site.meta.language);
        const cta = x.buttonLabel && h.href(x.href)
          ? h.anchorTag(x.href, x.highlight ? 'btn' : 'btn btn--ghost', `${esc(x.buttonLabel)}<span class="sr-only">: ${esc(x.name)}</span>`, h.counted(`${x.buttonLabel} ${x.name}`))
          : '';
        const hooks = h.ctx.editing ? ` data-focus="${base}.price"` : '';
        return `<li class="plan${x.highlight ? ' plan--best' : ''}" data-reveal>${x.badge ? `<p class="badge">${esc(x.badge)}</p>` : ''}${h.field(hasTitle(s) ? 'h3' : 'h2', 'plan__name', `${base}.name`, x.name, 'Package name')}${price ? `<p class="plan__price"${hooks}><span>${esc(price)}</span> ${esc(x.period)}</p>` : ''}${h.field('p', 'plan__desc', `${base}.description`, x.description, 'Who it is for')}${features.length ? `<ul class="plan__features">${features.map((f) => `<li>${inline(f, (u) => h.href(u) || '#')}</li>`).join('')}</ul>` : ''}${cta}</li>`;
      })
      .join('');
    return { cls: 'pricing', html: `<div class="wrap">${sectionHead(h, s)}<ul class="grid plans plans--${s.style} cols-${s.style === 'rows' ? 1 : Math.min(Number(s.columns), Math.max(1, s.items.length))}">${items}</ul>${h.field('p', 'smallprint', `${s.id}.note`, s.note, 'Small print (optional)')}</div>` };
  },

  steps(h, s) {
    if (s.style === 'archive') return archiveSteps(h, s);
    if (s.style === 'grouped') return groupedSteps(h, s);
    const items = s.items
      .map((x, i) => {
        const base = `${s.id}.items.${i}`;
        const marker = s.style === 'timeline' ? h.field('p', 'step__label', `${base}.label`, x.label, 'Time or date') : `<span class="step__number" aria-hidden="true">${i + 1}</span>`;
        return `<li class="step" data-reveal>${marker}<div class="step__body">${h.field(hasTitle(s) ? 'h3' : 'h2', 'step__title', `${base}.title`, x.title, 'Title')}${h.field('p', 'step__text', `${base}.text`, x.text, 'Details')}</div></li>`;
      })
      .join('');
    return { cls: `process process--${s.style}`, html: `<div class="wrap${s.style === 'timeline' ? ' wrap--narrow' : ''}">${sectionHead(h, s)}<ol class="steps">${items}</ol></div>` };
  },

  ribbon(h, s) {
    const words = s.items.map((x) => x.text).filter(Boolean);
    const set = (hidden) => `<ul class="ribbon__set"${hidden ? ' aria-hidden="true"' : ''}>${words.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
    // Repeated so the band always fills the screen; only the first set is read aloud.
    const body = words.length ? `<div class="ribbon ribbon--${s.size}" data-drift><div class="ribbon__row">${set(false)}${set(true)}${set(true)}${set(true)}</div></div>` : (h.ctx.editing ? '<p class="empty">Add some words in the panel.</p>' : '');
    return { cls: 'band', html: body };
  },

  signup(h, s) {
    const benefits = s.benefits.split('\n').map((b) => b.trim()).filter(Boolean);
    const action = cleanUrl(s.formAction);
    const edgeLive = Boolean(s.useEdge && h.edge.url);
    const live = edgeLive || action.startsWith('https://');
    if (edgeLive) h.edge.used = true;
    else if (live) h.formHosts.add(new URL(action).origin);
    const safeName = (value, fallback) => (/^[\w[\]-]{1,64}$/.test(value) ? value : fallback);
    const id = (name) => `${s.id}-${name}`;
    let form = '';
    if (live || h.ctx.editing) {
      const name = s.askName ? `<label for="${id('name')}">${esc(h.t('First name'))}</label><input id="${id('name')}" name="${esc(edgeLive ? 'name' : safeName(s.nameField, 'first_name'))}" autocomplete="given-name">` : '';
      // The edge keeps what the visitor agreed to, so it always asks.
      const sentence = s.consent || (edgeLive ? h.t('Yes, email me news. I can unsubscribe at any time.') : '');
      const consent = sentence ? `<label class="consent"><input type="checkbox" name="consent" value="yes" required><span>${esc(sentence)}</span></label>` : '';
      const notice = live ? '' : s.useEdge ? '<p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this form.</p>' : '<p class="empty">Paste your mailing service’s form address in the panel. Until then, visitors will not see this form.</p>';
      const wires = edgeLive ? ` data-edge-signup="${esc(`${h.edge.url}/n`)}" data-edge-sent="${esc(h.t('Thank you. You are on the list.'))}"` : ` action="${esc(live ? action : '')}" method="post" data-utm`;
      form = `<form class="form signup__form"${wires}>${name}<label for="${id('email')}">${esc(h.t('Email address'))}</label><input id="${id('email')}" name="${esc(edgeLive ? 'email' : safeName(s.emailField, 'email'))}" type="email" autocomplete="email" required>${consent}<div class="hp" aria-hidden="true"><label for="${id('company')}">${esc(h.t('Leave empty'))}</label><input id="${id('company')}" name="${edgeLive ? '_hp' : '_gotcha'}" tabindex="-1" autocomplete="off"></div><button class="btn" type="submit"${h.counted(s.buttonLabel || 'Sign up')}>${esc(s.buttonLabel || h.t('Sign me up'))}</button>${edgeLive ? '<p class="form__status" role="status" aria-live="polite"></p>' : ''}${h.field('p', 'fineprint', `${s.id}.fineprint`, s.fineprint, 'Reassurance (optional)')}${notice}</form>`;
    }
    const picture = h.image(s.image, { cls: 'signup__img', sizes: '(min-width: 860px) 40vw, 100vw' });
    const list = benefits.length ? `<ul class="ticks">${benefits.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
    return { cls: 'signup', html: `<div class="wrap"><div class="signup__panel" data-reveal><div class="signup__copy">${picture}${h.field('p', 'eyebrow', `${s.id}.eyebrow`, s.eyebrow, 'Small line (optional)')}${h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading')}${h.field('p', 'section__intro', `${s.id}.text`, s.text, 'Why sign up?')}${list}</div>${form}</div></div>` };
  },

  helpdesk(h, s) {
    const id = (name) => `${s.id}-${name}`;
    let body;
    if (h.edge.url) {
      h.edge.used = true;
      body = `<div data-edge-help="${esc(h.edge.url)}" data-edge-sent="${esc(h.t('Thank you. Your message was sent.'))}"><form class="form" data-help-open><label for="${id('name')}">${esc(h.t('Your name'))}</label><input id="${id('name')}" name="name" autocomplete="name" required><label for="${id('email')}">${esc(h.t('Your email'))}</label><input id="${id('email')}" name="email" type="email" autocomplete="email" required><label for="${id('subject')}">${esc(h.t('Subject'))}</label><input id="${id('subject')}" name="subject" required><label for="${id('message')}">${esc(h.t('Message'))}</label><textarea id="${id('message')}" name="message" rows="5" required></textarea><div class="hp" aria-hidden="true"><label for="${id('company')}">${esc(h.t('Leave empty'))}</label><input id="${id('company')}" name="_hp" tabindex="-1" autocomplete="off"></div><button class="btn" type="submit">${esc(s.buttonLabel || h.t('Send request'))}</button><p class="form__status" role="status" aria-live="polite"></p></form><div class="help__thread" data-help-thread hidden></div></div>`;
    } else if (h.ctx.editing) body = '<p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this section.</p>';
    else return { cls: 'helpdesk', html: '' };
    return { cls: 'helpdesk', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${body}</div>` };
  },

  countdown(h, s) {
    const target = countdownTarget(s.date, s.zone);
    let clock = '';
    if (target) {
      const readable = new Intl.DateTimeFormat(h.site.meta.language, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`${target.slice(0, 19)}Z`));
      const unit = (key, label) => `<li><span data-unit="${key}">0</span><small>${esc(h.t(label))}</small></li>`;
      clock = `<div class="count" data-countdown="${target}"><p class="count__date"><time datetime="${target}">${esc(readable)}</time></p><div class="count__units" role="timer" aria-label="${esc(h.t('Time remaining'))}"><ul>${unit('d', 'days')}${unit('h', 'hours')}${unit('m', 'minutes')}${unit('s', 'seconds')}</ul></div><p class="count__done" hidden>${esc(s.done || h.t('It’s here!'))}</p></div>`;
    } else if (h.ctx.editing) clock = '<p class="empty">Type the date like 2027-06-14 17:00.</p>';
    return { cls: 'countdown', html: `<div class="wrap wrap--narrow" data-reveal>${h.title('h2', 'section__title', `${s.id}.heading`, s.heading, 'Heading')}${h.field('p', 'section__intro', `${s.id}.text`, s.text, 'What happens then?')}${clock}${buttonRow(h, s.id, s.buttons)}</div>` };
  },

  account(h, s) {
    if (!h.edge.url) return { cls: 'account', html: h.ctx.editing ? `<div class="wrap wrap--narrow">${sectionHead(h, s)}<p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this section.</p></div>` : '' };
    h.edge.used = true;
    h.members.blobs = true;
    const id = (name) => `${s.id}-${name}`;
    const status = '<p class="form__status" role="status" aria-live="polite" data-lp-note></p>';
    const hp = `<div class="hp" aria-hidden="true"><label for="${id('hp')}">${esc(h.t('Leave empty'))}</label><input id="${id('hp')}" name="_hp" tabindex="-1" autocomplete="off"></div>`;
    const extras = s.profile.split('\n').map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_ -]{1,40}$/.test(x)).slice(0, 8);
    const welcome = h.site.members.signup ? `<label for="${id('name')}">${esc(h.t('Your name'))}</label><input id="${id('name')}" name="name" autocomplete="name">` : '';
    const password = s.password ? `<details class="account__more"><summary>${esc(h.t('Sign in with a password instead'))}</summary><form class="form" data-lp-password-login><label for="${id('pe')}">${esc(h.t('Email address'))}</label><input id="${id('pe')}" name="email" type="email" autocomplete="email" required><label for="${id('pp')}">${esc(h.t('Password'))}</label><input id="${id('pp')}" name="password" type="password" autocomplete="current-password" required><button class="btn" type="submit">${esc(h.t('Sign in'))}</button>${status}</form></details>` : '';
    const signedOut = `<div data-lp-pane="in" hidden><form class="form" data-lp-login><label for="${id('email')}">${esc(h.t('Email address'))}</label><input id="${id('email')}" name="email" type="email" autocomplete="email" required>${welcome}${hp}<button class="btn" type="submit">${esc(h.t('Email me a sign-in link'))}</button>${status}</form><form class="form" data-lp-code hidden><label for="${id('code')}">${esc(h.t('Sign-in code'))}</label><input id="${id('code')}" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="12" required><button class="btn" type="submit">${esc(h.t('Sign in'))}</button>${status}</form>${password}</div>`;
    const detail = `<section class="account__block"><h3>${esc(h.t('Your details'))}</h3><form class="form" data-lp-profile><label for="${id('pname')}">${esc(h.t('Your name'))}</label><input id="${id('pname')}" name="name" autocomplete="name">${extras.map((label, i) => `<label for="${id(`x${i}`)}">${esc(label)}</label><input id="${id(`x${i}`)}" name="p:${esc(label)}" maxlength="200">`).join('')}<button class="btn" type="submit">${esc(h.t('Save details'))}</button>${status}</form></section>`;
    const orders = s.orders ? `<section class="account__block"><h3>${esc(h.t('Your orders'))}</h3><ul class="account__list" data-lp-orders></ul></section>` : '';
    const subs = s.subscriptions ? `<section class="account__block"><h3>${esc(h.t('Your subscriptions'))}</h3><ul class="account__list" data-lp-subs></ul></section>` : '';
    const gifts = s.gifts ? `<section class="account__block"><h3>${esc(h.t('Redeem a gift code'))}</h3><form class="form" data-lp-redeem><label for="${id('gc')}">${esc(h.t('Gift code'))}</label><input id="${id('gc')}" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" required><button class="btn" type="submit">${esc(h.t('Redeem'))}</button>${status}</form></section>` : '';
    const usesComments = h.site.pages.some((pg) => pg.sections.some((x) => x.type === 'comments' || (x.type === 'posts' && x.comments)));
    const mine = usesComments ? `<section class="account__block" hidden><h3>${esc(h.t('Your comments'))}</h3><ul class="account__list" data-lp-mycomments></ul></section>` : '';
    const progress = `<section class="account__block" hidden><h3>${esc(h.t('Your progress'))}</h3><ul class="account__list" data-lp-progress></ul></section>`;
    const feed = s.feed ? `<section class="account__block"><h3>${esc(h.t('Your private feed'))}</h3><p>${esc(h.t('Copy this link into your feed reader. It is yours alone: making a new one stops the old one.'))}</p><p><button type="button" class="btn btn--ghost btn--small" data-lp-feed-make>${esc(h.t('Make my private feed link'))}</button> <button type="button" class="btn btn--ghost btn--small" data-lp-feed-stop>${esc(h.t('Stop my private feed'))}</button></p><input class="help__link" data-lp-feed-link readonly hidden aria-label="${esc(h.t('Your private feed'))}"><p class="form__status" role="status" aria-live="polite" data-lp-note></p></section>` : '';
    const security = `<section class="account__block"><h3>${esc(s.password ? h.t('Password and email') : h.t('Email address'))}</h3>${s.password ? `<form class="form" data-lp-newpassword><label for="${id('np')}">${esc(h.t('New password (10 characters or more)'))}</label><input id="${id('np')}" name="password" type="password" autocomplete="new-password" minlength="10" required><label for="${id('cp')}" data-lp-current hidden>${esc(h.t('Current password'))}</label><input id="${id('cp')}" name="current" type="password" autocomplete="current-password" hidden><button class="btn" type="submit">${esc(h.t('Save password'))}</button>${status}</form>` : ''}<form class="form" data-lp-newemail><label for="${id('ne')}">${esc(h.t('New email address'))}</label><input id="${id('ne')}" name="email" type="email" autocomplete="email" required><button class="btn" type="submit">${esc(h.t('Send confirmation link'))}</button>${status}</form><p><button type="button" class="btn btn--ghost btn--small" data-lp-logout-all>${esc(h.t('Sign out everywhere'))}</button> <button type="button" class="btn btn--ghost btn--small" data-lp-export>${esc(h.t('Download my data'))}</button> <button type="button" class="btn btn--ghost btn--small" data-lp-delete data-confirm="${esc(h.t('This deletes your account and everything we hold about you. Delete it?'))}">${esc(h.t('Delete my account'))}</button></p><p class="account__note">${esc(h.t('Downloading or deleting covers what this site’s own server holds about you. It cannot reach your payment provider, your email service or backups, which keep their own records.'))}</p>${status}</section>`;
    const signedIn = `<div data-lp-pane="out" hidden><p class="account__who"><span data-lp-who></span> <button type="button" class="btn btn--ghost btn--small" data-lp-logout>${esc(h.t('Sign out'))}</button></p><section class="account__block"><h3>${esc(h.t('Your access'))}</h3><ul class="account__list" data-lp-access></ul></section>${detail}${gifts}${orders}${subs}${progress}${mine}${feed}${security}</div>`;
    const words = { done: h.t('Done.'), saved: h.t('Saved.'), bad: h.t('Something went wrong. Please try again in a moment.') };
    return { cls: 'account', html: `<div class="wrap wrap--narrow" data-lp-app data-lp-edge="${esc(h.edge.url)}" data-lp-home="${esc(h.ctx.page(h.page))}" data-lp-signup="${h.site.members.signup ? 1 : 0}" data-lp-done="${esc(words.done)}" data-lp-saved="${esc(words.saved)}">${sectionHead(h, s)}${signedOut}${signedIn}<noscript><p>${esc(h.t('This page needs JavaScript to sign in.'))}</p></noscript></div>` };
  },

  memberfiles(h, s) {
    const items = s.items.filter((item) => h.site.media[item.file]);
    const list = items.length
      ? `<ul class="downloads">${items.map((item) => `<li><a class="btn btn--ghost" href="${esc(h.mediaUrl(item.file))}" download="${esc(h.site.media[item.file].name)}">${esc(item.label || h.site.media[item.file].name)}</a></li>`).join('')}</ul>`
      : (h.ctx.editing ? '<p class="empty">Add the files people can download.</p>' : '');
    return { cls: 'memberfiles', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${list}</div>` };
  },

  comments(h, s) {
    const body = commentsMarkup(h, threadPath(h.ctx.page(h.page)));
    return { cls: 'comments-section', html: body ? `<div class="wrap wrap--narrow">${sectionHead(h, s)}${body}</div>` : (h.ctx.editing ? '<div class="wrap wrap--narrow"><p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this section.</p></div>' : '') };
  },

  memberlock(h, s) {
    for (const x of s.frames.split('\n').filter((y) => y.startsWith('https://'))) h.frames.add(x);
    for (const x of s.forms.split('\n').filter((y) => y.startsWith('https://'))) h.formHosts.add(x);
    if (h.ctx.editing || !h.edge.url) {
      // Nothing to fetch it from: the page says so, in the editor and, until the server is set up, to visitors.
      return { cls: 'member-gate', html: `<div class="wrap wrap--narrow"><p class="empty">${h.ctx.editing ? 'The words for this are kept on your Lightpost server. Open the Members panel in the Grow tab to bring them back to this device.' : esc(h.t('Members only'))}</p></div>` };
    }
    return { cls: 'member-gate', html: gateMarkup(h, { lock: s.scope === 'page' ? `p-${h.page.id}` : `s-${s.id}`, page: s.scope === 'page', mode: s.access, names: accessList(s.accessName) }) };
  },

  cta(h, s) {
    return { cls: 'cta', html: `<div class="wrap wrap--narrow" data-reveal>${iconMark(h, s.icon)}${h.title('h2', 'cta__title', `${s.id}.heading`, s.heading, 'Heading')}${h.field('p', 'cta__text', `${s.id}.text`, s.text, 'Supporting sentence')}${buttonRow(h, s.id, s.buttons)}${s.social ? socialLinks(h.site) : ''}${copyBox(h, s)}</div>` };
  },
};

/** A logo that would disappear into the page gets a backing plate (see css.js). */
export function plateClass(site, id) {
  return site.media[id]?.inks.length ? `plate-${id}` : '';
}

export function socialLinks(site) {
  const items = site.social
    .map(({ url }) => {
      const clean = cleanUrl(url);
      if (!clean || clean.startsWith('page:') || clean.startsWith('#')) return '';
      const info = describeLink(clean);
      return `<li><a href="${esc(clean)}" rel="me noopener" aria-label="${esc(info.label)}">${icon(info.icon)}</a></li>`;
    })
    .join('');
  return items ? `<ul class="social">${items}</ul>` : '';
}

/** A silent loop behind a section. The visitor script starts it. */
function backgroundVideo(h, s) {
  const clip = h.site.media[s.bgVideo];
  if (clip?.kind !== 'video') return '';
  const photo = h.site.media[s.bgImage];
  const poster = photo?.kind === 'image' ? ` poster="${esc(h.ctx.asset(photo.files.at(-1).path))}"` : '';
  return `<video class="bg__img bg__video" data-bgvideo src="${esc(h.mediaUrl(s.bgVideo))}"${poster} muted loop playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`;
}

export function renderSection(h, s, index) {
  const first = index === 0;
  const { cls, html, backdrop: own = '' } = RENDER[s.type](h, s, { first });
  const hooks = h.ctx.editing ? ` data-section="${s.id}" data-type="${s.type}"` : '';
  const id = s.anchor || s.id;
  // A welcome banner's own photo wins over a separate background photo.
  const still = own || h.image(s.bgImage, { cls: 'bg__img', eager: first, alt: '' });
  const photo = backgroundVideo(h, s) || still;
  const moving = photo && s.bgEffect !== 'none' ? ` data-parallax="${s.bgEffect}"` : '';
  const layers = photo ? `<div class="bg"${moving}>${photo}</div><div class="bg__scrim"></div>` : backgroundLayer(s);
  const classes = [
    'section', s.bgColor ? `tone-custom tone-c${s.bgColor.slice(1)}` : `tone-${s.tone}`, cls,
    photo && 'has-bg',
    s.entrance && `enter-${s.entrance}`,
    s.space && `space-${s.space}`,
    s.height && `tall-${s.height}`,
    s.float && 'floats',
    s.edge && !first && `edge edge-${s.edge}`,
    s.align && `align-${s.align}`,
    s.hidden && 'is-hidden',
  ].filter(Boolean).join(' ');
  return `<section class="${classes}" id="${esc(id)}"${hooks}>${layers}${html}</section>`;
}

/** Sorting and slideshow controls, shown only once the script can run them. */
function galleryTools(h, s, items) {
  if (!items || (!s.sorting && !(s.slideshow && s.lightbox))) return '';
  const option = (value, label) => `<option value="${value}">${esc(h.t(label))}</option>`;
  const sort = s.sorting ? `<label class="gallery-sort"><span>${esc(h.t('Sort photos'))}</span><select data-sort="${s.id}">${option('mine', 'My order')}${option('az', 'Captions A to Z')}${option('reverse', 'Reverse order')}${option('shuffle', 'Shuffle')}</select></label>` : '';
  const play = s.slideshow && s.lightbox ? `<button type="button" class="btn btn--ghost btn--small" data-play="${s.id}">${esc(h.t('Play slideshow'))}</button>` : '';
  return `<div class="gallery-tools" data-gallery-tools hidden>${sort}${play}</div>`;
}

/** Years down the side, entries in a grid; older ones wait behind a button. */
function archiveSteps(h, s) {
  const limit = h.ctx.editing ? 0 : Number(s.first);
  const entry = (x, i) => {
    const base = `${s.id}.items.${i}`;
    const picture = h.site.media[x.image] ? h.image(x.image, { cls: 'tile__pic', sizes: '48px', alt: '' }) : '';
    const words = `${picture}<span class="tile__words">${h.field('strong', 'tile__title', `${base}.title`, x.title, 'Title')}${h.field('span', 'tile__text', `${base}.text`, x.text, 'Details')}</span>`;
    const story = x.story.trim() && !h.ctx.editing;
    return story
      ? `<li><details class="tile"><summary>${words}<span class="tile__more" aria-hidden="true"></span></summary><div class="tile__story">${markdown(x.story, (u) => h.href(u) || '#')}</div></details></li>`
      : `<li><div class="tile tile--plain">${words}</div></li>`;
  };
  const years = (list) => {
    const groups = new Map();
    for (const [x, i] of list) {
      const name = x.label.trim();
      (groups.get(name) ?? groups.set(name, []).get(name)).push([x, i]);
    }
    return [...groups].map(([name, entries]) => `<div class="archive__year"><h3 class="archive__label">${esc(name || '·')}</h3><ul class="archive__grid">${entries.map(([x, i]) => entry(x, i)).join('')}</ul></div>`).join('');
  };
  const all = s.items.map((x, i) => [x, i]);
  const head = limit ? all.slice(0, limit) : all;
  const rest = limit ? all.slice(limit) : [];
  const more = rest.length ? `<details class="archive__rest"><summary><span class="btn btn--ghost btn--small">${esc(h.t('Show earlier'))}</span></summary>${years(rest)}</details>` : '';
  return { cls: 'process process--archive', html: `<div class="wrap">${sectionHead(h, s)}<div class="archive">${years(head)}${more}</div></div>` };
}

/** A long history, one year (or heading) at a time. The newest stays open. */
function groupedSteps(h, s) {
  const groups = new Map();
  s.items.forEach((x, i) => {
    const name = x.label.trim();
    (groups.get(name) ?? groups.set(name, []).get(name)).push([x, i]);
  });
  const pictured = s.items.some((x) => h.site.media[x.image]);
  const html = [...groups].map(([name, entries], g) => {
    const rows = entries.map(([x, i]) => {
      const base = `${s.id}.items.${i}`;
      const words = `${h.field('h3', 'step__title', `${base}.title`, x.title, 'Title')}${h.field('p', 'step__text', `${base}.text`, x.text, 'Details')}`;
      if (!pictured) return `<li class="era__item">${words}</li>`;
      const picture = h.image(x.image, { cls: 'era__pic', sizes: '48px', alt: '' }) || '<span class="era__pic" aria-hidden="true"></span>';
      return `<li class="era__item">${picture}<div class="era__words">${words}</div></li>`;
    }).join('');
    return `<details class="era"${g === 0 || h.ctx.editing ? ' open' : ''}><summary><span>${esc(name || '·')}</span><small>${entries.length}</small></summary><ol class="era__list">${rows}</ol></details>`;
  }).join('');
  return { cls: 'process process--grouped', html: `<div class="wrap${pictured ? '' : ' wrap--narrow'}">${sectionHead(h, s)}<div class="eras${pictured ? ' eras--pictured' : ''}">${html}</div></div>` };
}

function brandMark(h) {
  const { site } = h;
  const logo = h.image(site.brand.logo, { cls: `brand__logo ${plateClass(site, site.brand.logo)}`, sizes: '200px', eager: true, alt: site.brand.showName ? '' : site.meta.name });
  const name = site.brand.showName || !logo ? h.field('span', 'brand__name', 'meta.name', site.meta.name, 'Site name') : '';
  return `${logo}${name}`;
}

/** Entries of the owner's menu that have something to show, or none. */
function menuEntries(h) {
  return h.site.menu.items.filter((x) => x.label.trim() && (x.panel === 'none' ? h.href(x.href) : x.groups.some((g) => g.links.some((l) => l.label.trim() && h.href(l.href)))));
}

/** One link inside a panel. */
function panelLink(h, l) {
  const current = l.href === `page:${h.page.id}` ? ' aria-current="page"' : '';
  const words = `<span class="mega__label">${esc(l.label)}</span>${l.description.trim() ? `<span class="mega__desc">${esc(l.description)}</span>` : ''}`;
  return `<li>${h.anchorTag(l.href, 'mega__link', words, current)}</li>`;
}

/** A dropdown or mega menu. A <details>, so it opens with a tap or the keyboard even before scripts run. */
function megaEntry(h, x) {
  const groups = x.groups.map((g) => ({ ...g, links: g.links.filter((l) => l.label.trim() && h.href(l.href)) })).filter((g) => g.links.length);
  const here = groups.some((g) => g.links.some((l) => l.href === `page:${h.page.id}`));
  const mega = x.panel === 'mega';
  const columns = groups.map((g) => `<div class="mega__col">${g.title.trim() ? `<p class="mega__title">${esc(g.title)}</p>` : ''}<ul>${g.links.map((l) => panelLink(h, l)).join('')}</ul></div>`).join('');
  const picture = mega && x.image ? h.image(x.image, { cls: 'mega__picture', sizes: '360px' }) : '';
  const words = mega && (x.featureTitle.trim() || x.featureText.trim() || picture)
    ? `<div class="mega__feature">${picture}${x.featureTitle.trim() ? `<p class="mega__title">${esc(x.featureTitle)}</p>` : ''}${x.featureText.trim() ? `<p>${esc(x.featureText)}</p>` : ''}${x.featureLabel.trim() && h.href(x.featureHref) ? h.anchorTag(x.featureHref, 'btn btn--small', esc(x.featureLabel)) : ''}</div>`
    : '';
  const shape = mega ? `mega__panel--${x.width === 'full' ? 'full' : 'wide'}` : 'mega__panel--list';
  return `<li class="mega-item mega-item--${mega ? 'mega' : 'list'} mega-item--${esc(x.align)}"><details class="mega"><summary${here ? ' class="is-here"' : ''}>${esc(x.label)}<span class="mega__chevron" aria-hidden="true"></span></summary><div class="mega__panel ${shape}"><div class="mega__cols">${columns}</div>${words}</div></details></li>`;
}

function navList(h) {
  const { site, page, ctx } = h;
  const entries = menuEntries(h);
  if (entries.length) {
    return `<ul class="nav__list">${entries.map((x) => (x.panel === 'none'
      ? `<li>${h.anchorTag(x.href, '', esc(x.label), x.href === `page:${page.id}` ? ' aria-current="page"' : '')}</li>`
      : megaEntry(h, x))).join('')}</ul>`;
  }
  const items = site.pages.filter((p) => p.inNav && !p.unlisted);
  return items.length > 1
    ? `<ul>${items.map((p) => `<li><a href="${esc(ctx.page(p))}"${p.id === page.id ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`).join('')}</ul>`
    : '';
}

/** The footer's version of the menu: every link, without the panels. */
function footerList(h) {
  const entries = menuEntries(h);
  if (!entries.length) return navList(h);
  const rows = entries.flatMap((x) => (x.panel === 'none'
    ? [{ label: x.label, href: x.href }]
    : x.groups.flatMap((g) => g.links).filter((l) => l.label.trim() && h.href(l.href))));
  return `<ul>${rows.map((l) => `<li>${h.anchorTag(l.href, '', esc(l.label), l.href === `page:${h.page.id}` ? ' aria-current="page"' : '')}</li>`).join('')}</ul>`;
}

/** The links a page's own menu points to, or the site's pages. */
function ownList(h, links) {
  const items = links.filter((x) => x.label && h.href(x.href)).map((x) => `<li>${h.anchorTag(x.href, '', esc(x.label), x.href === `page:${h.page.id}` ? ' aria-current="page"' : '')}</li>`).join('');
  return items ? `<ul>${items}</ul>` : '';
}

function header(h) {
  const { site, page, ctx } = h;
  const own = hasPageMenu(page.menu) ? page.menu : null;
  let style = site.header.style || h.design.header;
  // A link page stays clean unless a header was asked for.
  const linksOnly = site.pages.length === 1 && page.sections[0]?.type === 'links';
  if (style === 'none' || (!site.header.style && linksOnly && !own)) return '';
  const links = page.focus ? '' : (own ? ownList(h, own.links) : navList(h));
  const { ctaLabel, ctaHref } = own ?? site.header;
  const cta = !page.focus && ctaLabel && h.href(ctaHref)
    ? h.anchorTag(ctaHref, 'btn btn--small', esc(ctaLabel), h.counted(ctaLabel))
    : '';
  const nav = links ? `<nav class="nav" aria-label="${esc(h.t('Main'))}">${links}</nav><details class="menu-toggle"><summary><span class="menu-toggle__bars" aria-hidden="true"></span>${esc(h.t('Menu'))}</summary><nav aria-label="${esc(h.t('Main menu'))}">${links}</nav></details>` : '';
  const back = site.header.backLabel && h.href(site.header.backHref)
    ? h.anchorTag(site.header.backHref, 'backlink', `<span aria-hidden="true">&larr;</span><span class="sr-only">${esc(site.header.backLabel)}</span>`, ` title="${esc(site.header.backLabel)}"`)
    : '';
  // A page with its own front door still offers the way back to the main one.
  const home = own && page !== site.pages[0] && !back
    ? `<a class="backlink" href="${esc(ctx.page(site.pages[0]))}" title="${esc(site.meta.name)}"><span aria-hidden="true">&larr;</span><span class="sr-only">${esc(site.meta.name)}</span></a>`
    : '';
  const brand = own && (own.name || own.logo)
    ? `<a class="brand" href="${esc(ctx.page(page))}">${own.logo ? h.image(own.logo, { cls: 'brand__logo brand__logo--page', sizes: '96px', eager: true, alt: own.name ? '' : page.title }) : ''}${own.name ? `<span class="brand__name">${esc(own.name)}</span>` : ''}</a>`
    : `<a class="brand" href="${esc(ctx.page(site.pages[0]))}">${brandMark(h)}</a>`;
  // See-through only where there is a full photo to see through to.
  if (style === 'clear') {
    const first = page.sections.find((s) => !s.hidden);
    const photo = first?.type === 'hero' && first.layout === 'cover' && (site.media[first.image] || site.media[first.bgImage]);
    style = photo ? 'bar site-header--clear is-over' : 'bar';
  }
  // Tools only work once scripts run, so they start hidden.
  const tools = [];
  // A page with its own front door shows the site's tools only if it says so.
  const sharing = !own || own.tools;
  if (site.header.search && ctx.searchHref && sharing) tools.push(`<button type="button" class="tool${site.header.searchPill ? ' tool--pill' : ''}" data-site-search="${esc(ctx.searchHref)}" aria-haspopup="dialog" aria-keyshortcuts="/" hidden>${icon('search')}${site.header.searchPill ? `<span>${esc(h.t('Search'))}</span><kbd aria-hidden="true">/</kbd>` : `<span class="sr-only">${esc(h.t('Search this site'))}</span>`}</button>`);
  if (site.header.themeSwitch && !ctx.editing && sharing) tools.push(`<button type="button" class="tool" data-theme-switch="${h.design.mode === 'dark' ? 'dark' : h.design.mode === 'auto' ? 'auto' : 'light'}" hidden>${icon('moon', 'icon ic-moon')}${icon('sun', 'icon ic-sun')}<span class="sr-only"></span></button>`);
  // Language links work without scripts, so they are not hidden.
  if (ctx.alternates?.length > 1 && !ctx.editing && sharing) {
    const here = ctx.alternates.find((x) => x.current) ?? ctx.alternates[0];
    // The notice that offers a visitor their own language is worded in that language.
    const offer = (x) => { const say = siteText(x.code); return ` data-prompt="${esc(say('This page is also available in {0}', x.name))}" data-stay="${esc(say('Stay here'))}"`; };
    tools.push(`<details class="langs"${site.languageAuto === 'off' ? '' : ` data-auto="${esc(site.languageAuto)}"`}><summary aria-label="${esc(h.t('Language'))}">${icon('globe')}<span>${esc(here.name)}</span></summary><ul>${ctx.alternates.map((x) => `<li><a href="${esc(x.href)}" lang="${esc(x.code)}" hreflang="${esc(x.code)}"${x.current ? ' aria-current="true"' : ''}${offer(x)}>${esc(x.name)}</a></li>`).join('')}</ul></details>`);
  }
  const extras = tools.length ? `<span class="header-tools">${tools.join('')}</span>` : '';
  return `<header class="site-header tone-plain site-header--${style}${site.header.sticky ? ' is-sticky' : ''}"><div class="wrap wrap--wide">${back}${home}${brand}${nav}${extras}${cta}</div></header>`;
}

/** Credit for stock photos the site uses, as their library asks. */
function photoCredits(h) {
  const people = new Map();
  for (const id of usedMediaIds(h.site)) {
    const credit = h.site.media[id].credit;
    if (credit) people.set(credit.url, credit);
  }
  if (!people.size) return '';
  const out = (url, text) => `<a href="${esc(url)}" rel="noopener">${esc(text)}</a>`;
  const names = new Map([...people.values()].map((c) => [c.name, c.url]));
  return `<p class="credit">${out('https://www.pexels.com', h.t('Photos from Pexels'))}: ${[...names].map(([name, url]) => out(url, name)).join(', ')}</p>`;
}

function footer(h) {
  const { site, page } = h;
  const own = page.menu ?? blankPageMenu();
  const line = own.footerText || site.footer.text || `© ${new Date().getFullYear()} ${site.meta.name}`;
  const credit = site.footer.showCredit ? `<p class="credit">${esc(h.t('Made with Lightpost'))}</p>` : '';
  const links = page.focus || own.footerLinks.length ? '' : footerList(h);
  // The site's name, writ large: a signature to end each page on.
  const wordmark = page.focus || page.sections[0]?.type === 'links' ? '' : `<p class="wordmark" aria-hidden="true">${esc(site.meta.name)}</p>`;
  const extra = page.focus ? '' : (own.footerLinks.length ? own.footerLinks : site.footer.links).filter((x) => x.label && h.href(x.href)).map((x) => `<li>${h.anchorTag(x.href, '', esc(x.label))}</li>`).join('');
  return `<footer class="site-footer tone-${['blend', 'line'].includes(h.design.layout.footer) ? 'plain' : 'contrast'}"><div class="wrap">${links ? `<nav class="footer-nav" aria-label="${esc(h.t('Footer'))}">${links}</nav>` : ''}${extra ? `<nav class="footer-more" aria-label="${esc(h.t('More links'))}"><ul>${extra}</ul></nav>` : ''}${site.footer.showSocial ? socialLinks(site) : ''}${own.footerText ? `<p class="footer-line">${esc(line)}</p>` : h.field('p', 'footer-line', 'footer.text', line, 'Footer line')}${photoCredits(h)}${credit}${wordmark}</div></footer>`;
}

/** A button that follows the visitor down the page. */
function actionBar(h) {
  const own = h.page.menu?.floatLabel && h.href(h.page.menu.floatHref) ? h.page.menu : null;
  // A page's own button replaces the site's bar and sits in the corner.
  if (own) return `<aside class="actionbar actionbar--corner${own.floatStyle === 'soft' ? ' actionbar--soft' : ''}" aria-label="${esc(h.t('Quick action'))}">${h.anchorTag(own.floatHref, 'btn', esc(own.floatLabel), h.counted(own.floatLabel))}</aside>`;
  const { actionBar: bar } = h.site;
  if (h.page.unlisted || h.page.protected || !bar.label || !h.href(bar.href)) return '';
  return `<aside class="actionbar tone-contrast" aria-label="${esc(h.t('Quick action'))}"><div class="actionbar__inner">${bar.text ? `<p>${esc(bar.text)}</p>` : ''}${h.anchorTag(bar.href, 'btn btn--small', esc(bar.label), h.counted(bar.label))}</div></aside>`;
}

/** Cookie-free visitor counting, only when the owner switches it on. */
export function analyticsTag(analytics) {
  const { provider, code } = analytics;
  if (!code) return null;
  if (provider === 'cloudflare') {
    return {
      tag: `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${esc(JSON.stringify({ token: code }))}"></script>`,
      script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com', img: '',
    };
  }
  if (provider === 'goatcounter') {
    return {
      tag: `<script async data-goatcounter="https://${code}.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>`,
      script: 'https://gc.zgo.at', connect: `https://${code}.goatcounter.com`, img: `https://${code}.goatcounter.com`,
    };
  }
  return null;
}

function productData(site, item, image) {
  const price = numericPrice(item.price);
  if (!item.name || !price) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: item.name,
    ...(item.description && { description: item.description }),
    ...(image && { image }),
    offers: {
      '@type': 'Offer',
      price,
      priceCurrency: site.commerce.currency,
      availability: `https://schema.org/${item.soldOut ? 'SoldOut' : 'InStock'}`,
    },
  };
}

function postData(ctx, { item, day, slug }, description, image) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: item.title,
    ...(description && { description }),
    ...(image && { image }),
    ...(day && { datePublished: day }),
    ...(item.author.trim() && { author: { '@type': 'Person', name: item.author.trim() } }),
    mainEntityOfPage: `${ctx.siteUrl}${ctx.langPrefix ?? ''}post/${slug}/`,
  };
}

function structuredData(site, page, ctx, description, socialUrl, product, post) {
  if (!ctx.siteUrl) return '';
  const data = [];
  if (product) data.push(productData(site, product, socialUrl));
  if (post) data.push(postData(ctx, post, description, socialUrl));
  if (!page.slug) {
    const contact = site.pages.flatMap((p) => p.sections).find((s) => s.type === 'contact' && !s.hidden);
    data.push({
      '@context': 'https://schema.org',
      '@type': site.meta.businessType || 'WebSite',
      name: site.meta.name,
      url: ctx.siteUrl,
      ...(description && { description }),
      ...(socialUrl && { image: socialUrl }),
      ...(site.meta.businessType && contact?.phone && { telephone: contact.phone }),
      ...(site.meta.businessType && contact?.address && { address: contact.address }),
      ...(site.social.length && { sameAs: site.social.map((x) => cleanUrl(x.url)).filter(isExternal) }),
    });
  }
  for (const s of page.sections) {
    if (s.hidden) continue;
    if (s.type === 'products') for (const item of s.items) data.push(productData(site, item));
    if (s.type === 'recipe') {
      const absolute = (id) => (site.media[id] ? new URL(site.media[id].files.at(-1).path, ctx.siteUrl).href : '');
      data.push(recipeData(site, s, { url: `${ctx.siteUrl}${ctx.langPrefix ?? ''}${page.slug ? `${page.slug}/` : ''}`, image: absolute(s.image), asset: absolute }));
    }
  }
  const questions = page.sections.filter((s) => s.type === 'faq' && !s.hidden).flatMap((s) => s.items).filter((q) => q.question && q.answer);
  if (questions.length) {
    data.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: questions.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: plainMarkdown(q.answer) } })),
    });
  }
  return data.filter(Boolean).map((d) => `<script type="application/ld+json">${safeJson(d)}</script>`).join('');
}

/** A place for signed-in members to talk. The words are kept on the owner's own server; this is only the frame. */
function commentsMarkup(h, thread) {
  if (!h.edge.url) return '';
  if (h.ctx.editing) return `<div class="comments"><h2 class="comments__title">${esc(h.t('Comments'))}</h2><p class="empty">Signed-in members read and write comments here.</p></div>`;
  h.edge.used = true;
  const id = `cm-${thread.replace(/[^A-Za-z0-9]/g, '').slice(0, 40)}`;
  const account = h.accountHref();
  const signIn = account ? ` <a class="btn btn--ghost btn--small" href="${esc(account)}" data-lp-signin>${esc(h.t('Sign in'))}</a>` : '';
  return `<div class="comments" data-lp-comments data-lp-edge="${esc(h.edge.url)}" data-lp-thread="${esc(thread)}"><h2 class="comments__title">${esc(h.t('Comments'))}</h2><p data-lp-comments-gate hidden>${esc(h.t('Sign in to read and write comments.'))}${signIn}</p><div data-lp-comments-box hidden><ul class="comments__list" data-lp-comments-list></ul><form class="form" data-lp-comment-form><label for="${id}">${esc(h.t('Write a comment'))}</label><textarea id="${id}" name="body" rows="4" maxlength="2000" required></textarea><button class="btn" type="submit">${esc(h.t('Post comment'))}</button><p class="form__status" role="status" aria-live="polite" data-lp-note></p></form></div></div>`;
}

/** The path a page or post is reached at, the same on every visit: what its comments hang from. */
const threadPath = (address) => new URL(address, 'https://thread.invalid').pathname;

/** What stands where members-only words were taken out: a prompt to sign in, or to subscribe when the owner has a payment link. */
function gateMarkup(h, { lock, page = false, post = false, mode, names }) {
  h.edge.used = true;
  h.members.blobs = true;
  const tier = mode === 'tier' ? h.site.members.tiers.find((t) => names.includes(t.id)) : null;
  const account = h.accountHref();
  const head = post
    ? `<p class="paywall__note">${esc(h.t('The rest of this is for subscribers.'))}</p>`
    : `<${page ? 'h1' : 'h2'} class="section__title">${esc(h.t('Members only'))}</${page ? 'h1' : 'h2'}><p>${esc(h.t('Sign in to see this.'))}</p>`;
  const buy = post && tier?.url ? `<a class="btn" href="${esc(tier.url)}">${esc(h.t('Subscribe'))}</a> ` : '';
  return `<div class="wrap wrap--narrow${post ? ' paywall' : ''}" data-lp-lock="${esc(lock)}" data-lp-edge="${esc(h.edge.url)}" data-lp-account="${esc(account)}" data-lp-buy="${esc(tier?.url ?? '')}" data-lp-page="${page ? 1 : 0}">${head}<p class="gate__actions">${buy}${account ? `<a class="btn${buy ? ' btn--ghost' : ''}" href="${esc(account)}" data-lp-signin>${esc(h.t('Sign in'))}</a>` : ''}</p><p class="form__status" role="status" aria-live="polite" data-lp-note></p><noscript><p>${esc(h.t('This page needs JavaScript to sign in.'))}</p></noscript></div>`;
}

const accessList = (value) => String(value ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

/** The edge accepts form names of letters, digits, - and _. */
const edgeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40) || 'form';

export function contentSecurityPolicy({ frames = [], forms = [], analytics = null, unlocks = false, opened = false, domains = [], search = false, edge = '', blobs = false } = {}) {
  const own = domains.map((d) => `https://${d}`);
  // Search reads one small file from the site itself.
  const connect = [(unlocks || search) && "'self'", analytics?.connect, edge, ...own].filter(Boolean).join(' ');
  const extra = (...values) => values.flat().filter(Boolean).map((v) => ` ${v}`).join('');
  return [
    "default-src 'none'",
    `script-src 'self'${extra(analytics?.script, own)}`,
    `style-src 'self'${extra(own)}`,
    // A password page shows its photos from memory once they are decrypted.
    `img-src 'self' data:${extra((opened || blobs) && 'blob:', analytics?.img, own)}`,
    `media-src 'self'${extra((opened || blobs) && 'blob:', own)}`,
    `font-src 'self'${extra(own)}`,
    connect && `connect-src ${connect}`,
    `frame-src ${[...frames, ...own].join(' ') || "'none'"}`,
    `form-action ${forms.length ? forms.join(' ') : "'none'"}`,
    "base-uri 'none'",
  ].filter(Boolean).join('; ');
}

function shell(h, { title, description, main, robots, social: shared = '', path, product, post }) {
  const { site, page, ctx } = h;
  const { design, palette } = h;
  const top = header(h);
  const bottom = footer(h);
  const bar = actionBar(h);
  // Pages that handle a password or key never run anyone else's code.
  const ownCode = !ctx.editing && !ctx.inlineCss && !h.locks.size;
  // An unlock link carries a secret in the address, so no other company's script
  // may run on a page that can receive one.
  const stats = ctx.editing || ctx.inlineCss || h.locks.size ? null : analyticsTag(site.analytics);
  // The owner's own server: forms and the help desk talk to it, and it may count visits (never on private pages).
  const live = !ctx.editing && !ctx.inlineCss && h.edge.url;
  const counting = Boolean(live && site.edge.count && !page.protected && !h.locks.size);
  const edgeConnect = live && (h.edge.used || counting) ? h.edge.url : '';
  // A recipe's own photo is what people share and what search engines show.
  const recipe = page.sections.some((s) => s.type === 'recipe' && !s.hidden);
  const dish = page.sections.find((s) => s.type === 'recipe' && !s.hidden && site.media[s.image])?.image;
  const social = shared || dish || (site.media[site.meta.socialImage] ? site.meta.socialImage : page.sections.find((s) => s.type === 'hero' && site.media[s.image])?.image);
  const socialUrl = social && ctx.siteUrl ? new URL(site.media[social].files.at(-1).path, ctx.siteUrl).href : '';
  const canonical = ctx.siteUrl ? ctx.siteUrl + (ctx.langPrefix ?? '') + (path ?? (page.slug ? `${page.slug}/` : '')) : '';
  const logo = site.media[site.brand.logo];
  const favicon = logo ? ctx.asset(logo.files[0].path) : ctx.asset('favicon.svg');
  const themeColors = Object.entries(palette)
    .map(([scheme, tones]) => `<meta name="theme-color" content="${tones.plain.bg}"${design.mode === 'auto' ? ` media="(prefers-color-scheme: ${scheme})"` : ''}>`)
    .join('');
  // The editor's preview carries its styles inline and must never run scripts.
  const csp = ctx.editing || ctx.inlineCss
    ? "script-src 'none'"
    : contentSecurityPolicy({ frames: [...h.frames], forms: [...h.formHosts], analytics: stats, unlocks: h.locks.size > 0, search: Boolean(site.header.search && ctx.searchHref), edge: edgeConnect, blobs: h.members.blobs, opened: Boolean(page.protected), domains: ownCode ? customDomains(site.custom.domains) : [] });
  const head = [
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${esc(csp)}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="strict-origin-when-cross-origin">',
    counting && `<meta name="lightpost-edge" content="${esc(h.edge.url)}">`,
    `<title>${esc(title)}</title>`,
    description && `<meta name="description" content="${esc(description)}">`,
    (robots || page.unlisted || page.protected || page.access || !site.publish.searchEngines) && '<meta name="robots" content="noindex">',
    canonical && !robots && !page.unlisted && !page.protected && !page.access && site.publish.searchEngines && `<link rel="canonical" href="${esc(canonical)}">`,
    // The same page in other languages, so search engines send each visitor to theirs.
    ...(site.publish.searchEngines && !page.unlisted && !robots ? (ctx.alternates ?? []).filter((x) => x.url).map((x) => `<link rel="alternate" hreflang="${esc(x.code)}" href="${esc(x.url)}">`) : []),
    site.publish.searchEngines && !page.unlisted && !robots && ctx.alternates?.[0]?.url && `<link rel="alternate" hreflang="x-default" href="${esc(ctx.alternates[0].url)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:type" content="${recipe ? 'article' : 'website'}">`,
    description && `<meta property="og:description" content="${esc(description)}">`,
    canonical && `<meta property="og:url" content="${esc(canonical)}">`,
    socialUrl && `<meta property="og:image" content="${esc(socialUrl)}"><meta name="twitter:card" content="summary_large_image">`,
    !page.slug && site.publish.googleVerification && `<meta name="google-site-verification" content="${esc(site.publish.googleVerification)}">`,
    !page.slug && site.publish.bingVerification && `<meta name="msvalidate.01" content="${esc(site.publish.bingVerification)}">`,
    themeColors,
    `<link rel="icon" href="${esc(favicon)}">`,
    ctx.inlineCss ? `<style>${ctx.inlineCss}${isRtl(site.meta.language) ? rtlCss(ctx.inlineCss) : ''}</style>` : `<link rel="stylesheet" href="${esc(ctx.cssHref)}">`,
    !ctx.inlineCss && ctx.rtlHref && isRtl(site.meta.language) && `<link rel="stylesheet" href="${esc(ctx.rtlHref)}">`,
    ctx.feedHref && `<link rel="alternate" type="application/rss+xml" title="${esc(site.meta.name)}" href="${esc(ctx.feedHref)}">`,
    ctx.customCssHref && `<link rel="stylesheet" href="${esc(ctx.customCssHref)}">`,
    // Runs before the page is drawn, so a chosen theme never flashes the other.
    site.header.themeSwitch && ctx.themeHref && `<script src="${esc(ctx.themeHref)}"></script>`,
    ctx.jsHref && `<script src="${esc(ctx.jsHref)}" defer></script>`,
    ownCode && ctx.customJsHref && `<script src="${esc(ctx.customJsHref)}" defer></script>`,
    !ctx.editing && structuredData(site, page, ctx, description, socialUrl, product, post),
    stats && stats.tag,
  ].filter(Boolean).join('\n');
  const banner = site.banner.text
    ? `<aside class="banner tone-brand" aria-label="${esc(h.t('Announcement'))}">${site.banner.href ? h.anchorTag(site.banner.href, 'banner__link', esc(site.banner.text)) : `<span>${esc(site.banner.text)}</span>`}</aside>`
    : '';
  const classes = [
    `theme-${design.id}`, `motion-${design.motion}`, `buttons-${design.buttons}`, `accent-${design.accent}`, `cards-${design.cards}`,
    `backdrop-${design.backdrop}`, `shape-${design.shape}`, `eyebrow-${design.eyebrow}`, ...layoutClasses(design.layout), bar && 'has-actionbar', page.focus && 'is-focused', design.type && `type-${design.type}`, design.buttonSize && 'bsize-compact', design.social && `social-${design.social}`, design.titles && 'titles-accent', page.noCheer && 'no-cheer',
  ].filter(Boolean).join(' ');
  return `<!doctype html>
<html lang="${esc(site.meta.language)}"${isRtl(site.meta.language) ? ' dir="rtl"' : ''}>
<head>
${head}
</head>
<body class="${classes}">
<a class="skip" href="#main">${esc(h.t('Skip to content'))}</a>
${banner}${top}
<main id="main" tabindex="-1">
${main}
</main>
${bottom}
${bar}
</body>
</html>
`;
}

/** The inside of <main>, plus what the page needs to be allowed to load. */
export function renderMain(site, page, ctx) {
  const h = helpers(site, page, ctx);
  const visible = page.sections.filter((s) => ctx.editing || !s.hidden);
  let main = visible.map((s, i) => renderSection(h, s, i)).join('\n');
  // Every page needs exactly one h1; add a hidden one when the design has none.
  if (!/<h1[\s>]/.test(main)) {
    main = `<h1 class="sr-only">${esc(page.slug ? page.title : site.meta.name)}</h1>\n${main}`;
  }
  if (!visible.length && ctx.editing) main += '<p class="empty empty--page">This page is empty. Add a section to begin.</p>';
  return { h, main };
}

/** What a visitor sees before entering the password. */
function passwordGate(page, t) {
  const id = `gate-${page.id}`;
  return `<section class="section tone-plain gate" data-gate="${esc(page.protected.html)}" data-salt="${esc(page.protected.salt)}" data-page="${esc(page.id)}"><div class="wrap wrap--tiny"><h1 class="section__title">${esc(t('This page is private'))}</h1><p>${esc(t('Enter the password to see it.'))}</p><form class="form gate__form" novalidate><label for="${id}">${esc(t('Password'))}</label><input id="${id}" type="password" name="password" autocomplete="current-password" required><button class="btn" type="submit">${esc(t('Open page'))}</button></form><p class="gate__status" role="status"></p><noscript><p>${esc(t('This page needs JavaScript to unlock.'))}</p></noscript></div></section>`;
}

export function renderPage(whole, page, ctx) {
  const site = pageView(whole, page);
  const sealed = page.protected && !ctx.editing && !ctx.inlineCss;
  const gate = () => {
    const own = helpers(site, page, ctx);
    return { h: own, main: passwordGate(page, own.t) };
  };
  const { h, main } = sealed ? gate() : renderMain(site, page, ctx);
  if (sealed) {
    page.protected.frames.forEach((x) => h.frames.add(x));
    page.protected.forms.forEach((x) => h.formHosts.add(x));
    h.locks.add(page.id);
  }
  return shell(h, { title: pageTitle(site, page), description: sealed ? '' : pageDescription(site, page), main });
}

/** A post's words: all of them, or the free teaser and a prompt to subscribe where the rest was taken out. */
function postBody(h, item, slug) {
  const link = (u) => h.href(u) || '#';
  const split = splitPaywall(item.body);
  if (split.sealed && !h.ctx.editing) {
    const gate = h.edge.url ? `<section class="section member-gate">${gateMarkup(h, { lock: `o-${slug.slice(0, 70)}`, post: true, mode: split.sealed.mode, names: accessList(split.sealed.name) })}</section>` : '';
    return `<div class="rich">${markdown(split.teaser, link)}</div>${gate}`;
  }
  if (!split.marked) return `<div class="rich">${markdown(item.body, link)}</div>`;
  const note = h.ctx.editing ? '<p class="empty">Subscribers read on from here.</p>' : '';
  return `<div class="rich">${markdown(split.teaser, link)}</div>${note}<div class="rich">${markdown(split.rest, link)}</div>`;
}

/** The words after the break, as the owner's server keeps and hands them out. */
export function renderPostRest(site, home, rest, ctx) {
  const h = helpers(site, { id: 'post', title: '', slug: '', sections: [], protected: null, menu: home.menu }, ctx);
  return { h, html: `<div class="rich">${markdown(rest, (u) => h.href(u) || '#')}</div>` };
}

/** A product's own page: big photos, details, buy buttons and a way back. */
export function renderProduct(whole, entry, ctx) {
  const { item, page: home, slug } = entry;
  const site = pageView(whole, home);
  const page = { id: `product-${slug}`, title: item.name, slug: `product/${slug}`, sections: [], focus: false, unlisted: home.unlisted, protected: null, menu: home.menu };
  const h = helpers(site, page, ctx);
  const photos = [item.image, ...item.photos.map((p) => p.image)].filter((id) => site.media[id]);
  const gallery = photos.length
    ? photos.map((id, i) => {
      const pic = h.image(id, { cls: i ? '' : 'detail__main', eager: !i, sizes: i ? '25vw' : '(min-width: 860px) 55vw, 100vw' });
      const name = site.media[id].alt && !site.media[id].decorative ? '' : ` aria-label="Open photo ${i + 1} of ${esc(item.name)}"`;
      return `<li><a class="zoom" href="${esc(h.mediaUrl(id))}" data-lightbox="detail"${name}>${pic}</a></li>`;
    }).join('')
    : `<li><div class="frame">${h.art(`${entry.section.id}-${entry.index}`)}</div></li>`;
  const price = formatPrice(item.price, site.commerce.currency, site.meta.language);
  const main = `<article class="section tone-plain detail"><div class="wrap wrap--wide"><p class="detail__back"><a href="${esc(ctx.page(home))}"><span class="arrow" aria-hidden="true">&larr;</span> ${esc(h.t('Back to {0}', plainText(entry.section.heading) || home.title))}</a></p><div class="detail__grid"><ul class="detail__photos">${gallery}</ul><div class="detail__info">${item.badge ? `<p class="badge">${esc(item.badge)}</p>` : ''}<h1 class="detail__title">${esc(item.name)}</h1>${price ? `<p class="plan__price"><span>${esc(price)}</span></p>` : ''}${item.description ? `<p class="detail__lead">${esc(item.description)}</p>` : ''}${buyControls(h, item)}${item.details ? `<div class="rich">${markdown(item.details, (u) => h.href(u) || '#')}</div>` : ''}${entry.section.note ? `<p class="smallprint">${esc(entry.section.note)}</p>` : ''}</div></div></div></article>`;
  const description = item.description || site.meta.description;
  return shell(h, {
    title: `${item.name} · ${site.meta.name}`,
    description,
    main,
    social: site.media[item.image] ? item.image : '',
    path: `product/${slug}/`,
    product: item,
  });
}

/** A post's own page: the whole post, and a way to the newer and older ones. */
export function renderPost(whole, entry, ctx) {
  const { item, page: home, slug, section } = entry;
  const site = pageView(whole, home);
  const page = { id: `post-${slug}`, title: item.title, slug: `post/${slug}`, sections: [], focus: false, unlisted: home.unlisted, protected: null, menu: home.menu };
  const h = helpers(site, page, ctx);
  const picture = h.image(item.image, { cls: 'post-page__img', eager: true, sizes: '(min-width: 860px) 760px, 100vw' });
  const tags = postTags(item);
  const list = postPages(site).filter((p) => p.section.id === section.id);
  const at = list.findIndex((p) => p.slug === slug);
  const link = (other, label, cls) => (other ? `<a class="${cls}" href="${esc(ctx.post(other.slug))}"><small>${esc(h.t(label))}</small><span>${esc(other.item.title)}</span></a>` : '');
  const nav = at >= 0 && list.length > 1 ? `<nav class="post-page__nav" aria-label="${esc(h.t('Posts'))}">${link(list[at + 1], 'Older post', 'post-page__prev')}${link(list[at - 1], 'Newer post', 'post-page__next')}</nav>` : '';
  const back = `<p class="detail__back"><a href="${esc(ctx.page(home))}"><span class="arrow" aria-hidden="true">&larr;</span> ${esc(h.t('Back to {0}', plainText(section.heading) || home.title))}</a></p>`;
  const main = `<article class="section tone-plain post-page"><div class="wrap wrap--narrow">${back}<header class="post-page__head">${postMeta(h, entry)}<h1 class="detail__title">${esc(item.title)}</h1>${picture}</header>${postBody(h, item, slug)}${tags.length ? `<ul class="post__tags" aria-label="${esc(h.t('Tags'))}">${tags.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${nav}${section.comments ? commentsMarkup(h, threadPath(ctx.post(slug))) : ''}</div></article>`;
  return shell(h, {
    title: `${item.title} · ${site.meta.name}`,
    description: postSummary(item),
    main,
    social: site.media[item.image] ? item.image : '',
    path: `post/${slug}/`,
    post: entry,
  });
}

/** Every post, newest first, for the people who want more than the few a page shows. */
export function renderBlogIndex(whole, entries, ctx) {
  const home = whole.pages[0];
  const site = pageView(whole, home);
  const page = { id: 'p_blog', title: 'All posts', slug: 'blog', sections: [], focus: false, unlisted: false, protected: null, menu: home.menu };
  const h = helpers(site, page, ctx);
  const main = `<section class="section tone-plain posts"><div class="wrap"><header class="section__head"><h1 class="section__title">${esc(h.t('All posts'))}</h1></header><ul class="grid cols-3">${entries.map((entry) => postCard(h, entry)).join('')}</ul></div></section>`;
  return shell(h, { title: `${h.t('All posts')} · ${site.meta.name}`, description: site.meta.description, main, path: 'blog/' });
}

export function renderNotFound(site, ctx) {
  const page = { id: 'p_404', title: 'Page not found', slug: '404', sections: [], protected: null };
  const h = helpers(site, page, ctx);
  const main = `<section class="section tone-plain hero hero--simple hero--noimage"><div class="wrap"><div class="hero__copy"><h1 class="hero__title">${esc(h.t('We can’t find that page'))}</h1><p class="hero__text">${esc(h.t('It may have moved. The home page is a good place to start.'))}</p><div class="actions"><a class="btn" href="${esc(ctx.page(site.pages[0]))}">${esc(h.t('Go to the home page'))}</a></div></div></div></section>`;
  return shell(h, { title: `${h.t('Page not found')} · ${site.meta.name}`, description: '', main, robots: true });
}

export { inline };
