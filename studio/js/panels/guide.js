// "Make it yours": a gentle checklist from sample site to finished website.

import { guideSteps } from '../../../engine/goals.js';
import { button, h } from '../dom.js';

export function guideBox(app) {
  if (!app.site.guide.goal || app.guideHidden) return null;
  const published = Boolean(app.project.connection && !app.project.status.dirty) || app.downloaded;
  const steps = guideSteps(app.site, { published });
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const open = !app.open.has('guide-closed');
  return h(
    'details',
    {
      class: 'guide',
      open,
      ontoggle: (event) => {
        if (event.target === event.currentTarget) app.open[event.target.open ? 'delete' : 'add']('guide-closed');
      },
    },
    h('summary', {}, h('strong', {}, `Make it yours: ${done} of ${steps.length} done`), h('progress', { max: String(steps.length), value: String(done), 'aria-label': 'Progress' })),
    next ? null : h('p', { class: 'badge good' }, '🎉 This website is truly yours.'),
    h('ol', { class: 'guide__steps' }, steps.map((step) => h(
      'li',
      { class: step.done ? 'is-done' : step === next ? 'is-next' : '' },
      h('span', { class: 'guide__mark', 'aria-hidden': 'true' }, step.done ? '✓' : '○'),
      h('span', {}, h('b', {}, step.label), h('small', {}, step.hint), h('span', { class: 'sr-only' }, step.done ? 'Done' : 'Not done yet')),
      step.done ? null : button('Take me there', () => app.goTo(step.where), { class: step === next ? 'primary' : 'quiet', 'aria-label': `Take me there: ${step.label}` }),
    ))),
    button('Hide this checklist', () => app.hideGuide(true), { class: 'quiet' }),
  );
}
