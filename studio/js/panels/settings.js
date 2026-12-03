// Site-wide settings, rendered with the same form builder as sections.

import { describeLink } from '../../../engine/icons.js';
import { MENU_FIELDS } from '../../../engine/schema.js';
import { cleanUrl } from '../../../engine/safe.js';
import { button, h } from '../dom.js';
import { renderFields } from '../forms.js';
import { advancedControls } from './extras.js';
import { languageControls } from './languages.js';
import { setPath } from '../store.js';
import { updateNote, workflowLinks } from '../update-note.js';

const f = (key, type, label, extra = {}) => ({ key, type, label, ...extra });
const CURRENCIES = ['USD', 'CAD', 'GBP', 'EUR', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK', 'JPY', 'MXN', 'BRL', 'INR', 'ZAR', 'SGD', 'HKD', 'PLN'];

export const SETTINGS_GROUPS = [
  ['About your site', 'meta', [
    f('name', 'text', 'Site name'),
    f('description', 'textarea', 'One-sentence description', { help: 'Shown by search engines and when someone shares your link.' }),
    f('url', 'text', 'Website address', { placeholder: 'https://…', help: 'Fill this in once you know it. It improves link previews and QR codes.' }),
    f('language', 'text', 'Language code', { placeholder: 'en', help: 'For example en, es, fr or pt-BR. It helps screen readers pronounce your words.' }),
    f('businessType', 'select', 'What kind of site is this?', { options: [['', 'A website'], ['LocalBusiness', 'A local business'], ['Restaurant', 'A restaurant or café'], ['Organization', 'A group or organisation'], ['Person', 'A person']], default: '' }),
    f('socialImage', 'image', 'Picture shown when your link is shared'),
  ]],
  ['Top of the page', 'header', [
    f('style', 'select', 'Header', { options: [['', 'Theme default'], ['bar', 'Full-width bar'], ['pill', 'Floating capsule'], ['centered', 'Centred'], ['clear', 'See-through over a full photo'], ['none', 'No header']], default: '' }),
    f('backLabel', 'text', 'Back arrow label (optional)', { placeholder: 'All my projects' }),
    f('backHref', 'link', 'Back arrow goes to'),
    f('sticky', 'toggle', 'Keep the header visible while scrolling'),
    f('themeSwitch', 'toggle', 'Let visitors switch between light and dark'),
    f('search', 'toggle', 'Add a search box for visitors'),
    f('searchPill', 'toggle', 'Show the word “Search” and a “/” shortcut'),
    f('ctaLabel', 'text', 'Header button text'),
    f('ctaHref', 'link', 'Header button goes to'),
  ]],
  ['Main menu', 'menu', MENU_FIELDS],
  ['Announcement bar', 'banner', [
    f('text', 'text', 'Announcement', { placeholder: 'Closed for the holidays until January 2' }),
    f('href', 'link', 'Announcement links to (optional)'),
  ]],
  ['Bottom of the page', 'footer', [
    f('text', 'text', 'Footer line', { placeholder: '© Your name' }),
    f('links', 'list', 'Extra footer links', { itemName: 'footer link', fields: [f('label', 'text', 'Name'), f('href', 'link', 'Goes to')] }),
    f('showCredit', 'toggle', 'Add a small “Made with Lightpost” line'),
    f('showSocial', 'toggle', 'Show my social links in the footer', true),
  ]],
  ['Selling', 'commerce', [
    f('currency', 'select', 'Currency', { options: CURRENCIES.map((c) => [c, c]), default: 'USD' }),
  ]],
  ['Publishing', 'publish', [
    f('domain', 'text', 'Your own domain (optional)', { placeholder: 'www.yourname.com', help: 'Only fill this in after following the guide “Use your own domain”.' }),
    f('searchEngines', 'toggle', 'Let search engines list my site'),
    f('includeStudio', 'toggle', 'Keep the editor available at yoursite/studio/', { help: 'Only someone with your GitHub token can publish changes.' }),
  ]],
];

const SOCIAL = [f('social', 'list', 'Social links', { itemName: 'social link', fields: [f('url', 'link', 'Link', { help: 'Instagram, Facebook, YouTube, email and more. The icon is chosen for you.' })] })];

export function settingsPanel(app) {
  const groups = SETTINGS_GROUPS.map(([title, key, fields]) => {
    const change = (path, value, structural) => app.update((d) => {
      setPath(d[key], path, value);
    }, { key: structural ? undefined : `${key}.${path}`, rerender: structural });
    const openKey = `settings:${key}`;
    return h(
      'details',
      { class: 'box', open: app.open.has(openKey), ontoggle: (e) => app.open[e.target.open ? 'add' : 'delete'](openKey) },
      h('summary', {}, title),
      renderFields(fields, app.site[key], { path: '', change, app }),
    );
  });
  const social = renderFields(SOCIAL, app.site, {
    change: (path, value, structural) => app.update((d) => {
      setPath(d, path, value);
    }, { key: structural ? undefined : path, rerender: structural }),
    app,
  });
  const found = app.site.social.map((s) => cleanUrl(s.url)).filter(Boolean).map((url) => describeLink(url).label);
  return [
    h('h2', {}, 'Settings'),
    updateNote(app),
    workflowLinks(app),
    ...groups,
    h('details', { class: 'box', open: app.open.has('settings:languages') || Boolean(app.translating), ontoggle: (e) => app.open[e.target.open ? 'add' : 'delete']('settings:languages') }, h('summary', {}, 'Languages'), languageControls(app)),
    ...social,
    found.length ? h('p', { class: 'help' }, `Showing: ${found.join(', ')}`) : null,
    advancedControls(app),
    h('hr', {}),
    button('Start over with a new site', () => app.startOver(), { class: 'quiet danger' }),
  ];
}
