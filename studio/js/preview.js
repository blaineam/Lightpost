// The live preview: the real renderer's output inside a same-origin frame,
// with click-to-select and type-on-the-page editing layered on from outside.

import { buildCss } from '../../engine/css.js';
import { mediaPaths, usedMediaIds } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initSite } from '../../engine/runtime.js';

const EDIT_CSS = `
*,*::before,*::after{animation:none!important;transition:none!important}
html{scroll-behavior:auto!important}
[data-section]{cursor:pointer}
[data-section]:hover{box-shadow:inset 0 0 0 2px var(--control)}
[data-section].is-selected{box-shadow:inset 0 0 0 3px var(--focus)}
[data-section].is-hidden{opacity:.35}
[data-edit]{cursor:text;min-width:1ch}
[data-edit]:hover,[data-rich]:hover{outline:1px dashed currentColor;outline-offset:3px}
[data-edit]:focus{outline:2px solid var(--focus);outline-offset:3px}
[data-edit]:empty{display:block;min-height:1em}
[data-edit]:empty::before{content:attr(data-placeholder);opacity:.55}
[data-rich]:empty::before{content:attr(data-placeholder);opacity:.55}
`;

const SINGLE_LINE = new Set(['H1', 'H2', 'H3', 'H4', 'SPAN', 'STRONG', 'FIGCAPTION']);

export function createPreview({ frame, project, frameReady, onSelect, onEdit, onNavigate, onBlur = () => {} }) {
  let wired = null;
  let mode = { visitor: false };
  let sequence = 0;

  function wire(doc) {
    const closest = (event, selector) => event.target.closest?.(selector);
    const handlers = {
      click(event) {
        const link = closest(event, 'a, button, summary');
        const href = link?.getAttribute('href') ?? '';
        if (href.startsWith('#page:')) {
          event.preventDefault();
          const [id, hash] = href.slice(6).split('#');
          if (mode.visitor || !closest(event, '[data-section]')) onNavigate(id, hash);
        } else if (link?.tagName === 'A' && !(mode.visitor && (href.startsWith('#') || link.dataset.lightbox || link.classList.contains('embed__play')))) {
          // The editor never leaves the page because someone tapped a link.
          event.preventDefault();
        }
        if (mode.visitor) return;
        if (link?.tagName === 'SUMMARY') event.preventDefault();
        const section = closest(event, '[data-section]');
        if (!section) return;
        const target = closest(event, '[data-edit], [data-rich], [data-focus]');
        onSelect(section.dataset.section, target?.dataset.edit ?? target?.dataset.rich ?? target?.dataset.focus ?? '', Boolean(target?.dataset.edit));
      },
      input(event) {
        const target = !mode.visitor && closest(event, '[data-edit]');
        if (!target) return;
        const text = (target.innerText ?? target.textContent).replace(/\u00a0/g, ' ').replace(/\n+$/, '');
        // Clearing a field can leave a stray <br>; remove it so the hint shows.
        if (!text) target.textContent = '';
        if ('raw' in target.dataset) target.dataset.raw = text;
        onEdit(target.dataset.edit, text);
      },
      keydown(event) {
        const target = !mode.visitor && closest(event, '[data-edit]');
        if (target && event.key === 'Enter' && SINGLE_LINE.has(target.tagName)) {
          event.preventDefault();
          target.blur();
        }
      },
      focusin(event) {
        // While a headline is being typed in, show its *stars*.
        const target = !mode.visitor && closest(event, '[data-raw]');
        if (!target) return;
        const section = target.closest('[data-section]');
        if (section) onSelect(section.dataset.section, target.dataset.edit, true);
        // Nothing to swap: leave the caret where the person put it.
        if (target.textContent === target.dataset.raw && !target.children.length) return;
        target.textContent = target.dataset.raw;
        // Swapping the text drops the caret in Safari, so typing would go nowhere.
        const selection = doc.getSelection?.();
        selection?.selectAllChildren(target);
        selection?.collapseToEnd();
      },
      focusout(event) {
        if (!mode.visitor && closest(event, '[data-raw]')) onBlur();
      },
      submit(event) {
        event.preventDefault();
      },
    };
    for (const [type, handler] of Object.entries(handlers)) doc.addEventListener(type, handler, true);
    wired = doc;
  }

  function paint(doc, html) {
    const parsed = new doc.defaultView.DOMParser().parseFromString(html, 'text/html');
    doc.replaceChild(doc.importNode(parsed.documentElement, true), doc.documentElement);
  }

  return {
    async render(site, pageId, { visitor = false, selected = '' } = {}) {
      const turn = ++sequence;
      await project.prepare(mediaPaths(site, usedMediaIds(site)));
      // Leaving visitor mode needs a clean document, without its listeners.
      const reload = visitor !== mode.visitor;
      mode = { visitor };
      await frameReady(frame, reload);
      // A newer render started while we waited; let it win.
      if (turn !== sequence) return;
      const doc = frame.contentDocument;
      const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
      const asset = (path) => project.url(path);
      let css = buildCss(site, asset, (file) => `../engine/fonts/${file}`);
      // Custom CSS previews here; custom JavaScript never runs in the editor.
      css += `\n${site.custom.css.replace(/<\//g, '<\\/')}`;
      if (!visitor) css += EDIT_CSS;
      const scroll = reload ? 0 : doc.defaultView.scrollY;
      paint(doc, renderPage(site, page, { asset, page: (p) => `#page:${p.id}`, product: () => '#', inlineCss: css, editing: !visitor }));
      if (wired !== doc) wire(doc);
      if (visitor) {
        initSite(doc.defaultView);
      } else {
        for (const el of doc.querySelectorAll('[data-edit]')) {
          el.setAttribute('contenteditable', 'plaintext-only');
          // Browsers without plaintext-only fall back to ordinary editing.
          if (el.contentEditable === 'inherit') el.setAttribute('contenteditable', 'true');
          el.setAttribute('spellcheck', 'true');
        }
        this.select(selected);
      }
      if (scroll) doc.defaultView.scrollTo(0, scroll);
    },
    select(sectionId, { scroll = false } = {}) {
      const doc = frame.contentDocument;
      if (!doc) return;
      for (const el of doc.querySelectorAll('[data-section]')) {
        const on = el.dataset.section === sectionId;
        el.classList.toggle('is-selected', on);
        if (on && scroll) el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      }
    },
    scrollTo(anchor) {
      frame.contentDocument?.getElementById(anchor)?.scrollIntoView?.();
    },
  };
}

/** Resolve once the frame holds a standards-mode blank page. */
export function frameLoader() {
  const loads = new WeakMap();
  const load = (frame) =>
    new Promise((resolve) => {
      frame.addEventListener('load', () => resolve(), { once: true });
      frame.setAttribute('src', 'preview.html');
    });
  return (frame, reload) => {
    if (reload || !loads.has(frame)) loads.set(frame, load(frame));
    return loads.get(frame);
  };
}
