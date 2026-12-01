// The style library: hundreds of ready-made looks, each shown wearing the
// owner's own home page.

import { FAMILIES, PALETTES, STYLES, TAGS, searchStyles, spread } from '../../../engine/catalog.js';
import { LAYOUTS } from '../../../engine/layouts.js';
import { button, check, field, h, input, select } from '../dom.js';
import { tr } from '../i18n.js';
import { thumbnail } from '../thumbnail.js';

const PAGE = 12;
const title = (word) => word[0].toUpperCase() + word.slice(1);
const hasColours = (colors) => Object.values(colors ?? {}).some(Boolean);
const hasBrandColours = (site, pageId) => hasColours(site.brand.colors) || hasColours(site.pages.find((p) => p.id === pageId)?.look?.colors);

const NO_COLOURS = { primary: '', accent: '', background: '' };
const plainLook = (theme) => ({ theme, layout: {}, mode: '', fonts: '', corners: '', buttons: '', motion: '', eyebrow: '', type: '', titles: '', light: '', buttonSize: '' });

/** The style in use: one page's own, or the whole site's. */
const wornTheme = (app, pageId) => app.site.pages.find((p) => p.id === pageId)?.look?.theme ?? app.site.design.theme;

/** The site as it would look in another style. */
function wearing(app, id, keepColours, pageId) {
  const { art, artSeed } = app.site.design;
  const brand = keepColours ? app.site.brand : { ...app.site.brand, colors: NO_COLOURS };
  const site = { ...app.site, brand, design: { ...plainLook(id), art, artSeed } };
  // Showing one page's choice means showing that page, in front.
  const page = app.site.pages.find((p) => p.id === pageId);
  return page ? { ...site, pages: [{ ...page, look: null }, ...app.site.pages.filter((p) => p !== page)] } : site;
}

/** Change style, keeping words and pictures. */
export function applyStyle(app, id, { keepColours = true, pageId } = {}) {
  app.update((d) => {
    const page = d.pages.find((p) => p.id === pageId);
    if (page) {
      page.look = { ...plainLook(id), colors: { ...(keepColours ? page.look?.colors ?? d.brand.colors : NO_COLOURS) } };
      return;
    }
    d.design = { ...plainLook(id), art: d.design.art, artSeed: d.design.artSeed };
    if (!keepColours) d.brand.colors = { ...NO_COLOURS };
  }, { rerender: true });
}

export function styleName(id) {
  const style = STYLES.find((s) => s.id === id);
  return style ? [FAMILIES[style.family].label, ' · ', PALETTES[style.palette].label] : null;
}

/** A family's own sentence, or the names of the parts it is built from. */
export function describe(family) {
  const { note, traits } = FAMILIES[family];
  return note ? [note] : traits.flatMap((part, i) => (i ? [' · ', part] : [part]));
}

export function styleCard(app, style, { keepColours, chosen, pageId }) {
  const current = wornTheme(app, pageId) === style.id;
  return h(
    'li',
    { class: current ? 'is-current' : '' },
    thumbnail(wearing(app, style.id, keepColours, pageId), { asset: (file) => app.project.url(file) }),
    button(
      [h('strong', {}, FAMILIES[style.family].label, ' · ', PALETTES[style.palette].label), h('small', {}, describe(style.family))],
      () => chosen(style.id),
      { class: 'theme', 'aria-pressed': String(current), dataset: { style: style.id } },
    ),
  );
}

/** A surprise from a different layout family than the one in use. */
export function surprise(app, random = Math.random) {
  const family = String(app.site.design.theme).split('--')[0];
  const others = STYLES.filter((s) => s.family !== family);
  const pick = others[Math.floor(random() * others.length) % others.length];
  const keepColours = hasBrandColours(app.site);
  applyStyle(app, pick.id, { keepColours });
  app.toast(`Now trying “${FAMILIES[pick.family].label} · ${PALETTES[pick.palette].label}”.`, { action: 'Undo', onAction: () => app.undo() });
  return pick.id;
}

export function openGallery(app, { pageId } = {}) {
  const filters = app.galleryFilters ?? (app.galleryFilters = { words: '', tag: '', mode: '' });
  let keepColours = hasBrandColours(app.site, pageId);
  let shown = PAGE;
  app.openDialog('Style library', (close) => {
    const grid = h('ul', { class: 'themes themes--gallery' });
    const count = h('p', { class: 'help', role: 'status' });
    const more = button('Show more styles', () => {
      shown += PAGE;
      draw(true);
    }, { class: 'wide' });
    const draw = (append = false) => {
      let found = spread(searchStyles(filters, tr));
      // In your own colours, palettes look alike: show each layout once.
      if (keepColours) found = found.filter((s, i) => found.findIndex((o) => o.family === s.family) === i);
      const from = append ? grid.childElementCount : 0;
      if (!append) grid.replaceChildren();
      grid.append(...found.slice(from, shown).map((style) => styleCard(app, style, {
        keepColours,
        pageId,
        chosen: (id) => {
          close();
          applyStyle(app, id, { keepColours, pageId });
          app.toast('New style applied. Your words and pictures are unchanged.', { action: 'Undo', onAction: () => app.undo() });
        },
      })));
      more.hidden = found.length <= shown;
      count.textContent = '';
      count.append(found.length ? h('span', {}, keepColours ? `${found.length} layouts in your colours` : `${found.length} styles`) : h('span', {}, 'No styles match. Try fewer words.'));
    };
    const again = () => {
      shown = PAGE;
      draw();
    };
    const dialog = h(
      'div',
      { class: 'gallery-dialog' },
      h(
        'div',
        { class: 'gallery-filters' },
        field('Search styles', input(filters.words, (v) => {
          filters.words = v;
          again();
        }, { type: 'search', placeholder: 'For example: dark, café, bold' })),
        field('Mood or business', select([['', 'Any'], ...TAGS.map((t) => [t, title(t)])], filters.tag, (v) => {
          filters.tag = v;
          again();
        })),
        field('Light or dark', select([['', 'Either'], ['light', 'Light'], ['dark', 'Dark']], filters.mode, (v) => {
          filters.mode = v;
          again();
        })),
      ),
      hasBrandColours(app.site, pageId) ? check('Keep my brand colours', keepColours, (on) => {
        keepColours = on;
        again();
      }) : null,
      count,
      grid,
      more,
    );
    draw();
    return dialog;
  }).dialog.classList.add('dialog--wide');
}

/** Swap any one structural part of the style. */
export function mixControls(app) {
  const own = app.site.design.layout ?? {};
  return Object.entries(LAYOUTS).map(([axis, { label, options }]) => field(label, select(
    [['', 'The style’s own'], ...Object.entries(options).map(([id, o]) => [id, o.label])],
    own[axis] ?? '',
    (value) => app.update((d) => {
      if (value) d.design.layout[axis] = value;
      else delete d.design.layout[axis];
    }, { rerender: true }),
  )));
}
