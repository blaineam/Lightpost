// "Photos & files": every upload, with descriptions and clean-up.

import { raw } from '../i18n.js';
import { usedMediaIds } from '../../../engine/model.js';
import { button, check, field, h, input } from '../dom.js';
import { photoHelper } from './photos.js';

// A web copy bigger than this makes a page slow on a phone.
const LARGE = 1024 * 1024;
const megabytes = (n) => (n >= 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function libraryPanel(app) {
  const used = usedMediaIds(app.site);
  const entries = Object.entries(app.site.media);
  const unused = entries.filter(([id]) => !used.has(id));

  const card = ([id, m]) => {
    const bytes = m.files.reduce((n, f) => n + app.project.size(f.path), 0);
    const biggest = m.kind === 'image' && !m.files.some((f) => f.type === 'image/gif') ? app.project.size(m.files.at(-1).path) : 0;
    const art = m.kind === 'image'
      ? h('img', { class: 'thumb', alt: '', src: app.project.url(m.files[0].path) || undefined })
      : h('span', { class: 'thumb thumb--file' }, m.kind);
    const set = (key, value, info) => app.update((d) => {
      d.media[id][key] = value;
    }, info);
    return h(
      'li',
      { class: 'asset' },
      art,
      h('p', { class: 'filename' }, raw(m.name), h('small', {}, `${used.has(id) ? 'In use' : 'Not used'}${bytes ? ` · ${megabytes(bytes)}` : ''}`)),
      m.kind === 'image' ? field(`Description of ${m.name}`, input(m.alt, (v) => set('alt', v, { key: `alt:${id}` }), { disabled: m.decorative })) : null,
      biggest > LARGE ? h('p', { class: 'help', role: 'note' }, `This photo is large (${megabytes(biggest)}) and slows your page. Choose “Smaller files” or “Tiny” in the Photo helper, then add it again.`) : null,
      m.kind === 'image' && !m.files.some((f) => f.type === 'image/gif') ? h('p', { class: 'help' }, m.original ? '🔒 Full version for sale' : m.mark ? 'Watermarked' : '') : null,
      m.kind === 'image' && !m.files.some((f) => f.type === 'image/gif') ? button('Watermark and sell…', () => photoHelper(app, [id]), { class: 'quiet', 'aria-label': `Watermark ${m.name}` }) : null,
      m.kind === 'image' ? check('Decoration only', m.decorative, (v) => set('decorative', v, { rerender: true })) : null,
      used.has(id) ? null : button('Delete', () => app.update((d) => {
        delete d.media[id];
      }, { rerender: true }), { class: 'quiet danger', 'aria-label': `Delete ${m.name}` }),
    );
  };

  return [
    h('h2', {}, 'Photos & files'),
    h('p', { class: 'help' }, 'Photos are resized for fast loading, and hidden camera details such as location are removed.'),
    button('+ Add photos', () => app.uploadMany('image', () => app.refresh()), { class: 'primary wide' }),
    button('Find a free photo', () => app.findPhoto(), { class: 'wide' }),
    entries.some(([, m]) => m.kind === 'image') ? button('Photo helper: sizes and watermark', () => photoHelper(app), { class: 'wide' }) : null,
    unused.length ? button(`Delete ${unused.length} unused`, () => app.update((d) => {
      for (const [id] of unused) delete d.media[id];
    }, { rerender: true }), { class: 'quiet' }) : null,
    entries.length ? h('ul', { class: 'assets' }, entries.map(card)) : h('p', { class: 'empty' }, 'Nothing here yet.'),
  ];
}
