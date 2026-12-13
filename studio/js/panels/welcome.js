// First visit: pick a starting point, or open a site that already exists.

import { GOALS, createFromDesign } from '../../../engine/goals.js';
import { icon } from '../../../engine/icons.js';
import { STARTERS, createStarter } from '../../../engine/starters.js';
import { findTheme } from '../../../engine/theme.js';
import { button, field, h, input, svg } from '../dom.js';
import { raw } from '../i18n.js';
import { interviewBlock } from './interview.js';
import { thumbnail, thumbnailHtml } from '../thumbnail.js';
import { hostedBox } from './hosted.js';
import { connectSteps } from './publish.js';

function starterCard(app, id, starter, name) {
  const site = createStarter(id);
  if (site.meta.name === 'My website') site.meta.name = 'Your name';
  return h(
    'li',
    {},
    thumbnail(site),
    button([h('strong', {}, starter.label), h('small', {}, starter.note), h('small', { class: 'starter__theme' }, `${findTheme(site.design.theme).label} theme`)], () => app.createFrom(id, name.value), { class: 'starter', dataset: { starter: id } }),
  );
}

/** Walk around a whole sample site, page by page, before choosing it. */
function lookAround(app, site, design, use) {
  app.openDialog(design.label, (close) => {
    const frame = h('iframe', { class: 'lookframe', title: 'Sample website', sandbox: 'allow-same-origin' });
    const show = (page) => {
      frame.srcdoc = thumbnailHtml(site, { page });
    };
    show(site.pages[0]);
    return h(
      'div',
      {},
      site.pages.length > 1 ? h('div', { class: 'row', role: 'group', 'aria-label': 'Pages' }, site.pages.map((p) => button(raw(p.title), () => show(p)))) : null,
      frame,
      h('div', { class: 'row' }, button('Use this design', () => {
        close();
        use();
      }, { class: 'primary wide' })),
    );
  });
  app.root.lastElementChild.classList.add('dialog--wide');
}

function designCard(app, goal, design, name) {
  const site = createFromDesign(goal.id, design.id, name.value);
  if (!name.value.trim()) site.meta.name = 'Your name';
  const use = () => app.createFromGoal(goal.id, design.id, name.value);
  return h(
    'li',
    {},
    thumbnail(site),
    h(
      'div',
      { class: 'design__words' },
      h('strong', {}, design.label),
      h('small', {}, design.note),
      h('div', { class: 'row' }, button('Use this design', use, { class: 'primary', dataset: { design: design.id }, 'aria-label': `Use this design: ${design.label}` }), button('Look around', () => lookAround(app, site, design, use), { 'aria-label': `Look around: ${design.label}` })),
    ),
  );
}

function goalPicker(app, name) {
  const results = h('div', { class: 'designs', 'aria-live': 'polite' });
  const choose = (goal) => {
    app.goal = goal.id;
    for (const el of grid.querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.goal === goal.id));
    const heading = h('h2', { tabindex: '-1' }, 'Pick a design');
    results.replaceChildren(
      heading,
      h('p', { class: 'help' }, 'These are complete sample sites. Choose the one that feels closest; every word, picture and colour is yours to change.'),
      field('What is it called?', name),
      h('ul', { class: 'starters' }, goal.designs.map((d) => designCard(app, goal, d, name))),
    );
    heading.focus?.();
    heading.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const grid = h('ul', { class: 'goals' }, GOALS.map((goal) => h('li', {}, button([svg(icon(goal.icon)), h('strong', {}, goal.label), h('small', {}, goal.note)], () => choose(goal), { class: 'goal', dataset: { goal: goal.id }, 'aria-pressed': 'false' }))));
  return h('section', { class: 'welcome__block' }, h('h2', {}, 'What should your website do for you?'), grid, results);
}

/** `hosted`: the visitor followed the "Request an account" link from the Lightpost Hosted site, so its account box leads the page. */
export function welcomeScreen(app, { published, hosted = false }) {
  const name = input('', () => {}, { placeholder: 'For example: Rosa’s Bakery', autocomplete: 'organization' });
  const otherName = input('', () => {}, { placeholder: 'For example: Rosa’s Bakery', autocomplete: 'organization' });
  const existing = published
    ? h(
      'section',
      { class: 'welcome__block' },
      h('h2', {}, `Edit “${published.meta.name}”`),
      h('p', {}, 'This is the website in the folder on this computer.'),
      button('Edit this website', () => app.openSite(published), { class: 'primary' }),
    )
    : null;
  const everything = h(
    'details',
    {
      class: 'welcome__block box all-starters',
      // Rendering a dozen sample sites waits until someone asks to see them.
      ontoggle: (event) => {
        const holder = event.target.querySelector('.starters');
        if (event.target.open && !holder.childElementCount) holder.append(...Object.entries(STARTERS).map(([id, s]) => starterCard(app, id, s, otherName)));
      },
    },
    h('summary', {}, 'Browse every starting point, including a blank page'),
    field('Name for your new site', otherName),
    h('ul', { class: 'starters' }),
  );
  const language = h('div', { class: 'welcome__language' }, app.languagePicker());
  const heading = h('h1', {}, 'Let’s get your website online');
  const lead = h('p', { class: 'lead' }, 'No code. No monthly fee. Choose your goal, pick a design, make it yours. You can change every choice later.');
  return h(
    'main',
    { class: hosted ? 'welcome welcome--hosted' : 'welcome', id: 'main' },
    // From the Hosted site the dark band holds the heading and the account box together, so no edge crosses the card.
    ...(hosted ? [h('header', { class: 'welcome__hero' }, h('div', { class: 'welcome__inner' }, language, heading, lead, hostedBox(app)))] : [language, heading, lead]),
    existing,
    interviewBlock(app),
    goalPicker(app, name),
    everything,
    h(
      'details',
      { class: 'welcome__block box' },
      h('summary', {}, 'Open my website from GitHub'),
      h('p', {}, 'Use this on a new computer or phone.'),
      connectSteps(app, { submitLabel: 'Open my website', onDone: () => app.openFromGitHub() }),
    ),
    h(
      'details',
      { class: 'welcome__block box' },
      h('summary', {}, 'Restore from a backup file'),
      button('Choose backup .zip', () => app.restoreBackup()),
    ),
  );
}
