// The Design tab. (Named "look": some website firewalls block paths containing
// the word used for the tab.)
// Themes and brand. Colour inputs can never produce unreadable pages because
// the palette generator adjusts whatever they pick.

import { STYLES } from '../../../engine/catalog.js';
import { CORNERS, FONT_PAIRS, THEMES, buildPalette, findTheme, paletteReport, resolveDesign, EYEBROWS, HEADLINE_SIZES } from '../../../engine/theme.js';
import { applyStyle, describe, mixControls, openGallery, styleCard, styleName, surprise } from './gallery.js';
import { cheerControls } from './cheer.js';
import { button, check, field, h, input, select } from '../dom.js';
import { mediaControl } from '../forms.js';
import { thumbnail } from '../thumbnail.js';

const setDesign = (app, key, value) => app.update((d) => {
  d.design[key] = value;
}, { rerender: true });

/** The owner's own home page wearing this theme. */
function themePreview(app, id) {
  const design = { theme: id, layout: {}, mode: '', fonts: '', corners: '', buttons: '', motion: '', art: app.site.design.art, artSeed: app.site.design.artSeed };
  // A header chosen by hand stays; otherwise each theme shows its own.
  const site = { ...app.site, design };
  return thumbnail(site, { asset: (file) => app.project.url(file) });
}

function themeCard(app, id, theme) {
  return h(
    'li',
    { class: app.site.design.theme === id ? 'is-current' : '' },
    themePreview(app, id),
    button([h('strong', {}, theme.label), h('small', {}, theme.note)], () => {
      // Picking a theme starts from its own style; brand colours are kept.
      app.update((d) => {
        d.design = { theme: id, layout: {}, mode: '', fonts: '', corners: '', buttons: '', motion: '', art: d.design.art, artSeed: d.design.artSeed };
      }, { rerender: true });
    }, { class: 'theme', 'aria-pressed': String(app.site.design.theme === id) }),
  );
}

export function contrastBadge(site) {
  const rows = paletteReport(buildPalette(resolveDesign(site)));
  const failing = rows.filter((r) => r.ratio < r.need).length;
  return h('p', { class: `badge ${failing ? 'bad' : 'good'}`, role: 'status' }, failing ? `${failing} colour pairs need attention` : `✓ All ${rows.length} colour pairs pass accessibility contrast checks`);
}

/** The same layout in its other colours. */
function siblings(app) {
  const family = String(app.site.design.theme).split('--')[0];
  const others = STYLES.filter((s) => s.family === family && s.id !== app.site.design.theme);
  if (!others.length) return null;
  const keepColours = false;
  return lazyBox(app, 'siblings', 'This layout in other colours', () => h('ul', { class: 'themes themes--pair' }, others.map((style) => styleCard(app, style, { keepColours, chosen: (id) => applyStyle(app, id, { keepColours }) }))));
}

/** Pictures of whole pages are only drawn when somebody asks to see them. */
function lazyBox(app, key, label, build) {
  const holder = h('div');
  const fill = () => {
    if (!holder.childElementCount) holder.append(build());
  };
  const box = h('details', {
    class: 'box',
    open: app.open.has(key),
    ontoggle: (event) => {
      if (event.target !== box) return;
      app.open[box.open ? 'add' : 'delete'](key);
      if (box.open) fill();
    },
  }, h('summary', {}, label), holder);
  if (app.open.has(key)) fill();
  return box;
}

export function designPanel(app) {
  const { design } = app.site;
  const theme = findTheme(design.theme);
  const withDefault = (table, fallback) => [['', `Theme default (${table[fallback] ?? fallback})`], ...Object.entries(table)];
  const choose = (key, label, table, help) => field(label, select(withDefault(table, theme[key]), design[key], (v) => setDesign(app, key, v)), help);
  return [
    h('h2', {}, 'Design'),
    contrastBadge(app.site),
    h(
      'div',
      { class: 'current-style' },
      themePreview(app, design.theme),
      h('p', {}, h('strong', {}, styleName(design.theme) ?? theme.label), h('small', {}, theme.family ? describe(theme.family) : theme.note)),
    ),
    button(`Browse all ${STYLES.length} styles`, () => openGallery(app), { class: 'primary wide' }),
    button('Surprise me', () => surprise(app), { class: 'wide' }),
    h('p', { class: 'help' }, 'Every picture is your own home page. Changing style never changes your words or pictures.'),
    siblings(app),
    lazyBox(app, 'classics', 'Classic themes', () => h('ul', { class: 'themes' }, Object.entries(THEMES).map(([id, t]) => themeCard(app, id, t)))),
    lazyBox(app, 'mix', 'Mix your own: change one part at a time', () => h('div', {}, mixControls(app))),
    lazyBox(app, 'cheer', 'Holiday cheer', () => cheerControls(app)),
    h('h3', {}, 'Fine-tune'),
    choose('mode', 'Light or dark', { light: 'Light', dark: 'Dark', auto: 'Match the visitor’s device' }),
    choose('fonts', 'Lettering', Object.fromEntries(Object.entries(FONT_PAIRS).map(([k, v]) => [k, v.label]))),
    choose('corners', 'Corners', Object.fromEntries(Object.keys(CORNERS).map((k) => [k, k[0].toUpperCase() + k.slice(1)]))),
    choose('buttons', 'Buttons', { solid: 'Filled', outline: 'Outlined', soft: 'Filled, with soft second buttons' }),
    field('Button size', select([['', 'The style’s own'], ['compact', 'Compact']], design.buttonSize, (v) => setDesign(app, 'buttonSize', v))),
    field('Social icons', select([['', 'The style’s own'], ['round', 'Round'], ['filled', 'Filled'], ['plain', 'Plain']], design.social, (v) => setDesign(app, 'social', v))),
    choose('eyebrow', 'Small line above headings', EYEBROWS),
    field('Headline size', select([['', 'The style’s own'], ...Object.entries(HEADLINE_SIZES)], design.type, (v) => setDesign(app, 'type', v))),
    field('Soft light behind sections', select([['', 'The style’s own'], ['none', 'None: one flat colour']], design.light, (v) => setDesign(app, 'light', v))),
    field('Section heading colour', select([['', 'Same as the text'], ['accent', 'Your accent colour']], design.titles, (v) => setDesign(app, 'titles', v))),
    h('h3', {}, 'Artwork'),
    check('Paint brand artwork where there is no photo', design.art !== 'off', (on) => setDesign(app, 'art', on ? '' : 'off')),
    button('Shuffle artwork', () => setDesign(app, 'artSeed', (design.artSeed + 1) % 10000), { disabled: design.art === 'off' }),
    choose('motion', 'Animation', { none: 'None', subtle: 'Gentle', lively: 'Lively' }, 'Visitors who prefer less motion never see animation. Press “Try it” to preview.'),
  ];
}

function colorRow(app, key, label, help) {
  const current = app.site.brand.colors[key];
  const shown = current || resolveDesign(app.site).colors[key] || '#ffffff';
  const set = (value) => app.update((d) => {
    d.brand.colors[key] = value;
  }, { key: `color:${key}` });
  const picker = h('input', {
    type: 'color', value: shown, 'aria-label': `${label} picker`,
    oninput: (e) => {
      hex.value = e.target.value;
      set(e.target.value);
    },
    onchange: () => app.refresh(),
  });
  const hex = input(current, (v) => {
    const match = /^#?([0-9a-f]{6})$/i.exec(v.trim());
    if (match) {
      picker.value = `#${match[1].toLowerCase()}`;
      set(picker.value);
    }
  }, { placeholder: 'Theme colour', 'aria-label': `${label} code`, maxlength: 7, onchange: () => app.refresh() });
  const clear = current ? button('Reset', () => {
    set('');
    app.refresh();
  }, { class: 'quiet', 'aria-label': `Reset ${label}` }) : null;
  return h('fieldset', { class: 'field color' }, h('legend', {}, label), h('div', { class: 'row' }, picker, hex, clear), help ? h('p', { class: 'help' }, help) : null);
}

export function brandPanel(app) {
  const { brand, meta } = app.site;
  const suggestions = app.suggestions.length
    ? h(
      'div',
      { class: 'field' },
      h('p', {}, 'Colours found in your logo. Tap to use as your main colour:'),
      h('div', { class: 'row' }, app.suggestions.map((hex) => {
        const chip = button('', () => app.update((d) => {
          d.brand.colors.primary = hex;
        }, { rerender: true }), { class: 'chip', 'aria-label': `Use ${hex} as main colour` });
        chip.style.background = hex;
        return chip;
      })),
    )
    : null;
  const brandField = (key) => (value) => app.update((d) => {
    d.brand[key] = value;
  }, { rerender: true });
  return [
    h('h2', {}, 'Your brand'),
    field('Name of your site or business', input(meta.name, (v) => app.update((d) => {
      d.meta.name = v;
    }, { key: 'meta.name' }))),
    mediaControl({ label: 'Logo', help: 'A PNG or SVG with a see-through background looks best. If it would be hard to see, we place it on a backing automatically.' }, brand.logo, brandField('logo'), app),
    brand.logo ? check('Show the name next to the logo', brand.showName, brandField('showName')) : null,
    suggestions,
    contrastBadge(app.site),
    colorRow(app, 'primary', 'Main colour', 'Used for buttons and links. Shades are adjusted where needed so text stays readable.'),
    colorRow(app, 'accent', 'Accent colour', 'Used for small highlights.'),
    colorRow(app, 'background', 'Page tint (optional)', 'Kept very light, or very dark in dark designs, so reading stays comfortable.'),
    h(
      'details',
      { class: 'box' },
      h('summary', {}, 'Use your own fonts'),
      h('p', { class: 'help' }, 'Upload only fonts you are licensed to use on a website. WOFF2 loads fastest.'),
      mediaControl({ label: 'Heading font' }, brand.headingFont, brandField('headingFont'), app, 'font'),
      mediaControl({ label: 'Body text font' }, brand.bodyFont, brandField('bodyFont'), app, 'font'),
    ),
  ];
}
