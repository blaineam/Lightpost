// The published stylesheet: generated colour and type tokens plus fixed layout
// rules. Layout rules only ever reference tokens, never literal colours (the
// photo scrim and lightbox, which sit on photographs, are the exceptions).

import { CHEER_CSS } from './cheer.js';
import { contrast } from './color.js';
import { backgroundCss } from './backdrops.js';
import { FONTS, fontFiles, fontStack } from './fonts.js';
import { layoutCss } from './layouts.js';
import { PLAY_CSS } from './play-css.js';
import { PLAY_TYPES } from './play-schema.js';
import { RECIPE_CSS } from './recipe-css.js';
import { RECIPE_TYPES } from './recipe-schema.js';
import { BASE, DIRECTION, MOTION, PRINT, RESUME_PRINT } from './styles.js';
import { CORNERS, FONT_PAIRS, ON_PHOTO, SCRIM_ALPHA, buildPalette, customTone, resolveDesign } from './theme.js';

// Chosen sizes and colour win over whatever the style does.
const size = (name, hero, title, closing) => [
  `body.type-${name} .section .hero__title.hero__title{font-size:${hero};line-height:1.05;text-wrap:balance}`,
  `body.type-${name} .section .section__title.section__title{font-size:${title}}`,
  `body.type-${name} .section .cta__title.cta__title{font-size:${closing}}`,
].join('\n');
const TYPE_CSS = [
  size('calm', 'clamp(2.4rem,1.1rem + 4.7vw,5rem)', 'clamp(1.9rem,1.25rem + 2.3vw,3.4rem)', 'clamp(2rem,1.3rem + 2.6vw,3.6rem)'),
  'body.type-calm .cards:not(.cards--quicklinks,.cards--facts) .card .card__title.card__title{font-size:1.4rem}\nbody.type-calm .section .hero__text{font-size:clamp(1rem,.95rem + .3vw,1.15rem);max-width:34rem}',
  size('medium', 'clamp(2.5rem,.9rem + 6.6vw,6.2rem)', 'clamp(2.05rem,1.25rem + 2.6vw,3.6rem)', 'clamp(2.2rem,1.3rem + 3.2vw,4.2rem)'),
  'body.type-medium .section .hero__text{font-size:clamp(1.05rem,.95rem + .45vw,1.35rem);color:color-mix(in srgb,var(--text) 92%,transparent)}',
  'body.type-medium .section.media .rich{font-size:clamp(1.05rem,.95rem + .4vw,1.3rem);line-height:1.65}',
  size('grand', 'clamp(3.3rem,1rem + 10vw,10rem)', 'clamp(2.5rem,1.2rem + 4.4vw,5.4rem)', 'clamp(2.8rem,1.4rem + 5.4vw,6.4rem)'),
  'body.titles-accent .section:not(.has-bg,.tone-deep,.tone-custom) :is(.section__title,.cta__title){color:var(--accent)}',
].join('\n');

const VARS = {
  bg: '--bg', surface: '--surface', text: '--text', muted: '--muted', link: '--link', accent: '--accent',
  buttonBg: '--btn-bg', buttonText: '--btn-text', line: '--line', control: '--control', focus: '--focus',
  glow1: '--glow1', glow2: '--glow2', mark: '--mark', markText: '--mark-text', gradMid: '--grad-mid',
};

const declarations = (tone) => Object.entries(VARS).map(([k, v]) => `${v}:${tone[k]}`).join(';');

function toneRules(tones, scope = '') {
  return Object.entries(tones).map(([name, t]) => `${scope}.tone-${name}{${declarations(t)}}`).join('\n');
}

/** A logo colour below this ratio against the page is hard to make out. */
export const LOGO_VISIBLE = 2.2;

/**
 * The backing colour a see-through logo needs on this background, or '' when
 * every part of it already shows up.
 */
export function logoPlate(inks, background) {
  if (inks.every((ink) => contrast(ink, background) >= LOGO_VISIBLE)) return '';
  const worst = (plate) => Math.min(...inks.map((ink) => contrast(ink, plate)));
  // A logo with both black and white parts needs a mid grey.
  return ['#ffffff', '#141414', '#767676'].reduce((best, plate) => (worst(plate) > worst(best) ? plate : best));
}

/** Backing plates for logos, judged against each background they can sit on. */
function plateRules(site, tones, scope = '') {
  return Object.entries(site.media)
    .filter(([, m]) => m.inks.length)
    .flatMap(([id, m]) =>
      Object.entries(tones).map(([name, tone]) => {
        const plate = logoPlate(m.inks, tone.bg);
        return plate
          ? `${scope}.tone-${name} .plate-${id}{background:${plate};padding:.35em .55em;border-radius:var(--radius)}`
          : `${scope}.tone-${name} .plate-${id}{background:transparent;padding:0}`;
      }),
    )
    .join('\n');
}

const FORMATS = { 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'truetype', 'font/otf': 'opentype' };

function fontRules(site, asset) {
  const rules = [];
  const stacks = {};
  for (const [role, key] of [['heading', 'headingFont'], ['body', 'bodyFont']]) {
    const m = site.media[site.brand[key]];
    if (!m || m.kind !== 'font') continue;
    const file = m.files[0];
    const format = FORMATS[file.type] ? ` format("${FORMATS[file.type]}")` : '';
    rules.push(`@font-face{font-family:"brand-${role}";src:url("${asset(file.path)}")${format};font-display:swap}`);
    stacks[role] = `"brand-${role}", `;
  }
  return { rules: rules.join('\n'), stacks };
}

/** Which bundled font ids this design draws with. */
function designFontIds(design) {
  const pair = FONT_PAIRS[design.fonts];
  return [pair.heading, pair.body, ...(design.eyebrow === 'script' || design.handwriting ? ['caveat'] : [])];
}

/** A handwritten hello needs the handwriting face, whatever the style. */
const withHandwriting = (site, design) => ({ ...design, handwriting: Boolean(site.pages?.some((p) => p.sections.some((s) => s.type === 'hero' && s.greeting && !s.hidden))) });

/** The font files a published copy of this site needs. */
export function designFontFiles(site) {
  const design = withHandwriting(site, resolveDesign(site));
  const own = (key) => site.media[site.brand[key]]?.kind === 'font';
  const pair = FONT_PAIRS[design.fonts];
  // A brand font replaces the bundled one, so that file is not needed.
  const ids = designFontIds(design).filter((id) => !(id === pair.heading && id !== pair.body && own('headingFont')) && !(id === pair.body && id !== pair.heading && own('bodyFont')));
  return fontFiles(ids);
}

// A faint paper texture, drawn by the browser so nothing needs downloading.
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .45 0 0 0 0 .36 0 0 0 0 .26 0 0 0 .11 0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>')}")`;

/**
 * @param {object} site
 * @param {(path: string) => string} [asset] URL of a media file, relative to the stylesheet
 * @param {(file: string) => string} [fontUrl] URL of a bundled font file
 */
export function buildCss(site, asset = (p) => `../${p}`, fontUrl = (file) => `fonts/${file}`) {
  const design = withHandwriting(site, resolveDesign(site));
  // A visitor who may switch needs both looks in the stylesheet.
  const switchable = Boolean(site.header?.themeSwitch);
  const palette = buildPalette(switchable ? { ...design, mode: 'auto' } : design);
  const pair = FONT_PAIRS[design.fonts];
  const corners = CORNERS[design.corners];
  const own = fontRules(site, asset);
  const bundled = designFontFiles(site)
    .map((f) => `@font-face{font-family:"${f.family}";src:url("${fontUrl(f.file)}") format("woff2");font-weight:${f.weight};font-style:${f.style};font-display:swap}`)
    .join('\n');
  const base = (design.mode === 'dark' ? palette.dark : palette.light) ?? palette.light ?? palette.dark;
  const scheme = design.mode === 'auto' || switchable ? 'light dark' : design.mode;
  let colors = `:root{color-scheme:${scheme}}\nbody{${declarations(base.plain)};--page-bg:${base.plain.bg}}\n${toneRules(base)}\n${plateRules(site, base)}`;
  if (design.mode === 'auto' && !switchable) {
    colors += `\n@media (prefers-color-scheme: dark){body{${declarations(palette.dark.plain)};--page-bg:${palette.dark.plain.bg}}\n${toneRules(palette.dark)}\n${plateRules(site, palette.dark)}}`;
  }
  if (switchable) {
    // Following the visitor's device unless they choose; their choice wins.
    if (design.mode === 'auto') colors += `\n@media (prefers-color-scheme: dark){body{${declarations(palette.dark.plain)};--page-bg:${palette.dark.plain.bg}}\n${toneRules(palette.dark)}\n${plateRules(site, palette.dark)}}`;
    for (const name of ['light', 'dark']) {
      const scope = `html[data-theme="${name}"] `;
      colors += `\nhtml[data-theme="${name}"]{color-scheme:${name}}\n${scope}body{${declarations(palette[name].plain)};--page-bg:${palette[name].plain.bg}}\n${toneRules(palette[name], scope)}\n${plateRules(site, palette[name], scope)}`;
    }
  }
  // Sections coloured by hand each get a tone of their own.
  const mine = [...new Set((site.pages ?? []).flatMap((p) => p.sections).filter((s) => s.bgColor).map((s) => s.bgColor))];
  for (const hex of mine) {
    const tone = customTone(design, hex);
    colors += `\n.tone-c${hex.slice(1)}{${declarations(tone)}}\n${plateRules(site, { [`c${hex.slice(1)}`]: tone })}`;
  }
  const script = design.eyebrow === 'script' ? fontStack('caveat') : 'inherit';
  const hello = design.handwriting ? `\n.hero__hello{font-family:${fontStack('caveat')}}` : '';
  const cardFace = pair.cards === 'body' ? '\n.brand__name,.card .card__title,.card h3,.era h3,.step__title{font-family:var(--font-body);font-weight:650;letter-spacing:-.012em;text-transform:none}' : '';
  const tokens = `:root{--font-heading:${own.stacks.heading ?? ''}${fontStack(pair.heading)};--font-body:${own.stacks.body ?? ''}${fontStack(pair.body)};--font-script:${script};--heading-weight:${pair.weight};--tracking:${pair.tracking};--leading:${pair.leading};--transform:${pair.transform};--scale:${design.headingScale};--space:${design.spacing};--radius:${corners.radius};--radius-btn:${corners.button};--radius-large:${corners.large};--scrim:rgba(0,0,0,${SCRIM_ALPHA});--grain:${design.backdrop === 'paper' ? GRAIN : 'none'}}`;
  // These come last: whatever the theme, a photo background wins.
  const photoSelectors = ['.site-header--clear.is-over:not(.is-stuck)', '.section.has-bg', '.slider--full .slide--words .slide__body'];
  // A chosen light or dark theme would otherwise win over these.
  const onPhoto = `${photoSelectors.concat(switchable ? photoSelectors.map((x) => `html[data-theme] ${x}`) : []).join(',')}{${declarations(ON_PHOTO)};color:var(--text)}\n.section.has-bg .hl{background:none;-webkit-background-clip:border-box;background-clip:border-box;color:#fff;text-decoration-color:#fff;padding:0}\n.section.has-bg .eyebrow-fix,.slider--full .slide__body .hl{background:none;color:#fff}`;
  const buttonsOnPhoto = (scope, tones) => `\n${scope}.hero.has-bg,${scope}.site-header--clear.is-over:not(.is-stuck){--btn-bg:${tones.plain.buttonBg};--btn-text:${tones.plain.buttonText}}`;
  const brandButtons = (design.mode === 'dark' ? buttonsOnPhoto('', base) : '') + (switchable ? buttonsOnPhoto('html[data-theme="dark"] ', palette.dark) : '');
  const resume = site.pages?.flatMap((p) => p.sections).find((x) => x.type === 'resume' && !x.hidden);
  const print = resume ? RESUME_PRINT(resume.paper === 'a4' ? 'A4' : 'letter') : '';
  return [bundled, own.rules, tokens, colors, BASE, DIRECTION, MOTION, layoutCss(design.layout), TYPE_CSS, hello, cardFace, backgroundCss(site.pages?.flatMap((p) => p.sections) ?? []), onPhoto + brandButtons, site.cheer && site.cheer.mode !== 'off' ? CHEER_CSS : '', (site.pages ?? []).some((p) => p.sections.some((x) => PLAY_TYPES.includes(x.type))) ? PLAY_CSS : '', (site.pages ?? []).some((p) => p.sections.some((x) => RECIPE_TYPES.includes(x.type))) ? RECIPE_CSS : '', PRINT, print].filter(Boolean).join('\n');
}

export { FONTS };
