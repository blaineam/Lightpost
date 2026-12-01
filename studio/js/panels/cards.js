// "Business cards": designed from the website, saved as print-ready files.

import { CARD_LAYOUTS, CARD_PRESETS, CARD_TONES, SHEETS, cardDetails, cardLink, cardSvg, sheetPlaces } from '../../../engine/cards.js';
import { FONT_PAIRS, fontFiles } from '../../../engine/fonts.js';
import { createPdf } from '../../../engine/pdf.js';
import { slugify } from '../../../engine/safe.js';
import { resolveDesign } from '../../../engine/theme.js';
import { button, check, field, h, input, select } from '../dom.js';
import { toBase64 } from '../github.js';
import { tr } from '../i18n.js';
import { mimeOf } from '../project.js';

const PRINT_DPI = 600;
const DETAILS = [['name', 'Name on the card'], ['title', 'Job title or role'], ['phone', 'Phone number'], ['email', 'Email address'], ['web', 'Website'], ['address', 'Street address'], ['tagline', 'Line for the back']];

export function cardDefaults(site, liveUrl = '') {
  const details = cardDetails(site);
  if (!details.web) details.web = liveUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return { details, layout: 'split', tone: 'plain', preset: 'vistaprint', sheet: 'avery-letter', back: true, qr: Boolean(details.web), logo: Boolean(site.brand.logo), guides: true };
}

/** Pictures in SVG cannot load files, so the lettering travels inside it. */
async function embeddedFonts(app) {
  const design = resolveDesign(app.site);
  const pair = FONT_PAIRS[design.fonts];
  const rules = await Promise.all(fontFiles([pair.heading, pair.body]).filter((f) => f.style === 'normal').map(async (f) => {
    const bytes = await app.project.readFont(f.file);
    return bytes ? `@font-face{font-family:'${f.family}';src:url(data:font/woff2;base64,${toBase64(bytes)}) format('woff2');font-weight:${f.weight}}` : '';
  }));
  return rules.join('');
}

async function logoData(app) {
  const media = app.site.media[app.site.brand.logo];
  if (!media) return '';
  const file = media.files.at(-1);
  const bytes = await app.project.read(file.path);
  return bytes ? `data:${mimeOf(file.path)};base64,${toBase64(bytes)}` : '';
}

export async function cardArtwork(app, state, side, { size, guides = false, dpi = 300 }) {
  return cardSvg(app.site, {
    side,
    layout: state.layout,
    tone: state.tone,
    details: state.details,
    size,
    guides,
    dpi,
    fontCss: await embeddedFonts(app),
    logo: state.logo ? await logoData(app) : '',
    qr: side === 'back' && state.qr ? cardLink(state.details) : '',
  });
}

const sides = (state) => (state.back ? ['front', 'back'] : ['front']);

async function picture(app, state, side, size, type) {
  const markup = await cardArtwork(app, state, side, { size, dpi: PRINT_DPI });
  const [, width, height] = /width="(\d+)" height="(\d+)"/.exec(markup).map(Number);
  return { bytes: await app.rasterize(markup, width, height, type, 0.95), width, height };
}

/** A print-shop PDF: one page per side, with bleed and trim marked. */
export async function printPdf(app, state) {
  const size = CARD_PRESETS[state.preset];
  const images = [];
  for (const side of sides(state)) {
    const art = await picture(app, state, side, size, 'image/jpeg');
    images.push({ jpeg: art.bytes, width: art.width, height: art.height });
  }
  const width = (size.width + size.bleed * 2) * 72;
  const height = (size.height + size.bleed * 2) * 72;
  return createPdf({ images, pages: images.map((_, i) => ({ width, height, bleed: size.bleed * 72, place: [{ image: i, x: 0, y: 0, width, height }] })) });
}

/** A sheet of cards for print-at-home stock, at exact size. */
export async function sheetPdf(app, state) {
  const sheet = SHEETS[state.sheet];
  const size = { width: sheet.card[0], height: sheet.card[1], bleed: 0 };
  const images = [];
  for (const side of sides(state)) {
    const art = await picture(app, state, side, size, 'image/jpeg');
    images.push({ jpeg: art.bytes, width: art.width, height: art.height });
  }
  const places = sheetPlaces(sheet).map((p) => ({ x: p.x * 72, y: p.y * 72, width: p.width * 72, height: p.height * 72 }));
  return createPdf({ images, pages: images.map((_, i) => ({ width: sheet.page[0] * 72, height: sheet.page[1] * 72, place: places.map((p) => ({ image: i, ...p })) })) });
}

export function cardsPanel(app) {
  app.cards ??= cardDefaults(app.site, app.liveUrl);
  const state = app.cards;
  const preview = h('div', { class: 'cards-preview', 'aria-live': 'polite' });
  const busy = h('p', { class: 'help', role: 'status' });
  const name = () => `business-card-${slugify(state.details.name, 'card')}`;

  async function draw() {
    const size = CARD_PRESETS[state.preset];
    const shown = await Promise.all(sides(state).map(async (side) => {
      const markup = await cardArtwork(app, state, side, { size, guides: state.guides });
      return h('figure', {}, h('img', { alt: side === 'front' ? 'Front of the card' : 'Back of the card', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}` }), h('figcaption', {}, side === 'front' ? 'Front' : 'Back'));
    }));
    preview.replaceChildren(...shown);
  }
  const redraw = () => {
    app.cardsReady = draw();
    return app.cardsReady;
  };
  const set = (key) => (value) => {
    state[key] = value;
    return redraw();
  };

  const save = (label, work, attrs) => button(label, async () => {
    busy.textContent = tr('Preparing your files…');
    try {
      await work();
      busy.textContent = tr('Saved. Check the file before you order.');
    } catch (error) {
      busy.textContent = tr(error.message);
    }
  }, attrs);

  redraw();
  return [
    h('h2', {}, 'Business cards'),
    h('p', { class: 'help' }, 'Made from your website’s colours, lettering, logo and artwork.'),
    preview,
    state.guides ? h('p', { class: 'help' }, 'Pink line: where it is cut. Blue dashes: keep important things inside. Neither is printed.') : null,
    check('Show cutting guides', state.guides, (on) => {
      state.guides = on;
      app.refresh();
    }),
    field('Layout', select(CARD_LAYOUTS, state.layout, set('layout'))),
    field('Card colour', select(CARD_TONES, state.tone, set('tone'))),
    check('Two sides', state.back, set('back')),
    check('QR code to my website on the back', state.qr, set('qr')),
    app.site.brand.logo ? check('Include my logo', state.logo, set('logo')) : h('p', { class: 'help' }, 'Add a logo in Brand to put it on the card.'),
    DETAILS.map(([key, label]) => field(label, input(state.details[key], (value) => {
      state.details[key] = value;
      return redraw();
    }, key === 'name' || key === 'title' || key === 'tagline' ? {} : { spellcheck: 'false' }))),

    h('h3', {}, 'For a print shop'),
    field('Where are you ordering?', select(Object.entries(CARD_PRESETS).map(([k, v]) => [k, v.label]), state.preset, set('preset')), 'Printers update their templates. Compare the size with theirs, and approve their on-screen proof before paying.'),
    h('div', { class: 'row' },
      save('Download print PDF', async () => app.download(`${name()}-print.pdf`, await printPdf(app, state), 'application/pdf'), { class: 'primary' }),
      save('Download PNG images', async () => {
        for (const side of sides(state)) app.download(`${name()}-${side}.png`, (await picture(app, state, side, CARD_PRESETS[state.preset], 'image/png')).bytes, 'image/png');
      })),
    h('p', { class: 'help' }, `Files are ${PRINT_DPI} dots per inch with bleed. They use screen (RGB) colour; printed colours can differ a little.`),

    h('h3', {}, 'Print at home'),
    field('Card sheets', select(Object.entries(SHEETS).map(([k, v]) => [k, v.label]), state.sheet, (v) => {
      state.sheet = v;
    })),
    save('Download card sheet PDF', async () => app.download(`${name()}-sheet.pdf`, await sheetPdf(app, state), 'application/pdf'), { class: 'primary wide' }),
    h('p', { class: 'help' }, 'Print at “Actual size” (100%), never “Fit to page”. Print one page on plain paper first and hold it against your card sheet to the light.'),
    busy,
  ];
}
