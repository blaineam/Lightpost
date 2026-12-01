// Business cards drawn from the website's own design: same palette (so the
// contrast guarantee holds), lettering, logo and artwork.

import { artwork } from './art.js';
import { FONTS, FONT_PAIRS } from './fonts.js';
import { qrSvg } from './qr.js';
import { cleanUrl, esc, plainText } from './safe.js';
import { buildPalette, resolveDesign } from './theme.js';

const MM = 1 / 25.4;
/** Drawing units per inch. */
export const UNITS = 1000;
/** Text and logos stay at least this far inside the cut. */
export const SAFE = 0.125;

// Sizes in inches. Printers change their templates: the editor tells people to
// compare these with their printer's current guide.
export const CARD_PRESETS = {
  vistaprint: { label: 'VistaPrint (US standard)', width: 3.5, height: 2, bleed: 0.055 },
  morningprint: { label: 'MorningPrint (US size)', width: 3.5, height: 2, bleed: 0.05 },
  moo: { label: 'MOO (US standard)', width: 3.5, height: 2, bleed: 0.08 },
  generic: { label: 'Other print shop (1/8 inch bleed)', width: 3.5, height: 2, bleed: 0.125 },
  metric: { label: 'Europe 85 × 55 mm (3 mm bleed)', width: 85 * MM, height: 55 * MM, bleed: 3 * MM },
};

export const SHEETS = {
  'avery-letter': { label: 'Avery 5371 / 8371 / 8871 (US Letter, 10 cards)', page: [8.5, 11], card: [3.5, 2], origin: [0.75, 0.5], gap: [0, 0], columns: 2, rows: 5 },
  'avery-a4': { label: 'Avery C32011 (A4, 10 cards)', page: [210 * MM, 297 * MM], card: [85 * MM, 54 * MM], origin: [15 * MM, 13.5 * MM], gap: [10 * MM, 0], columns: 2, rows: 5 },
};

export const CARD_LAYOUTS = [['split', 'Artwork on one side'], ['classic', 'Clean and left-aligned'], ['centered', 'Centred'], ['band', 'Bold colour band']];
export const CARD_TONES = [['plain', 'Page colour'], ['soft', 'Soft tint'], ['brand', 'Brand colour'], ['contrast', 'Bold contrast'], ['deep', 'Deep night sky']];

/** Sensible starting details, taken from what the website already says. */
export function cardDetails(site) {
  const sections = site.pages.flatMap((p) => p.sections).filter((s) => !s.hidden);
  const resume = sections.find((s) => s.type === 'resume');
  const contact = sections.find((s) => s.type === 'contact');
  const web = (site.publish.domain || site.meta.url).replace(/^https?:\/\//, '').replace(/\/$/, '');
  return {
    name: resume?.name || site.meta.name,
    title: resume?.headline || '',
    phone: resume?.phone || contact?.phone || '',
    email: resume?.email || contact?.email || '',
    web,
    address: contact?.address?.replace(/\n/g, ', ') || '',
    tagline: site.meta.description.length <= 70 ? site.meta.description : '',
  };
}

export function cardPalette(site, tone) {
  const palette = buildPalette(resolveDesign(site));
  const scheme = palette.light ?? palette.dark;
  return scheme[tone] ?? scheme.plain;
}

/**
 * The size that lets a line fit. Without a browser to measure with, average
 * letter widths are estimated generously.
 */
export function fitSize(text, base, room, narrow = false) {
  const letters = [...String(text)].reduce((n, c) => n + (/[぀-鿿가-힯]/.test(c) ? 1.7 : 1), 0);
  return Math.min(base, room / Math.max(1, letters * (narrow ? 0.5 : 0.58)));
}

const n = (value) => Math.round(value * 10) / 10;

/**
 * @param {object} site
 * @param {object} options
 * @param {'front'|'back'} options.side
 * @param {{width: number, height: number, bleed: number}} options.size inches
 * @param {string} [options.logo] data: URL
 * @param {string} [options.fontCss] @font-face rules with embedded fonts
 * @param {string} [options.qr] text to encode on the back
 * @param {boolean} [options.guides] show where the card is cut
 * @param {number} [options.dpi]
 */
export function cardSvg(site, { side = 'front', layout = 'split', tone = 'plain', size = CARD_PRESETS.vistaprint, details = cardDetails(site), logo = '', fontCss = '', qr = '', guides = false, dpi = 300 } = {}) {
  const design = resolveDesign(site);
  const colors = cardPalette(site, tone);
  const pair = FONT_PAIRS[design.fonts];
  const family = (id, fallback) => (FONTS[id].family ? `'${FONTS[id].family}', ${fallback}` : fallback);
  const headFont = family(pair.heading, 'Georgia, serif');
  const bodyFont = family(pair.body, 'Helvetica, Arial, sans-serif');
  const upper = pair.transform === 'uppercase';

  const bleed = size.bleed * UNITS;
  const width = size.width * UNITS;
  const height = size.height * UNITS;
  const full = { w: width + bleed * 2, h: height + bleed * 2 };
  const safe = SAFE * UNITS + 20;
  const left = bleed + safe;
  const right = bleed + width - safe;
  const top = bleed + safe;
  const bottom = bleed + height - safe;

  const text = (x, y, value, fontSize, { font = bodyFont, fill = colors.text, weight = 400, anchor = 'start', spacing = '0' } = {}) =>
    `<text x="${n(x)}" y="${n(y)}" font-family="${esc(font)}" font-size="${n(fontSize)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${spacing}">${esc(value)}</text>`;
  const art = (x, y, w, h, key) => artwork({ seed: `${site.meta.name}|${design.artSeed}|${key}`, style: design.art, colors: design.colors, background: colors.bg, id: `card-${key}` })
    .replace('<svg class="art"', `<svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"`);
  const picture = (x, y, w, h, align = 'xMinYMin') => (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(logo)
    ? `<image href="${logo}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="${align} meet"/>`
    : '');

  const title = plainText(details.name);
  const lines = [details.phone, details.email, details.web, details.address].map((v) => String(v ?? '').trim()).filter(Boolean);
  let body = `<rect width="${n(full.w)}" height="${n(full.h)}" fill="${colors.bg}"/>`;

  if (side === 'front') {
    let x = left;
    let room = right - left;
    let anchor = 'start';
    if (layout === 'split') {
      const panel = full.w * 0.34;
      // Artwork runs off the edges into the bleed, so no white slivers show.
      if (!design.artOff) body += art(full.w - panel, 0, panel, full.h, 'front');
      else body += `<rect x="${n(full.w - panel)}" width="${n(panel)}" height="${n(full.h)}" fill="${colors.buttonBg}"/>`;
      room = full.w - panel - left - 90;
    } else if (layout === 'band') {
      const band = bleed + width * 0.07;
      body += `<rect width="${n(band)}" height="${n(full.h)}" fill="${colors.buttonBg}"/>`;
      x = band + 150;
      room = right - x;
    } else if (layout === 'centered') {
      x = full.w / 2;
      anchor = 'middle';
    }
    const logoHeight = logo ? height * 0.17 : 0;
    if (logo) body += picture(anchor === 'middle' ? x - room / 3 : x, top, (room * 2) / 3, logoHeight, anchor === 'middle' ? 'xMidYMid' : 'xMinYMid');
    const nameSize = fitSize(title, 205, room, upper);
    const nameY = top + logoHeight + (logo ? 70 : 0) + nameSize * 0.9;
    body += text(x, nameY, upper ? title.toUpperCase() : title, nameSize, { font: headFont, weight: pair.weight, anchor });
    if (details.title) body += text(x, nameY + 135, details.title, fitSize(details.title, 105, room), { fill: colors.accent, weight: 700, anchor });
    const lineGap = Math.min(125, (bottom - nameY - 210) / Math.max(1, lines.length));
    lines.forEach((value, i) => {
      body += text(x, bottom - (lines.length - 1 - i) * lineGap, value, fitSize(value, Math.min(92, lineGap * 0.8), room), { fill: colors.muted, anchor });
    });
  } else {
    const codeSize = qr ? height * 0.52 : 0;
    const middle = full.w / 2;
    const room = right - left - (qr ? codeSize + 150 : 0);
    const cx = qr ? left + room / 2 : middle;
    if (!qr && !design.artOff && layout === 'split') body += art(0, full.h * 0.66, full.w, full.h * 0.34, 'back');
    const centre = !qr && !design.artOff && layout === 'split' ? full.h * 0.37 : full.h / 2;
    const label = plainText(site.meta.name || details.name);
    const labelSize = fitSize(label, 230, room, upper);
    if (logo) {
      body += picture(cx - room / 2, centre - height * 0.25, room, height * 0.3, 'xMidYMid');
      body += text(cx, centre + height * 0.22, upper ? label.toUpperCase() : label, Math.min(labelSize, 120), { font: headFont, weight: pair.weight, anchor: 'middle' });
    } else {
      body += text(cx, centre + (details.tagline ? 0 : labelSize * 0.35), upper ? label.toUpperCase() : label, labelSize, { font: headFont, weight: pair.weight, anchor: 'middle' });
    }
    if (details.tagline) body += text(cx, centre + (logo ? height * 0.33 : 150), details.tagline, fitSize(details.tagline, 82, room), { fill: colors.muted, anchor: 'middle' });
    if (qr) {
      const code = qrSvg(qr, { style: 'rounded', foreground: colors.buttonBg, background: '#ffffff' });
      const viewBox = /viewBox="([^"]+)"/.exec(code)[1];
      const x = right - codeSize;
      const y = (full.h - codeSize) / 2;
      body += code.replace(/^<svg [^>]*>/, `<svg x="${n(x)}" y="${n(y)}" width="${n(codeSize)}" height="${n(codeSize)}" viewBox="${viewBox}">`);
    }
  }

  if (guides) {
    // Preview only: solid line = cut, dashed = keep text inside.
    body += `<rect x="${n(bleed)}" y="${n(bleed)}" width="${n(width)}" height="${n(height)}" fill="none" stroke="#e5007a" stroke-width="8"/>`;
    body += `<rect x="${n(bleed + SAFE * UNITS)}" y="${n(bleed + SAFE * UNITS)}" width="${n(width - SAFE * UNITS * 2)}" height="${n(height - SAFE * UNITS * 2)}" fill="none" stroke="#00a0e9" stroke-width="6" stroke-dasharray="34 24"/>`;
  }
  const pixels = { w: Math.round((full.w / UNITS) * dpi), h: Math.round((full.h / UNITS) * dpi) };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(full.w)} ${n(full.h)}" width="${pixels.w}" height="${pixels.h}">${fontCss ? `<style>${fontCss}</style>` : ''}${body}</svg>`;
}

/** Where each card goes on a sheet of print-at-home stock, in inches. */
export function sheetPlaces(sheet) {
  return Array.from({ length: sheet.columns * sheet.rows }, (_, i) => ({
    x: sheet.origin[0] + (i % sheet.columns) * (sheet.card[0] + sheet.gap[0]),
    y: sheet.origin[1] + Math.floor(i / sheet.columns) * (sheet.card[1] + sheet.gap[1]),
    width: sheet.card[0],
    height: sheet.card[1],
  }));
}

/** The web address to put in a card's QR code. */
export const cardLink = (details) => cleanUrl(details.web);
