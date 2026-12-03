import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkSite } from '../../engine/health.js';
import { buildSite } from '../../engine/build.js';
import { postsFeed } from '../../engine/feed.js';
import { normalizeSite, postDay, postPages, postTags } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { searchIndex } from '../../engine/search.js';
import { localizeSite } from '../../engine/translate.js';

const posts = (extra = {}, items) => ({
  meta: { name: 'Juniper', language: 'en', description: 'Pots.' },
  header: { search: true },
  pages: [
    { id: 'home', title: 'Home', sections: [{ type: 'hero', id: 's1', heading: 'Hello' }] },
    {
      id: 'news', title: 'News', slug: 'news',
      sections: [{
        type: 'posts', id: 'p1', heading: 'News', ...extra,
        items: items ?? [
          { title: 'Old news', date: '2026-01-10', summary: 'Long ago.', body: 'The **first** post.', author: 'Rosa', tags: 'news, events, news' },
          { title: 'New news', date: '2026-06-01', body: 'Fresh *words* about [us](https://example.com).' },
          { title: 'Soon', date: '2999-01-01', body: 'Not yet.' },
          { title: 'Work in progress', draft: true, body: 'Later.' },
          { title: 'Undated', body: 'No day.' },
          { title: '', date: '2026-07-01', body: 'No title.' },
        ],
      }],
    },
  ],
});
const build = (input, options = {}) => buildSite(input, { read: async () => null, siteUrl: 'https://example.net/', ...options });

test('dates and tags are read strictly', () => {
  assert.equal(postDay('2026-06-01'), '2026-06-01');
  assert.equal(postDay(' 2026-06-01 '), '2026-06-01');
  for (const bad of ['June 1', '2026-6-1', '', undefined, null]) assert.equal(postDay(bad), '');
  assert.deepEqual(postTags({ tags: ' news, events ,news,, ' }), ['news', 'events']);
  assert.deepEqual(postTags({}), []);
});

test('posts come newest first, undated last; drafts, future posts and untitled ones are left out', () => {
  const site = normalizeSite(posts());
  const list = postPages(site, { today: '2026-12-01' });
  assert.deepEqual(list.map((p) => p.item.title), ['New news', 'Old news', 'Undated']);
  assert.deepEqual(list.map((p) => p.slug), ['new-news', 'old-news', 'undated']);
  // The editor shows everything that has a title.
  assert.deepEqual(postPages(site, { today: '2026-12-01', drafts: true }).map((p) => p.item.title), ['Soon', 'New news', 'Old news', 'Work in progress', 'Undated']);
  // The future post appears once its day comes, with the address it always had.
  assert.ok(postPages(site, { today: '3000-01-01' }).some((p) => p.slug === 'soon'));
  assert.ok(!postPages(site).some((p) => p.slug === 'soon'), 'by default today is the real today');
});

test('two posts with one title get two addresses, and hidden or locked sections have none', () => {
  const same = normalizeSite(posts({}, [{ title: 'Hello', date: '2026-01-01' }, { title: 'Hello', date: '2026-01-02' }, { title: 'Hello', date: '2026-01-03', draft: true }]));
  assert.deepEqual(postPages(same, { today: '2027-01-01' }).map((p) => p.slug), ['hello-2', 'hello'], 'the unpublished one keeps its place in line');
  assert.equal(postPages(normalizeSite(posts({ hidden: true })), { today: '2027-01-01' }).length, 0);
  const locked = normalizeSite(posts());
  locked.pages[1].protected = { html: 'x', salt: 'y', frames: [], forms: [], media: [], assets: [] };
  assert.equal(postPages(locked, { today: '2027-01-01' }).length, 0);
});

test('the section shows cards with dates, authors, tags and a link to each post', () => {
  const site = normalizeSite(posts());
  const html = renderPage(site, site.pages[1], { asset: (p) => p, page: () => 'news/', post: (slug) => `post/${slug}/`, blog: () => 'blog/' });
  assert.match(html, /<a class="post__link" href="post\/new-news\/">/);
  assert.match(html, /<time datetime="2026-01-10">January 10, 2026<\/time>/);
  assert.match(html, /By Rosa/);
  assert.match(html, /<li>news<\/li><li>events<\/li>/);
  assert.match(html, /Long ago\./, 'the written summary');
  assert.match(html, /Fresh words about us\./, 'otherwise the start of the post');
  assert.ok(!html.includes('Not yet') && !html.includes('Later.'), 'unpublished posts are not shown');
  assert.ok(!html.includes('All posts'), 'every post is shown, so there is no more to find');
  const bare = normalizeSite(posts({ dates: false }));
  assert.ok(!/post__meta/.test(renderPage(bare, bare.pages[1], { asset: (p) => p, page: () => '', post: (s) => s, blog: () => '' })));
});

test('showing the newest few links to all of them; the simple list has its own look', () => {
  const site = normalizeSite(posts({ show: '3', layout: 'list' }, [1, 2, 3, 4, 5].map((n) => ({ title: `Post ${n}`, date: `2026-0${n}-01` }))));
  const html = renderPage(site, site.pages[1], { asset: (p) => p, page: () => '', post: (s) => `post/${s}/`, blog: () => 'blog/' });
  assert.equal(html.match(/class="post"/g).length, 3);
  assert.match(html, /<a class="btn btn--ghost" href="blog\/">All posts<\/a>/);
  assert.match(html, /posts--list/);
});

test('in the editor every post shows, drafts are marked, and nothing links away', () => {
  const site = normalizeSite(posts());
  const html = renderPage(site, site.pages[1], { asset: (p) => p, page: () => '', editing: true, inlineCss: '' });
  assert.match(html, /Work in progress/);
  assert.match(html, /Draft: not published yet/);
  assert.ok(!/post__link/.test(html));
  assert.match(html, /data-focus="p1\.items\.0\.title"|p1\.items\.0\.title/);
  const empty = normalizeSite(posts({}, []));
  assert.match(renderPage(empty, empty.pages[1], { asset: (p) => p, page: () => '', editing: true, inlineCss: '' }), /Add your first post/);
});

test('a build writes a page for each post, a list of all posts, a feed, a sitemap and search words', async () => {
  const { files } = await build(posts());
  const post = files.get('post/old-news/index.html');
  assert.match(post, /<h1 class="detail__title">Old news<\/h1>/);
  assert.match(post, /<strong>first<\/strong> post/);
  assert.match(post, /<time datetime="2026-01-10">/);
  assert.match(post, /"@type":"BlogPosting"/);
  assert.match(post, /"datePublished":"2026-01-10"/);
  assert.match(post, /"author":\{"@type":"Person","name":"Rosa"\}/);
  assert.match(post, /<link rel="canonical" href="https:\/\/example\.net\/post\/old-news\/">/);
  assert.match(post, /<link rel="alternate" type="application\/rss\+xml" title="Juniper" href="\.\.\/\.\.\/feed\.xml">/);
  assert.match(post, /Back to News/);
  assert.match(post, /Newer post/);
  assert.ok(!files.has('post/soon/index.html') && !files.has('post/work-in-progress/index.html'));

  const newer = files.get('post/new-news/index.html');
  assert.ok(!/Newer post/.test(newer) && /Older post/.test(newer));
  assert.match(newer, /<a href="https:\/\/example\.com\/" rel="noopener">us<\/a>/);

  assert.match(files.get('blog/index.html'), /<h1 class="section__title">All posts<\/h1>/);
  assert.match(files.get('blog/index.html'), /post\/undated\//);

  const feed = files.get('feed.xml');
  assert.match(feed, /<rss version="2.0"/);
  assert.match(feed, /<link>https:\/\/example\.net\/post\/new-news\/<\/link>/);
  assert.match(feed, /<pubDate>Mon, 01 Jun 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(feed, /<category>events<\/category>/);
  assert.ok(feed.indexOf('New news') < feed.indexOf('Old news'));
  assert.match(files.get('news/index.html'), /type="application\/rss\+xml"/);

  const sitemap = files.get('sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/example\.net\/post\/old-news\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.net\/blog\/<\/loc>/);

  const index = JSON.parse([...files].find(([name]) => /^assets\/search\./.test(name))[1]);
  assert.ok(index.some((row) => row.u === 'post/old-news/' && /events/.test(row.x)));
});

test('without an address or a feed switch there is no feed; without posts there is no blog', async () => {
  assert.ok(!(await build(posts(), { siteUrl: '' })).files.has('feed.xml'));
  assert.ok(!(await build(posts({ feed: false }))).files.has('feed.xml'));
  const none = (await build(posts({}, []))).files;
  assert.ok(![...none.keys()].some((name) => name.startsWith('post/') || name === 'blog/index.html'));
  assert.ok(!/blog\//.test(none.get('sitemap.xml')));
  // Offline copies link to index.html files.
  const offline = await build(posts(), { offline: true, siteUrl: '' });
  assert.match(offline.files.get('news/index.html'), /post\/old-news\/index\.html/);
});

test('every language has its own post pages at the same addresses, and unlisted pages stay out of search', async () => {
  const input = posts();
  input.languages = ['de'];
  input.translations = { de: { 'p1.items.0.title': 'Alte Neuigkeiten', 'p1.items.0.summary': 'Vor langer Zeit.' } };
  const { files } = await build(input);
  assert.match(files.get('de/post/old-news/index.html'), /Alte Neuigkeiten/);
  assert.match(files.get('de/post/old-news/index.html'), /hreflang="en"/);
  assert.match(files.get('de/blog/index.html'), /Alle Beiträge/);
  assert.match(files.get('sitemap.xml'), /de\/post\/old-news\//);
  assert.match(files.get('de/post/old-news/index.html'), /Von Rosa/);
  const copy = localizeSite(normalizeSite(input), 'de');
  assert.equal(copy.pages[1].sections[0].items[0].slug, 'old-news', 'a translated title keeps the address');
  const unlisted = posts();
  unlisted.pages[1].unlisted = true;
  assert.ok(!searchIndex(normalizeSite(unlisted)).some((row) => row.u.startsWith('post/')));
});

test('the feed is plain, escaped and capped', () => {
  const site = normalizeSite({ meta: { name: 'A & B', language: 'en' } });
  const entries = Array.from({ length: 60 }, (_, n) => ({ slug: `p${n}`, day: '', item: { title: `T <${n}>`, summary: '', body: 'Words', author: '', tags: '' } }));
  const feed = postsFeed(site, entries, 'https://x.test/');
  assert.equal(feed.match(/<item>/g).length, 50);
  assert.match(feed, /<title>A &amp; B<\/title>/);
  assert.match(feed, /<title>T &lt;0&gt;<\/title>/);
  assert.ok(!/<pubDate>/.test(feed));
});

test('the check-up says when a post date cannot be read or has not come yet', () => {
  const site = normalizeSite(posts({}, [
    { title: 'Typo', date: 'June 1' }, { title: 'Later', date: '2999-01-01' }, { title: 'Draft later', date: '2999-01-01', draft: true },
    { title: 'Fine', date: '2020-01-01' }, { title: '', date: 'nope' }, { title: 'No date' },
  ]));
  const messages = checkSite(site).map((x) => `${x.level}: ${x.message}`);
  assert.ok(messages.includes('warning: The post “Typo” has a date that is not year-month-day, so it is shown without a date.'));
  assert.ok(messages.includes('tip: The post “Later” is dated in the future, so it stays hidden until you publish on or after that day.'));
  assert.equal(messages.filter((m) => /The post/.test(m)).length, 2);
  const hidden = normalizeSite(posts({ hidden: true }, [{ title: 'Typo', date: 'June 1' }]));
  assert.ok(!checkSite(hidden).some((x) => /The post/.test(x.message)));
});

test('a page that shows only the newest posts links to the list of all of them, in every language', async () => {
  const input = posts({ show: '3' }, [1, 2, 3, 4].map((n) => ({ title: `Post ${n}`, date: `2026-0${n}-01` })));
  input.languages = ['de'];
  const { files } = await build(input);
  assert.match(files.get('news/index.html'), /<a class="btn btn--ghost" href="\.\.\/blog\/">All posts<\/a>/);
  assert.match(files.get('de/news/index.html'), /href="\.\.\/\.\.\/de\/blog\/">Alle Beiträge<\/a>/);
});

test('a date is written in the site’s language, and left as typed when the language is unusable', () => {
  const site = normalizeSite(posts());
  const ctx = { asset: (p) => p, page: () => '', post: (s) => s, blog: () => '' };
  assert.match(renderPage({ ...site, meta: { ...site.meta, language: 'de' } }, site.pages[1], ctx), /10\. Januar 2026/);
  assert.match(renderPage({ ...site, meta: { ...site.meta, language: 'not a language!' } }, site.pages[1], ctx), /<time datetime="2026-01-10">2026-01-10<\/time>/);
});
