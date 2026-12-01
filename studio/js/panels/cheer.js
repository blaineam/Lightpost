// Holiday cheer: choose what decorates the website, and when.

import { CHEER_EFFECTS, CHEER_ORDER, OCCASIONS, nextCheerDay } from '../../../engine/cheer.js';
import { button, check, field, h, input, select } from '../dom.js';
import { raw, uiLanguage } from '../i18n.js';

const blank = (id) => ({ id, from: '', to: '', greeting: '', effect: '' });
const itemFor = (cheer, id) => cheer.items.find((x) => x.id === id);
const DATE = /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Change one occasion's settings, adding it first if needed. */
function editItem(app, id, fn, key) {
  app.update((d) => {
    let item = itemFor(d.cheer, id);
    if (!item) {
      item = blank(id);
      d.cheer.items.push(item);
    }
    fn(item);
  }, { key, rerender: !key });
}

function nextDay(item, today) {
  const day = nextCheerDay(item, today);
  return day ? raw(new Intl.DateTimeFormat(uiLanguage(), { dateStyle: 'medium' }).format(day)) : null;
}

/** Words, dates and shapes for one occasion. */
function details(app, id) {
  const occasion = OCCASIONS[id];
  const item = itemFor(app.site.cheer, id) ?? blank(id);
  const text = (key, label, placeholder) => field(label, input(item[key], (v) => editItem(app, id, (x) => {
    x[key] = v;
  }, `cheer:${id}.${key}`), { placeholder, maxlength: 120 }));
  // A date is only kept once it is complete, so typing is never interrupted.
  const date = (key, label) => field(label, input(item[key], (v) => {
    const value = v.trim();
    if (!value || DATE.test(value)) editItem(app, id, (x) => {
      x[key] = value;
    }, `cheer:${id}.${key}`);
  }, { placeholder: '12-24 or 2027-11-08', maxlength: 10, inputmode: 'numeric', onchange: () => app.refresh() }));
  return h(
    'div',
    { class: 'cheer-details' },
    text('greeting', 'Greeting', occasion.greeting || 'For example: Happy birthday to us!'),
    h('p', { class: 'help' }, occasion.needsDates ? 'Enter the dates. Use month-day to repeat every year, or add the year for one time only.' : 'Leave the dates empty to use the usual ones, or enter your own as month-day.'),
    h('div', { class: 'row' }, date('from', 'From'), date('to', 'To')),
    field('What drifts across the page', select([['', 'The occasion’s own'], ...Object.entries(CHEER_EFFECTS)], item.effect, (v) => editItem(app, id, (x) => {
      x.effect = v;
    }))),
  );
}

function scheduleRow(app, id, today) {
  const occasion = OCCASIONS[id];
  const item = itemFor(app.site.cheer, id);
  const waiting = item && occasion.needsDates && !item.from;
  const when = item ? nextDay(item, today) : nextDay(blank(id), today);
  return h(
    'li',
    {},
    check(occasion.label, Boolean(item), (on) => app.update((d) => {
      if (on) d.cheer.items.push(blank(id));
      else d.cheer.items = d.cheer.items.filter((x) => x.id !== id);
    }, { rerender: true })),
    h('p', { class: 'help' }, h('span', {}, occasion.when), when && !(occasion.needsDates && !item?.from) ? h('span', {}, ' · ', h('span', {}, 'Next:'), ' ', when) : null),
    waiting ? h('p', { class: 'help' }, h('strong', {}, 'Add the dates below, or it will not appear.')) : null,
    item ? details(app, id) : null,
  );
}

export function cheerControls(app, today = new Date()) {
  const { cheer } = app.site;
  const set = (key) => (value) => app.update((d) => {
    d.cheer[key] = value;
  }, { rerender: true });
  const names = CHEER_ORDER.map((id) => [id, OCCASIONS[id].label]);
  const preview = (id) => {
    app.cheerPreview = id;
    app.refresh();
    app.draw();
  };
  return h(
    'div',
    { class: 'cheer-controls' },
    h('p', { class: 'help' }, 'Lights, falling shapes and a short greeting. Visitors can switch them off, nothing covers your buttons, and nothing moves for people who prefer less motion.'),
    field('Holiday cheer', select([['off', 'Off'], ['schedule', 'On a calendar: it comes and goes by itself'], ['on', 'Switched on now']], cheer.mode, set('mode'))),
    cheer.mode === 'on'
      ? h('div', {}, field('Occasion', select(names, cheer.now, set('now'))), details(app, cheer.now))
      : null,
    cheer.mode === 'schedule'
      ? h('div', {}, h('p', { class: 'help' }, 'Tick what you celebrate. Each visitor’s own calendar decides what to show, so there is nothing to publish again.'), h('ul', { class: 'cheer-list' }, names.map(([id]) => scheduleRow(app, id, today))))
      : null,
    cheer.mode === 'off'
      ? null
      : h('div', {}, check('Hang decorations along the top', cheer.lights, set('lights')), check('Let shapes drift across the page', cheer.falling, set('falling')), check('Show the greeting', cheer.greet, set('greet'))),
    h('h4', {}, 'See how one looks'),
    field('Preview an occasion', select([['', 'None'], ...names], app.cheerPreview ?? '', preview), 'Only you see this. It does not change your website.'),
    app.cheerPreview ? button('Stop the preview', () => preview(''), { class: 'wide' }) : null,
  );
}
