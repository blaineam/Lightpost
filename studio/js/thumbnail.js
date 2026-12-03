// A true miniature of a page: the real renderer, laid out at desktop size and
// scaled down, with the owner's own words, photos, logo and colours.

import { buildCss } from '../../engine/css.js';
import { pageView } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { samplePath } from '../../engine/samples.js';
import { h } from './dom.js';

export const SCREEN = { width: 1280, height: 860 };
// Enough to fill the first screen and show what comes next.
const SECTIONS = 3;

/** Sample photos are shown straight from the editor's own folder. */
export function sampleAsset(path) {
  const file = samplePath(path);
  return file ? new URL(file, globalThis.document.baseURI).href : '';
}

export function thumbnailHtml(site, { asset = sampleAsset, page: chosen = null } = {}) {
  const base = globalThis.document.baseURI;
  const home = chosen ?? site.pages[0];
  const css = `${buildCss(pageView(site, home), asset, (file) => new URL(`../engine/fonts/${file}`, base).href)}\n*,*::before,*::after{animation:none!important;transition:none!important}\n::-webkit-scrollbar{display:none}\n${chosen ? '' : '\nhtml{overflow:hidden;scrollbar-width:none}'}`;
  const visible = home.sections.filter((s) => !s.hidden);
  const page = { ...home, sections: chosen ? visible : visible.slice(0, SECTIONS) };
  return renderPage(site, page, { asset, page: () => '#', product: () => '#', post: () => '#', inlineCss: css });
}

/** Keep the 1280px-wide page exactly as wide as the card it sits in. */
export function fitThumbnail(window, holder, frame) {
  const apply = () => {
    if (holder.clientWidth) frame.style.transform = `scale(${holder.clientWidth / SCREEN.width})`;
  };
  if (window.ResizeObserver) new window.ResizeObserver(apply).observe(holder);
  apply();
}

export function thumbnail(site, options) {
  const frame = h('iframe', { class: 'thumbframe', tabindex: '-1', 'aria-hidden': 'true', loading: 'lazy', sandbox: 'allow-same-origin', title: '' });
  frame.style.width = `${SCREEN.width}px`;
  frame.style.height = `${SCREEN.height}px`;
  frame.srcdoc = thumbnailHtml(site, options);
  const holder = h('span', { class: 'thumbbox', 'aria-hidden': 'true' }, frame);
  fitThumbnail(globalThis.window, holder, frame);
  return holder;
}
