// The feed people follow in a feed reader (RSS 2.0). Only built when the site has an
// address to put in it, because every item needs a full link.

import { plainMarkdown, trimTo } from './seo.js';
import { esc } from './safe.js';
import { postTags } from './model.js';
import { publicBody } from './paywall.js';

const MOST = 50;

/** @param {{slug: string, item: object, day: string}[]} entries newest first */
export function postsFeed(site, entries, url) {
  const items = entries.slice(0, MOST).map(({ slug, item, day }) => {
    const link = `${url}post/${slug}/`;
    const summary = item.summary.trim() || trimTo(plainMarkdown(publicBody(item.body)), 300);
    return `    <item>
      <title>${esc(item.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>${day ? `\n      <pubDate>${new Date(`${day}T00:00:00Z`).toUTCString()}</pubDate>` : ''}${item.author.trim() ? `\n      <author>${esc(item.author.trim())}</author>` : ''}${postTags(item).map((tag) => `\n      <category>${esc(tag)}</category>`).join('')}
      <description>${esc(summary)}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.meta.name)}</title>
    <link>${esc(url)}</link>
    <description>${esc(site.meta.description || site.meta.name)}</description>
    <language>${esc(site.meta.language)}</language>
    <atom:link href="${esc(`${url}feed.xml`)}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
  </channel>
</rss>
`;
}
