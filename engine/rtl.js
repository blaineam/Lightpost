// Right to left. Written languages like Arabic and Hebrew read from the right,
// so a page needs its spacing, borders, corners, offsets and arrows mirrored.
// Rather than keep two stylesheets by hand, this reads the finished one and
// writes the rules that must change, each tied to [dir=rtl]. Flex and grid
// already follow the page direction, so most of the layout needs nothing.

const SWAP = { left: 'right', right: 'left' };

/** Split on a character, but not inside brackets or quotes. */
function split(text, on) {
  const out = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && (on === ' ' ? /\s/.test(c) : c === on)) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return on === ' ' ? out.filter(Boolean) : out.map((x) => x.trim()).filter(Boolean);
}

/** Read nested rules: [{ selector, body }] and [{ head, children }]. */
function parse(css) {
  const nodes = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    // Statements like @import end in a semicolon and have no block of their own.
    const head = css.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^(?:\s*@[^;{]*;)+/, '').trim();
    let depth = 1;
    let quote = '';
    let j = open + 1;
    for (; j < css.length && depth; j++) {
      const c = css[j];
      if (quote) {
        if (c === '\\') j++;
        else if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    const body = css.slice(open + 1, j - 1);
    nodes.push(head.startsWith('@') ? { head, children: body } : { selector: head, body });
    i = j;
  }
  return nodes;
}

const negate = (value) => {
  const v = value.trim();
  if (/^-?0(\.0+)?[a-z%]*$/i.test(v)) return v;
  if (v.startsWith('-')) return v.slice(1);
  return /^[\d.]/.test(v) ? `-${v}` : `calc(-1 * ${v})`;
};

/** Mirror the horizontal part of a transform. */
function flipTransform(value) {
  return value.replace(/translate(X|3d)?\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (all, kind, args) => {
    const parts = split(args, ',');
    parts[0] = negate(parts[0]);
    return `translate${kind ?? ''}(${parts.join(', ')})`;
  });
}

/** Mirror the sideways offset of each shadow. */
function flipShadow(value) {
  return split(value, ',').map((shadow) => {
    const parts = split(shadow, ' ');
    const at = parts[0] === 'inset' ? 1 : 0;
    if (/^-?[\d.]/.test(parts[at] ?? '')) parts[at] = negate(parts[at]);
    return parts.join(' ');
  }).join(', ');
}

const swapWords = (value) => value.replace(/\b(left|right)\b/g, (w) => SWAP[w]);
const ARROWS = { '\\2192': '\\2190', '\\2190': '\\2192', '\\203a': '\\2039', '\\2039': '\\203a' };

/** Four values around a box, top right bottom left, with right and left traded. */
function flipBox(value) {
  const v = split(value, ' ');
  if (v.length < 4 || value.includes('/')) return null;
  return [v[0], v[3], v[2], v[1]].join(' ');
}

function flipRadius(value) {
  const v = split(value, ' ');
  if (value.includes('/') || v.length < 2) return null;
  if (v.length === 2) return `${v[1]} ${v[0]}`;
  if (v.length === 3) return `${v[1]} ${v[0]} ${v[1]} ${v[2]}`;
  return `${v[1]} ${v[0]} ${v[3]} ${v[2]}`;
}

const SIDES = /^(margin|padding|border|scroll-margin|scroll-padding)-(left|right)(-width|-color|-style)?$/;
const CORNERS = /^border-(top|bottom)-(left|right)-radius$/;
const BOXES = new Set(['margin', 'padding', 'inset', 'border-width', 'border-color', 'border-style', 'scroll-margin', 'scroll-padding']);

/**
 * The mirrored form of one declaration: the declarations to write, or null
 * when nothing about it depends on the direction.
 */
function flip(prop, value, has) {
  // The side we move away from goes back to nothing, unless the opposite side moves in.
  const reset = (name, opposite, to) => (has(opposite) ? [] : [[name, to]]);
  if (prop === 'left' || prop === 'right') return [[SWAP[prop], value], ...reset(prop, SWAP[prop], 'auto')];
  let m = SIDES.exec(prop);
  if (m) {
    const [, kind, side, tail = ''] = m;
    const to = `${kind}-${SWAP[side]}${tail}`;
    const zero = kind === 'border' ? (tail === '-width' ? '0' : tail === '-color' ? 'transparent' : 'none') : '0';
    return [[to, value], ...reset(prop, to, kind === 'border' && !tail ? '0 none' : zero)];
  }
  m = CORNERS.exec(prop);
  if (m) return [[`border-${m[1]}-${SWAP[m[2]]}-radius`, value], ...reset(prop, `border-${m[1]}-${SWAP[m[2]]}-radius`, '0')];
  if (BOXES.has(prop)) {
    const out = flipBox(value);
    return out && out !== value ? [[prop, out]] : null;
  }
  if (prop === 'border-radius') {
    const out = flipRadius(value);
    return out && out !== value ? [[prop, out]] : null;
  }
  if (prop === 'text-align' || prop === 'float' || prop === 'clear') return /\b(left|right)\b/.test(value) ? [[prop, swapWords(value)]] : null;
  if (prop === 'transform') return /translate/.test(value) ? [[prop, flipTransform(value)]] : null;
  if (prop === 'box-shadow') {
    const out = flipShadow(value);
    return out === value ? null : [[prop, out]];
  }
  if (/^(background|background-image|background-position|object-position|transform-origin)$/.test(prop)) {
    // Words like left and right, but never inside a web address.
    const out = value.split(/(url\([^)]*\))/).map((part) => (part.startsWith('url(') ? part : swapWords(part))).join('');
    return out === value ? null : [[prop, out]];
  }
  if (prop === 'content' && /\\(2192|2190|203a|2039)/.test(value)) return [[prop, value.replace(/\\(2192|2190|203a|2039)/g, (all) => ARROWS[all])]];
  return null;
}

function flipBlock(body) {
  const declarations = split(body, ';').map((d) => {
    const at = d.indexOf(':');
    return at < 0 ? null : [d.slice(0, at).trim().toLowerCase(), d.slice(at + 1).trim()];
  }).filter(Boolean);
  const has = (name) => declarations.some(([p]) => p === name);
  const out = [];
  for (const [prop, value] of declarations) {
    // A custom property or an important flag keeps its meaning.
    if (prop.startsWith('--')) continue;
    const important = /\s*!important$/.test(value);
    const result = flip(prop, value.replace(/\s*!important$/, ''), has);
    for (const [p, v] of result ?? []) out.push(`${p}:${v}${important ? '!important' : ''}`);
  }
  return out;
}

/** Tie a selector list to right-to-left pages. */
const scope = (selector) => split(selector, ',').map((s) => {
  if (/^:root\b/.test(s)) return s.replace(/^:root/, ':root[dir=rtl]');
  if (/^html\b/.test(s)) return s.replace(/^html/, 'html[dir=rtl]');
  return `[dir=rtl] ${s}`;
}).join(',');

// Sliders, the before and after picture and the moving word band work in one
// direction whatever the language, so they keep their own layout.
const KEEPS = /\.(compare(__[\w-]+)?|ribbon(__[\w-]+|--[\w-]+)?|slider(__[\w-]+|--[\w-]+)?|slide(__[\w-]+|--[\w-]+)?)(?![\w-])/;

function mirror(css) {
  const out = [];
  for (const node of parse(css)) {
    if (node.head) {
      // Animations are shared by every direction, so they are left as written.
      if (/^@(keyframes|font-face|-webkit-keyframes|property)/.test(node.head)) continue;
      const inner = mirror(node.children);
      if (inner) out.push(`${node.head}{${inner}}`);
    } else if (!/^@/.test(node.selector) && !KEEPS.test(node.selector)) {
      const lines = flipBlock(node.body);
      if (lines.length) out.push(`${scope(node.selector)}{${lines.join(';')}}`);
    }
  }
  return out.join('\n');
}

/** Things that cannot be mirrored by rule: letters that join, slanted text, sliders, arrows. */
export const RTL_EXTRA = `
:lang(ar) *,:lang(fa) *,:lang(ur) *{letter-spacing:0!important}
[dir=rtl] em,[dir=rtl] i,[dir=rtl] .hl,[dir=rtl] .eyebrow{font-style:normal}
[dir=rtl] .compare,[dir=rtl] .ribbon,[dir=rtl] .slider{direction:ltr}
[dir=rtl] .compare figcaption,[dir=rtl] .slide__body,[dir=rtl] .slide__title,[dir=rtl] .ribbon__set{direction:rtl}
[dir=rtl] .backlink>span[aria-hidden],[dir=rtl] .detail__back .arrow{display:inline-block;transform:scaleX(-1)}
[dir=rtl] .icon-flip{transform:scaleX(-1)}
`;

/**
 * The right to left additions for a finished stylesheet.
 * @param {string} css the stylesheet a page already uses
 * @returns {string}
 */
export function rtlCss(css) {
  return `${mirror(css)}${RTL_EXTRA}`;
}
