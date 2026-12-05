// A card that points non-technical owners to the Lightpost Helper: a small program that
// buys the domain and sets up hosting and DNS for them, so they never meet those words.

import { h } from '../dom.js';

const DOWNLOADS = 'https://github.com/blaineam/lightpost/releases/latest/download';
const GUIDE = 'https://github.com/blaineam/lightpost/blob/main/docs/05-your-own-domain.md';

/** Windows owners get the Helper from the Microsoft Store, which checks and updates it for them. */
export const STORE = 'https://apps.microsoft.com/detail/9PMPBWLH4X17';

/** The programs, by system: a file on the releases page, or a whole address. The Mac comes in two kinds of chip. */
export const HELPER_FILES = [
  ['windows', 'Windows', STORE],
  ['mac', 'Mac (Apple chip)', 'lightpost-helper-mac-apple-silicon.dmg'],
  ['mac-intel', 'Mac (Intel chip)', 'lightpost-helper-mac-intel.dmg'],
  ['linux', 'Linux', 'lightpost-helper-linux-x64.AppImage'],
];

/** The system the owner is on: 'windows', 'mac', 'linux', 'phone' or '' when unknown. */
export function detectSystem(navigator) {
  const text = `${navigator?.userAgent ?? ''} ${navigator?.platform ?? ''}`;
  if (/Android|iPhone|iPad|iPod/i.test(text) || (navigator?.maxTouchPoints > 1 && /Mac/i.test(text))) return 'phone';
  if (/Win/i.test(text)) return 'windows';
  if (/Mac/i.test(text)) return 'mac';
  if (/Linux|X11|CrOS/i.test(text)) return 'linux';
  return '';
}

const link = (href, text, extra = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...extra }, text);

/**
 * @param {object} app
 * @param {{compact?: boolean}} [options] compact: a short nudge inside another step
 */
export function helperCard(app, { compact = false } = {}) {
  const system = detectSystem(app.env.window.navigator);
  const file = (name) => (name.startsWith('https://') ? name : `${DOWNLOADS}/${name}`);
  const mine = HELPER_FILES.find(([id]) => id === system);
  const others = HELPER_FILES.filter(([id]) => id !== mine?.[0]);
  const downloads = system === 'phone'
    ? h('p', { class: 'help' }, 'The Helper runs on a computer. Open this page on your Windows, Mac or Linux computer to download it.')
    : h(
      'div',
      {},
      mine ? link(file(mine[2]), system === 'windows' ? 'Get it from the Microsoft Store' : `Download for ${mine[1]}`, { class: 'linkbutton primary' }) : null,
      h('p', { class: 'help' }, mine ? 'Other systems: ' : 'Download for: ', others.map(([id, name, asset], i) => [i ? ' · ' : '', link(file(asset), name)])),
    );
  if (compact) {
    return h(
      'div',
      { class: 'helper-card helper-card--compact' },
      h('p', {}, h('strong', {}, 'Want it easier? '), 'The Lightpost Helper buys your domain and sets up all the technical settings for you.'),
      downloads,
      h('p', { class: 'help' }, link(GUIDE, 'How the Helper works')),
    );
  }
  return h(
    'div',
    { class: 'helper-card' },
    h('h3', {}, 'The easy way: Lightpost Helper'),
    h('p', {}, 'A small free program for your computer that gets your website online for you. It finds and buys your own domain, turns on free hosting and sets up the technical settings, so you do not need to know what DNS is.'),
    h(
      'ul',
      {},
      h('li', {}, 'Finds and buys your own domain at cost, or connects one you already have'),
      h('li', {}, 'Shows each step where you bought it and checks it for you'),
      h('li', {}, 'Runs only on your computer. Your keys are used once and never saved.'),
    ),
    downloads,
    h('p', { class: 'help' }, link(GUIDE, 'How the Helper works')),
  );
}
