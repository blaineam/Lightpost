// Holiday cheer: lights, falling shapes and a short greeting for the seasons.
//
// A static site has no server to flip a switch, so each visitor's browser looks
// at its own calendar. Moving dates are worked out rather than listed: Easter
// by its rule, the others with the calendars built into browsers.
//
// Decorations never take clicks, never push the page around, stay still for
// visitors who prefer less motion, and can always be switched off.

/**
 * name, greeting, what drifts, what hangs along the top, and colours.
 * `when` is only for showing the owner; cheerMatches() decides.
 */
export const OCCASIONS = {
  newyear: { label: 'New Year', when: 'Dec 31 to Jan 2', greeting: 'Happy New Year!', effect: 'confetti', garland: 'lights', colors: ['#ffd166', '#ef476f', '#4cc9f0', '#b388ff'] },
  lunar: { label: 'Lunar New Year', when: 'the first 15 days of the lunar year', greeting: 'Happy Lunar New Year!', effect: 'lanterns', garland: 'lanterns', colors: ['#d62828', '#f77f00', '#fcbf49'] },
  valentine: { label: 'Valentine’s Day', when: 'Feb 7 to 14', greeting: 'Happy Valentine’s Day!', effect: 'hearts', garland: 'bunting', colors: ['#e5383b', '#ff758f', '#ffb3c1'] },
  stpatrick: { label: 'St Patrick’s Day', when: 'Mar 14 to 17', greeting: 'Happy St Patrick’s Day!', effect: 'clovers', garland: 'bunting', colors: ['#2b9348', '#55a630', '#aacc00'] },
  easter: { label: 'Easter', when: 'the week up to Easter Monday', greeting: 'Happy Easter!', effect: 'petals', garland: 'bunting', colors: ['#b5e48c', '#ffc8dd', '#bde0fe', '#fff1a8'] },
  ramadan: { label: 'Ramadan', when: 'the month of Ramadan (can differ by a day)', greeting: 'Ramadan Mubarak!', effect: 'crescents', garland: 'lights', colors: ['#ffd166', '#f4a261', '#e9c46a'] },
  eid: { label: 'Eid al-Fitr', when: 'three days after Ramadan (can differ by a day)', greeting: 'Eid Mubarak!', effect: 'crescents', garland: 'lanterns', colors: ['#2a9d8f', '#e9c46a', '#f4a261'] },
  spring: { label: 'Spring', when: 'Mar 20 to Apr 30', greeting: 'Hello, spring!', effect: 'petals', garland: '', colors: ['#ffafcc', '#ffc8dd', '#ffe5ec'] },
  july4: { label: 'US Independence Day', when: 'Jul 1 to 4', greeting: 'Happy Fourth of July!', effect: 'stars', garland: 'bunting', colors: ['#bf0a30', '#f1f1f1', '#1d4ed8'] },
  summer: { label: 'Summer', when: 'Jun 21 to Aug 31', greeting: 'Happy summer!', effect: 'fireflies', garland: 'lights', colors: ['#ffe066', '#fff3b0', '#d9ed92'] },
  halloween: { label: 'Halloween', when: 'Oct 15 to 31', greeting: 'Happy Halloween!', effect: 'bats', garland: 'lights', colors: ['#ff7b00', '#9d4edd', '#70e000'] },
  thanksgiving: { label: 'US Thanksgiving', when: 'November, up to Thanksgiving weekend', greeting: 'Happy Thanksgiving!', effect: 'leaves', garland: 'bunting', colors: ['#bc6c25', '#dda15e', '#9b2226', '#ca6702'] },
  autumn: { label: 'Autumn', when: 'Sep 22 to Nov 30', greeting: 'Hello, autumn!', effect: 'leaves', garland: '', colors: ['#bc6c25', '#e09f3e', '#9e2a2b'] },
  hanukkah: { label: 'Hanukkah', when: 'the eight days of Hanukkah', greeting: 'Happy Hanukkah!', effect: 'stars', garland: 'lights', colors: ['#4895ef', '#e0f2ff', '#ffd166'] },
  diwali: { label: 'Diwali', when: 'the dates you enter', greeting: 'Happy Diwali!', effect: 'fireflies', garland: 'lanterns', colors: ['#ffb703', '#fb8500', '#e63946'], needsDates: true },
  winter: { label: 'Winter holidays', when: 'Dec 1 to 30', greeting: 'Happy holidays!', effect: 'snow', garland: 'lights', colors: ['#ff4d4d', '#3ddc84', '#ffd166', '#4cc9f0', '#ff70d1'] },
  winterseason: { label: 'Winter', when: 'Dec 1 to the end of February', greeting: 'Stay warm!', effect: 'snow', garland: '', colors: ['#e8f1ff'] },
  custom: { label: 'Your own occasion', when: 'the dates you enter', greeting: '', effect: 'confetti', garland: 'bunting', colors: [], needsDates: true },
};

export const CHEER_EFFECTS = {
  snow: 'Snow', confetti: 'Confetti', hearts: 'Hearts', petals: 'Petals', leaves: 'Leaves', stars: 'Stars',
  clovers: 'Clovers', lanterns: 'Rising lanterns', fireflies: 'Fireflies', bats: 'Bats', crescents: 'Crescent moons', none: 'Nothing moving',
};

/** When several are chosen and overlap, the first in this order wins. */
export const CHEER_ORDER = ['custom', 'newyear', 'lunar', 'valentine', 'stpatrick', 'easter', 'eid', 'july4', 'diwali', 'hanukkah', 'halloween', 'thanksgiving', 'ramadan', 'winter', 'spring', 'summer', 'autumn', 'winterseason'];

/**
 * Is `date` (a Date, read in the visitor's own time zone) part of an occasion?
 * Dates the owner typed ('12-24' every year, or '2026-11-08' once) replace the
 * usual ones. Runs in the browser as is, so it uses nothing from outside.
 */
export function cheerMatches(item, date) {
  const pad = (n) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const monthDay = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const within = (from, to) => (from <= to ? monthDay >= from && monthDay <= to : monthDay >= from || monthDay <= to);
  if (item.from) {
    const to = item.to || item.from;
    if (item.from.length === 10) {
      const today = `${year}-${monthDay}`;
      return today >= item.from && today <= (to.length === 10 ? to : item.from);
    }
    return within(item.from, to.length === 5 ? to : item.from);
  }
  const noon = (days) => new Date(year, date.getMonth(), date.getDate() + days, 12);
  const calendar = (name, day, month) => {
    try {
      const parts = new Intl.DateTimeFormat(`en-US-u-ca-${name}`, { day: 'numeric', month }).formatToParts(day);
      const read = (type) => parts.find((p) => p.type === type)?.value ?? '';
      return { month: read('month'), day: Number(read('day')) };
    } catch {
      return { month: '', day: 0 };
    }
  };
  const fixed = {
    newyear: ['12-31', '01-02'], valentine: ['02-07', '02-14'], stpatrick: ['03-14', '03-17'], spring: ['03-20', '04-30'],
    july4: ['07-01', '07-04'], summer: ['06-21', '08-31'], halloween: ['10-15', '10-31'],
    autumn: ['09-22', '11-30'], winter: ['12-01', '12-30'], winterseason: ['12-01', '02-29'],
  }[item.id];
  if (fixed) return within(fixed[0], fixed[1]);
  if (item.id === 'easter') {
    // The Gregorian rule (Meeus/Jones/Butcher).
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const sunday = new Date(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 12);
    const away = Math.round((noon(0) - sunday) / 864e5);
    return away >= -7 && away <= 1;
  }
  if (item.id === 'thanksgiving') {
    // The fourth Thursday of November, plus its weekend.
    const fourth = 1 + ((4 - new Date(year, 10, 1).getDay() + 7) % 7) + 21;
    return date.getMonth() === 10 && date.getDate() <= fourth + 3;
  }
  if (item.id === 'lunar') {
    // The eve is part of the party, and covers new moons right at midnight.
    return [0, 1].some((ahead) => {
      const lunar = calendar('chinese', noon(ahead), 'numeric');
      return lunar.month === '1' && lunar.day >= 1 && lunar.day <= (ahead ? 1 : 15);
    });
  }
  if (item.id === 'ramadan') return calendar('islamic-umalqura', noon(0), 'numeric').month === '9';
  if (item.id === 'eid') {
    const hijri = calendar('islamic-umalqura', noon(0), 'numeric');
    return hijri.month === '10' && hijri.day <= 3;
  }
  if (item.id === 'hanukkah') {
    // It begins at sundown the evening before, so that day counts too.
    for (let back = -1; back < 8; back += 1) {
      const hebrew = calendar('hebrew', noon(-back), 'long');
      if (hebrew.month === 'Kislev' && hebrew.day === 25) return true;
    }
  }
  return false;
}

/** The first day on or after `start` that an occasion covers, or null. */
export function nextCheerDay(item, start = new Date()) {
  for (let i = 0; i < 400; i += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12);
    if (cheerMatches(item, day)) return day;
  }
  return null;
}

const DATE = /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Clean the settings saved with a website. */
export function cleanCheer(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const words = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const date = (v) => (DATE.test(String(v ?? '').trim()) ? String(v).trim() : '');
  const items = (Array.isArray(c.items) ? c.items : [])
    .filter((x) => x && Object.hasOwn(OCCASIONS, x.id))
    .slice(0, 40)
    .map((x) => ({ id: x.id, from: date(x.from), to: date(x.to), greeting: words(x.greeting, 120), effect: Object.hasOwn(CHEER_EFFECTS, x.effect) ? x.effect : '' }));
  // An occasion that no longer exists (one switched on by hand) turns the decorations off rather than
  // putting up a different one. Occasions in a calendar that no longer exist are simply left out above.
  const gone = c.mode === 'on' && !Object.hasOwn(OCCASIONS, c.now);
  return {
    // off, on a calendar, or one occasion switched on by hand
    mode: ['schedule', 'on'].includes(c.mode) && !gone ? c.mode : 'off',
    now: Object.hasOwn(OCCASIONS, c.now) ? c.now : 'winter',
    lights: c.lights !== false,
    falling: c.falling !== false,
    greet: c.greet !== false,
    items,
  };
}

/**
 * What the published page needs, or null when there is nothing to show.
 * @param {(text: string) => string} t words in the website's language
 */
export function cheerConfig(cheer, t = (s) => s) {
  if (!cheer || cheer.mode === 'off') return null;
  const chosen = cheer.mode === 'on'
    ? [cheer.items.find((x) => x.id === cheer.now) ?? { id: cheer.now, from: '', to: '', greeting: '', effect: '' }]
    : cheer.items.filter((x) => !OCCASIONS[x.id].needsDates || x.from);
  const items = chosen
    .sort((a, b) => CHEER_ORDER.indexOf(a.id) - CHEER_ORDER.indexOf(b.id))
    .map((x) => {
      const base = OCCASIONS[x.id];
      const effect = x.effect || base.effect;
      return {
        id: x.id,
        from: x.from,
        to: x.to,
        greeting: cheer.greet ? x.greeting || (base.greeting && t(base.greeting)) : '',
        effect: cheer.falling && effect !== 'none' ? effect : '',
        garland: cheer.lights ? base.garland : '',
        colors: base.colors,
      };
    });
  return items.length ? { always: cheer.mode === 'on', items, close: t('Turn off decorations') } : null;
}

/**
 * Put up today's decorations. Runs in the browser as is.
 * @returns {() => void} takes them down again
 */
export function initCheer(window, config, matches, today = new Date()) {
  const { document } = window;
  const item = config.always ? config.items[0] : config.items.find((x) => matches(x, today));
  if (!item || document.body.classList.contains('no-cheer')) return () => {};
  const key = `porchlight-cheer-${item.id}-${today.getFullYear()}`;
  const remember = config.remember !== false;
  try {
    if (remember && window.localStorage.getItem(key) === 'off') return () => {};
  } catch {
    // Private windows may refuse storage; the decorations simply return.
  }
  const make = (tag, className, parent) => {
    const el = document.createElement(tag);
    el.className = className;
    parent?.append(el);
    return el;
  };
  const root = make('div', `cheer cheer--${item.id}`, document.body);
  const art = make('div', 'cheer__art', root);
  art.setAttribute('aria-hidden', 'true');
  const color = (i) => item.colors[i % item.colors.length] || 'currentColor';
  const small = window.matchMedia?.('(max-width: 640px)').matches;
  if (item.garland) {
    const garland = make('div', `cheer__garland cheer__garland--${item.garland}`, art);
    const bar = document.querySelector('.site-header');
    if (bar?.offsetHeight) garland.style.setProperty('--top', `${bar.offsetHeight}px`);
    const count = small ? 11 : 26;
    for (let i = 0; i < count; i += 1) {
      const bulb = make('i', '', garland);
      bulb.style.setProperty('--c', color(i));
      // Each hangs along a gentle swag.
      bulb.style.setProperty('--drop', `${Math.round(Math.abs(Math.sin((i / count) * Math.PI * 4)) * 24)}px`);
      bulb.style.setProperty('--delay', `${((i * 7) % 11) / 4}s`);
    }
  }
  if (item.effect && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    const count = small ? 14 : 30;
    const sky = make('div', `cheer__sky cheer__sky--${item.effect}`, art);
    // A steady scatter: the same every visit, with no two alike side by side.
    const spread = (i, salt) => ((i * 61 + salt * 37) % 101) / 101;
    for (let i = 0; i < count; i += 1) {
      const bit = make('b', '', sky);
      bit.style.setProperty('--x', `${Math.round(((i + spread(i, 1)) / count) * 100)}%`);
      bit.style.setProperty('--y', `${Math.round(spread(i, 5) * 100)}%`);
      bit.style.setProperty('--size', `${(0.5 + spread(i, 2) * 0.7).toFixed(2)}rem`);
      bit.style.setProperty('--time', `${(9 + spread(i, 3) * 12).toFixed(1)}s`);
      bit.style.setProperty('--delay', `-${(spread(i, 4) * 20).toFixed(1)}s`);
      bit.style.setProperty('--c', color(i));
    }
  }
  const down = () => root.remove();
  // A named landmark, so screen reader users can find it and switch it off.
  const note = make('aside', `cheer__note${item.greeting ? '' : ' cheer__note--bare'}`, root);
  note.setAttribute('aria-label', item.greeting || config.close);
  if (item.greeting) make('span', '', note).textContent = item.greeting;
  // The greeting folds away by itself, so it never sits over a button for long.
  const fold = () => window.setTimeout(() => note.classList.add('cheer__note--bare'), 7000);
  if (item.greeting && small && window.scrollY < 320) {
    // A phone's first screen has no room to spare: say hello after a scroll.
    note.classList.add('cheer__note--bare');
    const hello = () => {
      if (window.scrollY < 320) return;
      window.removeEventListener('scroll', hello);
      note.classList.remove('cheer__note--bare');
      fold();
    };
    window.addEventListener('scroll', hello, { passive: true });
  } else if (item.greeting) fold();
  const close = make('button', '', note);
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', config.close);
  close.title = config.close;
  close.addEventListener('click', () => {
    try {
      if (remember) window.localStorage.setItem(key, 'off');
    } catch {
      // Still taken down for this visit.
    }
    down();
  });
  return down;
}

const SHAPES = {
  hearts: 'M12 21s-9-5.6-9-11.6A4.9 4.9 0 0 1 12 6.7a4.9 4.9 0 0 1 9 2.7C21 15.4 12 21 12 21z',
  petals: 'M12 2c5 4 7 9 4 14-1.500 2.600-4 4-4 6 0-2-2.500-3.400-4-6C5 11 7 6 12 2z',
  leaves: 'M20 3C9 3 4 9 4 15c0 1.600.4 3 1 4l-2 2 1 1 2-2c1 .6 2.400 1 4 1 7 0 11-7 10-18zM7 17c2-5 5-8 9-10-3 3-6 6-7.500 11z',
  stars: 'm12 2 2.900 6.600 7.100.7-5.400 4.700 1.600 7-6.200-3.700L5.800 21l1.600-7L2 9.300l7.100-.7z',
  clovers: 'M12 11a4 4 0 1 1 1-1 4 4 0 1 1-1 4 4 4 0 1 1-1-1 4 4 0 1 1 1-2zm0 2 2 9h-2z',
  bats: 'M12 8l1.500-2 .5 2.500c2-2 5-2.500 9-1.500-2 1-2.500 3-2 5-2-1-3.500 0-4 2-1-1.500-2.500-1.500-3.500 0-.2-1-.8-1.500-1.500-1.500s-1.300.5-1.500 1.500c-1-1.500-2.500-1.500-3.500 0-.5-2-2-3-4-2 .5-2 0-4-2-5 4-1 7-.5 9 1.500l.5-2.500z',
  crescents: 'M15 3a9.500 9.500 0 1 0 6 15.500A8 8 0 0 1 15 3z',
};

const mask = (path) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${path}"/></svg>`)}")`;

export const CHEER_CSS = `
.cheer__art{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:60}
.cheer__garland{position:absolute;inset:var(--top,0) 0 auto;height:2.6rem;display:flex;justify-content:space-around;align-items:flex-start}
.cheer__garland::before{content:"";position:absolute;inset:0 0 auto;height:2px;background:rgba(40,40,40,.55)}
.cheer__garland i{display:block;margin-top:var(--drop);width:.7rem;height:1rem;background:var(--c)}
.cheer__garland--lights i{border-radius:50% 50% 50% 50%/40% 40% 60% 60%;box-shadow:0 0 .9rem .3rem var(--c);animation:cheer-twinkle 2.8s var(--delay) ease-in-out infinite}
.cheer__garland--lanterns i{width:.95rem;height:1.15rem;border-radius:45%;box-shadow:0 0 .7rem var(--c),inset 0 -.25rem .3rem rgba(0,0,0,.2);animation:cheer-sway 4s var(--delay) ease-in-out infinite;transform-origin:50% -1rem}
.cheer__garland--bunting i{width:1.1rem;height:1.2rem;margin-top:0;clip-path:polygon(0 0,100% 0,50% 100%)}
.cheer__sky{position:absolute;inset:0}
.cheer__sky b{position:absolute;left:var(--x);top:-2rem;width:var(--size);height:var(--size);background:var(--c);opacity:.75;animation:cheer-fall var(--time) var(--delay) linear infinite}
.cheer__sky--snow b{border-radius:50%;width:calc(var(--size) * .55);height:calc(var(--size) * .55);background:#fff;box-shadow:0 0 .25rem rgba(90,120,170,.75)}
.cheer__sky--confetti b{height:calc(var(--size) * .45);animation-name:cheer-tumble}
${Object.entries(SHAPES).map(([name, path]) => `.cheer__sky--${name} b{-webkit-mask:${mask(path)} center/contain no-repeat;mask:${mask(path)} center/contain no-repeat;width:calc(var(--size) * 1.25);height:calc(var(--size) * 1.25)}`).join('\n')}
.cheer__sky--lanterns b{top:auto;bottom:-2rem;width:var(--size);height:calc(var(--size) * 1.3);border-radius:45%;box-shadow:0 0 .8rem var(--c);animation-name:cheer-rise;animation-duration:calc(var(--time) * 1.8)}
.cheer__sky--fireflies b{top:var(--y);width:.3rem;height:.3rem;border-radius:50%;box-shadow:0 0 .6rem .2rem var(--c);animation-name:cheer-drift;animation-timing-function:ease-in-out}
.cheer__sky--bats b{top:calc(var(--y) * .7);width:calc(var(--size) * 2);animation-name:cheer-flit;animation-timing-function:ease-in-out}
.cheer__sky--bats b:nth-child(n+11){display:none}
.cheer__note{position:fixed;right:1rem;bottom:1rem;z-index:61;display:flex;align-items:center;gap:.6rem;max-width:calc(100% - 2rem);padding:.35rem .4rem .35rem 1rem;border-radius:999px;background:var(--surface);color:var(--text);border:1px solid var(--line);box-shadow:0 10px 30px -12px rgba(0,0,0,.45);font-weight:600;font-size:.95rem}
.cheer__note--bare{padding-left:.4rem}
.cheer__note--bare span{display:none}
.cheer__note button{flex:0 0 auto;width:2rem;height:2rem;border:0;border-radius:50%;background:transparent;color:inherit;font-size:1.3rem;line-height:1;cursor:pointer}
.cheer__note button:hover{background:var(--line)}
.has-actionbar .cheer__note{bottom:5.5rem}
@keyframes cheer-twinkle{50%{opacity:.45;box-shadow:0 0 .2rem var(--c)}}
@keyframes cheer-sway{50%{transform:rotate(7deg)}}
@keyframes cheer-fall{from{transform:translate3d(0,0,0) rotate(0)}50%{transform:translate3d(2.5rem,55vh,0) rotate(180deg)}to{transform:translate3d(-1rem,112vh,0) rotate(360deg)}}
@keyframes cheer-tumble{from{transform:translate3d(0,0,0) rotate3d(1,1,.4,0)}to{transform:translate3d(3rem,112vh,0) rotate3d(1,1,.4,1080deg)}}
@keyframes cheer-rise{from{transform:translate3d(0,0,0)}50%{transform:translate3d(1.5rem,-58vh,0)}to{transform:translate3d(-.5rem,-118vh,0)}}
@keyframes cheer-drift{0%,100%{transform:translate3d(0,0,0);opacity:.15}35%{transform:translate3d(2rem,-2.5rem,0);opacity:.9}70%{transform:translate3d(-1.5rem,1rem,0);opacity:.4}}
@keyframes cheer-flit{0%,100%{transform:translate3d(0,0,0) scaleY(1)}25%{transform:translate3d(6rem,-1.5rem,0) scaleY(.7)}50%{transform:translate3d(11rem,1rem,0) scaleY(1)}75%{transform:translate3d(4rem,2rem,0) scaleY(.7)}}
@media (prefers-reduced-motion:reduce){.cheer__garland i{animation:none!important}}
@media print{.cheer{display:none}}
`;
