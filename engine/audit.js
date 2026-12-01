// Porchlight's own scores for accessibility, search, speed and safety, in the
// spirit of Lighthouse. They are estimates computed from the finished pages; the
// Grow tab links to Google's real test for the published site.

import { buildSite } from './build.js';
import { checkSite } from './health.js';
import { PROOF_ADVICE, proofSite } from './proofread.js';
import { mediaPaths } from './model.js';
import { analysePage } from './seo.js';
import { buildPalette, paletteReport, resolveDesign } from './theme.js';

export const CATEGORIES = [
  ['accessibility', 'Accessibility'],
  ['seo', 'Search (SEO)'],
  ['performance', 'Speed'],
  ['practices', 'Safety and best practice'],
];

const kilobytes = (n) => Math.round(n / 1024);
const bytesOf = (value) => (typeof value === 'string' ? new TextEncoder().encode(value).length : value.length);

/**
 * What a phone downloads to show the first screen of a page: the HTML, styles,
 * script, fonts and eagerly loaded pictures (at a phone-sized variant).
 */
export function pageWeight(site, page, files, sizes) {
  const htmlPath = page.slug ? `${page.slug}/index.html` : 'index.html';
  const html = String(files.get(htmlPath) ?? '');
  let text = bytesOf(html);
  let fonts = 0;
  for (const [path, content] of files) {
    if (/^assets\/[^/]+\.(css|js)$/.test(path)) text += bytesOf(content);
    if (path.startsWith('assets/fonts/')) fonts += content.length;
  }
  let eager = 0;
  let total = 0;
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    const sources = [...tag.matchAll(/(media\/[\w.-]+)(?:\s+(\d+)w)?/g)];
    if (!sources.length) continue;
    const phone = sources.filter((s) => s[2]).find((s) => Number(s[2]) >= 800) ?? sources.at(-1);
    const size = sizes.get(phone[1]) ?? 0;
    total += size;
    if (!tag.includes('loading="lazy"')) eager += size;
  }
  return { text, fonts, eager, total, first: text + fonts + eager };
}

function score(checks) {
  const total = checks.reduce((n, c) => n + c.weight, 0);
  return total ? Math.round((checks.reduce((n, c) => n + c.weight * c.value, 0) / total) * 100) : 100;
}

/**
 * @param {object} site
 * @param {{read: Function, readFont?: Function, sizes?: Map<string, number>}} options
 * @returns {Promise<{scores: Record<string, number>, checks: object[], weight: object}>}
 */
export async function auditSite(site, { read, readFont, sizes = new Map() }) {
  // Pages opened for editing are audited as if public, without being sealed.
  const open_ = { ...site, pages: site.pages.map((p) => (p.private && !p.protected ? { ...p, private: false } : p)) };
  const { files, site: clean } = await buildSite(open_, { read, readFont });
  for (const path of mediaPaths(clean)) {
    if (!sizes.has(path) && files.has(path)) sizes.set(path, files.get(path).length);
  }
  const checks = [];
  const add = (category, weight, value, title, advice = '', extra = {}) =>
    checks.push({ category, weight, value: Math.max(0, Math.min(1, Number(value))), title, advice: value >= 1 ? '' : advice, ...extra });

  const open = clean.pages.filter((p) => !p.protected);
  const images = Object.entries(clean.media).filter(([, m]) => m.kind === 'image');
  const used = JSON.stringify([clean.pages, clean.brand, clean.meta]);
  const silent = images.filter(([id, m]) => used.includes(`"${id}"`) && !m.alt && !m.decorative);

  /* accessibility */
  const failing = paletteReport(buildPalette(resolveDesign(clean))).filter((r) => r.ratio < r.need).length;
  add('accessibility', 25, !failing, 'Text and buttons have enough contrast', `${failing} colour pairs are too faint.`);
  add('accessibility', 25, silent.length ? 1 - Math.min(1, 0.4 + silent.length / 10) : 1, 'Pictures have descriptions',
    `${silent.length} picture(s) need a description for people who cannot see them.`, silent.length ? { tab: 'library' } : {});
  const untitled = open.flatMap((p) => p.sections.filter((s) => !s.hidden && s.type === 'video' && s.url && !s.title).map((s) => ({ pageId: p.id, sectionId: s.id })));
  add('accessibility', 10, !untitled.length, 'Videos are described', 'Describe each video so screen readers can announce it.', untitled[0] ?? {});
  const headless = open.filter((p) => !p.sections.some((s) => !s.hidden && ['hero', 'links'].includes(s.type) && s.heading));
  add('accessibility', 10, 1 - headless.length / Math.max(1, open.length), 'Each page has a clear main heading',
    `“${headless[0]?.title}” would benefit from a welcome banner with a headline.`, headless[0] ? { pageId: headless[0].id } : {});
  const embeds = open.flatMap((p) => p.sections.filter((s) => !s.hidden && s.type === 'html' && s.code.trim() && !s.title).map((s) => ({ pageId: p.id, sectionId: s.id })));
  add('accessibility', 5, !embeds.length, 'Embedded widgets have names', 'Give each custom embed a short description.', embeds[0] ?? {});
  add('accessibility', 10, !clean.custom.css.trim() && !clean.custom.js.trim() ? 1 : 0.5, 'Built-in accessible design is intact',
    'Custom CSS or JavaScript can undo contrast, focus and motion protections. Test your pages after changing it.', { tab: 'advanced' });
  const moving = open.some((p) => p.sections.some((s) => !s.hidden && s.type === 'slideshow' && s.autoplay));
  add('accessibility', 5, moving ? 0.8 : 1, 'Motion stays under the visitor’s control',
    'Auto-playing slideshows have a pause button, but many visitors read better when slides stay still.');

  /* search */
  const results = open.filter((p) => !p.unlisted).map((p) => ({ page: p, result: analysePage(clean, p) }));
  const mean = results.length ? results.reduce((n, r) => n + r.result.score, 0) / results.length : 100;
  const merged = new Map();
  for (const { page, result } of results) {
    for (const check of result.checks) {
      const entry = merged.get(check.label) ?? { passed: 0, total: 0, advice: '', page: null, fix: null };
      entry.total += 1;
      if (check.ok) entry.passed += 1;
      else if (!entry.page) Object.assign(entry, { advice: check.advice, page, fix: check.fix ?? null });
      merged.set(check.label, entry);
    }
  }
  for (const [label, entry] of merged) {
    add('seo', 1, entry.passed / entry.total, label, entry.page ? `${entry.page.title}: ${entry.advice}` : '',
      entry.page ? { pageId: entry.page.id, ...(entry.fix && { fix: entry.fix }) } : {});
  }

  /* speed */
  const weights = open.map((p) => ({ page: p, ...pageWeight(clean, p, files, sizes) }));
  const heaviest = weights.sort((a, b) => b.first - a.first)[0] ?? { first: 0, total: 0, fonts: 0, text: 0 };
  const grade = (value, good, poor) => (value <= good ? 1 : value >= poor ? 0 : 1 - (value - good) / (poor - good));
  add('performance', 35, grade(heaviest.first, 600 * 1024, 4000 * 1024), `First screen is light (${kilobytes(heaviest.first)} KB at most)`,
    'Use a smaller or simpler first picture on your heaviest page.', heaviest.page ? { pageId: heaviest.page.id } : {});
  add('performance', 20, grade(heaviest.total, 3000 * 1024, 15000 * 1024), `All pictures on a page stay reasonable (${kilobytes(heaviest.total)} KB)`,
    'Split very large galleries across more than one page.');
  add('performance', 10, grade(heaviest.fonts, 130 * 1024, 500 * 1024), `Lettering downloads quickly (${kilobytes(heaviest.fonts)} KB)`,
    'The “Plain and fastest” lettering downloads nothing.', { tab: 'design' });
  add('performance', 15, !clean.custom.js.trim(), 'No extra scripts slow the page', 'Custom JavaScript adds loading time.', { tab: 'advanced' });
  const widgets = open.flatMap((p) => p.sections.filter((s) => !s.hidden && s.type === 'html' && s.code.trim()));
  add('performance', 10, grade(widgets.length, 0, 4), 'Few third-party widgets', 'Each embed loads someone else’s code.');
  add('performance', 10, true, 'Photos are resized and load as you scroll; players wait for a tap');

  /* safety and best practice */
  const issues = checkSite(clean, { sizes });
  const errors = issues.filter((i) => i.level === 'error');
  add('practices', 50, !errors.length, 'Nothing is broken or unsafe', errors[0]?.message ?? '', errors[0]?.pageId ? { pageId: errors[0].pageId, sectionId: errors[0].sectionId } : { tab: 'publish' });
  // Link boxes and links written inside text alike.
  const insecure = JSON.stringify(open.map((p) => p.sections.filter((s) => s.type !== 'html'))).match(/http:\/\/[^\s"\\)\]]+/g) ?? [];
  add('practices', 15, !insecure.length, 'Links use secure https', `${insecure.length} link(s) use http://. Change them to https://.`);
  const warnings = issues.filter((i) => i.level === 'warning' && /TEST|sandbox|dashboard|starter text|example address|no payment link/.test(i.message));
  add('practices', 25, 1 - Math.min(1, warnings.length / 4), 'Ready for real visitors', warnings[0]?.message ?? '', warnings[0]?.pageId ? { pageId: warnings[0].pageId, sectionId: warnings[0].sectionId } : {});
  add('practices', 10, !clean.custom.domains.trim(), 'No extra outside services are allowed in', 'Each allowed domain widens what your site may load.', { tab: 'advanced' });

  const slips = proofSite(clean);
  add('practices', 10, 1 - Math.min(1, slips.length / 4), 'Writing looks proofread',
    slips.length ? `${PROOF_ADVICE[slips[0].kind]}: “${slips[0].excerpt}”` : '',
    slips.length ? { pageId: slips[0].pageId, sectionId: slips[0].sectionId } : {});

  const scores = Object.fromEntries(CATEGORIES.map(([key]) => [key, score(checks.filter((c) => c.category === key))]));
  scores.seo = results.length ? Math.round(mean) : 100;
  return { scores, checks, weight: heaviest };
}
