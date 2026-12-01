// A formatting bar that floats beside whatever is being typed in the preview.
// It lives in the editor's own page, so a website's design can never restyle it.

import { h } from './dom.js';

const GAP = 10;

export function createFormatBar({ frame }) {
  const el = h('div', { class: 'floatbar', hidden: true });
  let anchor = null;

  const place = () => {
    if (!anchor) return;
    const box = frame.getBoundingClientRect();
    // A desktop preview is scaled down to fit; its coordinates scale with it.
    const scale = frame.offsetWidth ? box.width / frame.offsetWidth : 1;
    const at = anchor.getBoundingClientRect();
    const top = box.top + at.top * scale;
    const bottom = box.top + at.bottom * scale;
    el.style.visibility = bottom < box.top || top > box.bottom ? 'hidden' : '';
    const above = top - el.offsetHeight - GAP;
    const below = Math.min(bottom + GAP, box.bottom - el.offsetHeight - GAP);
    el.style.top = `${above >= box.top + GAP ? above : Math.max(box.top + GAP, below)}px`;
    el.style.left = `${Math.max(box.left + GAP, Math.min(box.left + at.left * scale, box.right - el.offsetWidth - GAP))}px`;
  };

  return {
    el,
    place,
    show(target, toolbar) {
      anchor = target;
      el.replaceChildren(toolbar);
      el.hidden = false;
      place();
    },
    sync() {
      el.firstElementChild?.sync?.();
    },
    hide() {
      anchor = null;
      el.hidden = true;
      el.replaceChildren();
    },
  };
}
