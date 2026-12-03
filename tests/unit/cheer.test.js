// Holiday cheer: which days, what appears, and that visitors stay in charge.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { CHEER_CSS, CHEER_EFFECTS, CHEER_ORDER, OCCASIONS, cheerConfig, cheerMatches, cleanCheer, initCheer, nextCheerDay } from '../../engine/cheer.js';
import { createPage, createSection, normalizeSite } from '../../engine/model.js';

const on = (iso) => new Date(`${iso}T12:00:00`);
const is = (id, iso, extra = {}) => cheerMatches({ id, from: '', to: '', ...extra }, on(iso));

test('every occasion is complete and has a place in the order', () => {
  assert.deepEqual([...CHEER_ORDER].sort(), Object.keys(OCCASIONS).sort());
  for (const [id, o] of Object.entries(OCCASIONS)) {
    assert.ok(o.label && o.when && Object.hasOwn(CHEER_EFFECTS, o.effect), id);
    assert.ok(o.needsDates || nextCheerDay({ id }, on('2026-01-01')), `${id} comes round`);
  }
  for (const name of Object.keys(CHEER_EFFECTS)) if (name !== 'none') assert.ok(CHEER_CSS.includes(`cheer__sky--${name} `) || name === 'confetti', name);
});

test('fixed seasons, including ones that cross the new year', () => {
  for (const [id, yes, no] of [['winter', '2027-12-24', '2027-12-31'], ['newyear', '2028-01-01', '2028-01-03'], ['winterseason', '2028-02-29', '2027-03-01'], ['halloween', '2027-10-31', '2027-10-14'], ['july4', '2027-07-04', '2027-07-05'], ['valentine', '2027-02-14', '2027-02-15']]) {
    assert.ok(is(id, yes), `${id} ${yes}`);
    assert.ok(!is(id, no), `${id} ${no}`);
  }
});

test('moving holidays land on their published dates', () => {
  for (const [id, yes, no] of [
    ['easter', '2026-04-05', '2026-04-12'], ['easter', '2027-03-28', '2027-04-04'], ['easter', '2028-04-16', '2028-04-08'],
    ['thanksgiving', '2026-11-26', '2026-11-30'], ['thanksgiving', '2027-11-25', '2027-12-01'],
    ['lunar', '2026-02-17', '2026-02-14'], ['lunar', '2027-02-06', '2027-02-04'], ['lunar', '2028-01-26', '2028-02-12'],
    ['ramadan', '2027-02-20', '2027-04-01'], ['eid', '2026-03-20', '2026-03-25'], ['eid', '2027-03-10', '2027-03-15'],
    ['hanukkah', '2026-12-04', '2026-12-20'], ['hanukkah', '2027-12-28', '2027-12-20'],
  ]) {
    assert.ok(is(id, yes), `${id} ${yes}`);
    assert.ok(!is(id, no), `${id} ${no}`);
  }
  assert.ok(!is('diwali', '2026-11-08'), 'no dates, nothing shows');
  assert.ok(!is('custom', '2026-11-08'));
});

test('a browser without those calendars shows nothing rather than breaking', (t) => {
  t.mock.method(Intl, 'DateTimeFormat', () => {
    throw new RangeError('no calendar');
  });
  for (const id of ['lunar', 'ramadan', 'eid', 'hanukkah']) assert.equal(is(id, '2026-02-17'), false, id);
});

test('the owner’s own dates win: yearly, once, one day, or round the new year', () => {
  assert.ok(is('custom', '2030-05-02', { from: '05-01', to: '05-03' }));
  assert.ok(is('winter', '2030-07-01', { from: '07-01' }));
  assert.ok(!is('winter', '2030-12-24', { from: '07-01' }));
  assert.ok(is('custom', '2030-01-01', { from: '12-28', to: '01-02' }));
  assert.ok(is('diwali', '2026-11-08', { from: '2026-11-06', to: '2026-11-10' }));
  assert.ok(!is('diwali', '2027-11-08', { from: '2026-11-06', to: '2026-11-10' }));
  assert.ok(is('custom', '2026-11-06', { from: '2026-11-06', to: '11-10' }), 'a mixed range means that one day');
  assert.ok(!is('custom', '2026-11-07', { from: '2026-11-06', to: '11-10' }));
  assert.ok(is('custom', '2026-05-01', { from: '05-01', to: '2026-05-09' }));
  assert.equal(nextCheerDay({ id: 'custom', from: '2001-01-01', to: '' }, on('2026-01-01')), null);
});

test('saved settings are cleaned', () => {
  assert.deepEqual(cleanCheer(null), { mode: 'off', now: 'winter', lights: true, falling: true, greet: true, items: [] });
  const clean = cleanCheer({ mode: 'schedule', now: 'nope', lights: false, items: [null, { id: 'nope' }, { id: 'custom', from: '13-01', to: ' 05-03 ', greeting: 'x'.repeat(400), effect: 'lasers' }] });
  assert.equal(clean.now, 'winter');
  assert.equal(clean.lights, false);
  assert.deepEqual(clean.items, [{ id: 'custom', from: '', to: '05-03', greeting: 'x'.repeat(120), effect: '' }]);
  assert.deepEqual(normalizeSite({ cheer: { mode: 'on', now: 'eid' } }).cheer.now, 'eid');
});

test('the published config carries only what is needed, best match first', () => {
  assert.equal(cheerConfig(undefined), null);
  assert.equal(cheerConfig(cleanCheer({})), null);
  assert.equal(cheerConfig(cleanCheer({ mode: 'schedule', items: [{ id: 'diwali' }] })), null, 'no dates yet');
  const config = cheerConfig(cleanCheer({ mode: 'schedule', items: [{ id: 'winter' }, { id: 'newyear', greeting: 'Hi!' }, { id: 'custom', from: '12-24', effect: 'none' }] }), (s) => `<${s}>`);
  assert.deepEqual(config.items.map((x) => x.id), ['custom', 'newyear', 'winter']);
  assert.deepEqual(config.items.map((x) => x.greeting), ['', 'Hi!', '<Happy holidays!>']);
  assert.equal(config.items[0].effect, '');
  assert.equal(config.close, '<Turn off decorations>');
  const quiet = cheerConfig(cleanCheer({ mode: 'on', now: 'halloween', lights: false, falling: false, greet: false }));
  assert.deepEqual([quiet.always, quiet.items[0].garland, quiet.items[0].effect, quiet.items[0].greeting], [true, '', '', '']);
  const kept = cheerConfig(cleanCheer({ mode: 'on', now: 'winter', items: [{ id: 'winter', greeting: 'Mine' }] }));
  assert.equal(kept.items[0].greeting, 'Mine');
});

test('the greeting folds away after a few seconds, leaving the switch', () => {
  const t = visit();
  let fold;
  t.window.setTimeout = (fn, ms) => {
    fold = ms === 7000 ? fn : fold;
  };
  initCheer(t.window, party(), cheerMatches, on('2026-12-10'));
  fold();
  assert.ok(t.all('.cheer__note--bare button').length);
});

test('on a phone the greeting waits for a scroll, so it covers nothing at first', () => {
  const t = visit({ narrow: true });
  let fold;
  t.window.setTimeout = (fn) => {
    fold = fn;
  };
  let at = 0;
  Object.defineProperty(t.window, 'scrollY', { get: () => at });
  initCheer(t.window, party(), cheerMatches, on('2026-12-10'));
  const folded = () => t.all('.cheer__note--bare').length === 1;
  const scroll = (to) => {
    at = to;
    t.window.dispatchEvent(new t.window.Event('scroll'));
  };
  assert.ok(folded());
  scroll(100);
  assert.ok(folded());
  scroll(500);
  assert.ok(!folded());
  fold();
  assert.ok(folded());
  scroll(900);
  assert.ok(folded(), 'it only says hello once');
});

test('a page can ask for no decorations', () => {
  const t = visit();
  t.window.document.body.className = 'no-cheer';
  initCheer(t.window, party(), cheerMatches, on('2026-12-10'));
  assert.equal(t.all('.cheer').length, 0);
});

function visit({ calm = false, narrow = false, storage = true } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.net/' });
  const { window } = dom;
  window.matchMedia = (q) => ({ matches: (calm && q.includes('reduced-motion')) || (narrow && q.includes('max-width')) });
  if (!storage) Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } });
  const all = (s) => [...window.document.querySelectorAll(s)];
  const close = () => all('.cheer__note button')[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return { window, all, close };
}
const party = (extra = {}) => cheerConfig(cleanCheer({ mode: 'schedule', items: [{ id: 'winter' }], ...extra }));

test('decorations appear in season, are hidden from screen readers and switch off for good', () => {
  const t = visit();
  const nothing = initCheer(t.window, party(), cheerMatches, on('2026-07-01'));
  nothing();
  assert.equal(t.all('.cheer').length, 0, 'out of season');
  initCheer(t.window, party(), cheerMatches, on('2026-12-10'));
  assert.equal(t.all('.cheer__garland i').length, 26);
  assert.equal(t.all('.cheer__sky b').length, 30);
  assert.equal(t.all('.cheer__art')[0].getAttribute('aria-hidden'), 'true');
  assert.equal(t.all('.cheer__note span')[0].textContent, 'Happy holidays!');
  assert.equal(t.all('.cheer__note button')[0].getAttribute('aria-label'), 'Turn off decorations');
  assert.equal(t.all('aside.cheer__note')[0].getAttribute('aria-label'), 'Happy holidays!');
  t.close();
  assert.equal(t.all('.cheer').length, 0);
  initCheer(t.window, party(), cheerMatches, on('2026-12-11'))();
  assert.equal(t.all('.cheer').length, 0, 'stays off this year');
  initCheer(t.window, party(), cheerMatches, on('2027-12-11'));
  assert.equal(t.all('.cheer').length, 1, 'back next year');
});

test('less motion means nothing drifts; phones get fewer; blocked storage is fine', () => {
  const calm = visit({ calm: true });
  initCheer(calm.window, party(), cheerMatches, on('2026-12-10'));
  assert.equal(calm.all('.cheer__sky').length, 0);
  assert.ok(calm.all('.cheer__garland').length);
  const phone = visit({ narrow: true, storage: false });
  initCheer(phone.window, party({ greet: false }), cheerMatches, on('2026-12-10'));
  assert.equal(phone.all('.cheer__sky b').length, 14);
  assert.ok(phone.all('.cheer__note--bare').length);
  phone.close();
  assert.equal(phone.all('.cheer').length, 0);
});

test('switched on by hand shows today whatever the date; previews remember nothing', () => {
  const t = visit();
  const config = { ...cheerConfig(cleanCheer({ mode: 'on', now: 'custom', lights: false, falling: false })), remember: false };
  const down = initCheer(t.window, config, cheerMatches);
  assert.equal(t.all('.cheer__garland, .cheer__sky').length, 0);
  t.close();
  initCheer(t.window, config, cheerMatches);
  assert.equal(t.all('.cheer').length, 1);
  down();
});

test('a site includes cheer only when it is switched on', async () => {
  const site = (cheer) => normalizeSite({ cheer, meta: { language: 'de' }, pages: [createPage('Home', [createSection('text', { heading: 'a' })])] });
  const read = async () => null;
  const text = async (s) => {
    const { files } = await buildSite(s, { read });
    return [...files].filter(([n]) => n.startsWith('assets/')).map(([, v]) => String(v)).join('\n');
  };
  const off = await text(site({ mode: 'off' }));
  assert.ok(!off.includes('initCheer') && !off.includes('cheer__sky'));
  const live = await text(site({ mode: 'on', now: 'winter' }));
  assert.ok(live.includes('initCheer(window, {') && live.includes('cheer__sky--snow') && live.includes('cheerMatches'));
  // The shipped script runs as it is.
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.net/', runScripts: 'outside-only' });
  dom.window.matchMedia = () => ({ matches: false });
  const { files } = await buildSite(site({ mode: 'on', now: 'winter' }), { read });
  dom.window.eval(String([...files].find(([n]) => n.endsWith('.js'))[1]));
  assert.equal(dom.window.document.querySelectorAll('.cheer__sky b').length, 30);
});

test('a site saved while it had the removed Pride occasion still loads, and shows no cheer for it', () => {
  assert.equal('pride' in OCCASIONS, false);
  assert.equal(CHEER_ORDER.includes('pride'), false);
  // In a calendar: that entry is left out, the others stay.
  const calendar = cleanCheer({ mode: 'schedule', items: [{ id: 'pride' }, { id: 'halloween' }] });
  assert.deepEqual(calendar.items.map((x) => x.id), ['halloween']);
  assert.equal(cheerConfig(cleanCheer({ mode: 'schedule', items: [{ id: 'pride' }] })), null);
  // Switched on by hand: off, not a different occasion put up instead.
  const manual = cleanCheer({ mode: 'on', now: 'pride' });
  assert.equal(manual.mode, 'off');
  assert.equal(cheerConfig(manual), null);
  assert.equal(normalizeSite({ cheer: { mode: 'on', now: 'pride', items: [{ id: 'pride' }] } }).cheer.mode, 'off');
});
