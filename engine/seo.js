// Search engine optimisation: what the build fills in automatically, and a
// per-page check-up with one-tap fixes for the editor.

import { plainText } from './safe.js';

/** Markdown reduced to the words a reader would see. */
export function plainMarkdown(source) {
  return plainText(
    String(source ?? '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(#{1,3}|>|[-•]|\d+[.)])\s+/gm, '')
      .replace(/^\s*(\{[a-z]+\})+\s*/gm, '')
      .replace(/(\*\*|==|\+\+|~~)(.+?)\1/g, '$2'),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

const visible = (page) => page.sections.filter((s) => !s.hidden);

/** Every readable string on a page, in order. */
export function pageText(page) {
  const out = [];
  const keys = new Set(['heading', 'text', 'intro', 'body', 'title', 'description', 'quote', 'question', 'answer', 'caption', 'details', 'features', 'benefits', 'name', 'label']);
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if (keys.has(key) && value.trim()) out.push(plainMarkdown(value));
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  visible(page).forEach((s) => walk(s));
  return out;
}

export function trimTo(text, limit = 155) {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 60 ? cut.lastIndexOf(' ') : cut.length).replace(/[,;:.]$/, '')}…`;
}

/** A description written from the page's own opening words. */
export function suggestDescription(page) {
  let out = '';
  for (const section of visible(page)) {
    for (const value of [section.text, section.intro, section.body]) {
      const words = plainMarkdown(value);
      if (words.length < 25) continue;
      out = `${out} ${words}`.trim();
      if (out.length >= 70) return trimTo(out);
    }
  }
  return trimTo(out);
}

export function pageTitle(site, page) {
  if (page.seoTitle) return page.seoTitle;
  return page.slug ? `${page.title} · ${site.meta.name}` : site.meta.name;
}

/** Written description first, then the page's own words, then the site's. */
export function pageDescription(site, page) {
  if (page.description) return page.description;
  if (!page.slug && site.meta.description) return site.meta.description;
  return suggestDescription(page) || site.meta.description;
}

/**
 * @returns {{score: number, checks: {ok: boolean, label: string, advice: string,
 *   fix?: {field: string, value: string, label: string}}[]}}
 */
export function analysePage(site, page) {
  const checks = [];
  const add = (ok, weight, label, advice, fix) => checks.push({ ok, weight, label, advice: ok ? '' : advice, ...(!ok && fix && { fix }) });
  const title = pageTitle(site, page);
  const better = !page.slug ? trimTo(`${site.meta.name} · ${plainText(visible(page)[0]?.heading ?? '')}`.replace(/ · $/, ''), 60) : '';
  add(title.length >= 15 && title.length <= 65, 15, 'Page title length',
    `Titles of 15–65 characters show best in search results. This one is ${title.length}.`,
    better.length >= 15 && better !== title ? { field: 'seoTitle', value: better, label: `Use “${better}”` } : undefined);
  const description = page.description || (!page.slug ? site.meta.description : '');
  const suggestion = suggestDescription(page);
  add(description.length >= 50 && description.length <= 165, 20, 'Search description',
    description ? `Aim for 50–165 characters. This one is ${description.length}.` : 'Write one or two sentences that make people want to click. Until you do, we use the page’s opening words.',
    suggestion.length >= 50 && suggestion !== description ? { field: 'description', value: suggestion, label: 'Use the suggestion' } : undefined);
  const headed = visible(page).some((s) => ['hero', 'links'].includes(s.type) && s.heading);
  add(headed, 10, 'Clear main headline', 'Start the page with a welcome banner whose headline says what the page is about.');
  const words = pageText(page).join(' ').split(' ').filter(Boolean).length;
  add(words >= 120, 15, 'Enough to read', `Search engines need words to understand a page. This one has about ${words}; aim for 120 or more.`);
  const images = [];
  const collect = (value) => {
    if (typeof value === 'string') {
      if (site.media[value]?.kind === 'image') images.push(site.media[value]);
    } else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  visible(page).forEach(collect);
  const silent = images.filter((m) => !m.alt && !m.decorative).length;
  add(!silent, 15, 'Pictures described', `${silent} picture(s) need a description (see Photos).`);
  add(images.length > 0 || Boolean(site.media[site.meta.socialImage]), 5, 'A picture for link previews', 'Add a photo so shared links show an image.');
  const links = JSON.stringify(visible(page));
  add(site.pages.length < 2 || links.includes('page:') || links.includes('"#'), 5, 'Links to your other pages', 'Link to another of your pages from the text or a button.');
  add(Boolean(site.meta.url || site.publish.domain), 10, 'Website address is set', 'Add your address in Settings so search engines get a sitemap and canonical links.');
  add(site.publish.searchEngines && !page.unlisted && !page.protected, 5, 'Visible to search engines',
    page.unlisted || page.protected ? 'This page is hidden from search on purpose.' : 'Search engines are switched off in Settings.');
  const total = checks.reduce((n, c) => n + c.weight, 0);
  const got = checks.reduce((n, c) => n + (c.ok ? c.weight : 0), 0);
  return { score: Math.round((got / total) * 100), checks };
}
