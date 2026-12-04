// A friendly first-run interview. A few plain questions become a starter site: the answers are
// copied in word for word and nothing is invented. Every question can be skipped, and what is
// left blank stays as the starter's own sample, which the "Make it yours" checklist points out.

import { GOALS, createFromDesign } from './goals.js';
import { createSection } from './model.js';
import { findTheme } from './theme.js';

export const COLOURS = [
  ['', 'No favourite'],
  ['#c0392b', 'Red'],
  ['#d9731a', 'Orange'],
  ['#2f7d4f', 'Green'],
  ['#1f6fb2', 'Blue'],
  ['#7b4bb7', 'Purple'],
  ['#c2457f', 'Pink'],
];

/** The questions, in order. `when` hides a question that does not apply to earlier answers. */
export const QUESTIONS = [
  { id: 'goal', kind: 'choice', label: 'What is your website for?', help: 'Pick the closest one. You can change your mind later.', options: GOALS.map((g) => [g.id, g.label]) },
  { id: 'who', kind: 'text', label: 'Who is it for?', help: 'For example: families near Austin, or small business owners.', autocomplete: 'off' },
  { id: 'name', kind: 'text', label: 'What is it called?', help: 'Your name, or your business or project name.', autocomplete: 'organization' },
  { id: 'about', kind: 'area', label: 'In a sentence or two, what is it?', help: 'Write it the way you would tell a friend. We will use your words as they are.' },
  { id: 'offer', kind: 'area', label: 'What do you offer?', help: 'Type one thing on each line, such as “Wedding cakes”. Up to six.' },
  { id: 'reach', kind: 'choice', label: 'How should people reach you?', help: 'You can add more ways later.', options: [['email', 'By email'], ['phone', 'By phone'], ['later', 'I will add this later']] },
  { id: 'contact', kind: 'text', label: 'What is your email address?', when: (a) => a.reach === 'email' || a.reach === 'phone', labelFor: (a) => (a.reach === 'phone' ? 'What is your phone number?' : 'What is your email address?'), inputmode: (a) => (a.reach === 'phone' ? 'tel' : 'email'), autocomplete: (a) => (a.reach === 'phone' ? 'tel' : 'email') },
  { id: 'extra', kind: 'multi', label: 'Should visitors be able to do anything more than read?', help: 'These need your own small server, which the checklist helps you set up later. Tick any you like, or skip this.', options: [['booking', 'Book a time with me'], ['rsvp', 'Say yes to an invitation (an RSVP)'], ['poll', 'Answer a question (a poll)'], ['members', 'Sign in to a members area'], ['comments', 'Comment, once signed in (member comments)']] },
  { id: 'vibe', kind: 'choice', label: 'What feel do you like?', help: 'This only picks where to start. Every colour and font can change.', options: [['calm', 'Calm and light'], ['bold', 'Bold and bright'], ['dark', 'Dark and dramatic'], ['any', 'Surprise me']] },
  { id: 'colour', kind: 'choice', label: 'Do you have a favourite colour?', help: 'It becomes your main colour.', options: COLOURS.map(([hex, name]) => [hex || 'none', name]) },
];

/** The questions still to ask, given the answers so far. */
export const activeQuestions = (answers) => QUESTIONS.filter((q) => !q.when || q.when(answers));

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const lines = (value) => String(value ?? '').split('\n').map(clean).filter(Boolean).slice(0, 6);

/** Which complete design suits the feel they asked for. */
export function pickDesign(goal, vibe) {
  const dark = (d) => findTheme(d.theme)?.mode === 'dark';
  const light = goal.designs.filter((d) => !dark(d));
  if (vibe === 'dark') return goal.designs.find(dark) ?? goal.designs[0];
  if (vibe === 'bold') return light[1] ?? light[0] ?? goal.designs[0];
  if (vibe === 'calm') return light[0] ?? goal.designs[0];
  return goal.designs[0];
}

/**
 * Build the starter site from the answers.
 * @param {Record<string, string>} answers
 */
export function buildFromInterview(answers) {
  const goal = GOALS.find((g) => g.id === answers.goal) ?? GOALS.find((g) => g.id === 'brand');
  const name = clean(answers.name);
  const site = createFromDesign(goal.id, pickDesign(goal, answers.vibe).id, name);
  const home = site.pages[0];
  const first = home.sections.find((s) => 'heading' in s);
  const about = clean(answers.about);
  const who = clean(answers.who);
  if (about) site.meta.description = about.slice(0, 300);
  if (first && name) first.heading = name;
  if (first && about && 'text' in first) first.text = about;
  if (first && who && 'eyebrow' in first) first.eyebrow = `For ${who}`;

  const offers = lines(answers.offer);
  if (offers.length) {
    let cards = home.sections.find((s) => s.type === 'cards');
    if (!cards) {
      cards = createSection('cards', { heading: 'What we offer' });
      home.sections.splice(first ? home.sections.indexOf(first) + 1 : 0, 0, cards);
    }
    const template = cards.items.length ? cards.items : [{}];
    // Their words for each thing, and no description until they write one: nothing is made up.
    cards.items = offers.map((title, i) => ({ ...template[i % template.length], title, text: '' }));
    cards.intro = '';
  }

  const contact = clean(answers.contact);
  if (contact && ['email', 'phone'].includes(answers.reach)) {
    let section = home.sections.find((s) => s.type === 'contact');
    if (!section) {
      section = createSection('contact');
      home.sections.push(section);
    }
    section[answers.reach] = contact;
  }
  const wanted = { booking: 'booking', rsvp: 'rsvp', poll: 'poll', members: 'account', comments: 'comments' };
  for (const key of String(answers.extra ?? '').split(',')) {
    const type = Object.hasOwn(wanted, key) ? wanted[key] : '';
    if (type && !home.sections.some((s) => s.type === type)) home.sections.push(createSection(type));
  }
  // Comments are for signed-in members, so they come with the sign-in section.
  if (home.sections.some((s) => s.type === 'comments') && !home.sections.some((s) => s.type === 'account')) home.sections.push(createSection('account'));
  if (/^#[0-9a-f]{6}$/i.test(answers.colour ?? '')) site.brand.colors.primary = answers.colour;
  return site;
}

/** What they said, as short lines for a last look before building. */
export function reviewLines(answers) {
  const named = (question, value) => question.options.find(([v]) => v === value)?.[1] ?? '';
  const label = (question, value) => {
    if (question.kind === 'multi') return String(value).split(',').map((v) => named(question, v)).filter(Boolean).join(', ');
    return question.kind === 'choice' ? named(question, value) : clean(value).slice(0, 80);
  };
  return activeQuestions(answers)
    .filter((q) => clean(answers[q.id]))
    .map((q) => [q.labelFor?.(answers) ?? q.label, label(q, answers[q.id])]);
}

const EXTRA_NOTES = {
  booking: 'Booking: people pick a time on your page. It needs your own small server, which the Helper sets up for you.',
  rsvp: 'RSVP: guests say yes or no, with how many are coming and their meals. Later you can give each guest a seat and a table. It needs your own small server, which the Helper sets up for you.',
  poll: 'Poll: visitors vote on your page. It needs your own small server, which the Helper sets up for you.',
  comments: 'Member comments: signed-in members write comments on your page, and you can hide or remove any of them. It comes with the members area, so it needs your own small server and a mail service for the sign-in emails.',
  members: 'Members area: visitors sign in to see private pages. It needs your own small server and a mail service for the sign-in emails.',
};

/** What each extra they ticked will need, in plain words, for the last look before building. */
export function extraNotes(answers) {
  return [...new Set(String(answers.extra ?? '').split(','))].filter((key) => Object.hasOwn(EXTRA_NOTES, key)).map((key) => EXTRA_NOTES[key]);
}
