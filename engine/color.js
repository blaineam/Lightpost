// Colour maths. Everything the contrast guarantee relies on lives here.

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHex(value) {
  return typeof value === 'string' && HEX.test(value.trim());
}

/** Any hex spelling -> "#rrggbb"; anything else -> fallback. */
export function normalizeHex(value, fallback = '#000000') {
  if (!isHex(value)) return fallback;
  let h = value.trim().replace('#', '').toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return `#${h}`;
}

export function hexToRgb(hex) {
  const n = parseInt(normalizeHex(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(rgb) {
  return `#${rgb
    .map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'))
    .join('')}`;
}

const toLinear = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1..21. */
export function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function hexToOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  const H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c: C, h: H };
}

export function oklchToHex({ l, c, h }) {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const y = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const z = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return rgbToHex(
    [
      4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
      -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
    ].map((v) => fromLinear(Math.min(1, Math.max(0, v)))),
  );
}

/** Linear blend in sRGB. t = 0 -> a, t = 1 -> b. */
export function mix(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}

export function worstContrast(color, backgrounds) {
  return Math.min(...backgrounds.map((bg) => contrast(color, bg)));
}

/** Black or white, whichever reads better on every one of the backgrounds. */
export function bestInk(backgrounds) {
  return worstContrast('#ffffff', backgrounds) >= worstContrast('#000000', backgrounds)
    ? '#ffffff'
    : '#000000';
}

/**
 * Return the colour closest to `color` (same hue) that reaches `ratio` against
 * every background. Falls back to pure black/white, which is the most any
 * colour can achieve.
 */
export function ensureContrast(color, backgrounds, ratio = 4.5) {
  const bgs = [backgrounds].flat();
  const start = normalizeHex(color);
  if (worstContrast(start, bgs) >= ratio) return start;
  const base = hexToOklch(start);
  const candidates = [];
  for (const end of [0, 1]) {
    const at = (t) => {
      const l = base.l + (end - base.l) * t;
      // Fade chroma near the extremes so the hue does not clip to neon.
      return oklchToHex({ l, c: base.c * (1 - t ** 3), h: base.h });
    };
    if (worstContrast(at(1), bgs) < ratio) continue;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (worstContrast(at(mid), bgs) >= ratio) hi = mid;
      else lo = mid;
    }
    candidates.push({ t: hi, hex: at(hi) });
  }
  if (!candidates.length) return bestInk(bgs);
  return candidates.sort((a, b) => a.t - b.t)[0].hex;
}
