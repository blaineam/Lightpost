// A what-you-see formatting box. People see styled text; the file stores the
// same small, safe Markdown the renderer understands. No HTML is ever saved.

import { tr } from './i18n.js';
import { icon } from '../../engine/icons.js';
import { BLOCK_STYLES, markdown } from '../../engine/markdown.js';
import { accented } from '../../engine/render.js';
import { cleanUrl } from '../../engine/safe.js';
import { button, h, svg, uid } from './dom.js';

const WRAPS = { STRONG: '**', B: '**', EM: '*', I: '*', U: '++', S: '~~', STRIKE: '~~', DEL: '~~', MARK: '==' };

function inlineText(node, links) {
  if (node.nodeType === 3) return node.nodeValue.replace(/ /g, ' ').replace(/[\r\n]+/g, ' ');
  if (node.nodeType !== 1) return '';
  if (node.tagName === 'BR') return '\n';
  const inner = [...node.childNodes].map((child) => inlineText(child, links)).join('');
  if (node.tagName === 'A') {
    const href = links.get(node) ?? node.getAttribute('data-href') ?? node.getAttribute('href') ?? '';
    return inner && cleanUrl(href) ? `[${inner}](${href.replace(/\s/g, '%20').replace(/\)/g, '%29')})` : inner;
  }
  const mark = WRAPS[node.tagName];
  if (!mark || !inner.trim()) return inner;
  // Markers must touch the words, so move edge spaces outside them.
  const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  return `${lead}${mark}${core}${mark}${tail}`;
}

const stylePrefix = (el) => BLOCK_STYLES.filter((s) => el.classList?.contains(`t-${s}`)).map((s) => `{${s}}`).join('');

/** The editing box's contents as Markdown. */
export function toMarkdown(root, links = new Map()) {
  const blocks = [];
  let loose = '';
  const flush = () => {
    if (loose.trim()) blocks.push(loose.trim());
    loose = '';
  };
  const isBlock = (n) => n.nodeType === 1 && /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE)$/.test(n.tagName);
  const visit = (node) => {
    if (!isBlock(node)) {
      loose += inlineText(node, links);
      return;
    }
    flush();
    const prefix = stylePrefix(node);
    const lines = (el) => inlineText(el, links).split('\n').map((l) => l.trim()).filter(Boolean);
    if (node.tagName === 'UL' || node.tagName === 'OL') {
      const items = [...node.children].map((li, i) => `${node.tagName === 'OL' ? `${i + 1}.` : '-'} ${lines(li).join(' ')}`);
      if (items.length) blocks.push(`${prefix}${items.join('\n')}`);
    } else if (node.tagName === 'BLOCKQUOTE') {
      // Only real paragraphs are separate lines. Split text nodes left behind by
      // earlier formatting must stay on one line.
      const quoted = [...node.childNodes].some(isBlock) ? [...node.childNodes].flatMap((c) => (isBlock(c) ? lines(c) : [])) : lines(node);
      if (quoted.length) blocks.push(`${prefix}${quoted.map((l) => `> ${l}`).join('\n')}`);
    } else if (/^H[1-6]$/.test(node.tagName)) {
      const text = lines(node).join(' ');
      if (text) blocks.push(`${prefix}${node.tagName <= 'H3' ? '##' : '###'} ${text}`);
    } else if ([...node.childNodes].some(isBlock)) {
      [...node.childNodes].forEach(visit);
      flush();
    } else {
      const text = lines(node).join('\n');
      if (text) blocks.push(`${prefix}${text}`);
    }
  };
  [...root.childNodes].forEach(visit);
  flush();
  return blocks.join('\n\n');
}

/** A headline's contents as text, with *stars* around highlighted words. */
export function accentText(root) {
  const walk = (node) => {
    if (node.nodeType === 3) return node.nodeValue.replace(/ /g, ' ').replace(/\*/g, '');
    if (node.nodeType !== 1) return '';
    if (node.tagName === 'BR') return '\n';
    const inner = [...node.childNodes].map(walk).join('');
    if (!(node.tagName === 'EM' || node.classList.contains('hl')) || !inner.trim()) return inner;
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    return `${lead}*${core}*${tail}`;
  };
  return [...root.childNodes].map(walk).join('').replace(/\n+$/, '');
}

/** The link addresses typed into some Markdown, matched to the rendered links. */
export function typedLinks(root, text, links = new Map()) {
  // The rendered page resolves links; keep what was actually typed.
  const typed = [...String(text).matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((u) => cleanUrl(u));
  root.querySelectorAll('a').forEach((a, i) => links.set(a, typed[i] ?? a.getAttribute('href')));
  return links;
}

const aligns = ['center', 'right'];
const sizes = ['large', 'small'];

const line = (paths) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  highlight: line('<path d="m9 11-4 4v3h3l4-4M9 11l7-7 4 4-7 7M9 11l4 4M4 21h16"/>'),
  bullets: line('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="3"/>'),
  numbers: line('<path d="M10 6h10M10 12h10M10 18h10M4 5h1v3M4 11h2l-2 3h2M4 17h2v3H4"/>'),
  quote: line('<path d="M9 7H5v6h4c0 2-1 3-3 4M19 7h-4v6h4c0 2-1 3-3 4"/>'),
  left: line('<path d="M4 6h16M4 12h10M4 18h13"/>'),
  center: line('<path d="M4 6h16M7 12h10M5.5 18h13"/>'),
  right: line('<path d="M4 6h16M10 12h10M7 18h13"/>'),
  accent: line('<circle cx="12" cy="12" r="6.5" fill="currentColor"/>'),
};

// [id, spoken name, what the button shows, which group it sits in]
const TOOLS = [
  ['bold', 'Bold', 'B', 0],
  ['italic', 'Italic', 'I', 0],
  ['underline', 'Underline', 'U', 0],
  ['strike', 'Strikethrough', 'S', 0],
  ['highlight', 'Highlight', ICONS.highlight, 0],
  ['link', 'Link', 'link', 0],
  ['heading', 'Heading', 'H', 1],
  ['bullets', 'Bulleted list', ICONS.bullets, 1],
  ['numbers', 'Numbered list', ICONS.numbers, 1],
  ['quote', 'Quote', ICONS.quote, 1],
  ['left', 'Align left', ICONS.left, 2],
  ['center', 'Centre', ICONS.center, 2],
  ['right', 'Align right', ICONS.right, 2],
  ['bigger', 'Bigger text', 'A+', 3],
  ['smaller', 'Smaller text', 'A−', 3],
  ['accent', 'Accent colour', ICONS.accent, 3],
];
const WRAP_TAGS = { bold: 'STRONG', italic: 'EM', underline: 'U', strike: 'S', highlight: 'MARK' };
const BLOCK_TAGS = { heading: 'H3', bullets: 'UL', numbers: 'OL', quote: 'BLOCKQUOTE' };
const STYLES = { left: ['', aligns], center: ['center', aligns], right: ['right', aligns], bigger: ['large', sizes], smaller: ['small', sizes], accent: ['accent', ['accent']] };

/**
 * Formatting for one editable box, in this document or the preview's.
 * @param {Element} area
 * @param {object} options
 * @param {() => void} options.changed
 * @param {(message: string) => Promise<string>} options.ask asks for a link
 */
export function createFormatter(area, { changed, ask, links = new Map() }) {
  const doc = area.ownerDocument;
  // True while a question is open, when focus is expected to wander.
  let busy = false;
  const selection = () => {
    const sel = doc.defaultView.getSelection?.();
    if (!sel?.rangeCount) return null;
    const range = sel.getRangeAt(0);
    return area.contains(range.commonAncestorContainer) ? range : null;
  };
  const ancestor = (node, test) => {
    for (let n = node; n && n !== area; n = n.parentNode) if (n.nodeType === 1 && test(n)) return n;
    return null;
  };
  const unwrap = (el) => {
    el.replaceWith(...el.childNodes);
  };
  /** Add or remove a wrapping element around the selection. */
  const toggleWrap = (tag, className = '') => {
    const range = selection();
    if (!range) return;
    const existing = ancestor(range.commonAncestorContainer, (n) => n.tagName === tag);
    if (existing) unwrap(existing);
    else if (!range.collapsed) {
      const wrapper = doc.createElement(tag.toLowerCase());
      if (className) wrapper.className = className;
      wrapper.append(range.extractContents());
      range.insertNode(wrapper);
      // Stay selected, so the button lights up and a second press undoes it.
      doc.defaultView.getSelection?.()?.selectAllChildren?.(wrapper);
    }
    changed();
  };
  const currentBlock = () => {
    const range = selection();
    if (!range) return null;
    const found = ancestor(range.startContainer, (n) => n.parentNode === area);
    if (found) return found;
    if (!area.firstChild) return null;
    if (area.firstChild.nodeType === 1) return area.firstChild;
    const p = doc.createElement('p');
    p.append(...area.childNodes);
    area.append(p);
    return p;
  };
  /** Keep typing where you were after a block changes shape. */
  const caretAt = (el) => {
    const sel = doc.defaultView.getSelection?.();
    sel?.selectAllChildren?.(el);
    sel?.collapseToEnd?.();
  };
  const setBlock = (tag) => {
    const block = currentBlock();
    if (!block) return;
    const target = block.tagName === tag ? 'P' : tag;
    const next = doc.createElement(target.toLowerCase());
    next.className = block.className;
    const parts = /^(UL|OL)$/.test(block.tagName) ? [...block.children] : [block];
    if (target === 'UL' || target === 'OL') {
      for (const part of parts) {
        const li = doc.createElement('li');
        li.append(...part.childNodes);
        next.append(li);
      }
    } else if (parts.length > 1 || /^(UL|OL)$/.test(block.tagName)) {
      parts.forEach((part, i) => {
        if (i) next.append(doc.createElement('br'));
        next.append(...part.childNodes);
      });
    } else next.append(...block.childNodes);
    block.replaceWith(next);
    caretAt(next.lastElementChild?.tagName === 'LI' ? next.lastElementChild : next);
    changed();
  };
  const setStyle = (name, group) => {
    const block = currentBlock();
    if (!block) return;
    const had = block.classList.contains(`t-${name}`);
    for (const other of group) block.classList.remove(`t-${other}`);
    if (name && !had) block.classList.add(`t-${name}`);
    changed();
  };
  const addLink = async () => {
    const range = selection()?.cloneRange();
    if (!range) return;
    const existing = ancestor(range.commonAncestorContainer, (n) => n.tagName === 'A');
    if (existing) {
      unwrap(existing);
      changed();
      return;
    }
    if (range.collapsed) return;
    busy = true;
    let url;
    try {
      url = await ask('Where should the link go? A web address, an email or a phone link.');
    } finally {
      busy = false;
    }
    if (!url || !cleanUrl(url)) return;
    const a = doc.createElement('a');
    a.setAttribute('href', cleanUrl(url));
    links.set(a, url.trim());
    a.append(range.extractContents());
    range.insertNode(a);
    changed();
  };

  return {
    get busy() {
      return busy;
    },
    links,
    run(id) {
      if (WRAP_TAGS[id]) return toggleWrap(WRAP_TAGS[id]);
      if (BLOCK_TAGS[id]) return setBlock(BLOCK_TAGS[id]);
      if (STYLES[id]) return setStyle(...STYLES[id]);
      if (id === 'accentWords') return toggleWrap('EM', 'hl');
      return addLink();
    },
    /** Which tools describe where the caret is now. */
    active() {
      const on = new Set();
      const range = selection();
      if (!range) return on;
      for (let n = range.startContainer; n && n !== area; n = n.parentNode) {
        if (n.nodeType !== 1) continue;
        for (const [id, tag] of [...Object.entries(WRAP_TAGS), ...Object.entries(BLOCK_TAGS), ['link', 'A']]) if (n.tagName === tag) on.add(id);
        if (n.parentNode !== area) continue;
        for (const [id, [name]] of Object.entries(STYLES)) if (name && n.classList.contains(`t-${name}`)) on.add(id);
      }
      return on;
    },
    /** Pasted pages bring fonts and colours with them; keep only the words. */
    paste(event, { oneLine = false } = {}) {
      event.preventDefault();
      let text = event.clipboardData?.getData('text/plain') ?? '';
      if (oneLine) text = text.replace(/\s*[\r\n]+\s*/g, ' ');
      const range = selection();
      if (!range) return;
      range.deleteContents();
      range.insertNode(doc.createTextNode(text));
      range.collapse(false);
      changed();
    },
    shortcut(event) {
      if (!(event.metaKey || event.ctrlKey)) return false;
      const id = { b: 'bold', i: 'italic', u: 'underline', k: 'link' }[event.key.toLowerCase()];
      if (!id) return false;
      event.preventDefault();
      this.run(id);
      return true;
    },
  };
}

/** The buttons for a formatter. `.sync()` lights up the ones in use. */
export function formatToolbar(formatter, label, { headline = false } = {}) {
  const list = headline ? [['accentWords', 'Highlight', ICONS.highlight, 0]] : TOOLS;
  const buttons = new Map();
  const groups = [];
  for (const [id, name, face, group] of list) {
    const drawn = face === 'link' ? svg(icon('link')) : face.startsWith('<svg') ? svg(face) : h('span', { 'aria-hidden': 'true' }, face);
    const el = button(headline ? [drawn, h('span', {}, 'Highlight words')] : drawn, async () => {
      await formatter.run(id);
      bar.sync();
    }, { class: `rich__tool rich__tool--${name.toLowerCase().replace(/\W+/g, '-')}`, 'aria-label': name, title: name, 'aria-pressed': 'false', onmousedown: (e) => e.preventDefault() });
    buttons.set(id, el);
    (groups[group] ??= []).push(el);
  }
  const bar = h(
    'div',
    { class: 'rich__bar', role: 'toolbar', 'aria-label': `Formatting for ${label}` },
    groups.filter(Boolean).map((items) => h('span', { class: 'rich__group' }, items)),
  );
  bar.sync = () => {
    const on = formatter.active();
    for (const [id, el] of buttons) el.setAttribute('aria-pressed', String(on.has(id === 'accentWords' ? 'italic' : id)));
  };
  return bar;
}

/**
 * A headline box in the side panel: highlighted words look highlighted.
 * It answers to `.value` like any other text box.
 */
export function headlineEditor({ value, onChange, label, placeholder = '' }) {
  const area = h('div', { class: 'headline', contenteditable: 'true', role: 'textbox', 'aria-label': label, 'data-placeholder': placeholder, id: uid('headline') });
  const links = new Map();
  Object.defineProperty(area, 'value', {
    get: () => accentText(area),
    set: (text) => {
      area.innerHTML = accented(text);
    },
  });
  area.value = value;
  const changed = () => {
    if (!area.value) area.textContent = '';
    onChange(area.value);
  };
  // A headline has no links, so it never needs to ask for one.
  const formatter = createFormatter(area, { changed, links });
  const toolbar = formatToolbar(formatter, label, { headline: true });
  area.addEventListener('input', changed);
  area.addEventListener('keyup', () => toolbar.sync());
  area.addEventListener('mouseup', () => toolbar.sync());
  area.addEventListener('paste', (event) => formatter.paste(event, { oneLine: true }));
  area.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
    else if ((event.metaKey || event.ctrlKey) && ['b', 'i', 'u'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      formatter.run('accentWords');
    }
  });
  return { area, element: h('div', { class: 'headline-box' }, area, toolbar) };
}

/**
 * The formatting box in the side panel.
 * @param {object} options
 * @param {string} options.value Markdown
 * @param {(markdown: string) => void} options.onChange
 * @param {(message: string) => Promise<string>} options.ask asks for a link
 */
export function richEditor({ value, onChange, ask, label }) {
  const area = h('div', { class: 'rich__area', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, id: uid('rich') });
  const source = h('textarea', { class: 'rich__source', rows: 8, 'aria-label': `${label} (plain text)`, hidden: true });
  const links = new Map();

  const show = (text) => {
    // Parsed in an inert document, so nothing runs before it is adopted.
    const parsed = area.ownerDocument.implementation.createHTMLDocument('');
    parsed.body.innerHTML = markdown(text) || '<p><br></p>';
    area.replaceChildren(...parsed.body.childNodes);
    typedLinks(area, text, links);
  };
  const read = () => toMarkdown(area, links);
  const changed = () => onChange(read());
  const formatter = createFormatter(area, { changed, ask, links });
  const toolbar = formatToolbar(formatter, label);

  const switcher = button('Edit as plain text', () => {
    const plain = source.hidden;
    if (plain) source.value = read();
    else show(source.value);
    source.hidden = !plain;
    area.hidden = plain;
    toolbar.hidden = plain;
    switcher.textContent = tr(plain ? 'Back to formatted' : 'Edit as plain text');
  }, { class: 'quiet rich__switch' });

  area.addEventListener('input', changed);
  area.addEventListener('keyup', () => toolbar.sync());
  area.addEventListener('mouseup', () => toolbar.sync());
  source.addEventListener('input', () => onChange(source.value));
  area.addEventListener('paste', (event) => formatter.paste(event));
  area.addEventListener('click', (event) => {
    if (event.target.closest('a')) event.preventDefault();
  });
  area.addEventListener('keydown', (event) => formatter.shortcut(event));

  show(value);
  return h('div', { class: 'rich' }, toolbar, area, source, switcher);
}
