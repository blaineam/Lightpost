// The live preview: the real renderer's output inside a same-origin frame,
// with click-to-select and type-on-the-page editing layered on from outside.

import { buildCss } from '../../engine/css.js';
import { mediaPaths, pageView, usedMediaIds } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { initPlay } from '../../engine/play-client.js';
import { initRecipes } from '../../engine/recipe-client.js';
import { initSite } from '../../engine/runtime.js';
import { cheerConfig, cheerMatches, initCheer } from '../../engine/cheer.js';
import { siteText } from '../../engine/site-text.js';
import { accentText, createFormatter, formatToolbar, toMarkdown, typedLinks } from './richtext.js';

const EDIT_CSS = `
*,*::before,*::after{animation:none!important;transition:none!important}
html{scroll-behavior:auto!important}
[data-section]{cursor:pointer}
[data-section]:hover{box-shadow:inset 0 0 0 2px var(--control)}
[data-section].is-selected{box-shadow:inset 0 0 0 3px var(--focus)}
[data-section].is-hidden{opacity:.35}
[data-edit]{min-width:1ch}
[data-edit],[data-rich]{cursor:text;border-radius:4px}
[data-edit]:hover,[data-rich]:hover{outline:1.5px dashed color-mix(in srgb,var(--focus) 55%,transparent);outline-offset:5px}
[data-edit]:focus,[data-rich]:focus{outline:2px solid var(--focus);outline-offset:5px}
[data-edit]:empty{display:block;min-height:1em}
[data-edit]:empty::before{content:attr(data-placeholder);opacity:.55}
[data-rich]:empty::before{content:attr(data-placeholder);opacity:.55}
/* Optional lines stay out of sight until their section is chosen, so the page
   looks the way visitors will see it. */
[data-section]:not(.is-selected) :is([data-edit],[data-rich]):empty{display:none!important}
[data-section]:not(.is-selected) .empty--note{display:none}
`;

const SINGLE_LINE = new Set(['H1', 'H2', 'H3', 'H4', 'SPAN', 'STRONG', 'FIGCAPTION']);

const EDITABLE = '[data-edit], [data-rich]';

export function createPreview({ frame, project, frameReady, onSelect, onEdit, onNavigate, onBlur = () => {}, ask, bar = null }) {
  let wired = null;
  let mode = { visitor: false };
  let sequence = 0;

  function wire(doc) {
    const closest = (event, selector) => event.target.closest?.(selector);
    // The formatter for whatever is being typed in, if it can be formatted.
    let active = null;
    const release = () => {
      active = null;
      bar?.hide();
    };
    const begin = (target) => {
      if (active?.target === target) return;
      release();
      const rich = target.hasAttribute('data-rich');
      if (!rich && !target.hasAttribute('data-raw')) return;
      const path = target.dataset.rich ?? target.dataset.edit;
      const links = rich ? typedLinks(target, target.dataset.md ?? '') : new Map();
      if (rich && !target.firstChild) {
        const p = doc.createElement('p');
        p.append(doc.createElement('br'));
        target.append(p);
      }
      const read = () => (rich ? toMarkdown(target, links) : accentText(target));
      const formatter = createFormatter(target, { links, ask, changed: () => onEdit(path, read()) });
      active = { target, formatter, read, path, rich };
      bar?.show(target, formatToolbar(formatter, rich ? 'this text' : 'this headline', { headline: !rich }));
      bar?.sync();
    };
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
        const typing = Boolean(target?.matches(EDITABLE));
        onSelect(section.dataset.section, target?.dataset.edit ?? target?.dataset.rich ?? target?.dataset.focus ?? '', typing);
        bar?.place();
        bar?.sync();
      },
      input(event) {
        const target = !mode.visitor && closest(event, EDITABLE);
        if (!target) return;
        if (active?.target === target) {
          const value = active.read();
          // Clearing a field can leave a stray <br>; remove it so the hint shows.
          if (!value && !active.rich) target.textContent = '';
          onEdit(active.path, value);
          bar?.place();
          return;
        }
        if (!target.hasAttribute('data-edit')) return;
        const text = (target.innerText ?? target.textContent).replace(/\u00a0/g, ' ').replace(/\n+$/, '');
        if (!text) target.textContent = '';
        onEdit(target.dataset.edit, text);
      },
      keydown(event) {
        const target = !mode.visitor && closest(event, EDITABLE);
        if (!target) return;
        if (event.key === 'Escape' || (event.key === 'Enter' && !target.hasAttribute('data-rich') && SINGLE_LINE.has(target.tagName))) {
          event.preventDefault();
          target.blur();
          return;
        }
        if (active?.target !== target) return;
        if (active.rich) active.formatter.shortcut(event);
        else if ((event.metaKey || event.ctrlKey) && ['b', 'i', 'u'].includes(event.key.toLowerCase())) {
          event.preventDefault();
          active.formatter.run('accentWords');
        }
      },
      keyup() {
        bar?.sync();
      },
      mouseup() {
        bar?.sync();
      },
      paste(event) {
        if (!mode.visitor && active?.target === closest(event, EDITABLE)) active?.formatter.paste(event, { oneLine: !active.rich });
      },
      focusin(event) {
        const target = !mode.visitor && closest(event, EDITABLE);
        if (!target) return;
        const section = target.closest('[data-section]');
        if (section) onSelect(section.dataset.section, target.dataset.edit ?? target.dataset.rich, true);
        begin(target);
      },
      focusout(event) {
        const target = !mode.visitor && closest(event, EDITABLE);
        // A question about a link takes focus for a moment; stay where we are.
        if (!target || active?.formatter.busy) return;
        const formatted = active?.target === target;
        release();
        // Moving straight to other words must not redraw the page under them.
        if (formatted && !event.relatedTarget?.closest?.(EDITABLE)) onBlur();
      },
      scroll() {
        bar?.place();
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
    async render(site, pageId, { visitor = false, selected = '', cheer = '' } = {}) {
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
      // A previewed occasion is shown as if switched on; “Try it” follows the real settings.
      const settings = cheer ? { ...site.cheer, mode: 'on', now: cheer } : site.cheer;
      const festive = cheer || visitor ? cheerConfig(settings, siteText(site.meta.language)) : null;
      let css = buildCss({ ...pageView(site, page), cheer: festive ? settings : undefined }, asset, (file) => `../engine/fonts/${file}`);
      // Custom CSS previews here; custom JavaScript never runs in the editor.
      css += `\n${site.custom.css.replace(/<\//g, '<\\/')}`;
      if (!visitor) css += EDIT_CSS;
      const scroll = reload ? 0 : doc.defaultView.scrollY;
      bar?.hide();
      paint(doc, renderPage(site, page, { asset, page: (p) => `#page:${p.id}`, product: () => '#', inlineCss: css, editing: !visitor }));
      if (wired !== doc) wire(doc);
      if (visitor) {
        initSite(doc.defaultView);
        initPlay(doc.defaultView);
        initRecipes(doc.defaultView);
      } else {
        for (const el of doc.querySelectorAll(EDITABLE)) {
          // Formatted text needs elements; plain lines take words only.
          const formatted = el.hasAttribute('data-rich') || el.hasAttribute('data-raw');
          el.setAttribute('contenteditable', formatted ? 'true' : 'plaintext-only');
          // Browsers without plaintext-only fall back to ordinary editing.
          if (el.contentEditable === 'inherit') el.setAttribute('contenteditable', 'true');
          el.setAttribute('spellcheck', 'true');
        }
        this.select(selected);
      }
      if (festive) initCheer(doc.defaultView, { ...festive, remember: false }, cheerMatches);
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
