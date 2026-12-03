// The photo helper: sizes, a watermark for the web copy, and selling the
// untouched original as an encrypted download. Everything happens on this
// device; no photo is ever uploaded.

import { createSection } from '../../../engine/model.js';
import { DEFAULT_MARK, cleanMark, paintMark } from '../../../engine/watermark.js';
import { raw, tr } from '../i18n.js';
import { button, check, field, h, input, select, uid } from '../dom.js';
import { mimeOf } from '../project.js';
import { remakePhoto } from '../media.js';
import { sellerKeySetup } from './extras.js';

const SIZES = [
  ['standard', 'Standard: sharp on any screen (up to 2400 pixels wide)'],
  ['small', 'Smaller files: faster pages (up to 1600 pixels wide)'],
  ['tiny', 'Tiny: the fastest pages (up to 960 pixels wide)'],
  ['large', 'Largest: for photographers (up to 4000 pixels wide)'],
];
const MODES = [['off', 'No watermark (take it off)'], ['text', 'Words, like your name or ©'], ['image', 'A picture, like your logo']];
const FONTS = [['sans', 'Clean'], ['serif', 'Classic'], ['script', 'Handwritten'], ['mono', 'Typewriter']];
const TILTS = [['true', 'Tilted'], ['false', 'Straight']];
const SPOTS = [
  ['br', 'Bottom right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['mc', 'Middle'], ['tr', 'Top right'], ['tl', 'Top left'], ['tc', 'Top centre'],
  ['tile', 'Repeated across the whole photo'],
];
const INKS = [['auto', 'Automatic: light or dark, whichever shows'], ['white', 'White'], ['black', 'Black']];

/** Photos a watermark can go on: not animated, and not the logo that is the mark. */
const markable = (app, id) => {
  const m = app.site.media[id];
  return m?.kind === 'image' && !m.files.some((f) => f.type === 'image/gif') && id !== app.site.brand.logo;
};

const galleries = (app) => app.site.pages.flatMap((page) => page.sections
  .filter((s) => s.type === 'gallery')
  .map((s) => ({ id: s.id, label: `${page.title}: ${s.heading || 'Photo gallery'}`, ids: s.items.map((i) => i.image).filter((id) => markable(app, id)) })));

/**
 * Put a watermark on photos, or take it off (mark = null), by drawing their
 * web copies again from the untouched original kept on this device.
 */
export async function applyMark(app, ids, mark, preset, onProgress = () => {}) {
  const clean = cleanMark(mark);
  const logo = clean?.mode === 'image' ? await app.loadPicture(clean.logo) : null;
  if (clean?.mode === 'image' && !logo) {
    app.toast('The picture for your watermark could not be read. Choose it again.', { tone: 'bad' });
    return 0;
  }
  const changes = [];
  let missing = 0;
  const todo = ids.filter((id) => markable(app, id) && id !== clean?.logo && (clean || app.site.media[id].mark));
  for (const id of todo) {
    onProgress(changes.length + missing + 1, todo.length);
    const entry = app.site.media[id];
    const path = entry.source ?? entry.files.at(-1).path;
    const bytes = await app.project.read(path);
    // On a second device the kept original is not there, and the marked copy cannot be undone.
    if (!bytes || (!entry.source && entry.mark)) {
      missing++;
      continue;
    }
    const made = await remakePhoto(entry, bytes, app.env.codecs, { mark: clean, logo, preset });
    for (const [file, data] of made.files) await app.project.put(file, data);
    await app.project.prepare([...made.files.keys()]);
    changes.push([id, made.fields, path]);
  }
  logo?.close?.();
  if (changes.length) {
    app.update((d) => {
      for (const [id, fields, source] of changes) {
        Object.assign(d.media[id], fields, { source });
        if (clean) d.media[id].mark = clean;
        else delete d.media[id].mark;
      }
    }, { rerender: true });
  }
  if (missing) app.toast('Some photos were marked on another device, so their originals are not here. Add them again to change their watermark.', { tone: 'bad' });
  return changes.length;
}

/** Make this photo's full version a paid download, with a buy section on the current page. */
export async function sellOriginal(app, id) {
  const entry = app.site.media[id];
  if (!entry?.mark || !entry.source) return;
  if (!(await app.project.sellerKey())) {
    sellerKeySetup(app, () => sellOriginal(app, id));
    return;
  }
  const bytes = await app.project.read(entry.source);
  if (!bytes) {
    app.toast('The original of this photo is not on this device, so it cannot be sold from here.', { tone: 'bad' });
    return;
  }
  const extension = entry.source.split('.').pop();
  const file = new app.env.window.File([bytes], `${entry.name.replace(/\.[a-z0-9]+$/i, '')}.${extension}`, { type: mimeOf(entry.source) });
  try {
    const locked = await app.addLocked(file, `${entry.name} (full version)`);
    app.update((d) => {
      d.media[id].original = locked;
      const page = d.pages.find((p) => p.id === app.page.id);
      page.sections.push(createSection('unlock', { heading: entry.name, text: 'The full-size photo, without the watermark.', good: locked, image: id, buttonLabel: 'Buy the full version' }));
    }, { rerender: true });
    app.toast('The full version is locked. Add your price and payment link in the new section on this page.');
  } catch (error) {
    app.toast(error.message, { tone: 'bad' });
  }
}

/** Stop selling: the locked file and the buy sections that offered it go away. */
export function stopSelling(app, id) {
  const locked = app.site.media[id]?.original;
  app.update((d) => {
    delete d.media[id].original;
    delete d.media[locked];
    for (const page of d.pages) page.sections = page.sections.filter((s) => !(s.type === 'unlock' && s.good === locked));
  }, { rerender: true });
}

/**
 * @param {string[]|null} targets  one photo to work on, or null for the site's settings
 */
export function photoHelper(app, targets = null) {
  const only = targets?.length === 1 ? targets[0] : '';
  const groups = galleries(app);
  const everything = Object.keys(app.site.media).filter((id) => markable(app, id));
  const first = only ? app.site.media[only] : null;
  let state = {};
  const ready = app.photoSettings().then((saved) => {
    state = { ...DEFAULT_MARK, mode: 'off', ...(first?.mark ?? saved.mark), preset: saved.preset, scope: only ? 'one' : 'all', remember: false };
  });

  app.openDialog('Photo helper', (close) => {
    const stage = h('div', { class: 'photo-preview' });
    const status = h('p', { class: 'help', role: 'status' });
    const controls = h('div', {});
    const sell = h('div', {});
    let base = null;
    let logo = null;

    const current = () => cleanMark(state);

    const paint = async () => {
      if (!base) return;
      const mark = current();
      if (mark?.mode === 'image' && (!logo || logo.id !== mark.logo)) logo = { id: mark.logo, image: await app.loadPicture(mark.logo) };
      const width = 560;
      const height = Math.max(1, Math.round((width * base.height) / base.width));
      const overlay = mark ? (context, w, h2) => paintMark(context, w, h2, mark, logo?.image) : undefined;
      const canvas = app.env.codecs.render(base, width, height, overlay);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Preview of the photo with your watermark');
      stage.replaceChildren(canvas);
    };

    const set = (key, value, redraw = false) => {
      state[key] = value;
      if (redraw) draw();
      else paint();
    };

    const logos = () => Object.entries(app.site.media).filter(([id, m]) => m.kind === 'image' && id !== only && !m.mark && !m.files.some((f) => f.type === 'image/gif'));

    const range = (label, key, min, max, unit) => {
      const value = h('output', {}, `${state[key]}${unit}`);
      const control = h('input', { type: 'range', min, max, value: state[key], oninput: (e) => {
        value.textContent = `${e.target.value}${unit}`;
        set(key, Number(e.target.value));
      } });
      control.id = uid();
      return h('div', { class: 'field' }, h('label', { for: control.id }, label, ' ', value), control);
    };

    const scopes = () => [
      ...(only ? [['one', 'Just this photo']] : []),
      ...groups.map((g) => [`g:${g.id}`, raw(g.label)]),
      ['all', 'Every photo on the site'],
    ];
    const scopeIds = () => (state.scope === 'one' ? [only] : state.scope === 'all' ? everything : groups.find((g) => `g:${g.id}` === state.scope)?.ids ?? []);

    const sellPart = () => {
      const entry = app.site.media[only];
      if (!only) return [];
      const plain = h('p', { class: 'help' }, 'This protects the full-size original: it is never put on your website in the clear. It is locked with a key, and only buyers you give a code or unlock link to can open it. It cannot stop someone taking a screenshot of the watermarked copy visitors see, or cropping a small mark out of it, so choose a mark that sits across the photo if that worries you.');
      if (entry.original) {
        return [
          h('h3', {}, 'Selling the full version'),
          h('p', {}, '🔒 The unwatermarked photo is for sale as a locked download. Use the buy section on your page for the price, your payment link, and “Delivery links and codes”.'),
          button('Stop selling the full version', () => {
            stopSelling(app, only);
            close();
          }, { class: 'quiet danger' }),
          plain,
        ];
      }
      return [
        h('h3', {}, 'Sell the full version'),
        entry.mark
          ? button('Sell the unwatermarked photo', async () => {
            await sellOriginal(app, only);
            close();
          })
          : h('p', { class: 'help' }, 'Put a watermark on this photo first. Then you can sell the clean, full-size version as a paid download.'),
        plain,
      ];
    };

    const draw = () => {
      controls.replaceChildren(
        field('Watermark', select(MODES, state.mode, (v) => set('mode', v, true))),
        ...(state.mode === 'text' ? [
          field('Words', input(state.text, (v) => set('text', v), { placeholder: '© Your Name', maxlength: 80 })),
          field('Letters', select(FONTS, state.font, (v) => set('font', v))),
          range('Size', 'size', 1, 20, '%'),
          field('Colour', select(INKS, state.ink, (v) => set('ink', v)), 'Automatic looks at the spot behind the words and picks light or dark, with a soft outline so it never disappears.'),
        ] : []),
        ...(state.mode === 'image' ? [
          logos().length
            ? field('Picture', select([['', 'Choose a picture'], ...logos().map(([id, m]) => [id, m.name])], state.logo, (v) => set('logo', v)), 'Pictures come from your Photos. A logo with a see-through background works best.')
            : h('p', { class: 'help' }, 'Add your logo in Photos first, then come back.'),
          range('Size', 'logoSize', 5, 80, '%'),
        ] : []),
        ...(state.mode === 'off' ? [] : [
          field('Where', select(SPOTS, state.position, (v) => set('position', v, true))),
          ...(state.position === 'tile' ? [field('Repeated mark', select(TILTS, String(state.tilt), (v) => set('tilt', v === 'true')))] : []),
          range('How strong', 'opacity', 10, 100, '%'),
        ]),
        field('Size of web photos', select(SIZES, state.preset, (v) => set('preset', v))),
        field('Apply to', select(scopes(), state.scope, (v) => {
          state.scope = v;
          status.textContent = '';
        })),
        check('Use these settings for photos I add from now on', state.remember, (v) => {
          state.remember = v;
        }),
        button('Apply', async () => {
          const mark = current();
          if (state.mode !== 'off' && !mark) {
            status.textContent = 'Type the words or choose a picture first.';
            return;
          }
          status.textContent = 'Working on your photos…';
          const count = await applyMark(app, scopeIds(), mark, state.preset, (n, total) => {
            if (total > 1) status.textContent = tr('Working on photo {0} of {1}…', n, total);
          });
          if (state.remember) await app.savePhotoSettings({ preset: state.preset, mark });
          status.textContent = count === 1 ? 'Done: 1 photo.' : `Done: ${count} photos.`;
          app.refresh();
          close();
        }, { class: 'primary' }),
        status,
      );
      sell.replaceChildren(...sellPart());
    };

    ready.then(async () => {
      draw();
      const target = only ? app.site.media[only] : app.site.media[everything[0]];
      const file = target ? (target.source ?? target.files.at(-1).path) : '';
      const bytes = file ? await app.project.read(file) : null;
      if (bytes) {
        base = await app.env.codecs.decode(new Blob([bytes], { type: mimeOf(file) })).catch(() => null);
        await paint();
      }
      if (!base) stage.append(h('p', { class: 'help' }, 'Add a photo to see a preview.'));
    });

    return h(
      'div',
      { class: 'photo-helper' },
      h('p', { class: 'help' }, 'A watermark is drawn onto the copy of the photo that visitors see. Your untouched original stays on this device. Nothing is uploaded.'),
      stage,
      controls,
      sell,
    );
  });
}
