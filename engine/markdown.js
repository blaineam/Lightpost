// A deliberately small Markdown subset. There is no raw-HTML passthrough, so
// text boxes cannot break the layout or inject scripts.

import { cleanUrl, esc, isExternal } from './safe.js';

export function inline(text, link = (url) => url) {
  const links = [];
  // Pull links out first so emphasis markers inside URLs are left alone.
  let out = String(text ?? '')
    .replace(/\u0000/g, '')
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
      const url = cleanUrl(href);
      if (!url) return label;
      const rel = isExternal(url) ? ' rel="noopener"' : '';
      links.push(`<a href="${esc(link(url))}"${rel}>${emphasis(esc(label))}</a>`);
      return `\u0000${links.length - 1}\u0000`;
    });
  out = emphasis(esc(out));
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => links[Number(i)]);
}

function emphasis(html) {
  return html
    .replace(/==(?=\S)([^=]+?)(?<=\S)==/g, '<mark>$1</mark>')
    .replace(/\+\+(?=\S)([^+]+?)(?<=\S)\+\+/g, '<u>$1</u>')
    .replace(/~~(?=\S)([^~]+?)(?<=\S)~~/g, '<s>$1</s>')
    .replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(?=\S)([^*]+?)(?<=\S)\*/g, '<em>$1</em>');
}

/**
 * Block level: paragraphs, "- " and "1. " lists, "## "/"### " subheadings and
 * "> " quotes. Subheadings start at h3 because sections own h2.
 */
export const BLOCK_STYLES = ['center', 'right', 'large', 'small', 'accent'];
const STYLE_PREFIX = new RegExp(`^\\s*((?:\\{(?:${BLOCK_STYLES.join('|')})\\})+)\\s*`);

export function markdown(source, link) {
  const blocks = String(source ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split('\n').filter((l) => l.trim());
      if (!lines.length) return '';
      // "{center}{large}" before a block styles it; the choices are fixed.
      const styled = STYLE_PREFIX.exec(lines[0]);
      if (styled) {
        const classes = styled[1].slice(1, -1).split('}{').map((x) => `t-${x}`).join(' ');
        const rest = [lines[0].slice(styled[0].length), ...lines.slice(1)].join('\n');
        return markdown(rest, link).replace(/^<(\w+)/, `<$1 class="${classes}"`);
      }
      const all = (re) => lines.every((l) => re.test(l));
      const strip = (re) => lines.map((l) => inline(l.replace(re, ''), link));
      if (all(/^\s*[-•]\s+/)) {
        return `<ul>${strip(/^\s*[-•]\s+/).map((l) => `<li>${l}</li>`).join('')}</ul>`;
      }
      if (all(/^\s*\d+[.)]\s+/)) {
        return `<ol>${strip(/^\s*\d+[.)]\s+/).map((l) => `<li>${l}</li>`).join('')}</ol>`;
      }
      if (all(/^\s*>\s?/)) {
        return `<blockquote><p>${strip(/^\s*>\s?/).join('<br>')}</p></blockquote>`;
      }
      const heading = /^\s*(#{1,3})\s+(.*)$/.exec(lines[0]);
      if (heading) {
        const level = heading[1].length === 3 ? 4 : 3;
        const rest = lines.slice(1).join('\n');
        return `<h${level}>${inline(heading[2], link)}</h${level}>${rest ? markdown(rest, link) : ''}`;
      }
      return `<p>${lines.map((l) => inline(l, link)).join('<br>')}</p>`;
    })
    .join('');
}
