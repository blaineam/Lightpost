// Builds the editing form for any schema in engine/schema.js.

import { raw, tr } from './i18n.js';
import { checkoutInfo } from '../../engine/commerce.js';
import { cleanFields, fieldDefault } from '../../engine/schema.js';
import { cleanUrl } from '../../engine/safe.js';
import { findSecrets } from '../../engine/secrets.js';
import { button, check, field, h, input, select, textarea, uid } from './dom.js';
import { goodControl } from './panels/extras.js';
import { headlineEditor, richEditor } from './richtext.js';

/** Pages and page anchors, offered wherever a link can be typed. */
export function linkChoices(site) {
  const out = site.pages.map((p) => [`page:${p.id}`, tr('Page: {0}', p.title)]);
  for (const page of site.pages) {
    for (const s of page.sections) if (s.anchor) out.push([`#${s.anchor}`, tr('Section: {0} (on {1})', s.anchor, page.title)]);
  }
  for (const [id, m] of Object.entries(site.media)) {
    if (m.kind === 'file' || m.kind === 'audio') out.push([`download:${id}`, tr('Download: {0}', m.name)]);
  }
  return out;
}

export function linkProblem(value, checkout) {
  if (!value) return '';
  if (findSecrets(value).length) return 'That is a secret key. Never put it on a website. Delete it and revoke it.';
  if (checkout) return checkoutInfo(value).problem;
  return cleanUrl(value) ? '' : 'This does not look like a link yet. Try https://…, an email address or tel:+15551234567.';
}

function linkControl(spec, value, onChange, app) {
  const id = uid('link');
  const warning = h('p', { class: 'problem', role: 'status' }, linkProblem(value, spec.checkout));
  const box = input(value, (v) => {
    warning.textContent = tr(linkProblem(v, spec.checkout));
    onChange(v);
  }, { id, inputmode: 'url', autocapitalize: 'off', spellcheck: 'false', placeholder: spec.checkout ? 'https://buy.stripe.com/…' : 'https://…' });
  let picker = null;
  if (!spec.checkout) {
    picker = select([['', 'Or pick a page…'], ...linkChoices(app.site).map(([v, label]) => [v, raw(label)])], '', (v) => {
      if (!v) return;
      box.value = v;
      picker.value = '';
      warning.textContent = '';
      onChange(v);
    }, { 'aria-label': `${spec.label}: pick a page` });
  }
  return h('div', { class: 'field' }, h('label', { for: id }, spec.label), box, picker, spec.help ? h('p', { class: 'help' }, spec.help) : null, warning);
}

/** A picture slot with its description right underneath, so it gets written. */
export function mediaControl(spec, value, onChange, app, kind = 'image') {
  const media = app.site.media[value];
  const noun = { image: 'picture', video: 'video', audio: 'audio', font: 'font', file: 'file' }[kind];
  const actions = h(
    'div',
    { class: 'row' },
    button(media ? 'Replace' : `Choose ${noun}`, () => app.pickMedia(kind, (id) => onChange(id)), { 'aria-label': `${media ? 'Replace' : 'Choose'} ${spec.label}` }),
    media ? button('Remove', () => onChange(''), { class: 'quiet', 'aria-label': `Remove ${spec.label}` }) : null,
  );
  let preview = null;
  if (media && kind === 'image') {
    const thumb = h('img', { class: 'thumb', alt: '', src: app.project.url(media.files[0].path) || undefined });
    const alt = input(media.alt, (v) => app.update((d) => {
      d.media[value].alt = v;
    }, { key: `alt:${value}` }), { placeholder: 'Describe the picture for people who cannot see it', disabled: media.decorative });
    preview = h(
      'div',
      { class: 'mediafield' },
      thumb,
      field('Picture description', alt),
      check('Decoration only, no description needed', media.decorative, (on) => app.update((d) => {
        d.media[value].decorative = on;
      }, { rerender: true })),
    );
  } else if (media) preview = h('p', { class: 'filename' }, raw(media.name));
  return h('fieldset', { class: 'field' }, h('legend', {}, spec.label), preview, actions, spec.help ? h('p', { class: 'help' }, spec.help) : null);
}

function listControl(spec, items, { path, change, app }) {
  const full = items.length >= (spec.max ?? 500);
  const move = (from, to) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    app.open.delete(`${path}.${from}`);
    app.open.add(`${path}.${to}`);
    change(path, next, true);
  };
  const rows = items.map((item, i) => {
    const key = `${path}.${i}`;
    const summaryField = spec.fields.find((x) => x.type === 'text' || x.type === 'textarea');
    const media = app.site.media[item.image];
    const name = (summaryField && item[summaryField.key]) || media?.alt || media?.name || `${spec.itemName} ${i + 1}`;
    const body = h('div', { class: 'item__body' });
    const fill = () => {
      if (!body.childElementCount) body.append(...renderFields(spec.fields, item, { path: key, change, app }));
    };
    const details = h(
      'details',
      {
        class: 'item',
        open: app.open.has(key),
        dataset: { item: key },
        ontoggle: (e) => {
          if (e.target !== details) return;
          if (details.open) {
            app.open.add(key);
            fill();
          } else app.open.delete(key);
        },
      },
      h('summary', {}, media?.kind === 'image' ? h('img', { class: 'item__thumb', alt: '', src: app.project.url(media.files[0].path) || undefined }) : null, h('span', {}, raw(name))),
      h(
        'div',
        { class: 'row item__tools' },
        button('↑', () => move(i, i - 1), { disabled: i === 0, 'aria-label': `Move ${name} up` }),
        button('↓', () => move(i, i + 1), { disabled: i === items.length - 1, 'aria-label': `Move ${name} down` }),
        button('Delete', () => {
          app.open.delete(key);
          change(path, items.filter((_, n) => n !== i), true);
        }, { class: 'quiet danger', 'aria-label': `Delete ${name}` }),
      ),
      body,
    );
    if (app.open.has(key)) fill();
    return details;
  });
  const blank = () => cleanFields(spec.fields, Object.fromEntries(spec.fields.map((x) => [x.key, fieldDefault(x)])));
  const add = full ? null : button(`+ Add ${spec.itemName}`, () => {
    app.open.add(`${path}.${items.length}`);
    change(path, [...items, blank()], true);
  });
  const bulk = spec.bulkImages && !full
    ? button('+ Add several at once', () => app.uploadMany('image', (ids) => {
      // The first photos of your own take the place of the samples.
      // A sample that could not be fetched leaves an empty frame: that too.
      const samples = items.length && items.every((x) => !app.site.media[x.image] || app.site.media[x.image].sample);
      change(path, [...(samples ? [] : items), ...ids.map((id) => ({ ...blank(), image: id }))], true);
    }), { class: 'primary' })
    : null;
  return h('fieldset', { class: 'field list' }, h('legend', {}, spec.label), rows, h('div', { class: 'row' }, bulk, add));
}

/**
 * @param {object[]} fields schema
 * @param {object} data current values
 * @param {{path?: string, change: (path: string, value: any, structural?: boolean) => void, app: object}} options
 * @returns {Node[]}
 */
/** A colour picker and a box for its code. */
function colorControl(spec, value, onChange) {
  const take = (code) => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(code.trim());
    if (hex) {
      picker.value = `#${hex[1].toLowerCase()}`;
      onChange(picker.value);
    } else if (!code.trim()) onChange('');
  };
  const picker = h('input', {
    type: 'color', value: value || '#1b1b78', 'aria-label': `${spec.label}: picker`,
    oninput: (e) => {
      box.value = e.target.value;
      onChange(e.target.value);
    },
  });
  const box = input(value, take, { placeholder: 'Same as the page', 'aria-label': `${spec.label}: code`, maxlength: 7 });
  return h('fieldset', { class: 'field color' }, h('legend', {}, spec.label), h('div', { class: 'row' }, picker, box), spec.help ? h('p', { class: 'help' }, spec.help) : null);
}

export function renderFields(fields, data, { path = '', change, app }) {
  return fields.map((spec) => {
    const here = path ? `${path}.${spec.key}` : spec.key;
    const value = data[spec.key];
    const set = (v, structural) => change(here, v, structural);
    let node;
    if (spec.type === 'list') node = listControl(spec, value, { path: here, change, app });
    else if (spec.type === 'toggle') node = check(spec.label, value, (v) => set(v, true));
    else if (spec.type === 'color') node = colorControl(spec, value, (v) => set(v, true));
    else if (spec.type === 'select') node = field(spec.label, select(spec.options, value, (v) => set(v, true)), spec.help);
    else if (spec.type === 'link') node = linkControl(spec, value, set, app);
    else if (['image', 'video', 'audio', 'file'].includes(spec.type)) node = mediaControl(spec, value, (v) => set(v, true), app, spec.type);
    else if (spec.type === 'textarea') node = field(spec.label, textarea(value, set, { placeholder: spec.placeholder, rows: spec.rows ?? 3 }), spec.help);
    else if (spec.type === 'markdown') {
      node = h('div', { class: 'field' }, h('span', { class: 'label' }, spec.label), richEditor({ value, label: spec.label, onChange: set, ask: (message) => app.ask(message) }));
    } else if (spec.type === 'good') node = goodControl(spec, value, (v) => set(v, true), app);
    else if (spec.type === 'code') node = field(spec.label, textarea(value, set, { rows: 10, class: 'code', spellcheck: 'false' }), spec.help);
    else if (spec.accent) {
      const editor = headlineEditor({ value, label: spec.label, onChange: set, placeholder: spec.placeholder });
      node = h('div', { class: 'field' }, h('label', { for: editor.area.id }, spec.label), editor.element, h('p', { class: 'help' }, spec.help));
    } else node = field(spec.label, input(value, set, { placeholder: spec.placeholder }), spec.help);
    node.dataset.field = here;
    if (['text', 'textarea', 'markdown'].includes(spec.type)) {
      for (const el of node.querySelectorAll('input[type="text"], textarea, .rich__area, .headline')) {
        el.setAttribute('lang', app.site.meta.language);
        if (el.getAttribute('spellcheck') !== 'false') el.setAttribute('spellcheck', 'true');
      }
    }
    return node;
  });
}
