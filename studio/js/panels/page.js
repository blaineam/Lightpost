// Pages, the sections on the current page, and the selected section's form.

import { raw } from '../i18n.js';
import { createPage, createSection, newId, uniqueSlug } from '../../../engine/model.js';
import { PAGE_MENU_FIELDS, SECTIONS, STYLE_FIELDS } from '../../../engine/schema.js';
import { EYEBROWS, FONT_PAIRS, HEADLINE_SIZES, findTheme } from '../../../engine/theme.js';
import { openGallery, styleName } from './gallery.js';
import { icon } from '../../../engine/icons.js';
import { plainText, slugify } from '../../../engine/safe.js';
import { button, check, field, h, input, select, svg, textarea } from '../dom.js';
import { renderFields } from '../forms.js';
import { setPath } from '../store.js';
import { box, catalogTools, coachBox, tableTools, lockedPage, privacyControls } from './extras.js';
import { guideBox } from './guide.js';
import { RECORDING_TYPES } from '../../../engine/play-schema.js';
import { resultsPanel } from './results.js';
import { recipeTools } from './recipes.js';

const TONE_CHOICES = [['plain', 'Page colour'], ['soft', 'Soft tint'], ['brand', 'Brand colour'], ['contrast', 'Bold contrast'], ['deep', 'Deep night sky']];

const findPage = (site, id) => site.pages.find((p) => p.id === id);

export function addSection(app, type) {
  const section = createSection(type);
  app.update((d) => {
    const page = findPage(d, app.pageId);
    // Only one section may own an anchor name per page.
    if (section.anchor && page.sections.some((s) => s.anchor === section.anchor)) section.anchor = '';
    page.sections.push(section);
  });
  app.select(section.id, { scroll: true });
  return section.id;
}

export function sectionPicker(app) {
  app.openDialog('Add a section', (close) =>
    h(
      'ul',
      { class: 'picker' },
      Object.entries(SECTIONS).map(([type, def]) =>
        h('li', {}, button([svg(icon(def.icon)), h('strong', {}, def.label), h('span', {}, def.description)], () => {
          close();
          addSection(app, type);
        })),
      ),
    ),
  );
}

function pageBar(app) {
  const page = app.page;
  const index = app.site.pages.indexOf(page);
  const choose = field('Page', select(app.site.pages.map((p) => [p.id, raw(p.title)]), page.id, (id) => app.showPage(id)));
  const add = button('+ New page', () => {
    const fresh = createPage('New page', [createSection('text', { heading: 'New page' })]);
    app.update((d) => {
      fresh.slug = uniqueSlug(fresh.title, d.pages.map((p) => p.slug));
      d.pages.push(fresh);
    });
    app.showPage(fresh.id);
    app.open.add('page-settings');
    app.refresh();
  });

  const rename = (title) => app.update((d) => {
    const target = findPage(d, page.id);
    target.title = title;
    if (index > 0) target.slug = uniqueSlug(title || 'page', d.pages.filter((p) => p.id !== page.id).map((p) => p.slug));
  }, { key: `title:${page.id}` });

  const addRecipe = () => {
    const fresh = createPage('New recipe', [createSection('recipe', { heading: 'New recipe', intro: '', prepTime: '', cookTime: '', course: '', cuisine: '', diet: '', tags: '', ingredients: '', steps: [] })]);
    app.update((d) => {
      fresh.slug = uniqueSlug(fresh.title, d.pages.map((p) => p.slug));
      d.pages.push(fresh);
    });
    app.showPage(fresh.id);
    app.refresh();
  };
  const movePage = (to) => app.update((d) => {
    d.pages.splice(to, 0, ...d.pages.splice(index, 1));
  }, { rerender: true });

  const remove = async () => {
    if (!(await app.confirm(`Delete the page “${page.title}” and everything on it? You can undo this.`, 'Delete page'))) return;
    app.update((d) => {
      d.pages = d.pages.filter((p) => p.id !== page.id);
    });
    app.showPage(app.site.pages[0].id);
  };

  const settings = h(
    'details',
    { class: 'box', open: app.open.has('page-settings'), ontoggle: (e) => app.open[e.target.open ? 'add' : 'delete']('page-settings') },
    h('summary', {}, 'Page settings'),
    field('Page name', input(page.title, rename)),
    index > 0 ? h('p', { class: 'help' }, `Address ends with /${slugify(page.slug)}/`) : h('p', { class: 'help' }, 'This is your home page.'),
    // Search wording is stored readably, so private pages do not have it.
    ...(page.private ? [] : [
      field('Title for search results (optional)', input(page.seoTitle, (v) => app.update((d) => {
        findPage(d, page.id).seoTitle = v;
      }, { key: `seo:${page.id}` }))),
      field('Description for search results (optional)', textarea(page.description, (v) => app.update((d) => {
        findPage(d, page.id).description = v;
      }, { key: `desc:${page.id}` }))),
    ]),
    check('Show in the menu', page.inNav, (on) => app.update((d) => {
      findPage(d, page.id).inNav = on;
    })),
    app.site.cheer.mode === 'off' ? null : check('No holiday decorations on this page', page.noCheer, (on) => app.update((d) => {
      findPage(d, page.id).noCheer = on;
    })),
    ...privacyControls(app, page),
    index > 0
      ? h(
        'div',
        { class: 'row' },
        button('Move earlier', () => movePage(index - 1), { disabled: index <= 1 }),
        button('Move later', () => movePage(index + 1), { disabled: index === app.site.pages.length - 1 }),
        button('Delete page', remove, { class: 'quiet danger' }),
      )
      : null,
  );
  return [h('div', { class: 'pagebar' }, choose, add, button('+ New recipe', addRecipe)), settings, ...(page.protected ? [] : ownFront(app, page))];
}

/** A style and a menu that belong to this page alone. */
function ownFront(app, page) {
  const change = (fn, key) => app.update((d) => fn(findPage(d, page.id)), { key, rerender: !key });
  const look = page.look;
  const colour = (key, label) => field(label, input(look.colors[key], (v) => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(v.trim());
    if (hex || !v.trim()) change((p) => {
      p.look.colors[key] = hex ? `#${hex[1].toLowerCase()}` : '';
    }, `look:${page.id}:${key}`);
  }, { placeholder: 'Theme colour', maxlength: 7 }));
  const style = box(
    app,
    'page-look',
    'This page’s own style',
    look
      ? h(
        'div',
        {},
        h('p', {}, h('strong', {}, styleName(look.theme) ?? findTheme(look.theme).label)),
        button('Choose another style for this page', () => openGallery(app, { pageId: page.id }), { class: 'wide' }),
        field('Light or dark', select([['', 'The style’s own'], ['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match the visitor’s device']], look.mode, (v) => change((p) => {
          p.look.mode = v;
        }))),
        field('Small line above headings', select([['', 'The style’s own'], ...Object.entries(EYEBROWS)], look.eyebrow, (v) => change((p) => {
          p.look.eyebrow = v;
        }))),
        field('Headline size', select([['', 'The style’s own'], ...Object.entries(HEADLINE_SIZES)], look.type, (v) => change((p) => {
          p.look.type = v;
        }))),
        field('Section heading colour', select([['', 'Same as the text'], ['accent', 'Your accent colour']], look.titles, (v) => change((p) => {
          p.look.titles = v;
        }))),
        field('Soft light behind sections', select([['', 'The style’s own'], ['none', 'None: one flat colour']], look.light, (v) => change((p) => {
          p.look.light = v;
        }))),
        field('Lettering', select([['', 'The style’s own'], ...Object.entries(FONT_PAIRS).map(([k, v]) => [k, v.label])], look.fonts, (v) => change((p) => {
          p.look.fonts = v;
        }))),
        colour('primary', 'Main colour'),
        colour('accent', 'Accent colour'),
        colour('background', 'Page tint (optional)'),
        button('Use the site’s style again', () => change((p) => {
          p.look = null;
        }), { class: 'quiet' }),
      )
      : h(
        'div',
        {},
        h('p', { class: 'help' }, 'This page wears the same style as the rest of your site. Text stays readable whatever you choose.'),
        button('Give this page its own style', () => openGallery(app, { pageId: page.id }), { class: 'wide' }),
      ),
  );
  const menu = page.private ? null : box(
    app,
    'page-menu',
    'This page’s own menu and footer',
    h('p', { class: 'help' }, 'Fill these in to give a product, project or event its own front door. Leave them empty to use the site’s menu.'),
    ...renderFields(PAGE_MENU_FIELDS, page.menu, {
      app,
      change: (path, value, structural) => change((p) => setPath(p.menu, path, value), structural ? undefined : `menu:${page.id}.${path}`),
    }),
  );
  return [style, menu].filter(Boolean);
}

function sectionList(app) {
  const { sections } = app.page;
  const act = (fn) => app.update((d) => fn(findPage(d, app.pageId).sections), { rerender: true });
  const move = (i, to) => act((list) => list.splice(to, 0, ...list.splice(i, 1)));
  return h(
    'ol',
    { class: 'sections', 'aria-label': 'Sections on this page' },
    sections.map((s, i) => {
      const def = SECTIONS[s.type];
      const title = plainText(s.heading || s.name || def.label);
      const open = () => app.select(s.id, { scroll: true });
      const kind = s.hidden ? `${def.label} (hidden)` : def.label;
      return h(
        'li',
        { class: s.hidden ? 'is-hidden' : '' },
        button([svg(icon(def.icon)), h('span', {}, h('strong', {}, raw(title)), h('small', {}, kind))], open, { class: 'sections__open' }),
        h(
          'span',
          { class: 'sections__tools' },
          button('↑', () => move(i, i - 1), { disabled: i === 0, 'aria-label': `Move ${title} up` }),
          button('↓', () => move(i, i + 1), { disabled: i === sections.length - 1, 'aria-label': `Move ${title} down` }),
        ),
      );
    }),
  );
}

function sectionEditor(app, section) {
  const def = SECTIONS[section.type];
  const find = (d) => findPage(d, app.pageId).sections.find((s) => s.id === section.id);
  const change = (path, value, structural) => app.update((d) => {
    setPath(find(d), path, value);
  }, { key: structural ? undefined : `${section.id}.${path}`, rerender: structural });
  const patch = (values) => app.update((d) => {
    Object.assign(find(d), values);
  }, { rerender: true });
  const duplicate = () => {
    const copy = { ...structuredClone(section), id: newId('s'), anchor: '' };
    app.update((d) => {
      const list = findPage(d, app.pageId).sections;
      list.splice(list.findIndex((s) => s.id === section.id) + 1, 0, copy);
    });
    app.select(copy.id);
  };
  const remove = () => {
    app.update((d) => {
      const page = findPage(d, app.pageId);
      page.sections = page.sections.filter((s) => s.id !== section.id);
    });
    app.select('');
    app.toast('Section deleted.', { action: 'Undo', onAction: () => app.undo() });
  };

  return [
    button('← All sections', () => app.select(''), { class: 'quiet back' }),
    h('h2', {}, def.label),
    h(
      'div',
      { class: 'row' },
      button('Duplicate', duplicate),
      button(section.hidden ? 'Show' : 'Hide', () => change('hidden', !section.hidden, true)),
      button('Delete', remove, { class: 'quiet danger' }),
    ),
    section.type === 'html' ? h('p', { class: 'danger-zone' }, 'Advanced. Code from other companies can slow your page or track visitors. It runs in a sealed box on the published site and is never run here.') : null,
    section.type === 'resume' ? coachBox(app, section) : null,
    box(
      app,
      'design-section',
      'Design this section',
      field('Background', select(TONE_CHOICES, section.tone, (v) => change('tone', v, true)), 'Text colours adjust automatically so everything stays readable.'),
      renderFields(STYLE_FIELDS, section, { change, app }),
    ),
    section.type === 'products' ? catalogTools(app, section, change) : null,
    section.type === 'datatable' ? tableTools(app, section, change) : null,
    section.type === 'recipe' ? recipeTools(app, section, patch) : null,
    ...renderFields(def.fields, section, { change, app }),
    RECORDING_TYPES.includes(section.type) ? box(app, 'results', 'Results and answers', resultsPanel(app, section)) : null,
    box(
      app,
      'anchor',
      'Link to this section',
      field('Section name', input(section.anchor, (v) => change('anchor', slugify(v, '')), { placeholder: 'for example: prices' }), 'Name it “prices”, then any button can link to #prices.'),
    ),
  ].filter(Boolean);
}

export function pagePanel(app) {
  // A private page stays sealed until its password is typed.
  if (app.page.private && app.page.protected) return [...pageBar(app), ...lockedPage(app, app.page)];
  const section = app.page.sections.find((s) => s.id === app.selected);
  if (section) return sectionEditor(app, section);
  return [
    guideBox(app),
    ...pageBar(app),
    h('h2', {}, 'Sections'),
    h('p', { class: 'help' }, 'Tap any part of the preview to change it. You can type straight onto the page.'),
    sectionList(app),
    button('+ Add a section', () => sectionPicker(app), { class: 'primary wide' }),
  ];
}
