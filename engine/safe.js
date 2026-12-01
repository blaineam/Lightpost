// Output safety: every user string reaches HTML through these helpers.

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/**
 * Normalise something a person typed into a link box. Returns '' for anything
 * that is not clearly safe (javascript:, data:, vbscript: ...).
 * Accepts: https/http, mailto, tel, sms, #anchor, page:<id>, bare domains,
 * bare email addresses.
 */
export function cleanUrl(value) {
  // Control characters are how "java\tscript:" sneaks past naive filters.
  const v = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!v) return '';
  if (v.startsWith('#') || v.startsWith('page:')) return /\s/.test(v) ? '' : v;
  // "download:<id>" points at one of the site's own uploaded files.
  if (v.startsWith('download:')) return /^download:[\w-]{1,64}$/.test(v) ? v : '';
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1]?.toLowerCase();
  if (scheme) {
    if (['mailto', 'tel', 'sms'].includes(scheme)) return v;
    if (scheme !== 'http' && scheme !== 'https') return '';
    try {
      return new URL(v).href;
    } catch {
      return '';
    }
  }
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v)) return `mailto:${v}`;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(v)) return `https://${v}`;
  return '';
}

export function isExternal(url) {
  return /^https?:/i.test(url);
}

export function slugify(value, fallback = 'page') {
  const s = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s || fallback;
}

/** JSON that is safe to drop inside a <script> element. */
export function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
}

/** "Some *highlighted* words" -> "Some highlighted words". */
export function plainText(value) {
  return String(value ?? '').replace(/\*([^*\n]+)\*/g, '$1');
}
