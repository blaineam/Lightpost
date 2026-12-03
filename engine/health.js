// The pre-publish check-up, in words a non-technical person can act on.
// "error" blocks publishing; "warning" and "tip" do not.

import { contrast } from './color.js';
import { checkoutInfo } from './commerce.js';
import { parseAudio, parseVideo } from './embeds.js';
import { MEDIA_PATH, postDay, usedMediaIds } from './model.js';
import { playProblems } from './play.js';
import { recipeProblems } from './recipe.js';
import { cleanUrl } from './safe.js';
import { isDay, knownZone, parseDays, parseHours } from './events.js';
import { MAX_COLUMNS, MAX_ROWS, tableProblem } from './table.js';
import { SECTIONS } from './schema.js';
import { languageName } from './languages.js';
import { translationStatus } from './translate.js';
import { findSecrets } from './secrets.js';
import { buildPalette, resolveDesign } from './theme.js';

export const LIMITS = {
  /** Cloudflare's per-file limit, the strictest of the supported hosts. */
  fileBytes: 25 * 1024 * 1024,
  /** GitHub Pages published site limit is 1 GB. */
  siteBytes: 900 * 1024 * 1024,
  /** Cloudflare Pages drag-and-drop upload limit. */
  dragDropFiles: 1000,
};

const SAMPLE_KEYS = ['heading', 'text', 'body', 'title', 'description', 'quote', 'name', 'answer', 'question', 'label'];
const SAMPLES = new Set();
(function collect(value, key) {
  if (typeof value === 'string') {
    // Short generic headings such as "Shop" are fine to keep.
    if (SAMPLE_KEYS.includes(key) && value.split(' ').length > 2) SAMPLES.add(value);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) collect(v, k);
  }
})(Object.values(SECTIONS).map((d) => d.sample));

function walk(fields, data, visit, path = '') {
  for (const field of fields) {
    const value = data[field.key];
    const here = `${path}${field.key}`;
    if (field.type === 'list') {
      value.forEach((item, i) => walk(field.fields, item, visit, `${here}.${i}.`));
    } else visit(field, value, here);
  }
}

/** Typed sizes: Map of media path -> bytes (optional). */
export function checkSite(site, { sizes = new Map() } = {}) {
  const issues = [];
  const add = (level, message, where = {}) => issues.push({ level, message, ...where });
  const pageIds = new Set(site.pages.map((p) => p.id));
  const anchors = new Set(site.pages.flatMap((p) => p.sections.filter((s) => !s.hidden).map((s) => s.anchor)).filter(Boolean));

  for (const name of findSecrets(site)) {
    add('error', `Something that looks like a ${name} is in your site. Everything on a website is public: delete it, then revoke that key where you created it.`);
  }
  for (const page of site.pages) {
    if (page.protected && !page.protected.vault && page.protected.media.length) add('warning', `The photos on “${page.title}” are not encrypted yet. Unlock the page to edit it, then publish again.`, { page: page.id });
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.type !== 'posts' || section.hidden) continue;
      for (const item of section.items) {
        if (!item.title.trim()) continue;
        if (item.date.trim() && !postDay(item.date)) add('warning', `The post “${item.title}” has a date that is not year-month-day, so it is shown without a date.`, { page: page.id });
        else if (!item.draft && postDay(item.date) > today) add('tip', `The post “${item.title}” is dated in the future, so it stays hidden until you publish on or after that day.`, { page: page.id });
      }
    }
  }
  for (const code of site.languages) {
    const { done, total } = translationStatus(site, code);
    if (site.pages.some((p) => p.slug === code)) add('error', `A page is named “${code}”, which is also the address of the ${languageName(code)} version of your site. Rename the page.`);
    if (!done) add('warning', `${languageName(code)} is added but nothing is translated yet. Visitors will see your own words in it (Settings, Languages).`);
    else if (done < total) add('tip', `${languageName(code)}: ${done} of ${total} texts are translated. The rest show in your own words.`);
    const drafts = (site.drafts?.[code] ?? []).length;
    if (drafts) add('tip', `${drafts} texts in ${languageName(code)} are machine drafts that nobody has marked as reviewed. Read them over (Settings, Languages).`);
  }
  if (site.custom.js.trim() || site.custom.css.trim()) add('tip', 'You have custom code. Test every page after publishing.');
  if (!site.meta.name.trim() || site.meta.name === 'My website') add('warning', 'Give your site its own name (Settings).');
  if (!site.meta.description.trim()) add('warning', 'Add a one-sentence description. Search engines and link previews show it (Settings).');

  const checkLink = (value, where, label) => {
    if (!value) return;
    const url = cleanUrl(value);
    if (!url) add('error', `${label}: “${value}” is not a link that works. Use a full web address, an email or a phone link.`, where);
    else if (url.startsWith('page:') && !pageIds.has(url.slice(5).split('#')[0])) add('error', `${label}: points to a page that was deleted.`, where);
    else if (url.startsWith('#') && url !== '#' && !anchors.has(url.slice(1))) add('warning', `${label}: nothing on the site is named “${url}”.`, where);
    else if (/^https?:\/\/(www\.)?example\.(com|org)/.test(url)) add('warning', `${label}: still points to the example address.`, where);
  };

  checkLink(site.header.ctaHref, {}, 'Header button');
  site.menu.items.forEach((x) => {
    checkLink(x.panel === 'none' ? x.href : '', {}, `Menu “${x.label}”`);
    checkLink(x.panel === 'mega' ? x.featureHref : '', {}, `Menu “${x.label}” featured button`);
    for (const g of x.groups) for (const l of g.links) checkLink(x.panel === 'none' ? '' : l.href, {}, `Menu “${x.label}” → ${l.label || 'link'}`);
    if (x.panel !== 'none' && !x.groups.some((g) => g.links.some((l) => l.label && l.href))) add('warning', `Menu “${x.label}” opens a panel but has no links in it.`);
  });
  checkLink(site.banner.href, {}, 'Announcement bar');
  site.social.forEach((s, i) => checkLink(s.url, {}, `Social link ${i + 1}`));

  for (const page of site.pages) {
    const visible = page.sections.filter((s) => !s.hidden);
    const menu = page.menu;
    for (const href of [menu?.ctaHref, menu?.floatHref, ...[...(menu?.links ?? []), ...(menu?.footerLinks ?? [])].map((x) => x.href)]) {
      checkLink(href, { pageId: page.id }, `${page.title} → this page’s menu`);
    }
    if (page.access && page.access !== 'members' && !page.accessName.trim()) add('error', `The page “${page.title}” is limited to a level, group or product but none is named.`, { pageId: page.id });
    if (!visible.length && !page.protected) add('warning', `The page “${page.title}” is empty.`, { pageId: page.id });
    if (page.private && !page.protected && visible.some((s) => s.type === 'html' && s.code.trim())) {
      add('warning', `“${page.title}” is private, so its custom HTML embed is left out.`, { pageId: page.id });
    }
    for (const section of visible) {
      const def = SECTIONS[section.type];
      const where = { pageId: page.id, sectionId: section.id };
      const label = `${page.title} → ${def.label}`;
      let placeholder = false;
      walk(def.fields, section, (field, value, path) => {
        if (SAMPLES.has(value)) placeholder = true;
        if (field.type !== 'link' || !value) return;
        if (field.checkout) {
          const info = checkoutInfo(value);
          // Name the link itself: a shop can have many.
          if (!info.ok) add('error', `${label}: “${value}”: ${info.problem}`, where);
          else if (info.problem) add('warning', `${label}: ${info.problem}`, where);
        } else if (path !== 'formAction' && !value.startsWith('download:')) checkLink(value, where, label);
        else if (value.startsWith('download:') && !site.media[value.slice(9)]) add('error', `${label}: the file this links to was deleted.`, where);
      });
      if (placeholder) add('warning', `${label}: still has the starter text. Replace it with your own words.`, where);
      if (section.type === 'products') {
        for (const item of section.items) {
          const urls = [item.url, ...item.options.map((o) => o.url)].filter(Boolean);
          if (!item.soldOut && !urls.length) add('warning', `${label}: “${item.name || 'a product'}” has no payment link, so it has no buy button.`, where);
        }
      }
      if (section.type === 'video' && section.url && !parseVideo(section.url)) add('error', `${label}: that is not a YouTube or Vimeo video link.`, where);
      if (section.type === 'audio' && section.url && !parseAudio(section.url)) add('error', `${label}: that is not a Spotify or SoundCloud link.`, where);
      if (section.type === 'unlock' && !site.media[section.good]) add('warning', `${label}: no file has been chosen yet.`, where);
      if (section.type === 'compare' && (!site.media[section.before] || !site.media[section.after])) add('warning', `${label}: add both photos.`, where);
      for (const [level, words] of playProblems(site, section)) add(level, `${label}: ${words}`, where);
      for (const [level, words] of recipeProblems(site, section)) add(level, `${label}: ${words}`, where);
      if (section.type === 'datatable') {
        const problem = tableProblem(section.data);
        if (problem === 'empty') add('warning', `${label}: the table is empty. Paste or type some rows.`, where);
        if (problem === 'big') add('warning', `${label}: the table is too big. Only the first ${MAX_ROWS} rows and ${MAX_COLUMNS} columns are shown.`, where);
        if (problem === 'ragged') add('warning', `${label}: some rows have a different number of cells from the first row. Check the separators.`, where);
      }
      if (section.useEdge && !site.edge.url) add('warning', `${label}: set up your Lightpost server in the Grow tab, or visitors will not see this form.`, where);
      if (section.type === 'helpdesk' && !site.edge.url) add('warning', `${label}: set up your Lightpost server in the Grow tab, or visitors will not see this section.`, where);
      if (['booking', 'rsvp', 'eventtickets', 'registry'].includes(section.type) && !site.edge.url) add('warning', `${label}: set up your Lightpost server in the Grow tab, or visitors will not see this section.`, where);
      if (section.type === 'events') {
        for (const item of section.items.filter((e) => e.title || e.date)) {
          if (!isDay(item.date)) add('warning', `${label}: “${item.title || 'an event'}” needs a date like 2027-06-14, or it is left out.`, where);
        }
      }
      if (section.type === 'booking') {
        if (parseHours(section.hours).problems.length || !section.hours.trim()) add('warning', `${label}: check the opening hours. Type each line like Mon-Fri 9:00-17:00.`, where);
        if (parseDays(section.closed).problems.length) add('warning', `${label}: a day off is not a date like 2027-12-25.`, where);
        if (!knownZone(section.zone)) add('warning', `${label}: type your time zone as a place name, such as Europe/Paris.`, where);
      }
      if (['rsvp', 'eventtickets'].includes(section.type) && section.eventDate && !isDay(section.eventDate.trim())) add('warning', `${label}: the day of the event should look like 2027-06-14.`, where);
      if (section.type === 'rsvp' && section.deadline && !isDay(section.deadline.trim())) add('warning', `${label}: the answer-by date should look like 2027-05-01.`, where);
      if (section.type === 'eventtickets' && section.types.some((t) => t.payUrl && !cleanUrl(t.payUrl).startsWith('https://'))) add('error', `${label}: a payment link must start with https://`, where);
      if (section.type === 'account' && !site.edge.url) add('warning', `${label}: set up your Lightpost server in the Grow tab, or visitors will not see this section.`, where);
      if (section.type === 'memberfiles' && section.items.some((i) => !site.media[i.file])) add('warning', `${label}: a download has no file yet.`, where);
      if (section.access && section.access !== 'members' && !section.accessName.trim()) add('error', `${label}: “Who can see this” needs a name, such as a level or a group. Until then it stays unlocked on your server.`, where);
      if (section.type === 'signup' && !section.formAction && !section.useEdge) add('warning', `${label}: add your mailing service’s form address, or visitors will not see the form.`, where);
      if (section.type === 'contact' && section.formAction && !cleanUrl(section.formAction).startsWith('https://')) add('error', `${label}: the form service address must start with https://`, where);
    }
  }

  const hasLock = site.pages.some((p) => p.access || p.sections.some((x) => x.access || x.type === 'memberlock'));
  if (hasLock && !site.edge.url) add('warning', 'Some pages or sections are for members only, but your Lightpost server is not set up (Grow tab). Visitors cannot sign in until it is.');
  if (hasLock && !site.pages.some((p) => p.sections.some((x) => x.type === 'account'))) add('warning', 'Some pages or sections are for members only, but no page has a “Member account” section, so visitors have nowhere to sign in.');

  const used = usedMediaIds(site);
  let total = 0;
  let files = 0;
  const undescribed = [...used].filter((id) => {
    const m = site.media[id];
    return m.kind === 'image' && !m.alt.trim() && !m.decorative;
  });
  if (undescribed.length) {
    add('warning', `${undescribed.length} picture(s) have no description. Describe them in Photos & files so blind visitors and search engines can understand them.`);
  }
  for (const id of used) {
    for (const file of site.media[id].files) {
      if (!MEDIA_PATH.test(file.path)) continue;
      const bytes = sizes.get(file.path) ?? 0;
      total += bytes;
      files += 1;
      if (bytes > LIMITS.fileBytes) add('error', `“${site.media[id].name}” is larger than 25 MB. Use a shorter clip, or put video on YouTube or Vimeo.`);
    }
  }
  if (total > LIMITS.siteBytes) add('error', 'Your photos and files add up to more than free hosting allows. Remove some, or move video to YouTube.');
  if (files > LIMITS.dragDropFiles - 50) add('warning', 'You have many files. Cloudflare drag-and-drop accepts at most 1,000; publish through GitHub instead.');

  const design = resolveDesign(site);
  const palette = buildPalette(design);
  const scheme = palette.light ?? palette.dark;
  if (site.brand.colors.primary && contrast(design.colors.primary, scheme.plain.bg) < 4.5) {
    add('tip', 'Your main brand colour is hard to read as text, so we use a nearby shade for words and links. Your colour is still used where it is safe.');
  }
  return issues;
}

export const canPublish = (issues) => !issues.some((i) => i.level === 'error');
