// Themes, font pairings and the palette generator.
//
// Users never choose text colours. They give brand colours; every foreground is
// derived here and pushed until it passes WCAG against the backgrounds it can
// actually sit on. `paletteReport` enumerates those pairs so tests (and the
// editor) can prove it.

import { bestInk, contrast, ensureContrast, hexToOklch, mix, normalizeHex, oklchToHex, worstContrast } from './color.js';
import { composeStyle } from './catalog.js';
import { FONT_PAIRS } from './fonts.js';
import { cleanLayout } from './layouts.js';

export { FONT_PAIRS };

export const CORNERS = {
  sharp: { radius: '0px', button: '0px', large: '0px' },
  soft: { radius: '12px', button: '12px', large: '22px' },
  round: { radius: '22px', button: '999px', large: '36px' },
};

/**
 * A theme is an art direction, not a colour swap. Besides colour and type each
 * one chooses:
 *   accent    how *starred words* in headlines look
 *   cards     how boxes are built
 *   backdrop  what sits behind sections
 *   shape     how feature photos are cut
 *   header    the default header
 *   eyebrow   the small line above headlines
 *   art       the style of generated artwork used where there is no photo
 */
export const THEMES = {
  journal: {
    label: 'Journal', note: 'Warm paper, literary serif and a handwritten hello. Made for personal sites.',
    mode: 'light', fonts: 'journal', corners: 'round', buttons: 'solid', motion: 'subtle',
    accent: 'italic', cards: 'soft', backdrop: 'none', shape: 'rounded', header: 'bar', eyebrow: 'script', art: 'sun',
    tint: 0.008, tintHue: 85, headingScale: 1.06, spacing: 1, colors: { primary: '#0b5cc0', accent: '#2f6b4f' },
  },
  daylight: {
    label: 'Daylight', note: 'Bright, airy and confident. Works for almost anything.',
    mode: 'light', fonts: 'modern', corners: 'round', buttons: 'solid', motion: 'lively',
    accent: 'gradient', cards: 'soft', backdrop: 'mesh', shape: 'rounded', header: 'pill', eyebrow: 'pill', art: 'orbs',
    tint: 0.004, headingScale: 1.04, spacing: 1.08, colors: { primary: '#4c3df5', accent: '#e5366f' },
  },
  gallery: {
    label: 'Gallery', note: 'Magazine-style type that lets photographs do the talking.',
    mode: 'light', fonts: 'editorial', corners: 'sharp', buttons: 'outline', motion: 'subtle',
    accent: 'italic', cards: 'line', backdrop: 'none', shape: 'sharp', header: 'bar', eyebrow: 'rule', art: 'arches',
    tint: 0.004, tintHue: 80, headingScale: 1.3, spacing: 1.3, colors: { primary: '#191817', accent: '#9a4f2c' },
  },
  midnight: {
    label: 'Midnight', note: 'Dark, glowing and cinematic for photo, film, music and tech.',
    mode: 'dark', fonts: 'tech', corners: 'round', buttons: 'solid', motion: 'lively',
    accent: 'gradient', cards: 'glass', backdrop: 'glow', shape: 'rounded', header: 'pill', eyebrow: 'pill', art: 'orbs',
    tint: 0.022, tintHue: 275, headingScale: 1.1, spacing: 1.14, colors: { primary: '#9d8cff', accent: '#4fe3d0' },
  },
  hearth: {
    label: 'Hearth', note: 'Warm paper, arches and handwriting for cafés, makers and families.',
    mode: 'light', fonts: 'warm', corners: 'soft', buttons: 'solid', motion: 'subtle',
    accent: 'underline', cards: 'soft', backdrop: 'paper', shape: 'arch', header: 'bar', eyebrow: 'script', art: 'sun',
    tint: 0.028, tintHue: 78, headingScale: 1.1, spacing: 1.08, colors: { primary: '#a63d1d', accent: '#2f6b4a' },
  },
  bloom: {
    label: 'Bloom', note: 'Playful shapes and soft colour. Cheerful and personal.',
    mode: 'light', fonts: 'friendly', corners: 'round', buttons: 'solid', motion: 'lively',
    accent: 'marker', cards: 'soft', backdrop: 'blobs', shape: 'blob', header: 'pill', eyebrow: 'script', art: 'blobs',
    tint: 0.022, tintHue: 345, headingScale: 1.08, spacing: 1.04, colors: { primary: '#c2186f', accent: '#6a45f0' },
  },
  ledger: {
    label: 'Ledger', note: 'Polished and trustworthy for professional services.',
    mode: 'light', fonts: 'refined', corners: 'soft', buttons: 'solid', motion: 'subtle',
    accent: 'underline', cards: 'raised', backdrop: 'mesh', shape: 'rounded', header: 'bar', eyebrow: 'rule', art: 'waves',
    tint: 0.008, tintHue: 240, headingScale: 1.04, spacing: 1.02, colors: { primary: '#123f66', accent: '#a9691a' },
  },
  marquee: {
    label: 'Marquee', note: 'Loud poster type and hard edges for events, streetwear and bands.',
    mode: 'dark', fonts: 'poster', corners: 'sharp', buttons: 'solid', motion: 'lively',
    accent: 'marker', cards: 'hard', backdrop: 'blocks', shape: 'sharp', header: 'bar', eyebrow: 'tag', art: 'blocks',
    tint: 0, markSolid: true, headingScale: 1.34, spacing: 1, colors: { primary: '#d8ff3e', accent: '#ff58b0' },
  },
  workbench: {
    label: 'Workbench', note: 'Blueprint grids and mono type for developers and tinkerers.',
    mode: 'auto', fonts: 'typewriter', corners: 'sharp', buttons: 'solid', motion: 'subtle',
    accent: 'marker', cards: 'line', backdrop: 'grid', shape: 'sharp', header: 'bar', eyebrow: 'tag', art: 'grid',
    tint: 0.008, headingScale: 0.9, spacing: 0.98, colors: { primary: '#0a7d4f', accent: '#7047c9' },
  },
  coastal: {
    label: 'Coastal', note: 'Fresh, breezy and a little quirky. Great for travel and wellness.',
    mode: 'light', fonts: 'character', corners: 'round', buttons: 'solid', motion: 'lively',
    accent: 'underline', cards: 'raised', backdrop: 'mesh', shape: 'arch', header: 'pill', eyebrow: 'pill', art: 'waves',
    tint: 0.018, tintHue: 205, headingScale: 1.12, spacing: 1.1, colors: { primary: '#0b6c80', accent: '#e8663f' },
  },
  atelier: {
    label: 'Atelier', note: 'Quiet luxury in cream and clay for studios, salons and weddings.',
    mode: 'light', fonts: 'editorial', corners: 'soft', buttons: 'solid', motion: 'subtle',
    accent: 'italic', cards: 'flat', backdrop: 'paper', shape: 'arch', header: 'centered', eyebrow: 'rule', art: 'arches',
    tint: 0.022, tintHue: 62, headingScale: 1.28, spacing: 1.24, colors: { primary: '#6f4637', accent: '#9a7350' },
  },
};

/** A hand-made theme or a style from the library, or null. */
export const findTheme = (id) => (Object.hasOwn(THEMES, id) ? THEMES[id] : composeStyle(id));

/** The design a site actually uses: theme defaults overlaid with user choices. */
export function resolveDesign(site) {
  const design = site.design ?? {};
  const found = findTheme(design.theme);
  const theme = found ?? THEMES.daylight;
  const pick = (key, table) => (design[key] && (!table || table[design[key]]) ? design[key] : theme[key]);
  return {
    ...theme,
    // Library styles share their family's class; hand-made themes use their own.
    id: found ? (found.family ?? design.theme) : 'daylight',
    layout: { ...theme.layout, ...cleanLayout(design.layout) },
    mode: pick('mode', { light: 1, dark: 1, auto: 1 }),
    fonts: pick('fonts', FONT_PAIRS),
    corners: pick('corners', CORNERS),
    buttons: pick('buttons', { solid: 1, outline: 1, soft: 1 }),
    buttonSize: design.buttonSize === 'compact' ? 'compact' : '',
    social: ['round', 'filled', 'plain'].includes(design.social) ? design.social : '',
    motion: pick('motion', { none: 1, subtle: 1, lively: 1 }),
    eyebrow: pick('eyebrow', EYEBROWS),
    // '' leaves headline sizes and colour to the style.
    type: Object.hasOwn(HEADLINE_SIZES, design.type ?? '') ? design.type ?? '' : '',
    titles: design.titles === 'accent' ? 'accent' : '',
    ...(design.light === 'none' && { backdrop: 'none', light: 'none' }),
    artOff: design.art === 'off',
    artSeed: Number(design.artSeed) || 0,
    colors: {
      primary: normalizeHex(site.brand?.colors?.primary, theme.colors.primary),
      accent: normalizeHex(site.brand?.colors?.accent, theme.colors.accent),
      background: normalizeHex(site.brand?.colors?.background, '') || '',
    },
  };
}

export const EYEBROWS = { caps: 'Spaced capitals', rule: 'Capitals after a line', pill: 'In a small capsule', tag: 'On a colour tag', script: 'Handwritten' };
export const HEADLINE_SIZES = { calm: 'Calm', medium: 'Confident', grand: 'Enormous' };

export const TONES = ['plain', 'soft', 'brand', 'contrast', 'deep'];
const AA = 4.56;

/** Tint `bg` towards `color` as far as `ink` stays comfortably readable. */
function glowOf(bg, color, ink, strength) {
  const floor = Math.min(6, contrast(ink, bg));
  for (let t = strength; t > 0.02; t -= 0.02) {
    const candidate = mix(bg, color, t);
    if (contrast(ink, candidate) >= floor) return candidate;
  }
  return bg;
}

function makeTone(bg, surface, { primary, accent, ink, tintA, tintB, markSolid }) {
  const base = bestInk([bg, surface]);
  // Coloured washes used by backdrops; text can sit on any of them.
  const glow1 = glowOf(bg, tintA, base, 0.2);
  const glow2 = glowOf(bg, tintB, base, 0.18);
  const grounds = [bg, surface, glow1, glow2];
  const text = ensureContrast(ink, grounds, 7);
  // A little above 4.5, so text also holds up where a gradient blends two grounds.
  const muted = ensureContrast(oklchToHex(blendOk(text, bg, 0.26)), grounds, AA);
  const link = ensureContrast(primary, grounds, AA);
  const accentText = ensureContrast(accent, grounds, AA);
  const buttonBg = ensureContrast(primary, grounds, 3);
  const buttonText = ensureContrast(bestInk([buttonBg]), buttonBg, 4.5);
  // Highlighter band behind starred words.
  const mark = markSolid ? ensureContrast(tintB, grounds, 3) : mix(bg, tintB, 0.24);
  const markText = ensureContrast(markSolid ? bestInk([mark]) : text, mark, 4.5);
  return {
    bg,
    surface,
    glow1,
    glow2,
    text,
    muted,
    link,
    accent: accentText,
    buttonBg,
    buttonText,
    mark,
    markText,
    // Middle stop for gradient lettering, checked like any other text colour.
    gradMid: ensureContrast(mix(link, accentText, 0.5), grounds, 4.5),
    // Decorative hairline: not required to pass contrast.
    line: oklchToHex(blendOk(text, bg, 0.84)),
    // Form-control borders and focus rings need 3:1 (WCAG 1.4.11).
    control: ensureContrast(muted, grounds, 3),
    focus: ensureContrast(accent, grounds, 3),
  };
}

function blendOk(a, b, t) {
  const x = hexToOklch(a);
  const y = hexToOklch(b);
  return { l: x.l + (y.l - x.l) * t, c: x.c + (y.c - x.c) * t, h: x.c > y.c ? x.h : y.h };
}

/** Build the four section tones for one colour scheme. */
export function buildScheme(design, mode) {
  const { primary, accent, background } = design.colors;
  const brand = hexToOklch(primary);
  const dark = mode === 'dark';
  const tintHue = design.tintHue ?? brand.h;
  const tint = design.tint ?? 0;
  const neutral = (l, c = tint) => oklchToHex({ l, c, h: tintHue });

  let page = neutral(dark ? 0.175 : tint ? 0.975 : 1);
  if (background) {
    // Honour a custom page colour only as far as it stays comfortable to read:
    // very light in light mode, very dark in dark mode.
    const o = hexToOklch(background);
    page = oklchToHex({ l: dark ? Math.min(o.l, 0.24) : Math.max(o.l, 0.93), c: Math.min(o.c, dark ? 0.05 : 0.045), h: o.h });
  }
  const pageL = hexToOklch(page);
  const step = (delta) => oklchToHex({ l: pageL.l + delta, c: pageL.c + 0.004, h: pageL.c > 0.002 ? pageL.h : tintHue });
  const ink = neutral(dark ? 0.95 : 0.22, Math.min(0.02, tint + 0.008));

  const shared = { primary, accent, ink, tintA: primary, tintB: accent, markSolid: design.markSolid };
  const plain = makeTone(page, step(dark ? 0.055 : -0.028), shared);
  const soft = makeTone(step(dark ? 0.04 : -0.032), step(dark ? 0.095 : 0.0), shared);

  // "Brand" fills the whole section with the primary colour. Mid-tone colours
  // cannot carry comfortable text, so nudge the fill away from its ink first.
  let brandBg = primary;
  const brandInk = bestInk([brandBg]);
  if (worstContrast(brandInk, [brandBg]) < 6) {
    brandBg = ensureContrast(brandBg, brandInk, 6);
  }
  const away = (hex, amount) => {
    const o = hexToOklch(hex);
    return oklchToHex({ ...o, l: o.l + (brandInk === '#ffffff' ? -amount : amount) });
  };
  const brandTone = makeTone(brandBg, away(brandBg, 0.05), { primary: brandInk, accent: brandInk, ink: brandInk, tintA: accent, tintB: accent });

  const inverseL = dark ? 0.96 : 0.2;
  const inverseBg = oklchToHex({ l: inverseL, c: Math.min(0.03, brand.c), h: brand.h });
  const inverseSurface = oklchToHex({ l: inverseL + (dark ? -0.045 : 0.06), c: Math.min(0.035, brand.c), h: brand.h });
  const contrastTone = makeTone(inverseBg, inverseSurface, { ...shared, ink: dark ? '#111111' : '#f7f7f7' });

  // "Deep": a night-sky version of the brand colour, in either colour scheme.
  const chroma = Math.min(0.1, brand.c);
  const deepBg = oklchToHex({ l: 0.22, c: chroma * 0.8, h: brand.h });
  const lift = (hex) => {
    const o = hexToOklch(hex);
    return oklchToHex({ l: Math.max(o.l, 0.8), c: o.c, h: o.h });
  };
  const deep = makeTone(deepBg, oklchToHex({ l: 0.28, c: chroma * 0.75, h: brand.h }), {
    primary: lift(accent), accent: lift(accent), ink: '#f6f6fb', tintA: primary, tintB: accent, markSolid: design.markSolid,
  });

  return { plain, soft, brand: brandTone, contrast: contrastTone, deep };
}

/**
 * A tone for a section the owner coloured by hand. Whatever the colour, every
 * text and button colour is pushed until it reads, exactly as for the built-in
 * tones.
 */
export function customTone(design, picked) {
  const dark = contrast(picked, '#ffffff') >= contrast(picked, '#000000');
  const { primary, accent } = design.colors;
  // A mid-tone cannot carry comfortable text in either direction, so it is
  // nudged away from its ink, as the brand colour is.
  const ink = dark ? '#f6f6fb' : '#15161d';
  const bg = worstContrast(ink, [picked]) < 6 ? ensureContrast(picked, ink, 6) : picked;
  const surface = mix(bg, dark ? '#ffffff' : '#000000', 0.07);
  return makeTone(bg, surface, { primary, accent, ink, tintA: accent, tintB: accent, markSolid: design.markSolid });
}

export function buildPalette(design) {
  if (design.mode === 'auto') {
    return { light: buildScheme(design, 'light'), dark: buildScheme(design, 'dark') };
  }
  return { [design.mode]: buildScheme(design, design.mode) };
}

/** Every foreground/background pair the stylesheet can produce, with ratios. */
export function paletteReport(palette) {
  const rows = [];
  for (const [scheme, tones] of Object.entries(palette)) {
    for (const [tone, t] of Object.entries(tones)) {
      const add = (fg, bg, need) =>
        rows.push({ scheme, tone, fg, bg, need, ratio: contrast(t[fg], t[bg]) });
      for (const bg of ['bg', 'surface', 'glow1', 'glow2']) {
        for (const fg of ['text', 'muted', 'link', 'accent', 'gradMid']) add(fg, bg, 4.5);
        for (const fg of ['buttonBg', 'control', 'focus']) add(fg, bg, 3);
      }
      add('buttonText', 'buttonBg', 4.5);
      add('markText', 'mark', 4.5);
    }
  }
  return rows;
}

/**
 * Text over photographs: a black scrim this opaque guarantees white text passes
 * even if the photo behind it is pure white.
 */
export const SCRIM_ALPHA = 0.62;

/**
 * Colours inside any section that has a photo behind it. Everything is white on
 * the scrim, and boxes become solid near-black, so no photo can cause a clash.
 */
export const ON_PHOTO = {
  bg: '#111111', surface: '#171717', glow1: '#171717', glow2: '#171717', text: '#ffffff', muted: '#ffffff',
  link: '#ffffff', accent: '#ffffff', buttonBg: '#ffffff', buttonText: '#111111', mark: '#ffffff', markText: '#111111',
  gradMid: '#ffffff', line: '#4a4a4a', control: '#ffffff', focus: '#ffffff',
};
