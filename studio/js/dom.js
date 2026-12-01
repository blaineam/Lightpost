// A tiny element builder. Text always goes in as text nodes, never as HTML.
// Strings are interface text and are translated; the owner's words use `raw`.

import { tr } from './i18n.js';

const SPOKEN = new Set(['placeholder', 'aria-label', 'title', 'alt']);
// Boxes for addresses, codes and keys are not prose; do not spell-check them.
const NOT_PROSE = new Set(['password', 'url', 'email', 'color', 'range', 'checkbox']);
const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'open', 'hidden', 'multiple', 'required']);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  const later = [];
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    // A <select>'s value can only be set once its options exist.
    else if (PROPS.has(key)) later.push([key, value]);
    else if (value !== false) el.setAttribute(key, value === true ? '' : SPOKEN.has(key) ? tr(value) : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'string' ? tr(c) : c)));
  for (const [key, value] of later) el[key] = value;
  return el;
}

/** Trusted, static SVG markup from our own icon set. */
export function svg(markup) {
  const holder = document.createElement('span');
  holder.className = 'svg';
  holder.innerHTML = markup;
  return holder;
}

let counter = 0;
export const uid = (prefix = 'f') => `${prefix}-${++counter}`;

export function button(label, onclick, attrs = {}) {
  return h('button', { type: 'button', onclick, ...attrs }, label);
}

export function field(label, control, help) {
  const id = control.id || (control.id = uid());
  return h(
    'div',
    { class: 'field' },
    h('label', { for: id }, label),
    control,
    help ? h('p', { class: 'help', id: `${id}-help` }, help) : null,
  );
}

export function check(label, checked, onchange, attrs = {}) {
  const input = h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked), ...attrs });
  return h('label', { class: 'check' }, input, h('span', {}, label));
}

export function select(options, value, onchange, attrs = {}) {
  return h(
    'select',
    { value, onchange: (e) => onchange(e.target.value), ...attrs },
    options.map(([v, text]) => h('option', { value: v }, text)),
  );
}

export function input(value, oninput, attrs = {}) {
  const el = h('input', { type: 'text', value, oninput: (e) => oninput(e.target.value), ...attrs });
  if (NOT_PROSE.has(el.type) || ['url', 'email'].includes(attrs.inputmode) || attrs.spellcheck === 'false') el.setAttribute('spellcheck', 'false');
  return el;
}

export function textarea(value, oninput, attrs = {}) {
  return h('textarea', { value, rows: 3, oninput: (e) => oninput(e.target.value), ...attrs });
}
