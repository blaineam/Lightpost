// Section backgrounds drawn by the browser: gradients, patterns and repeating
// icons. They paint only with the section's two glow tints, which every text
// colour is already checked against, so none of them can hide the words.
// Nothing is downloaded.

import { ICON_NAMES, icon } from './icons.js';

const gradient = (label, paint) => ({ label, group: 'Gradient', paint });
const pattern = (label, paint) => ({ label, group: 'Pattern', paint });

export const BACKGROUNDS = {
  rise: gradient('Rising glow', 'background:linear-gradient(0deg,var(--glow2),var(--glow1) 40%,transparent 80%)'),
  diagonal: gradient('Diagonal wash', 'background:linear-gradient(135deg,var(--glow1),transparent 45%,var(--glow2))'),
  aurora: gradient('Aurora', 'background:radial-gradient(45% 60% at 18% 20%,var(--glow1),transparent 70%),radial-gradient(40% 55% at 82% 30%,var(--glow2),transparent 70%),radial-gradient(55% 55% at 55% 95%,var(--glow1),transparent 72%)'),
  corner: gradient('Corner light', 'background:radial-gradient(90% 90% at 100% 0,var(--glow2),transparent 62%),radial-gradient(70% 80% at 0 100%,var(--glow1),transparent 62%)'),
  halo: gradient('Centre halo', 'background:radial-gradient(60% 75% at 50% 45%,var(--glow2),var(--glow1) 45%,transparent 75%)'),
  duotone: gradient('Two halves', 'background:linear-gradient(105deg,var(--glow1) 0 50%,var(--glow2) 50%)'),
  ribbons: gradient('Soft ribbons', 'background:linear-gradient(160deg,transparent 0 22%,var(--glow1) 22% 40%,transparent 40% 58%,var(--glow2) 58% 76%,transparent 76%)'),
  dusk: gradient('Dusk over hills', 'background:linear-gradient(180deg,transparent 0,var(--glow1) 52%,var(--glow2) 100%)'),
  night: gradient('Night sky with twinkling stars', 'background:radial-gradient(70% 55% at 50% 0,var(--glow1),transparent 75%)'),
  dots: pattern('Dots', 'background:radial-gradient(var(--glow2) 2.4px,transparent 2.8px) 0 0/1.5rem 1.5rem'),
  polka: pattern('Polka', 'background:radial-gradient(var(--glow1) 18%,transparent 19%) 0 0/4.5rem 4.5rem,radial-gradient(var(--glow2) 18%,transparent 19%) 2.25rem 2.25rem/4.5rem 4.5rem'),
  grid: pattern('Grid', 'background:linear-gradient(var(--glow1) 1.5px,transparent 1.5px) 0 0/2.75rem 2.75rem,linear-gradient(90deg,var(--glow1) 1.5px,transparent 1.5px) 0 0/2.75rem 2.75rem'),
  stripes: pattern('Diagonal stripes', 'background:repeating-linear-gradient(45deg,transparent 0 18px,var(--glow1) 18px 28px)'),
  pinstripe: pattern('Pinstripes', 'background:repeating-linear-gradient(90deg,transparent 0 22px,var(--glow2) 22px 24px)'),
  checks: pattern('Checks', 'background:conic-gradient(var(--glow1) 25%,transparent 0 50%,var(--glow1) 0 75%,transparent 0) 0 0/4rem 4rem'),
  gingham: pattern('Gingham', 'background:linear-gradient(90deg,var(--glow1) 50%,transparent 0) 0 0/3rem 3rem,linear-gradient(var(--glow2) 50%,transparent 0) 0 0/3rem 3rem;opacity:.75'),
  zigzag: pattern('Zigzag', 'background:linear-gradient(135deg,var(--glow1) 25%,transparent 25%) -1.25rem 0/2.5rem 2.5rem,linear-gradient(225deg,var(--glow1) 25%,transparent 25%) -1.25rem 0/2.5rem 2.5rem,linear-gradient(315deg,var(--glow1) 25%,transparent 25%) 0 0/2.5rem 2.5rem,linear-gradient(45deg,var(--glow1) 25%,transparent 25%) 0 0/2.5rem 2.5rem'),
  scallops: pattern('Scallops', 'background:radial-gradient(circle at 50% 100%,transparent 55%,var(--glow2) 56% 62%,transparent 63%) 0 0/3.5rem 1.75rem'),
  rings: pattern('Rings', 'background:repeating-radial-gradient(circle at 85% 15%,transparent 0 3rem,var(--glow2) 3rem calc(3rem + 3px))'),
  rays: pattern('Sunburst', 'background:repeating-conic-gradient(from 0deg at 50% 110%,var(--glow1) 0 5deg,transparent 5deg 12deg)'),
  confetti: pattern('Confetti', 'background:radial-gradient(circle,var(--glow2) 6px,transparent 7px) 0 0/7.5rem 6rem,linear-gradient(35deg,transparent 46%,var(--glow1) 46% 54%,transparent 54%) 2rem 1.5rem/5rem 7rem,radial-gradient(circle,var(--glow1) 4px,transparent 5px) 3.5rem 3rem/6rem 8.5rem'),
};
// A mask makes the crosses repeat cleanly.
const PLUS_TILE = '<path d="M20 12v16M12 20h16" stroke="#000" stroke-width="3" stroke-linecap="round"/>';

const dataUrl = (size, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`)}")`;
const stencil = (selector, tile) => `${selector}>i{-webkit-mask:${tile} repeat;mask:${tile} repeat}`;

// A stencil, so the crosses repeat cleanly.
BACKGROUNDS.plus = pattern('Plus signs', 'background:var(--glow2)');

/** One icon, drawn twice per tile at different angles. */
function iconTile(name) {
  const inner = icon(name).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/currentColor/g, '#000');
  const at = (x, y, turn) => `<g transform="translate(${x} ${y}) rotate(${turn} 16 16) scale(1.65)" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  return dataUrl(112, `${at(6, 8, -12)}${at(62, 64, 14)}`);
}

export const BACKGROUND_CHOICES = [
  ['', 'None'],
  ...Object.entries(BACKGROUNDS).map(([id, b]) => [id, `${b.group}: ${b.label}`]),
  ['icons', 'Repeating icons'],
];
export const BACKGROUND_ICONS = ICON_NAMES;

const HILLS = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1440 160' preserveAspectRatio='none'><path d='M0 78C90 52 170 96 270 92s150-52 262-38 168 62 292 54 190-62 306-54 196 54 310 38v68H0z'/></svg>")}")`;

/** The CSS for just the backgrounds a site uses. */
export function backgroundCss(sections) {
  const used = new Set();
  const icons = new Set();
  for (const s of sections) {
    if (s.bgDesign === 'icons') icons.add(s.bgIcon);
    else if (Object.hasOwn(BACKGROUNDS, s.bgDesign)) used.add(s.bgDesign);
  }
  const rules = [...used].map((id) => `.bgfx--${id}>i{${BACKGROUNDS[id].paint}}`);
  // The hills are cut from the page colour, so the words above stay clear.
  if (used.has('dusk')) rules.push(`.bgfx--dusk::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:clamp(3.5rem,11vw,9rem);background:var(--page-bg,var(--bg));-webkit-mask:${HILLS} bottom/100% 100% no-repeat;mask:${HILLS} bottom/100% 100% no-repeat}`);
  // Two sets of tiny stars that take turns to glow. Held still when asked for less motion.
  if (used.has('night')) {
    const stars = (...at) => at.map(([x, y, r]) => `radial-gradient(${r}px ${r}px at ${x}% ${y}%,var(--muted) 50%,transparent 55%)`).join(',');
    rules.push(`.bgfx--night::before,.bgfx--night::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.8}`);
    rules.push(`.bgfx--night::before{background:${stars([8, 14, 1], [21, 63, 1.5], [34, 28, 1], [47, 81, 1], [58, 18, 1.5], [71, 52, 1], [83, 9, 1], [92, 74, 1.5], [14, 88, 1], [64, 91, 1])};animation:night-a 7s ease-in-out infinite alternate}`);
    rules.push(`.bgfx--night::after{background:${stars([5, 47, 1], [17, 22, 1], [29, 94, 1.5], [41, 8, 1], [52, 57, 1], [66, 33, 1.5], [77, 84, 1], [88, 41, 1], [96, 19, 1], [38, 69, 1])};animation:night-b 9s ease-in-out infinite alternate}`);
    rules.push('@keyframes night-a{from{opacity:.25}to{opacity:.9}}@keyframes night-b{from{opacity:.9}to{opacity:.25}}@media (prefers-reduced-motion:reduce){.bgfx--night::before,.bgfx--night::after{animation:none}}');
  }
  if (used.has('plus')) rules.push(stencil('.bgfx--plus', dataUrl(40, PLUS_TILE)));
  if (icons.size) rules.push('.bgfx--icons>i{background:var(--glow2)}');
  for (const name of icons) if (ICON_NAMES.includes(name)) rules.push(stencil(`.bgfx--icon-${name}`, iconTile(name)));
  return rules.join('\n');
}

/** The layer a section draws behind its words, or ''. */
export function backgroundLayer(s) {
  const icons = s.bgDesign === 'icons';
  if (!(icons ? ICON_NAMES.includes(s.bgIcon) : Object.hasOwn(BACKGROUNDS, s.bgDesign))) return '';
  const name = icons ? `bgfx--icons bgfx--icon-${s.bgIcon}` : `bgfx--${s.bgDesign}`;
  const moving = s.bgEffect !== 'none' ? ` data-parallax="${s.bgEffect}"` : '';
  return `<div class="bgfx ${name}" aria-hidden="true"${moving}><i></i></div>`;
}
