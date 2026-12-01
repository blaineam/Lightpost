// A what-you-see formatting box. People see styled text; the file stores the
// same small, safe Markdown the renderer understands. No HTML is ever saved.

import { tr } from './i18n.js';
import { BLOCK_STYLES, markdown } from '../../engine/markdown.js';
import { cleanUrl } from '../../engine/safe.js';
import { button, h, uid } from './dom.js';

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

const INLINE_TOOLS = [
  ['B', 'Bold', 'bold', 'STRONG'],
  ['I', 'Italic', 'italic', 'EM'],
  ['U', 'Underline', 'underline', 'U'],
  ['S', 'Strikethrough', 'strikeThrough', 'S'],
  ['Highlight', 'Highlight', '', 'MARK'],
];

/**
 * @param {object} options
 * @param {string} options.value Markdown
 * @param {(markdown: string) => void} options.onChange
 * @param {(message: string) => Promise<string>} options.ask asks for a link
 */
export function richEditor({ value, onChange, ask, label }) {
  const doc = document;
  const area = h('div', { class: 'rich__area', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, id: uid('rich') });
  const source = h('textarea', { class: 'rich__source', rows: 8, 'aria-label': `${label} (plain text)`, hidden: true });
  const links = new Map();

  const show = (text) => {
    area.innerHTML = markdown(text) || '<p><br></p>';
    // The rendered preview resolves links; keep what was actually typed.
    const typed = [...text.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((u) => cleanUrl(u));
    area.querySelectorAll('a').forEach((a, i) => links.set(a, typed[i] ?? a.getAttribute('href')));
  };
  const read = () => toMarkdown(area, links);
  const changed = () => onChange(read());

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
  const toggleWrap = (tag) => {
    const range = selection();
    if (!range) return;
    const existing = ancestor(range.commonAncestorContainer, (n) => n.tagName === tag);
    if (existing) unwrap(existing);
    else if (!range.collapsed) {
      const wrapper = doc.createElement(tag.toLowerCase());
      wrapper.append(range.extractContents());
      range.insertNode(wrapper);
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
    const url = await ask('Where should the link go? A web address, an email or a phone link.');
    if (!url || !cleanUrl(url)) return;
    const a = doc.createElement('a');
    a.setAttribute('href', cleanUrl(url));
    links.set(a, url.trim());
    a.append(range.extractContents());
    range.insertNode(a);
    changed();
  };

  const tool = (text, name, action) => button(text, action, { class: `rich__tool rich__tool--${name.toLowerCase().replace(/\W+/g, '-')}`, 'aria-label': name, title: name, onmousedown: (e) => e.preventDefault() });
  const aligns = ['center', 'right'];
  const sizes = ['large', 'small'];
  const toolbar = h(
    'div',
    { class: 'rich__bar', role: 'toolbar', 'aria-label': `Formatting for ${label}` },
    INLINE_TOOLS.map(([text, name, , tag]) => tool(text, name, () => toggleWrap(tag))),
    tool('Link', 'Link', addLink),
    tool('Heading', 'Heading', () => setBlock('H3')),
    tool('• List', 'Bulleted list', () => setBlock('UL')),
    tool('1. List', 'Numbered list', () => setBlock('OL')),
    tool('“ Quote', 'Quote', () => setBlock('BLOCKQUOTE')),
    tool('Left', 'Align left', () => setStyle('', aligns)),
    tool('Centre', 'Centre', () => setStyle('center', aligns)),
    tool('Right', 'Align right', () => setStyle('right', aligns)),
    tool('Bigger', 'Bigger text', () => setStyle('large', sizes)),
    tool('Smaller', 'Smaller text', () => setStyle('small', sizes)),
    tool('Colour', 'Accent colour', () => setStyle('accent', ['accent'])),
  );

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
  source.addEventListener('input', () => onChange(source.value));
  // Pasted pages bring fonts and colours with them; keep only the words.
  area.addEventListener('paste', (event) => {
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const range = selection();
    if (!range) return;
    range.deleteContents();
    range.insertNode(doc.createTextNode(text));
    range.collapse(false);
    changed();
  });
  area.addEventListener('click', (event) => {
    if (event.target.closest('a')) event.preventDefault();
  });
  area.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey)) return;
    const hit = { b: 'STRONG', i: 'EM', u: 'U' }[event.key.toLowerCase()];
    if (!hit) return;
    event.preventDefault();
    toggleWrap(hit);
  });

  show(value);
  return h('div', { class: 'rich' }, toolbar, area, source, switcher);
}
