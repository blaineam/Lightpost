// The first-run interview: a few plain questions, one at a time, that become a starter site.
// Optional at every step, saved as you go so it can be picked up later.

import { QUESTIONS, activeQuestions, extraNotes, reviewLines } from '../../../engine/interview.js';
import { button, h, input, textarea, uid } from '../dom.js';
import { raw, tr } from '../i18n.js';

const KEY = 'interview';

function control(question, answers, id, describedBy, save) {
  const answer = answers[question.id] ?? '';
  const common = { 'aria-labelledby': id, 'aria-describedby': describedBy };
  const pick = (attr) => (typeof attr === 'function' ? attr(answers) : attr);
  if (question.kind === 'choice') {
    return h(
      'div',
      { class: 'interview__choices', role: 'radiogroup', ...common },
      question.options.map(([value, label]) => h(
        'label',
        { class: 'interview__choice' },
        h('input', { type: 'radio', name: question.id, value, checked: answer === value, onchange: () => save(value) }),
        h('span', {}, label),
      )),
    );
  }
  if (question.kind === 'multi') {
    const ticked = new Set(String(answer).split(',').filter(Boolean));
    return h(
      'div',
      { class: 'interview__choices', role: 'group', ...common },
      question.options.map(([value, label]) => h(
        'label',
        { class: 'interview__choice' },
        h('input', {
          type: 'checkbox',
          name: question.id,
          value,
          checked: ticked.has(value),
          onchange: (event) => {
            ticked[event.target.checked ? 'add' : 'delete'](value);
            save([...ticked].join(','));
          },
        }),
        h('span', {}, label),
      )),
    );
  }
  if (question.kind === 'area') return textarea(answer, save, { rows: 4, ...common });
  return input(answer, save, { ...common, autocomplete: pick(question.autocomplete) ?? 'off', ...(question.inputmode && { inputmode: pick(question.inputmode) }) });
}

export function interviewBlock(app) {
  const holder = h('section', { class: 'welcome__block interview', 'aria-label': 'A few questions to get you started' });
  const state = { answers: {}, index: 0 };
  const remember = () => app.env.db.set(KEY, { answers: state.answers, index: state.index }).catch(() => {});
  const focusHeading = () => holder.querySelector('[tabindex="-1"]')?.focus?.();

  const intro = () => {
    const started = Object.keys(state.answers).length > 0;
    holder.replaceChildren(
      h('h2', {}, 'Not sure where to start?'),
      h('p', {}, 'Answer a few friendly questions and we will build a starter site out of your own words. You can skip any question, and stop whenever you like.'),
      h('div', { class: 'row' }, button(started ? 'Carry on where I left off' : 'Ask me a few questions', () => step(), { class: 'primary', dataset: { interview: 'start' } }), started ? button('Start again', () => {
        state.answers = {};
        state.index = 0;
        remember();
        intro();
      }, { class: 'quiet' }) : null),
    );
  };

  const notNow = () => button('Not now', () => {
    remember();
    intro();
    holder.querySelector('button')?.focus();
  }, { class: 'quiet' });

  const review = () => {
    const rows = reviewLines(state.answers);
    const needs = extraNotes(state.answers);
    const heading = h('h2', { tabindex: '-1' }, 'Here is what you told us');
    holder.replaceChildren(
      heading,
      rows.length
        ? h('dl', { class: 'interview__review' }, rows.map(([question, answer]) => [h('dt', {}, question), h('dd', {}, raw(answer))]))
        : h('p', {}, 'You skipped every question, so we will start from a friendly sample.'),
      needs.length ? h('h3', {}, 'What your extras need') : null,
      needs.length ? h('ul', { class: 'help' }, needs.map((line) => h('li', {}, line))) : null,
      h('p', { class: 'help' }, 'We will write your words into a sample site exactly as you typed them. We do not make anything up. Anything you skipped keeps sample words that the checklist helps you replace.'),
      h('div', { class: 'row' }, button('Build my site', () => app.createFromInterview(state.answers), { class: 'primary', dataset: { interview: 'build' } }), button('Go back', () => {
        state.index = activeQuestions(state.answers).length - 1;
        step();
      }), notNow()),
    );
    focusHeading();
  };

  const step = () => {
    const questions = activeQuestions(state.answers);
    if (state.index >= questions.length) return review();
    const question = questions[state.index];
    const id = uid('interview');
    const helpId = `${id}-help`;
    const title = question.labelFor?.(state.answers) ?? question.label;
    const move = (by) => {
      state.index += by;
      remember();
      step();
    };
    const body = control(question, state.answers, id, question.help ? helpId : undefined, (value) => {
      state.answers[question.id] = value;
    });
    holder.replaceChildren(
      h('p', { class: 'help interview__count' }, raw(tr('Question {0} of {1}', state.index + 1, questions.length))),
      h(
        'form',
        { onsubmit: (event) => { event.preventDefault(); move(1); } },
        h('h2', { id, tabindex: '-1' }, title),
        question.help ? h('p', { class: 'help', id: helpId }, question.help) : null,
        body,
        h(
          'div',
          { class: 'row interview__buttons' },
          state.index ? button('Back', () => move(-1)) : null,
          h('button', { type: 'submit', class: 'primary' }, state.index === questions.length - 1 ? 'Review my answers' : 'Next'),
          button('Skip this question', () => {
            delete state.answers[question.id];
            move(1);
          }, { class: 'quiet' }),
          notNow(),
        ),
      ),
    );
    focusHeading();
  };

  intro();
  // Picks up where they left off, if they did.
  app.env.db.get(KEY).then((saved) => {
    if (!saved?.answers) return;
    state.answers = { ...saved.answers };
    state.index = Math.min(Math.max(0, Number(saved.index) || 0), QUESTIONS.length);
    if (holder.querySelector('[data-interview="start"]')) intro();
  }).catch(() => {});
  return holder;
}
