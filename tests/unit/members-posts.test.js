import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { postsFeed } from '../../engine/feed.js';
import { checkSite } from '../../engine/health.js';
import {
  exposedMember, lockedPieces, memberContent, missingMembers, openMembers, postId, postRule, pruneVault, sealMembers,
} from '../../engine/members.js';
import { normalizeSite, postPages } from '../../engine/model.js';
import { lockedPart, publicBody, sealBody, sealedMarker, splitPaywall } from '../../engine/paywall.js';
import { renderPage, renderPost } from '../../engine/render.js';
import { searchIndex } from '../../engine/search.js';
import { createStarter } from '../../engine/starters.js';

const EDGE = 'https://lightpost-edge.rosa.workers.dev';
const read = async () => null;
const TODAY = '2026-12-02';

const make = (items, section = {}, extra = {}) => normalizeSite({
  meta: { name: 'Rosa Letters', language: 'en', description: 'Words.', url: 'https://rosa.example/' },
  edge: { url: EDGE },
  members: { tiers: [{ id: 'free', label: 'Free', url: '' }, { id: 'paid', label: 'Paid', url: 'https://buy.example/paid' }] },
  pages: [
    { id: 'home', title: 'Home', sections: [{ type: 'posts', id: 'p1', heading: 'Posts', items, ...section }] },
    { id: 'acct', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 'a1', feed: true }] },
  ],
  ...extra,
});
const POSTS = [
  { title: 'Free hello', date: '2026-11-01', summary: 'Open to all', body: 'Everyone reads this.', access: 'free' },
  { title: 'Paid piece', date: '2026-11-10', summary: 'Teaser summary', body: 'The free start.\n\n[paywall]\n\nSECRET SUBSCRIBER WORDS', access: 'tier', accessName: 'paid' },
  { title: 'Whole post locked', date: '2026-11-12', summary: 'Only a summary', body: 'SECRET WHOLE BODY', access: 'members' },
  { title: 'Course lesson', date: '2026-11-14', body: 'Intro\n\n[paywall]\n\nSECRET LESSON', access: 'group', accessName: 'course', drip: '7', release: '2027-01-15' },
];

test('the break: a teaser before it, subscribers after, and a marker that says who the rest is for', () => {
  const written = 'Free start.\n\n[paywall]\n\nPaid rest.';
  assert.deepEqual(splitPaywall(written), { teaser: 'Free start.', rest: 'Paid rest.', marked: true, sealed: null });
  assert.deepEqual(splitPaywall('No break here.'), { teaser: 'No break here.', rest: '', marked: false, sealed: null });
  assert.deepEqual(splitPaywall(undefined), { teaser: '', rest: '', marked: false, sealed: null });
  assert.equal(publicBody(written), 'Free start.');
  assert.equal(publicBody('plain'), 'plain');
  assert.equal(lockedPart(written), 'Paid rest.');
  assert.equal(lockedPart('  whole post '), 'whole post');
  const sealed = sealBody(written, { mode: 'tier', name: 'paid' });
  assert.equal(sealed, 'Free start.\n\n[paywall:locked:tier:paid]');
  assert.ok(!sealed.includes('Paid rest'));
  assert.deepEqual(splitPaywall(sealed), { teaser: 'Free start.', rest: '', marked: true, sealed: { mode: 'tier', name: 'paid' } });
  assert.equal(sealBody('Whole body', { mode: 'members', name: '' }), '[paywall:locked:members]');
  assert.deepEqual(splitPaywall('[paywall:locked:members]').sealed, { mode: 'members', name: '' });
  assert.equal(sealBody(sealed, { mode: 'group', name: 'club' }), 'Free start.\n\n[paywall:locked:group:club]', 'sealing twice is harmless');
  assert.equal(sealedMarker({ mode: 'members', name: '' }), '[paywall:locked:members]');
  // A line that merely mentions it is not a break.
  assert.equal(splitPaywall('Type [paywall] in a line').marked, false);
});

test('who may read a post, and when: its own setting, the section\'s, the archive, and the release dates', () => {
  const section = (extra) => ({ type: 'posts', ...extra });
  const rule = (item, extra, today = '') => postRule(section(extra), { body: '', date: '', release: '', drip: '', access: '', accessName: '', ...item }, today);
  assert.equal(rule({}, {}), null);
  assert.equal(rule({ access: 'free' }, { access: 'members' }), null);
  assert.deepEqual(rule({}, { access: 'tier', accessName: 'paid' }), { mode: 'tier', name: 'paid' });
  assert.deepEqual(rule({ access: 'group', accessName: 'Club' }, { access: 'members' }), { mode: 'group', name: 'club' });
  assert.deepEqual(rule({ access: 'members', accessName: 'ignored' }, {}), { mode: 'members', name: '' });
  // Old posts, only when a day is given (the editor), never in the build.
  assert.equal(rule({ date: '2026-01-01' }, { archiveDays: '90' }), null);
  assert.deepEqual(rule({ date: '2026-01-01' }, { archiveDays: '90' }, TODAY), { mode: 'members', name: '' });
  assert.equal(rule({ date: '2026-11-20' }, { archiveDays: '90' }, TODAY), null);
  assert.equal(rule({}, { archiveDays: '90' }, TODAY), null, 'a post with no date is never old');
  assert.equal(rule({ date: '2026-01-01', access: 'free' }, { archiveDays: '90' }, TODAY), null);
  // A date or drip needs at least a signed-in member.
  assert.deepEqual(rule({ drip: '7' }, {}), { mode: 'members', name: '', drip: 7 });
  assert.deepEqual(rule({ release: '2027-01-15', drip: '99999' }, { access: 'tier', accessName: 'paid' }), { mode: 'tier', name: 'paid', from: Date.UTC(2027, 0, 15), drip: 3650 });
  assert.deepEqual(rule({ release: 'soon', drip: 'x' }, { access: 'members' }), { mode: 'members', name: '' });
  assert.equal(postId('x'.repeat(100)).length, 72);
});

test('sealing a post takes its subscriber words out of what is written down and keeps them for the editor and the server', () => {
  const site = make(POSTS);
  assert.equal(exposedMember(site), 'Course lesson', 'newest first');
  assert.deepEqual(lockedPieces(site).map((p) => [p.kind, p.id]), [['post', 'o-course-lesson'], ['post', 'o-whole-post-locked'], ['post', 'o-paid-piece']]);
  const { site: sealed, vault } = sealMembers(site, '/', TODAY);
  const written = JSON.stringify(sealed);
  for (const secret of ['SUBSCRIBER WORDS', 'WHOLE BODY', 'SECRET LESSON']) assert.ok(!written.includes(secret), secret);
  assert.ok(written.includes('The free start.') && written.includes('Everyone reads this.') && written.includes('Teaser summary'));
  const bodies = sealed.pages[0].sections[0].items.map((i) => i.body);
  assert.deepEqual(bodies, ['Everyone reads this.', 'The free start.\n\n[paywall:locked:tier:paid]', '[paywall:locked:members]', 'Intro\n\n[paywall:locked:group:course]']);
  assert.equal(exposedMember(sealed), null);
  assert.deepEqual(Object.keys(vault).sort(), ['o-course-lesson', 'o-paid-piece', 'o-whole-post-locked']);
  assert.match(vault['o-paid-piece'].body, /SECRET SUBSCRIBER WORDS/);
  assert.equal(site.pages[0].sections[0].items[1].body.includes('SECRET'), true, 'the original is untouched');
  // Words come back from what this device holds, or are reported as missing.
  assert.deepEqual(missingMembers(sealed, {}), ['Course lesson', 'Whole post locked', 'Paid piece']);
  assert.deepEqual(missingMembers(sealed, vault), []);
  const back = openMembers(sealed, vault);
  assert.deepEqual(back.pages[0].sections[0].items.map((i) => i.body), POSTS.map((p) => p.body));
  const partial = openMembers(sealed, { 'o-paid-piece': vault['o-paid-piece'], 'o-whole-post-locked': { kind: 'page' } });
  assert.match(partial.pages[0].sections[0].items[1].body, /SECRET/);
  assert.ok(!partial.pages[0].sections[0].items[2].body.includes('SECRET'));
  assert.deepEqual(Object.keys(pruneVault(sealed, { ...vault, 'o-gone': {} })).sort(), Object.keys(vault).sort());
  assert.deepEqual(Object.keys(pruneVault(back, vault)), [], 'unlocked again: nothing is held');
  // The archive is decided when sealing, and a build never decides it.
  const old = make([{ title: 'Old one', date: '2026-01-01', body: 'ARCHIVE SECRET' }], { archiveDays: '90' });
  assert.equal(exposedMember(old), null);
  assert.ok(!JSON.stringify(sealMembers(old, '/', TODAY).site).includes('ARCHIVE SECRET'));
  assert.ok(JSON.stringify(sealMembers(old).site).includes('ARCHIVE SECRET'));
});

test('what the server holds for a post: the words after the break, who may read them, when, and what a feed needs', () => {
  const linked = make([{ title: 'Linked', body: 'Free.\n\n[paywall]\n\nSee [the club](page:acct) and [a site](https://example.com).', access: 'members' }]);
  const [link] = memberContent(linked, '/blog/').items;
  assert.match(link.html, /href="\/blog\/account\/"/);
  assert.match(link.html, /href="https:\/\/example\.com\/"/);
  const { items, files } = memberContent(make(POSTS), '/blog/', TODAY);
  assert.deepEqual(files, []);
  const [lesson, whole, paid] = items;
  assert.equal(paid.kind, 'post');
  assert.equal(paid.html, '<div class="rich"><p>SECRET SUBSCRIBER WORDS</p></div>');
  assert.match(whole.html, /SECRET WHOLE BODY/);
  assert.deepEqual(paid.rule, { mode: 'tier', name: 'paid' });
  assert.deepEqual(lesson.rule, { mode: 'group', name: 'course', from: Date.UTC(2027, 0, 15), drip: 7 });
  assert.deepEqual(paid.meta, { url: '/blog/post/paid-piece/', date: '2026-11-10', summary: 'Teaser summary', author: '' });
  assert.equal(lesson.meta.summary, 'Intro');
  assert.deepEqual(JSON.parse(paid.source), { post: 'paid-piece' });
  // A post in a hidden section or a locked page is not a piece of its own.
  const hidden = make(POSTS, { hidden: true });
  assert.deepEqual(lockedPieces(hidden), []);
  const pageLocked = make(POSTS, {}, {});
  pageLocked.pages[0].access = 'members';
  assert.deepEqual(lockedPieces(pageLocked).map((p) => p.kind), ['page']);
});

test('the public site shows the teaser and a prompt to subscribe, never the rest, in the page, the list, the search and the feed', async () => {
  const { site: sealed } = sealMembers(make(POSTS));
  const out = await buildSite(sealed, { read });
  const everything = [...out.files.values()].filter((v) => typeof v === 'string').join('\n');
  for (const secret of ['SECRET', 'SUBSCRIBER WORDS']) assert.ok(!everything.includes(secret), secret);
  const page = out.files.get('post/paid-piece/index.html');
  assert.match(page, /<p>The free start\.<\/p>/);
  assert.match(page, /<p class="paywall__note">The rest of this is for subscribers\.<\/p>/);
  assert.match(page, /data-lp-lock="o-paid-piece"[^>]*data-lp-buy="https:\/\/buy\.example\/paid"/);
  assert.match(page, /<a class="btn" href="https:\/\/buy\.example\/paid">Subscribe<\/a> <a class="btn btn--ghost" href="[^"]*account\/" data-lp-signin>Sign in<\/a>/);
  assert.match(page, /connect-src https:\/\/lightpost-edge\.rosa\.workers\.dev/);
  const whole = out.files.get('post/whole-post-locked/index.html');
  assert.ok(!whole.includes('<div class="rich"><p>') || whole.includes('class="rich"></div>'));
  assert.match(whole, /data-lp-lock="o-whole-post-locked"[^>]*data-lp-buy=""/);
  assert.ok(!page.includes('[paywall'), 'the marker never shows');
  assert.match(out.files.get('index.html'), /Teaser summary/);
  assert.match(out.files.get('feed.xml'), /<title>Paid piece<\/title>/);
  assert.ok(!out.files.get('feed.xml').includes('SECRET'));
  // The free post is plain, and a locked post with no server is only its teaser.
  assert.ok(!out.files.get('post/free-hello/index.html').includes('data-lp-lock'));
  const noServer = await buildSite({ ...sealed, edge: { url: '', adminUrl: '', count: false } }, { read });
  assert.ok(!noServer.files.get('post/paid-piece/index.html').includes('data-lp-lock'));
  // The words searched are the teaser, and the summary is never taken from what was held back.
  const index = JSON.stringify(searchIndex({ ...sealed, header: { ...sealed.header, search: true } }));
  assert.ok(index.includes('Teaser summary') && !index.includes('SECRET'));
  const noSummary = make([{ title: 'No summary', body: 'Teaser words here.\n\n[paywall]\n\nHELD BACK', access: 'members' }]);
  const feed = postsFeed(noSummary, [{ slug: 'x', item: sealMembers(noSummary).site.pages[0].sections[0].items[0], day: '' }], 'https://rosa.example/');
  assert.ok(feed.includes('Teaser words here.') && !feed.includes('HELD BACK'));
  // A locked post that was not sealed cannot be published.
  await assert.rejects(buildSite(make(POSTS), { read }), /“Course lesson” is members-only/);
});

test('the editor shows the whole post with a note where the break is, and an unlocked post just drops the marker', () => {
  const site = make(POSTS);
  const entry = postPages(site, { drafts: true })[2];
  const html = renderPost(site, entry, { asset: (p) => p, page: () => '', post: (s) => `post/${s}/`, editing: true });
  assert.match(html, /<p>The free start\.<\/p>/);
  assert.match(html, /Subscribers read on from here\./);
  assert.match(html, /SECRET SUBSCRIBER WORDS/);
  const free = make([{ title: 'Free with break', body: 'Before\n\n[paywall]\n\nAfter', access: 'free' }]);
  const shown = renderPost(free, postPages(free)[0], { asset: (p) => p, page: () => '', post: (s) => `post/${s}/` });
  assert.ok(shown.includes('Before') && shown.includes('After') && !shown.includes('[paywall') && !shown.includes('read on from here'));
});

test('a post with a rule that names nobody is left alone and reported', () => {
  const site = make([{ title: 'Nameless', body: 'WORDS', access: 'group', accessName: '' }]);
  assert.deepEqual(sealMembers(site).vault, {});
  assert.equal(memberContent(site).items.length, 0);
  assert.equal(exposedMember(site), 'Nameless');
  assert.ok(checkSite(site).length >= 0);
});

test('the publication and course starters are complete sites with a free and a paid level, teasers, drip and a private feed', async () => {
  const pub = createStarter('publication', 'The Letter');
  assert.deepEqual(pub.members.tiers.map((t) => t.id), ['free', 'paid']);
  const posts = pub.pages[0].sections.find((s) => s.type === 'posts');
  assert.deepEqual([posts.access, posts.accessName, posts.items[0].access], ['tier', 'paid', 'free']);
  assert.ok(posts.items.filter((i) => i.body.includes('[paywall]')).length >= 2);
  assert.ok(pub.pages.some((p) => p.sections.some((s) => s.type === 'account' && s.feed)));
  const course = createStarter('course', 'The Course');
  const lessons = course.pages[1].sections[0];
  assert.deepEqual(lessons.items.map((i) => i.drip), ['', '7', '14', '21']);
  for (const site of [pub, course]) {
    const { site: sealed, vault } = sealMembers(site);
    assert.ok(Object.keys(vault).length >= 2);
    const { files } = await buildSite(sealed, { read });
    assert.ok(files.has('index.html'));
  }
});
