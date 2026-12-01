// Bundled open-source typefaces (SIL Open Font License; see fonts/licenses).
// A published site contains only the files its design uses, served by the site
// itself, so visitors never contact a font company.

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const file = (name, weight, style = 'normal') => ({ file: `${name}.woff2`, weight, style });

export const FONTS = {
  jakarta: { family: 'PL Jakarta', fallback: SANS, files: [file('plus-jakarta-sans-latin-wght-normal', '200 800')] },
  fraunces: { family: 'PL Fraunces', fallback: SERIF, files: [file('fraunces-latin-wght-normal', '100 900'), file('fraunces-latin-wght-italic', '100 900', 'italic')] },
  instrument: { family: 'PL Instrument', fallback: SERIF, files: [file('instrument-serif-latin-400-normal', '400'), file('instrument-serif-latin-400-italic', '400', 'italic')] },
  dmserif: { family: 'PL DM Serif', fallback: SERIF, files: [file('dm-serif-display-latin-400-normal', '400'), file('dm-serif-display-latin-400-italic', '400', 'italic')] },
  inter: { family: 'PL Inter', fallback: SANS, files: [file('inter-latin-wght-normal', '100 900')] },
  manrope: { family: 'PL Manrope', fallback: SANS, files: [file('manrope-latin-wght-normal', '200 800')] },
  grotesk: { family: 'PL Space Grotesk', fallback: SANS, files: [file('space-grotesk-latin-wght-normal', '300 700')] },
  bricolage: { family: 'PL Bricolage', fallback: SANS, files: [file('bricolage-grotesque-latin-wght-normal', '200 800')] },
  anton: { family: 'PL Anton', fallback: `Impact, "Arial Narrow", ${SANS}`, files: [file('anton-latin-400-normal', '400')] },
  outfit: { family: 'PL Outfit', fallback: SANS, files: [file('outfit-latin-wght-normal', '100 900')] },
  caveat: { family: 'PL Caveat', fallback: 'cursive', files: [file('caveat-latin-wght-normal', '400 700')] },
  spacemono: { family: 'PL Space Mono', fallback: MONO, files: [file('space-mono-latin-400-normal', '400'), file('space-mono-latin-700-normal', '700')] },
  system: { family: '', fallback: SANS, files: [] },
  systemserif: { family: '', fallback: SERIF, files: [] },
  nativeserif: { family: '', fallback: `ui-serif, "New York", "Iowan Old Style", "Palatino Linotype", Palatino, ${SERIF}`, files: [] },
};

const pair = (label, heading, body, extra = {}) => ({ label, heading, body, weight: 700, tracking: '-0.02em', leading: 1.08, transform: 'none', ...extra });

export const FONT_PAIRS = {
  modern: pair('Modern', 'jakarta', 'jakarta', { weight: 800, tracking: '-0.042em', leading: 1.04 }),
  editorial: pair('Editorial', 'instrument', 'manrope', { weight: 400, tracking: '-0.022em', leading: 0.98 }),
  warm: pair('Warm serif', 'fraunces', 'manrope', { weight: 560, tracking: '-0.028em', leading: 1.04 }),
  refined: pair('Refined', 'dmserif', 'jakarta', { weight: 400, tracking: '-0.012em', leading: 1.06 }),
  tech: pair('Tech', 'grotesk', 'inter', { weight: 600, tracking: '-0.045em', leading: 1.02 }),
  friendly: pair('Friendly', 'outfit', 'outfit', { weight: 750, tracking: '-0.025em', leading: 1.04 }),
  poster: pair('Poster', 'anton', 'grotesk', { weight: 400, tracking: '0.004em', leading: 0.96, transform: 'uppercase' }),
  character: pair('Characterful', 'bricolage', 'inter', { weight: 750, tracking: '-0.035em', leading: 1 }),
  typewriter: pair('Typewriter', 'spacemono', 'inter', { weight: 700, tracking: '-0.055em', leading: 1.1 }),
  journal: pair('Journal serif', 'fraunces', 'inter', { weight: 400, tracking: '-0.022em', leading: 1.06 }),
  classic: pair('Classic book', 'systemserif', 'systemserif', { weight: 700, tracking: '-0.01em' }),
  system: pair('Plain and fastest', 'system', 'system', { weight: 750 }),
  // `cards: 'body'` sets the smaller titles in the body face.
  native: pair('Elegant serif, no download', 'nativeserif', 'system', { weight: 500, tracking: '-0.022em', leading: 1.06, cards: 'body' }),
};

export function fontStack(id) {
  const font = FONTS[id];
  return font.family ? `"${font.family}", ${font.fallback}` : font.fallback;
}

/** The font files a set of font ids needs. */
export function fontFiles(ids) {
  return [...new Set(ids)].flatMap((id) => FONTS[id].files.map((f) => ({ ...f, family: FONTS[id].family })));
}
