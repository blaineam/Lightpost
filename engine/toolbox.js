// The "Grow" tab: where to get a site noticed. Forks can edit this list.
// `url` may use {site} for the published address (URL-encoded).

export const TOOLBOX = [
  {
    title: 'Get found on search engines',
    items: [
      { name: 'Google Search Console', note: 'Add your site, paste the verification code below, then submit sitemap.xml.', url: 'https://search.google.com/search-console' },
      { name: 'Bing Webmaster Tools', note: 'Also feeds other search engines. You can import your site from Google.', url: 'https://www.bing.com/webmasters' },
      { name: 'About IndexNow', note: 'Tells participating search engines when pages change. Switch it on below.', url: 'https://www.indexnow.org/' },
    ],
  },
  {
    title: 'List your business on maps',
    items: [
      { name: 'Google Business Profile', note: 'Appear on Google Maps and in local results.', url: 'https://business.google.com/' },
      { name: 'Apple Business Connect', note: 'Control how you appear in Apple Maps.', url: 'https://businessconnect.apple.com/' },
      { name: 'Bing Places', note: 'Appear on Bing Maps.', url: 'https://www.bingplaces.com/' },
    ],
  },
  {
    title: 'Test your live site',
    needsSite: true,
    items: [
      { name: 'Google PageSpeed Insights', note: 'The real Google Lighthouse test of your published page.', url: 'https://pagespeed.web.dev/analysis?url={site}' },
      { name: 'Google Rich Results Test', note: 'See which extras (FAQs, products) Google can read.', url: 'https://search.google.com/test/rich-results?url={site}' },
      { name: 'WAVE accessibility checker', note: 'A second opinion on accessibility.', url: 'https://wave.webaim.org/report#/{site}' },
      { name: 'Facebook link preview', note: 'Check and refresh how your link looks when shared.', url: 'https://developers.facebook.com/tools/debug/?q={site}' },
      { name: 'LinkedIn Post Inspector', note: 'The same, for LinkedIn.', url: 'https://www.linkedin.com/post-inspector/inspect/{site}' },
    ],
  },
  {
    title: 'Make things to share',
    items: [
      { name: 'Monkr', note: 'Free device mockups and promo graphics, in your browser.', url: 'https://wemiller.com/tools/monkr/' },
      { name: 'Tom', note: 'Free royalty-free music for your videos, made in your browser.', url: 'https://wemiller.com/tools/tom/' },
      { name: 'More tools from the maker of Porchlight', note: 'See what else is available.', url: 'https://wemiller.com/tools/' },
    ],
  },
];

/** The list with live-site links filled in, or marked as waiting for an address. */
export function toolbox(siteUrl) {
  return TOOLBOX.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      href: item.url.includes('{site}') ? (siteUrl ? item.url.replace('{site}', encodeURIComponent(siteUrl)) : '') : item.url,
    })),
  }));
}

/** A link tagged so analytics can tell where visitors came from. */
export function campaignUrl(url, { source = '', medium = '', campaign = '' } = {}) {
  const out = new URL(url);
  for (const [key, value] of [['utm_source', source], ['utm_medium', medium], ['utm_campaign', campaign]]) {
    const clean = String(value).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    if (clean) out.searchParams.set(key, clean);
  }
  return out.href;
}
