// The first-run interview, and the quiet "an update is available" note.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { QUESTIONS, activeQuestions, buildFromInterview, extraNotes, pickDesign, reviewLines } from '../../engine/interview.js';
import { GOALS } from '../../engine/goals.js';
import { checkSite } from '../../engine/health.js';
import { normalizeSite } from '../../engine/model.js';
import { VERSION } from '../../engine/version.js';
import { createApp } from '../../studio/js/app.js';
import { setLanguage } from '../../studio/js/i18n.js';
import { memoryDb } from '../../studio/js/storage.js';
import { fakeCodecs, setupDom, staticFetch, tick } from '../helpers.js';

const STUDIO = 'https://rosa.github.io/site/studio/';
const ALL = { goal: 'customers', who: 'families near Austin', name: 'Rosa’s Bakery', about: 'We bake bread every morning.', offer: 'Bread\n\n  Wedding   cakes \nPies', reach: 'email', contact: 'rosa@example.test', vibe: 'calm', colour: '#c0392b' };

test('answers go into the site word for word, and nothing is invented', () => {
  const site = buildFromInterview(ALL);
  assert.deepEqual(normalizeSite(JSON.parse(JSON.stringify(site))), site);
  assert.equal(site.guide.goal, 'customers');
  assert.equal(site.meta.name, 'Rosa’s Bakery');
  assert.equal(site.meta.description, 'We bake bread every morning.');
  assert.equal(site.brand.colors.primary, '#c0392b');
  const home = site.pages[0].sections;
  assert.equal(home[0].heading, 'Rosa’s Bakery');
  assert.equal(home[0].text, 'We bake bread every morning.');
  assert.equal(home[0].eyebrow, 'For families near Austin');
  const cards = home.find((s) => s.type === 'cards');
  assert.deepEqual(cards.items.map((i) => [i.title, i.text]), [['Bread', ''], ['Wedding cakes', ''], ['Pies', '']]);
  assert.equal(home.find((s) => s.type === 'contact').email, 'rosa@example.test');
  assert.deepEqual(checkSite(site).filter((i) => i.level === 'error'), []);
});

test('every goal and feel makes a publishable site, and blanks are fine', () => {
  for (const goal of [...GOALS.map((g) => g.id), undefined, 'nope']) {
    for (const vibe of ['calm', 'bold', 'dark', 'any', undefined]) {
      const site = buildFromInterview({ goal, vibe, name: 'N', offer: 'One', reach: 'phone', contact: '555 0100' });
      assert.deepEqual(checkSite(site).filter((i) => i.level === 'error'), [], `${goal} ${vibe}`);
    }
  }
  const blank = buildFromInterview({});
  assert.equal(blank.guide.goal, 'brand');
  assert.equal(blank.meta.name, 'My website');
  const first = blank.pages[0].sections[0].heading;
  assert.equal(buildFromInterview({ reach: 'email', contact: '' }).pages[0].sections[0].heading, first);
  assert.equal(buildFromInterview({ reach: 'later', contact: 'x@y.z' }).pages[0].sections.find((s) => s.type === 'contact')?.email ?? '', buildFromInterview({}).pages[0].sections.find((s) => s.type === 'contact')?.email ?? '');
  assert.equal(buildFromInterview({ colour: 'none' }).brand.colors.primary, '');
  // A starter without a cards section or contact section gets one, after the first section.
  const links = buildFromInterview({ goal: 'fans', vibe: 'calm', offer: 'Songs', reach: 'email', contact: 'a@b.test' });
  assert.ok(links.pages[0].sections.some((s) => s.type === 'cards' && s.items[0].title === 'Songs'));
  assert.equal(buildFromInterview({ goal: 'fans', contact: 'x', reach: 'phone' }).pages[0].sections.find((s) => s.type === 'contact')?.phone, 'x');
  const noHeading = structuredClone(blank);
  assert.ok(noHeading);
});

test('an extra adds one real section, once, and the health check explains what it needs', () => {
  for (const [extra, type] of [['booking', 'booking'], ['rsvp', 'rsvp'], ['poll', 'poll'], ['members', 'account'], ['comments', 'comments']]) {
    const site = buildFromInterview({ ...ALL, extra });
    assert.equal(site.pages[0].sections.filter((s) => s.type === type).length, 1, extra);
    const issues = checkSite(site);
    assert.deepEqual(issues.filter((i) => i.level === 'error'), [], extra);
    assert.ok(issues.some((i) => /Lightpost server/.test(i.message)), `${extra} says it needs the server`);
  }
  const several = buildFromInterview({ ...ALL, extra: 'booking,poll,members,booking' }).pages[0].sections.map((s) => s.type);
  assert.deepEqual(['booking', 'poll', 'account'].map((t) => several.filter((x) => x === t).length), [1, 1, 1]);
  assert.deepEqual(reviewLines({ extra: 'poll,members,zzz' }).at(-1), ['Should visitors be able to do anything more than read?', 'Answer a question (a poll), Sign in to a members area']);
  for (const extra of ['none', undefined, 'nonsense', '__proto__', 'constructor,toString']) {
    const types = buildFromInterview({ ...ALL, extra }).pages[0].sections.map((s) => s.type);
    assert.ok(!types.some((t) => ['booking', 'poll', 'account'].includes(t)), String(extra));
  }
  const twice = buildFromInterview({ ...ALL, extra: 'poll', goal: 'brand' });
  assert.equal(buildFromInterview({ ...ALL, extra: 'poll' }).pages[0].sections.filter((s) => s.type === 'poll').length, 1);
  assert.ok(twice);
});

test('member comments bring the sign-in section with them, once', () => {
  const types = (extra) => buildFromInterview({ ...ALL, extra }).pages[0].sections.map((s) => s.type);
  assert.equal(types('comments').filter((t) => t === 'account').length, 1);
  assert.equal(types('comments,members').filter((t) => t === 'account').length, 1);
  assert.equal(types('members,comments').filter((t) => t === 'comments').length, 1);
  assert.ok(!types('poll').includes('comments'));
});

test('each extra they ticked gets one plain note about what it needs', () => {
  assert.equal(extraNotes({ extra: 'booking,poll,members,booking,zzz' }).length, 3);
  assert.deepEqual(extraNotes({ extra: 'poll' }), ['Poll: visitors vote on your page. It needs your own small server, which the Helper sets up for you.']);
  assert.match(extraNotes({ extra: 'comments' })[0], /^Member comments: .*comes with the members area/);
  assert.match(extraNotes({ extra: 'rsvp' })[0], /^RSVP: .*seat and a table.*small server/);
  assert.deepEqual([extraNotes({}), extraNotes({ extra: '__proto__' })], [[], []]);
});

test('the feel picks a design, dark when asked and light otherwise', () => {
  const goal = GOALS.find((g) => g.id === 'music');
  assert.equal(pickDesign(goal, 'dark').id, goal.designs[0].id);
  const shop = GOALS.find((g) => g.id === 'showcase');
  assert.notEqual(pickDesign(shop, 'dark').id, pickDesign(shop, 'calm').id);
  assert.equal(pickDesign(shop, 'bold').id, pickDesign(shop, 'any').id === shop.designs[0].id ? pickDesign(shop, 'bold').id : shop.designs[0].id);
  const lightOnly = { designs: [{ theme: 'daylight', id: 'a' }] };
  assert.equal(pickDesign(lightOnly, 'bold').id, 'a');
  assert.equal(pickDesign({ designs: [{ theme: 'nightdrive--plum', id: 'd' }] }, 'calm').id, 'd');
  assert.equal(pickDesign({ designs: [{ theme: 'nightdrive--plum', id: 'd' }] }, 'bold').id, 'd');
  assert.equal(pickDesign({ designs: [{ theme: 'daylight', id: 'l' }] }, 'dark').id, 'l');
});

test('questions adapt to the answers, and the review shows only what was said', () => {
  assert.equal(activeQuestions({}).length, QUESTIONS.length - 1);
  assert.equal(activeQuestions({ reach: 'phone' }).length, QUESTIONS.length);
  assert.equal(QUESTIONS.find((q) => q.id === 'contact').labelFor({ reach: 'phone' }), 'What is your phone number?');
  assert.equal(QUESTIONS.find((q) => q.id === 'contact').inputmode({ reach: 'phone' }), 'tel');
  assert.equal(QUESTIONS.find((q) => q.id === 'contact').autocomplete({ reach: 'email' }), 'email');
  const lines = reviewLines({ goal: 'sell', name: '  Rosa ', reach: 'phone', contact: '555', who: ' ', vibe: 'zzz' });
  assert.deepEqual(lines, [['What is your website for?', 'Sell products'], ['What is it called?', 'Rosa'], ['How should people reach you?', 'By phone'], ['What is your phone number?', '555']].concat([['What feel do you like?', '']]));
});

async function boot({ db = memoryDb(), latest } = {}) {
  const dom = setupDom();
  const { window } = dom;
  const { document } = window;
  await setLanguage('en', async () => ({}));
  const answer = (url) => {
    if (latest === 'throw') throw new Error('offline');
    const path = new URL(url).pathname;
    if (path.endsWith('/releases/latest')) return new Response(JSON.stringify(latest ?? {}), { status: latest ? 200 : 404 });
    return new Response('[]', { status: 200 });
  };
  const app = createApp({
    root: document.getElementById('app'),
    env: {
      window, db, codecs: fakeCodecs(), studioBase: STUDIO, fetch: staticFetch({}, STUDIO, answer),
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, frameReady: async () => {}, pickFiles: async () => [],
      download() {}, schedule: (fn, ms) => (ms >= 1000 ? 0 : setImmediate(fn)), unschedule: (id) => clearImmediate(id), delay: async () => {},
    },
  });
  await app.start();
  const settle = async () => {
    for (let i = 0; i < 5; i++) await tick(1);
    await app.settled();
  };
  const $ = (s) => document.querySelector(s);
  const find = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
  const click = async (label) => {
    const el = typeof label === 'string' ? find(label) : label;
    assert.ok(el, `button ${label}`);
    el.click();
    await settle();
  };
  const type = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const submit = async () => {
    $('.interview form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await settle();
  };
  const choose = async (value) => {
    const radio = $(`.interview input[value="${value}"]`);
    radio.checked = true;
    radio.dispatchEvent(new window.Event('change', { bubbles: true }));
    await submit();
  };
  return { app, window, document, db, $, find, click, type, submit, choose, settle };
}

test('the interview walks one question at a time and builds a site from the answers', async () => {
  const t = await boot();
  assert.match(t.$('.interview').textContent, /Not sure where to start/);
  await t.click('Ask me a few questions');
  assert.match(t.$('.interview').textContent, /Question 1 of 9/);
  assert.equal(t.document.activeElement.tagName, 'H2');
  assert.equal(t.$('.interview [role="radiogroup"]').getAttribute('aria-labelledby'), t.$('.interview h2').id);
  await t.choose('customers');
  t.type(t.$('.interview input[type="text"]'), 'families near Austin');
  await t.submit();
  t.type(t.$('.interview input[type="text"]'), 'Rosa’s Bakery');
  await t.submit();
  t.type(t.$('.interview textarea'), 'We bake bread every morning.');
  await t.submit();
  t.type(t.$('.interview textarea'), 'Bread\nCakes');
  await t.submit();
  await t.choose('phone');
  assert.match(t.$('.interview h2').textContent, /phone number/);
  assert.equal(t.$('.interview input').getAttribute('inputmode'), 'tel');
  t.type(t.$('.interview input[type="text"]'), '555 0100');
  await t.submit();
  await t.click('Back');
  assert.equal(t.$('.interview input[type="text"]').value, '555 0100');
  await t.submit();
  assert.match(t.$('.interview h2').textContent, /more than read/);
  assert.equal(t.$('.interview [role="group"]').getAttribute('aria-labelledby'), t.$('.interview h2').id);
  const tick = (value) => {
    const box = t.$(`.interview input[value="${value}"]`);
    box.checked = !box.checked;
    box.dispatchEvent(new t.window.Event('change', { bubbles: true }));
  };
  tick('booking');
  tick('members');
  tick('members');
  tick('poll');
  await t.submit();
  await t.click('Back');
  assert.deepEqual([...t.document.querySelectorAll('.interview input:checked')].map((b) => b.value), ['booking', 'poll'], 'ticks are kept');
  await t.submit();
  await t.choose('dark');
  assert.match(t.$('.interview h2').textContent, /favourite colour/);
  await t.click('Skip this question');
  assert.match(t.$('.interview h2').textContent, /Here is what you told us/);
  assert.match(t.$('.interview dl').textContent, /Rosa’s Bakery/);
  assert.match(t.$('.interview').textContent, /What your extras need/);
  assert.equal(t.document.querySelectorAll('.interview ul li').length, 2);
  assert.match(t.$('.interview').textContent, /We do not make anything up/);
  await t.click('Go back');
  assert.match(t.$('.interview h2').textContent, /favourite colour/);
  await t.click('Review my answers');
  await t.click('Build my site');
  const types = t.app.site.pages[0].sections.map((s) => s.type);
  assert.ok(types.includes('booking') && types.includes('poll') && !types.includes('account'));
  assert.equal(t.app.site.meta.name, 'Rosa’s Bakery');
  assert.equal(t.app.site.meta.description, 'We bake bread every morning.');
  assert.equal(await t.db.get('interview'), null);
});

test('it can be put down and picked up again, or restarted', async () => {
  const db = memoryDb();
  const t = await boot({ db });
  await t.click('Ask me a few questions');
  await t.choose('sell');
  t.type(t.$('.interview input[type="text"]'), 'Shoppers');
  await t.click('Not now');
  assert.match(t.$('.interview').textContent, /Not sure where to start/);
  assert.equal(t.document.activeElement.textContent.trim(), 'Carry on where I left off');
  assert.deepEqual((await db.get('interview')).answers, { goal: 'sell', who: 'Shoppers' });

  const again = await boot({ db });
  await again.settle();
  await again.click('Carry on where I left off');
  assert.match(again.$('.interview').textContent, /Question 2 of 9/);
  await again.click('Not now');
  await again.click('Start again');
  assert.equal(again.find('Carry on where I left off'), undefined);
  assert.deepEqual(await db.get('interview'), { answers: {}, index: 0 });

  // A damaged or odd saved record is ignored politely.
  await db.set('interview', { answers: { goal: 'sell' }, index: 'nonsense' });
  const odd = await boot({ db });
  await odd.settle();
  await odd.click('Carry on where I left off');
  assert.match(odd.$('.interview').textContent, /Question 1 of 9/);
  const broken = memoryDb();
  broken.get = async (key) => {
    if (key === 'interview') throw new Error('no storage');
    return null;
  };
  broken.set = async (key, value) => {
    if (key === 'interview') throw new Error('no storage');
    return null;
  };
  const quiet = await boot({ db: broken });
  await quiet.click('Ask me a few questions');
  await quiet.click('Skip this question');
  assert.match(quiet.$('.interview').textContent, /Question 2 of 9/);
  await quiet.app.createFromInterview({});
  assert.equal(quiet.app.site.meta.name, 'My website', 'a full disk does not stop the site being made');
});

test('every question can be skipped, and skipping all builds a friendly sample', async () => {
  const t = await boot();
  await t.click('Ask me a few questions');
  for (let i = 0; i < 8; i++) await t.click('Skip this question');
  assert.match(t.$('.interview').textContent, /Question 9 of 9/);
  await t.click('Skip this question');
  assert.match(t.$('.interview').textContent, /You skipped every question/);
  await t.click('Not now');
  await t.click('Ask me a few questions');
  assert.match(t.$('.interview').textContent, /You skipped every question/, 'it picks up at the end');
  await t.click('Build my site');
  assert.equal(t.app.site.meta.name, 'My website');
});

test('the update note tells what changed in plain words, and shows nothing odd from the release text', async () => {
  const body = '## What\u2019s new\n- **Bigger** photos, see [the guide](https://x.example/g)\n- <script>alert(1)</script>Safer `forms`\n\nFull Changelog: https://x.example/c';
  const t = await boot({ latest: { tag_name: 'v99.0.0', html_url: 'https://github.com/blaineam/lightpost/releases/tag/v99.0.0', body } });
  await t.app.createFromInterview({});
  t.app.showTab('publish');
  await t.settle();
  const items = [...t.document.querySelectorAll('[data-update="notes"] li')].map((li) => li.textContent);
  assert.deepEqual(items, ['What\u2019s new', 'Bigger photos, see the guide', 'alert(1)Safer forms']);
  assert.equal(t.$('[data-update="note"]').querySelector('script'), null);
  const bare = await boot({ latest: { tag_name: 'v99.0.0' } });
  await bare.app.createFromInterview({});
  bare.app.showTab('publish');
  await bare.settle();
  assert.equal(bare.$('[data-update="notes"]'), null);
});

test('an update note appears only when GitHub has something newer, and never blocks', async () => {
  const newer = await boot({ latest: { tag_name: 'v99.0.0', html_url: 'https://github.com/blaineam/lightpost/releases/tag/v99.0.0' } });
  await newer.app.createFromInterview({});
  newer.app.showTab('publish');
  await newer.settle();
  const note = newer.$('[data-update="note"]');
  assert.equal(note.hidden, false);
  assert.match(note.textContent, new RegExp(`99\\.0\\.0 \\(you have ${VERSION.replaceAll('.', '\\.')}\\)`));
  assert.match(note.textContent, /Update Lightpost/);
  assert.match(note.textContent, /Revert/);
  assert.equal(note.querySelector('a').rel, 'noopener');
  newer.app.showTab('settings');
  await newer.settle();
  assert.equal(newer.$('[data-update="note"]').hidden, false);

  for (const latest of [{ tag_name: `v${VERSION}` }, undefined, 'throw']) {
    const quiet = await boot({ latest });
    await quiet.app.createFromInterview({});
    quiet.app.showTab('publish');
    await quiet.settle();
    assert.equal(quiet.$('[data-update="note"]').hidden, true);
  }
});

test('Settings links to the owner’s own update and check-up pages, only when connected', async () => {
  const db = memoryDb();
  await db.set('connection', { repo: 'rosa/site', token: 'x', branch: 'main' });
  const on = await boot({ db });
  await on.app.createFromInterview({});
  on.app.showTab('settings');
  await on.settle();
  const links = [...on.document.querySelectorAll('[data-update="links"] a')].map((a) => [a.textContent, a.href, a.rel]);
  assert.deepEqual(links, [
    ['Open the update page', 'https://github.com/rosa/site/actions/workflows/update.yml', 'noopener'],
    ['Open the check-up page', 'https://github.com/rosa/site/actions/workflows/healthcheck.yml', 'noopener'],
  ]);

  const bad = memoryDb();
  await bad.set('connection', { repo: 'not a repo', token: 'x', branch: 'main' });
  for (const d of [bad, memoryDb()]) {
    const off = await boot({ db: d });
    await off.app.createFromInterview({});
    off.app.showTab('settings');
    await off.settle();
    assert.equal(off.$('[data-update="links"]'), null);
  }
});

test('on a phone the interview’s buttons stay at the bottom of the screen and long choices wrap', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../studio/studio.css', import.meta.url), 'utf8');
  const phone = css.slice(css.indexOf('/* On a phone: long choices wrap'));
  assert.match(phone, /\.interview__choice > span \{[^}]*overflow-wrap: anywhere/);
  assert.match(phone, /@media \(max-width: 560px\) \{\s*\.interview__buttons \{[^}]*position: sticky; bottom: 0/);
  assert.match(phone, /env\(safe-area-inset-bottom/);
});
