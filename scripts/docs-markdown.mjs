// A small Markdown reader for the documentation site: headings with anchors,
// paragraphs, lists (nested), tables, code blocks with colour, quotes that can be
// notes or warnings, rules, images and links. No packages. Everything is escaped.

export const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A heading's anchor: lower case words joined by dashes. */
export function slugify(text) {
  const slug = String(text).toLowerCase().replace(/`/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return slug || 'section';
}

/** Words and symbols with no markup, for the search index and the plain-text copy. */
export function plain(text) {
  return stripTags(String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Removes tags until none are left, so nested fragments cannot rebuild one. */
function stripTags(text) {
  let out = text;
  let before;
  do {
    before = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== before);
  return out.replace(/[<>]/g, '');
}

/** Inline text: code, bold, italic, links, images and a few escapes. */
export function inline(text, link = (url) => url) {
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
  let out = String(text).replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m, ticks, code) => keep(`<code>${escapeHtml(code.trim())}</code>`));
  out = escapeHtml(out);
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => keep(`<img src="${escapeHtml(link(src.replace(/&amp;/g, '&'), 'image'))}" alt="${alt}" loading="lazy">`));
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
    const target = link(href.replace(/&amp;/g, '&'), 'link');
    const external = /^https?:\/\//.test(target);
    return keep(`<a href="${escapeHtml(target)}"${external ? ' rel="noopener"' : ''}>${label}</a>`);
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>');
  out = out.replace(/(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, (m, url, offset, whole) => (/(href|src)="$/.test(whole.slice(Math.max(0, offset - 6), offset)) ? m : `<a href="${url}" rel="noopener">${url}</a>`));
  // eslint-disable-next-line no-control-regex
  return out.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
}

const WORDS = {
  json: [
    [/(&quot;(?:(?!&quot;).)*&quot;)(\s*:)/g, '<span class="k">$1</span>$2'],
    [/(:\s*)(&quot;(?:(?!&quot;).)*&quot;)/g, '$1<span class="s">$2</span>'],
    [/(:\s*|,\s*|\[\s*)(-?\d+(?:\.\d+)?|true|false|null)(?=\s*[,}\]\n])/g, '$1<span class="n">$2</span>'],
  ],
  bash: [
    [/(^|\n)(\s*)(#[^\n]*)/g, '$1$2<span class="c">$3</span>'],
    [/(^|\n)(\s*)(node|npm|git|cd|cp|mkdir|open|npx|gh)(?=\s)/g, '$1$2<span class="k">$3</span>'],
    [/(\s)(--?[a-zA-Z][\w-]*)/g, '$1<span class="n">$2</span>'],
  ],
  js: [
    [/(\/\/[^\n]*)/g, '<span class="c">$1</span>'],
    [/\b(const|let|import|from|export|return|await|async|function|if|else)\b/g, '<span class="k">$1</span>'],
  ],
};

/** Colour a code block with a few spans. The text is escaped first, so it cannot add markup. */
export function highlight(code, lang) {
  let html = escapeHtml(code);
  for (const [pattern, replacement] of WORDS[lang === 'javascript' ? 'js' : lang === 'sh' || lang === 'shell' ? 'bash' : lang] ?? []) html = html.replace(pattern, replacement);
  return html;
}

const bulletOf = (line) => /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

/**
 * Markdown to HTML.
 * @param {string} source
 * @param {{link?: Function, headings?: object[]}} options headings receives {level, text, id}
 */
export function render(source, { link, headings = [] } = {}) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const used = new Map();
  const unique = (text) => {
    const base = slugify(text);
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n ? `${base}-${n + 1}` : base;
  };
  const out = [];
  const inl = (t) => inline(t, link);

  function list(start, indent) {
    let i = start;
    const first = bulletOf(lines[i]);
    const ordered = /\d/.test(first[2]);
    const items = [];
    while (i < lines.length) {
      const m = bulletOf(lines[i]);
      if (!m || m[1].length < indent || (m[1].length > indent && !items.length)) break;
      if (m[1].length > indent) {
        const nested = list(i, m[1].length);
        items[items.length - 1].children += nested.html;
        i = nested.end;
        continue;
      }
      if (/\d/.test(m[2]) !== ordered) break;
      const item = { text: [m[3]], children: '' };
      items.push(item);
      i += 1;
      // Lazy continuation lines belong to the item.
      while (i < lines.length && lines[i].trim() && !bulletOf(lines[i]) && /^\s{2,}\S/.test(lines[i])) item.text.push(lines[i++].trim());
      while (i < lines.length && !lines[i].trim() && bulletOf(lines[i + 1] ?? '') && bulletOf(lines[i + 1])[1].length >= indent) i += 1;
    }
    const tag = ordered ? 'ol' : 'ul';
    const html = `<${tag}>${items.map((item) => {
      const task = /^\[( |x)\]\s+(.*)$/i.exec(item.text.join(' '));
      return `<li>${task ? `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ${inl(task[2])}` : inl(item.text.join(' '))}${item.children}</li>`;
    }).join('')}</${tag}>`;
    return { html, end: i };
  }

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const fence = /^(\s*)(`{3,}|~{3,})\s*([\w-]*)\s*(.*)$/.exec(line);
    if (fence) {
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[2])) body.push(lines[i++].slice(Math.min(fence[1].length, lines[i - 1].search(/\S|$/))));
      i += 1;
      const lang = fence[3];
      const code = body.join('\n');
      out.push(`<figure class="code"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><pre><code>${highlight(code, lang)}</code></pre><button type="button" class="copy" data-copy>Copy</button></figure>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2];
      const id = unique(plain(text));
      headings.push({ level, text: plain(text), id });
      out.push(`<h${level} id="${id}">${inl(text)}${level > 1 ? `<a class="anchor" href="#${id}" aria-label="Link to this heading">#</a>` : ''}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      const kind = /^\*\*(Note|Tip|Warning|Important|Careful)[:.]?\*\*:?\s*/i.exec(body[0]);
      const label = kind?.[1].toLowerCase();
      if (kind) body[0] = body[0].slice(kind[0].length);
      const type = { note: 'note', tip: 'tip', warning: 'warn', important: 'warn', careful: 'warn' }[label] ?? 'quote';
      const inner = render(body.join('\n'), { link, headings: [] });
      out.push(`<aside class="callout callout--${type}">${kind ? `<strong class="callout__title">${kind[1]}</strong>` : ''}${inner}</aside>`);
      continue;
    }
    if (bulletOf(line)) {
      const { html, end } = list(i, bulletOf(line)[1].length);
      out.push(html);
      i = end;
      continue;
    }
    if (line.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      const cell = (tag, text, n) => `<${tag}${align[n] ? ` style="text-align:${align[n]}"` : ''}>${inl(text ?? '')}</${tag}>`;
      out.push(`<div class="table"><table><thead><tr>${head.map((c, n) => cell('th', c, n)).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((c, n) => cell('td', r[n], n)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^<(div|details|summary|figure|aside|section)\b/.test(line.trim())) {
      // Our own generated blocks pass through; documents may not carry raw markup.
      out.push(line.trim());
      i += 1;
      continue;
    }
    const body = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*>|\s*(`{3,}|~{3,}))/.test(lines[i]) && !bulletOf(lines[i])) body.push(lines[i++].trim());
    out.push(`<p>${inl(body.join(' '))}</p>`);
  }
  return out.join('\n');
}
