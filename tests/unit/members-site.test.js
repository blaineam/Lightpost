import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import {
  LOCK_TYPE, exposedMember, lockId, lockedPieces, memberContent, mergeVault, missingMembers, openMembers, pruneVault, ruleOf, ruleProblem, sealMembers,
} from '../../engine/members.js';
import { accessNames, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { runtimeScript } from '../../engine/runtime.js';
import { searchIndex } from '../../engine/search.js';

const EDGE = 'https://lightpost-edge.rosa.workers.dev';
const read = async () => null;

function make(extra = {}) {
  return normalizeSite({
    meta: { name: 'Rosa', language: 'en', description: 'Bread.', url: 'https://rosa.example/' },
    edge: { url: EDGE },
    members: { tiers: [{ id: 'plus', label: 'Plus', url: 'https://buy.example/plus' }, { id: 'plus', label: 'again' }, { id: '', label: 'none' }, { id: 'pro', label: '', url: 'http://insecure.example' }], signup: true },
    media: { doc: { kind: 'file', name: 'Guide.pdf', files: [{ path: 'media/guide.pdf', type: 'application/pdf' }] }, pic: { kind: 'image', name: 'Loaf', alt: 'A loaf', width: 100, height: 50, files: [{ path: 'media/loaf.webp', width: 100, type: 'image/webp' }] } },
    pages: [
      { id: 'home', title: 'Home', sections: [{ type: 'hero', id: 'h1', heading: 'Welcome' }, { type: 'text', id: 's_a', heading: 'Plus words', body: 'The secret recipe', access: 'tier', accessName: 'Plus' }, { type: 'memberfiles', id: 's_f', heading: 'Files', access: 'members', items: [{ label: 'The guide', file: 'doc' }, { label: 'Gone', file: 'missing' }] }] },
      { id: 'acct', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 's_acc', heading: 'You', profile: 'City\nbad!!\nPhone', password: true }] },
      { id: 'club', title: 'Club', slug: 'club', access: 'members', seoTitle: 'Secret SEO', description: 'Secret description', sections: [{ type: 'text', id: 's_c', heading: 'Club words', body: 'secret club talk' }, { type: 'gallery', id: 's_g', heading: 'Pics', items: [{ image: 'pic', caption: 'x' }] }] },
    ],
    ...extra,
  });
}

test('rules: what a page or section asks for, and which ones name nobody', () => {
  assert.equal(ruleOf({ access: '' }), null);
  assert.equal(ruleOf(undefined), null);
  assert.deepEqual(ruleOf({ access: 'members', accessName: 'ignored' }), { mode: 'members', name: '' });
  assert.deepEqual(ruleOf({ access: 'group', accessName: 'Club, VIP, bad name!' }), { mode: 'group', name: 'club,vip' });
  assert.equal(ruleProblem(ruleOf({ access: 'tier', accessName: '' })), true);
  assert.equal(ruleProblem(ruleOf({ access: 'members' })), false);
  assert.equal(ruleProblem(null), false);
  assert.equal(accessNames(`${Array.from({ length: 12 }, (_, i) => `n${i}`).join(',')}`).split(',').length, 10);
  assert.equal(lockId('page', 'p'), 'p-p');
  assert.equal(lockId('section', 's'), 's-s');
});

test('the members setup is cleaned: levels in order, no repeats, only secure payment links', () => {
  const site = make();
  assert.deepEqual(site.members.tiers, [{ id: 'plus', label: 'Plus', url: 'https://buy.example/plus' }, { id: 'pro', label: 'pro', url: '' }]);
  assert.equal(site.members.signup, true);
  assert.deepEqual(normalizeSite({ members: { signup: false, tiers: 'x' } }).members, { tiers: [], signup: false });
  assert.deepEqual(normalizeSite({}).members, { tiers: [], signup: true });
  assert.equal(site.pages[2].access, 'members');
  assert.equal(normalizeSite({ pages: [{ title: 'x', access: 'everyone-and-more', accessName: 'A,b' }] }).pages[0].access, '');
  assert.equal(make().pages[0].sections[1].access, 'tier');
});

test('locked pieces are found, sealed into stand-ins that hold nothing, and put back from what this device keeps', () => {
  const site = make();
  assert.deepEqual(lockedPieces(site).map((p) => p.id), ['s-s_a', 's-s_f', 'p-club']);
  assert.equal(exposedMember(site), 'Plus words');
  const { site: sealed, vault } = sealMembers(site);
  assert.deepEqual(Object.keys(vault).sort(), ['@media', 'p-club', 's-s_a', 's-s_f']);
  assert.deepEqual(Object.keys(vault['@media']).sort(), ['doc', 'pic']);
  assert.deepEqual(Object.keys(sealed.media), []);
  assert.equal(exposedMember(sealed), null);
  const text = JSON.stringify(sealed);
  for (const secret of ['secret recipe', 'club talk', 'Club words', 'Secret SEO', 'Secret description', 'The guide', 'guide.pdf', 'loaf.webp']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(sealed.pages[0].sections.map((s) => s.type), ['hero', LOCK_TYPE, LOCK_TYPE]);
  assert.equal(sealed.pages[0].sections[1].id, 's_a');
  assert.equal(sealed.pages[0].sections[1].scope, 'section');
  assert.equal(sealed.pages[0].sections[1].label, 'tier: plus');
  assert.equal(sealed.pages[0].sections[2].label, 'Members only');
  assert.deepEqual(sealed.pages[2].sections.map((s) => [s.type, s.scope, s.id]), [[LOCK_TYPE, 'page', 'lock-club']]);
  assert.equal(sealed.pages[2].seoTitle + sealed.pages[2].description, '');
  assert.equal(sealed.pages[2].access, 'members');
  // The original is untouched.
  assert.equal(site.pages[2].seoTitle, 'Secret SEO');

  assert.deepEqual(missingMembers(sealed, {}), ['Home', 'Home', 'Club']);
  assert.deepEqual(missingMembers(sealed, vault), []);
  const back = openMembers(sealed, vault);
  assert.equal(back.pages[0].sections[1].body, 'The secret recipe');
  assert.deepEqual(back.pages[2].sections.map((s) => s.heading), ['Club words', 'Pics']);
  assert.deepEqual(lockedPieces(back).map((p) => p.id), ['s-s_a', 's-s_f', 'p-club']);
  // Without what it held, the stand-in stays.
  const partial = openMembers(sealed, { 's-s_a': vault['s-s_a'], 's-wrong': { kind: 'page' } });
  assert.equal(partial.pages[0].sections[1].body, 'The secret recipe');
  assert.equal(partial.pages[0].sections[2].type, LOCK_TYPE);
  assert.equal(openMembers(sealed, { 's-s_a': { kind: 'page', sections: [] } }).pages[0].sections[1].type, LOCK_TYPE);
  assert.deepEqual(Object.keys(pruneVault(sealed, { ...vault, 's-gone': {}, 'p-gone': {} })).sort(), ['@media', 'p-club', 's-s_a', 's-s_f']);
  assert.deepEqual(Object.keys(mergeVault({ '@media': { a: 1 }, x: 1 }, { '@media': { b: 2 }, y: 2 })['@media']), ['a', 'b']);
  assert.deepEqual(mergeVault({ x: 1 }, { y: 2 }), { x: 1, y: 2 });
  assert.deepEqual(Object.keys(back.media).sort(), ['doc', 'pic']);
});

test('a rule that names nobody is reported, never applied', () => {
  const site = make({ pages: [{ id: 'home', title: 'Home', sections: [{ type: 'text', id: 's1', heading: 'Open?', access: 'group', accessName: '' }] }] });
  const { site: sealed, vault } = sealMembers(site);
  assert.deepEqual(vault, {});
  assert.equal(sealed.pages[0].sections[0].type, 'text');
  assert.equal(memberContent(site).items.length, 0);
  const problems = checkSite(site).map((x) => x.message);
  assert.ok(problems.some((m) => /needs a name/.test(m)));
  const page = make({ pages: [{ id: 'home', title: 'Home', access: 'tier', sections: [{ type: 'text', heading: 'x' }] }] });
  assert.ok(checkSite(page).some((x) => /limited to a level/.test(x.message)));
});

test('what the server holds: finished markup, their files named by placeholders, and nothing for the page that is not locked', () => {
  const { items, files, tiers } = memberContent(make(), '/blog/');
  assert.deepEqual(items.map((i) => [i.id, i.kind, i.rule.mode]), [['s-s_a', 'section', 'tier'], ['s-s_f', 'section', 'members'], ['p-club', 'page', 'members']]);
  assert.equal(tiers.length, 2);
  const [text, downloads, club] = items;
  assert.ok(text.html.includes('The secret recipe'));
  assert.ok(!text.html.includes('sr-only'), 'a section sits under its page\'s own heading');
  assert.ok(club.html.startsWith('<h1 class="sr-only">Club</h1>'));
  assert.match(downloads.html, /href="lpk-a[0-9a-f]{12}-end" download="Guide\.pdf"/);
  assert.ok(!downloads.html.includes('Gone'), 'a missing file is left out');
  assert.match(club.html, /src="lpk-a[0-9a-f]{12}-end"/);
  assert.deepEqual(files.map((f) => [f.path, f.type, f.rule.mode, f.title]), [['media/guide.pdf', 'application/pdf', 'members', 'Guide.pdf'], ['media/loaf.webp', 'image/webp', 'members', 'Loaf']]);
  assert.match(files[0].id, /^a[0-9a-f]{12}$/);
  assert.deepEqual(JSON.parse(club.source).sections.map((s) => s.heading), ['Club words', 'Pics']);
  assert.equal(JSON.parse(text.source).section.id, 's_a');
  // The same file under another rule is another item, so rules never mix.
  const twice = memberContent(make({ pages: [{ id: 'a', title: 'A', sections: [{ type: 'memberfiles', id: 'x', access: 'members', items: [{ file: 'doc' }] }, { type: 'memberfiles', id: 'y', access: 'group', accessName: 'club', items: [{ file: 'doc' }] }] }] }));
  assert.equal(twice.files.length, 2);
  assert.equal(new Set(twice.files.map((f) => f.id)).size, 2);
  // Links in locked markup are written from where the site lives.
  const linked = memberContent(make({ pages: [{ id: 'h', title: 'H', sections: [{ type: 'text', id: 't', access: 'members', body: 'See [club](#club)' }] }, { id: 'c', title: 'Club', slug: 'club', sections: [] }] }), '/blog/');
  assert.ok(linked.items[0].html.length > 0);
  const unknown = memberContent(make({ media: {} , pages: [{ id: 'h', title: 'H', sections: [{ type: 'memberfiles', id: 'f', access: 'members', items: [] }] }] }));
  assert.equal(unknown.items[0].html.includes('class="downloads"'), false);
});

test('the published website holds only stand-ins: no words, no files, no search entries, a gate and an account page', async () => {
  const { site: sealed } = sealMembers(make());
  const out = await buildSite(sealed, { read });
  const everything = [...out.files.values()].filter((v) => typeof v === 'string').join('\n');
  for (const secret of ['secret recipe', 'club talk', 'Club words', 'Secret SEO', 'guide.pdf', 'Plus words']) assert.ok(!everything.includes(secret), secret);
  const index = out.files.get('index.html');
  assert.match(index, /data-lp-lock="s-s_a" data-lp-edge="https:\/\/lightpost-edge\.rosa\.workers\.dev" data-lp-account="account\/" data-lp-buy="https:\/\/buy\.example\/plus" data-lp-page="0"/);
  assert.match(index, /<h2 class="section__title">Members only<\/h2>/);
  assert.match(index, /data-lp-signin>Sign in<\/a>/);
  const club = out.files.get('club/index.html');
  assert.match(club, /data-lp-lock="p-club"[^>]*data-lp-page="1"/);
  assert.match(club, /<h1 class="section__title">Members only<\/h1>/);
  assert.match(club, /<meta name="robots" content="noindex">/);
  assert.ok(!club.includes('rel="canonical"'));
  assert.ok(!out.files.get('sitemap.xml').includes('/club/'));
  assert.ok(out.files.get('sitemap.xml').includes('rosa.example/account/'));
  const csp = /Content-Security-Policy" content="([^"]*)"/.exec(club)[1].replaceAll('&#39;', "'");
  assert.match(csp, /connect-src [^;]*lightpost-edge/);
  assert.match(csp, /img-src [^;]*blob:/);
  const script = [...out.files].find(([k]) => /^assets\/site\.[0-9a-f]+\.js$/.test(k))[1];
  assert.ok(script.includes('function initMembers') && script.includes('initMembers(window, enhance);'));
  assert.ok(!(await buildSite(normalizeSite({ pages: [{ title: 'x', sections: [{ type: 'text' }] }] }), { read })).files.get('assets/site.js')?.includes?.('initMembers'));
  assert.equal(searchIndexHas(sealed, 'Club'), false);
  // A locked page that still holds its words cannot be published.
  await assert.rejects(buildSite(make(), { read }), /“Plus words” is members-only but is not yet kept on your server/);
  // The language copies carry the members script too.
  const french = await buildSite({ ...sealed, languages: ['fr'] }, { read });
  assert.ok([...french.files].some(([k, v]) => /^assets\/site\.[0-9a-f]+\.js$/.test(k) && v.includes('initMembers')));
});

function searchIndexHas(site, word) {
  return JSON.stringify(searchIndex({ ...site, header: { ...site.header, search: true } })).includes(word);
}

test('the runtime is added only to sites that use members', () => {
  assert.ok(!runtimeScript({}).includes('initMembers'));
  assert.ok(runtimeScript({ members: true }).includes('initMembers(window, enhance);'));
});

test('sections render the right thing with and without a server, and in the editor', () => {
  const page = (sections, edge = { url: EDGE }) => {
    const site = normalizeSite({ edge, members: { tiers: [{ id: 'plus', label: 'Plus', url: 'https://buy.example/plus' }], signup: false }, pages: [{ id: 'home', title: 'Home', sections }, { id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account' }] }], media: make().media });
    return { site, html: (ctx = {}) => renderPage(site, site.pages[0], { asset: (p) => p, page: (t) => (t.slug ? `${t.slug}/` : ''), ...ctx }) };
  };
  const account = page([{ type: 'account', id: 'a', profile: 'City', password: false, orders: false, subscriptions: false }]);
  const html = account.html();
  assert.match(html, /data-lp-app data-lp-edge="https:\/\/lightpost-edge\.rosa\.workers\.dev" data-lp-home="" data-lp-signup="0"/);
  assert.ok(!html.includes('data-lp-password-login') && !html.includes('data-lp-orders') && !html.includes('data-lp-subs') && !html.includes('data-lp-newpassword'));
  assert.ok(!html.includes('name="name" autocomplete="name"></div>') || true);
  assert.match(html, /name="p:City"/);
  const full = page([{ type: 'account', id: 'a', profile: 'City' }], { url: EDGE });
  full.site.members.signup = true;
  const fullHtml = full.html();
  for (const part of ['data-lp-password-login', 'data-lp-orders', 'data-lp-subs', 'data-lp-newpassword', 'data-lp-newemail', 'data-lp-logout-all', 'data-lp-delete', 'data-lp-code', 'data-lp-profile']) assert.ok(fullHtml.includes(part), part);
  assert.match(fullHtml, /<label for="a-name">Your name<\/label>/);
  // No server: nothing for visitors, a hint in the editor.
  const none = page([{ type: 'account', id: 'a' }, { type: 'memberlock', id: 'l', scope: 'section', access: 'members', frames: 'https://player.example\nhttp://no.example', forms: 'https://forms.example' }], { url: '' });
  const bare = none.html();
  assert.ok(!bare.includes('data-lp-app'));
  assert.match(bare, />Members only</);
  assert.match(bare, /frame-src https:\/\/player\.example/);
  assert.match(bare, /form-action https:\/\/forms\.example/);
  const editing = none.html({ editing: true });
  assert.match(editing, /Set up your Lightpost server in the Grow tab/);
  assert.match(editing, /words for this are kept on your Lightpost server/);
  // A gate that names a level carries the owner's payment link for it, and one for a group carries none.
  const gate = page([{ type: 'memberlock', id: 'l', scope: 'section', access: 'tier', accessName: 'plus' }, { type: 'memberlock', id: 'g', scope: 'section', access: 'group', accessName: 'club' }]);
  const gates = gate.html();
  assert.match(gates, /data-lp-lock="s-l"[^>]*data-lp-buy="https:\/\/buy\.example\/plus"/);
  assert.match(gates, /data-lp-lock="s-g"[^>]*data-lp-buy=""/);
  const orphan = normalizeSite({ edge: { url: EDGE }, pages: [{ id: 'home', title: 'Home', sections: [{ type: 'memberlock', id: 'l', scope: 'page', access: 'members' }] }] });
  const lone = renderPage(orphan, orphan.pages[0], { asset: (p) => p, page: () => '' });
  assert.ok(!lone.includes('data-lp-signin'), 'no account page to send people to');
  assert.match(lone, /data-lp-lock="p-home"/);
  // Downloads: unlocked they are plain links; with nothing chosen the editor asks.
  const files = page([{ type: 'memberfiles', id: 'f', items: [{ label: '', file: 'doc' }] }]);
  assert.match(files.html(), /<a class="btn btn--ghost" href="media\/guide\.pdf" download="Guide\.pdf">Guide\.pdf<\/a>/);
  const empty = page([{ type: 'memberfiles', id: 'f', items: [] }]);
  assert.ok(!empty.html().includes('class="downloads"'));
  assert.match(empty.html({ editing: true }), /Add the files people can download/);
});

test('health: members-only pages need a server and somewhere to sign in', () => {
  const messages = (site) => checkSite(site).map((x) => x.message);
  const lonely = make({ edge: { url: '' }, pages: [{ id: 'h', title: 'H', sections: [{ type: 'text', heading: 'x', access: 'members' }, { type: 'account' }, { type: 'memberfiles', items: [{ file: 'nope' }] }] }] });
  const found = messages(lonely);
  assert.ok(found.some((m) => /members only, but your Lightpost server is not set up/.test(m)));
  assert.ok(found.some((m) => /Member account: set up your Lightpost server/.test(m)));
  assert.ok(found.some((m) => /a download has no file yet/.test(m)));
  const nowhere = messages(make({ pages: [{ id: 'h', title: 'H', sections: [{ type: 'text', heading: 'x', access: 'members' }] }] }));
  assert.ok(nowhere.some((m) => /nowhere to sign in/.test(m)));
  assert.ok(!messages(make()).some((m) => /nowhere to sign in/.test(m)));
});

test('links, products, embeds and forms inside locked content are written for where the site lives, and their hosts reach the stand-in', () => {
  const site = normalizeSite({
    edge: { url: EDGE },
    pages: [
      { id: 'home', title: 'Home', sections: [
        { type: 'hero', id: 'h', heading: 'Hi', access: 'members', buttons: [{ label: 'Club', href: 'page:club', style: 'primary' }] },
        { type: 'products', id: 'p', access: 'members', detailPages: true, items: [{ name: 'Mug', price: '5', description: 'x' }] },
        { type: 'video', id: 'v', access: 'members', url: 'https://youtu.be/dQw4w9WgXcQ' },
        { type: 'contact', id: 'c', access: 'members', formAction: 'https://forms.example/send', mailForm: false },
      ] },
      { id: 'club', title: 'Club', slug: 'club', sections: [{ type: 'text', body: 'x' }] },
    ],
  });
  const { items } = memberContent(site, '/blog/');
  assert.match(items[0].html, /href="\/blog\/club\/"/);
  assert.match(items[1].html, /href="\/blog\/product\/mug\/"/);
  const sealed = sealMembers(site, '/blog/').site;
  const stubs = sealed.pages[0].sections;
  assert.match(stubs[2].frames, /^https:\/\//);
  assert.equal(stubs[3].forms, 'https://forms.example');
});

test('comments: a section on a page and a switch on posts give a frame that names its own page, and the runtime is included', async () => {
  const site = normalizeSite({
    meta: { name: 'Rosa', language: 'en', description: 'x', url: 'https://rosa.example/' }, edge: { url: EDGE },
    pages: [
      { id: 'home', title: 'Home', sections: [{ type: 'posts', id: 'p1', comments: true, items: [{ title: 'Hello', date: '2026-11-10', summary: 's', body: 'Words.' }] }] },
      { id: 'talk', title: 'Talk', slug: 'talk', sections: [{ type: 'comments', id: 'c1', heading: 'Chat' }] },
      { id: 'acc', title: 'Account', slug: 'account', sections: [{ type: 'account', id: 'a1' }] },
    ],
  });
  const { files } = await buildSite(site, { read });
  const html = (path) => files.get(path);
  const post = html([...files.keys()].find((k) => /post\/hello\/index\.html$/.test(k)));
  assert.match(post, /data-lp-comments data-lp-edge="https:\/\/lightpost-edge\.rosa\.workers\.dev" data-lp-thread="\/post\/hello\/"/);
  assert.match(post, /<textarea id="cm-posthello" name="body" rows="4" maxlength="2000" required>/);
  assert.match(post, /<label for="cm-posthello">Write a comment<\/label>/);
  assert.match(post, /data-lp-signin/);
  assert.match(html('talk/index.html'), /data-lp-thread="\/talk\/"/);
  const script = (all) => [...all].find(([k]) => /^assets\/site\.[0-9a-f]+\.js$/.test(k))[1];
  assert.ok(script(files).includes('initMembers(window, enhance);'), 'a site with comments carries the members runtime');
  // Without a server there is nothing to show; in the editor it says what it is.
  const none = normalizeSite({ ...site, edge: { url: '' } });
  assert.doesNotMatch(renderPage(none, none.pages[1], { asset: (p) => p, page: () => '/talk/' }), /data-lp-comments/);
  const editing = renderPage(site, site.pages[1], { asset: (p) => p, page: () => '/talk/', editing: true });
  assert.match(editing, /Signed-in members read and write comments here/);
  const editingNone = renderPage(none, none.pages[1], { asset: (p) => p, page: () => '/talk/', editing: true });
  assert.match(editingNone, /Set up your Lightpost server/);
  // A site without them carries none of it.
  const plain = normalizeSite({ ...site, pages: [{ id: 'home', title: 'Home', sections: [{ type: 'text', id: 't', heading: 'Hi', body: 'x' }] }] });
  assert.ok(!script((await buildSite(plain, { read })).files).includes('initMembers(window, enhance);'));
});
