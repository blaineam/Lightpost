// The break in a post where the free part ends and the part for subscribers begins.
//
// The owner writes a line `[paywall]` in the post. Everything before it is the teaser, which is public.
// Everything after it is kept on the owner's own server. In what is written down and published, the part
// after the line is gone and the line itself says who it is for: `[paywall:locked:tier:paid]`.

const OPEN = /^[ \t]*\[paywall\][ \t]*$/m;
const SEALED = /\n*[ \t]*\[paywall:locked:(members|tier|group|product)(?::([a-z0-9,-]{0,320}))?\][ \t]*$/;

/** The rule a sealed marker carries, as `{ mode, name }`. */
export const sealedMarker = (rule) => `[paywall:locked:${rule.mode}${rule.name ? `:${rule.name}` : ''}]`;

/**
 * Where a post's words divide.
 * `teaser` is public. `rest` is what a subscriber gets (empty once it has been taken out). `marked` says
 * the owner wrote a break, `sealed` is the rule left behind where the rest was taken out.
 */
export function splitPaywall(body) {
  const text = String(body ?? '');
  const sealed = SEALED.exec(text);
  if (sealed) return { teaser: text.slice(0, sealed.index).trimEnd(), rest: '', marked: true, sealed: { mode: sealed[1], name: sealed[2] ?? '' } };
  const open = OPEN.exec(text);
  if (open) return { teaser: text.slice(0, open.index).trimEnd(), rest: text.slice(open.index + open[0].length).trim(), marked: true, sealed: null };
  return { teaser: text, rest: '', marked: false, sealed: null };
}

/** What anyone may read of a post: all of it, unless a break was written or taken out. */
export const publicBody = (body) => splitPaywall(body).teaser;

/** The words a subscriber gets: after the break, or the whole post when the owner wrote no break. */
export const lockedPart = (body) => {
  const split = splitPaywall(body);
  return split.marked ? split.rest : String(body ?? '').trim();
};

/** The post as it is written down: its teaser, then the marker for the rule. A post with no break has no teaser. */
export const sealBody = (body, rule) => {
  const split = splitPaywall(body);
  return `${split.marked ? split.teaser : ''}${split.marked && split.teaser ? '\n\n' : ''}${sealedMarker(rule)}`;
};
