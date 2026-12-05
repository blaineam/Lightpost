#!/usr/bin/env node
// The weekly check-up of your live website. It looks at the published site the way a
// visitor would (links, pictures, the sitemap, the security certificate, the domain's
// renewal date, a few accessibility and size basics) and at your content with the same
// check-up the editor shows. Then it opens ONE GitHub issue in plain words, keeps that
// issue up to date, and closes it when everything is fine again.
//   node scripts/healthcheck.mjs            (run by .github/workflows/healthcheck.yml)

import { readFile } from 'node:fs/promises';
import { connect as tlsConnect } from 'node:tls';
import { join } from 'node:path';

import { checkSite } from '../engine/health.js';
import { normalizeSite } from '../engine/model.js';
import { ENGINE_ROOT, hostSettings, isMain } from './build.mjs';

export const MARKER = '<!-- lightpost-check-up -->';
export const LABEL = 'site check-up';
export const TITLE = 'Your website check-up: a few things to fix';

const LIMITS = { pages: 150, assets: 400, htmlBytes: 600 * 1024, imageBytes: 1.5 * 1024 * 1024, outside: 60, certDays: 21, domainDays: 45, listed: 25 };
const DAY = 24 * 60 * 60 * 1000;

/** Links and pictures found in a page of HTML. */
export function extractLinks(html) {
  const find = (tag, attr) => [...html.matchAll(new RegExp(`<${tag}\\s[^>]*?${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gi'))].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);
  return { links: find('a', 'href'), images: find('img', 'src').filter((s) => !s.startsWith('data:')) };
}

/** An address on another website (http or https), without the #part, or null. */
export function outside(href, from, origin) {
  let url;
  try {
    url = new URL(href.replaceAll('&amp;', '&'), from);
  } catch {
    return null;
  }
  if (url.origin === origin || !/^https?:$/.test(url.protocol)) return null;
  url.hash = '';
  return url.href;
}

/** The address on this site, without the #part, or null for other sites and mail/phone links. */
export function internal(href, from, origin) {
  let url;
  try {
    url = new URL(href.replaceAll('&amp;', '&'), from);
  } catch {
    return null;
  }
  if (url.origin !== origin || !/^https?:$/.test(url.protocol)) return null;
  url.hash = '';
  return url.href;
}

const NEEDS = {
  Recipe: ['name', 'recipeIngredient', 'recipeInstructions'],
  Event: ['name', 'startDate'],
  Product: ['name', 'offers'],
  FAQPage: ['mainEntity'],
  BlogPosting: ['headline', 'datePublished'],
};
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(typeof v === 'object' ? JSON.stringify(v) : v).trim() !== '');

/** The page's structured data (the hidden facts search engines read): is it readable, and does each kind have what that kind needs? */
export function structuredNotes(html) {
  const notes = [];
  for (const [, body] of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      notes.push('has structured data that is damaged, so search engines ignore it');
      continue;
    }
    for (const node of [data].flat().flatMap((d) => d?.['@graph'] ?? [d])) {
      for (const kind of [node?.['@type']].flat().filter((k) => Object.hasOwn(NEEDS, k))) {
        const missing = NEEDS[kind].filter((key) => !filled(node[key]));
        if (missing.length) notes.push(`has ${kind} data without ${missing.join(' or ')}, so search engines may not show it`);
      }
    }
  }
  return notes;
}

/** Plain accessibility and weight basics that need nothing but the page's own HTML. */
export function pageNotes(html) {
  const notes = [];
  if (!/<html\s[^>]*\blang\s*=/i.test(html)) notes.push('does not say which language it is written in, which screen readers need');
  if (!/<title[^>]*>\s*[^<\s]/i.test(html)) notes.push('has no title, so browser tabs and search results cannot name it');
  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  if (h1 === 0) notes.push('has no main heading');
  if (h1 > 1) notes.push('has more than one main heading');
  const noAlt = [...html.matchAll(/<img\b[^>]*>/gi)].filter((m) => !/\salt\s*=/i.test(m[0])).length;
  if (noAlt) notes.push(`has ${noAlt} picture${noAlt === 1 ? '' : 's'} with no description for blind visitors`);
  const empty = (html.match(/<a\b[^>]*>\s*<\/a>/gi) ?? []).filter((a) => !/aria-label/i.test(a)).length;
  if (empty) notes.push(`has ${empty} link${empty === 1 ? '' : 's'} with no words, so a screen reader cannot say where ${empty === 1 ? 'it goes' : 'they go'}`);
  notes.push(...structuredNotes(html));
  if (Buffer.byteLength(html) > LIMITS.htmlBytes) notes.push('is very large and will be slow on a phone');
  return notes;
}

export const sitemapPages = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replaceAll('&amp;', '&'));

/** Fetch with a time limit; never throws. HEAD first for files, then GET if the host does not like HEAD. */
async function probe(fetchFn, url, { method = 'GET' } = {}) {
  const ask = async (m) => {
    try {
      return await fetchFn(url, { method: m, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    } catch {
      return null;
    }
  };
  let response = await ask(method);
  if (method === 'HEAD' && (!response || response.status >= 400)) response = await ask('GET');
  return response;
}

/** The owner's edge Worker answers `GET /` with its name. 'ok', 'odd' (answers, but is not ours) or 'down'. */
export async function edgeHealth(url, fetchFn) {
  const response = await probe(fetchFn, new URL('/', url).href);
  if (!response || response.status >= 400) return 'down';
  try {
    return (await response.json())?.name === 'lightpost-edge' ? 'ok' : 'odd';
  } catch {
    return 'odd';
  }
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

/** Visit the site: every page reachable from the home page, and every picture and link on them. */
export async function crawl(base, fetchFn) {
  const origin = new URL(base).origin;
  const pages = new Map();
  const assets = new Map();
  const problems = { pages: [], assets: [], notes: [], heavy: [], outside: [] };
  const elsewhere = new Map();
  const seen = new Set([new URL(base).href]);
  const queue = [new URL(base).href];
  while (queue.length && pages.size < LIMITS.pages) {
    const batch = queue.splice(0, 8);
    await pool(batch, 8, async (url) => {
      const response = await probe(fetchFn, url);
      const type = response?.headers?.get?.('content-type') ?? '';
      pages.set(url, response?.status ?? 0);
      if (!response || response.status >= 400) return;
      if (!/html/i.test(type)) return;
      const html = await response.text();
      for (const note of pageNotes(html)) problems.notes.push({ url, note });
      const found = extractLinks(html);
      for (const href of found.links) {
        const target = internal(href, url, origin);
        if (!target) {
          const far = outside(href, url, origin);
          if (far && elsewhere.size < LIMITS.outside) elsewhere.set(far, elsewhere.get(far) ?? url);
          continue;
        }
        // Links to files (documents, pictures) are checked as files; the rest are pages.
        if (/\.(pdf|zip|docx?|xlsx?|pptx?|mp3|mp4|m4a|mov|txt|csv|xml|json|ics|vcf)$/i.test(new URL(target).pathname)) assets.set(target, assets.get(target) ?? url);
        else if (!seen.has(target)) {
          seen.add(target);
          queue.push(target);
        }
      }
      for (const src of found.images) {
        const target = internal(src, url, origin);
        if (target) assets.set(target, assets.get(target) ?? url);
      }
    });
  }
  for (const [url, status] of pages) if (status === 0 || status >= 400) problems.pages.push({ url, status });
  await pool([...assets].slice(0, LIMITS.assets), 8, async ([url, from]) => {
    const response = await probe(fetchFn, url, { method: 'HEAD' });
    const status = response?.status ?? 0;
    if (status === 0 || status >= 400) problems.assets.push({ url, from, status });
    else {
      const size = Number(response.headers?.get?.('content-length')) || 0;
      if (size > LIMITS.imageBytes && /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(new URL(url).pathname)) problems.heavy.push({ url, from, size });
    }
  });
  // Links to other websites: only an answer of "not found" or "gone" counts. A site that is busy,
  // blocks robots or cannot be reached right now is not proof the link is dead, so it is left alone.
  await pool([...elsewhere], 8, async ([url, from]) => {
    const response = await probe(fetchFn, url, { method: 'HEAD' });
    if (response && (response.status === 404 || response.status === 410)) problems.outside.push({ url, from, status: response.status });
  });
  return { pageCount: pages.size, problems };
}

/** Does sitemap.xml exist, and does every address in it work? Skipped for sites that ask not to be listed. */
export async function checkSitemap(base, fetchFn) {
  const robots = await probe(fetchFn, new URL('robots.txt', base).href);
  const text = robots?.status === 200 ? await robots.text() : '';
  if (/^\s*Disallow:\s*\/\s*$/im.test(text)) return { skipped: true, missing: false, broken: [] };
  const response = await probe(fetchFn, new URL('sitemap.xml', base).href);
  if (!response || response.status !== 200) return { skipped: false, missing: true, broken: [] };
  const listed = sitemapPages(await response.text()).slice(0, 100);
  const broken = [];
  await pool(listed, 8, async (url) => {
    const r = await probe(fetchFn, url, { method: 'HEAD' });
    if (!r || r.status >= 400) broken.push({ url, status: r?.status ?? 0 });
  });
  return { skipped: false, missing: false, broken };
}

/** When the security certificate ends, as a Date (long ago for one that has already run out; null when it cannot be told). */
export function readCertificate(host, { connect = tlsConnect, timeout = 10000 } = {}) {
  return new Promise((resolve) => {
    let socket;
    const finish = (value) => {
      try {
        socket?.destroy();
      } catch { /* already closed */ }
      resolve(value);
    };
    try {
      // The certificate is checked as a visitor's browser would. One that has run out fails that check with a known code, and that
      // is reported as ended long ago; any other failure is left to the other checks, which cannot open the site either.
      socket = connect({ host, port: 443, servername: host }, () => {
        const end = socket.getPeerCertificate?.()?.valid_to;
        finish(end && !Number.isNaN(new Date(end).getTime()) ? new Date(end) : null);
      });
      socket.setTimeout?.(timeout, () => finish(null));
      socket.on('error', (error) => finish(error?.code === 'CERT_HAS_EXPIRED' ? new Date(0) : null));
    } catch {
      finish(null);
    }
  });
}

/** When the domain name must be renewed, from the public registry (RDAP). Null when it cannot be told. */
export async function domainExpiry(host, fetchFn) {
  if (/\.(github\.io|pages\.dev|netlify\.app|vercel\.app)$/i.test(host) || /^[\d.]+$/.test(host) || host === 'localhost') return null;
  const response = await probe(fetchFn, `https://rdap.org/domain/${host.split('.').slice(-2).join('.')}`);
  if (!response || response.status !== 200) return null;
  try {
    const data = await response.json();
    const when = (data.events ?? []).find((e) => e.eventAction === 'expiration')?.eventDate;
    const date = new Date(when);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const path = (url) => {
  const p = new URL(url);
  return `${p.pathname}${p.search}` || '/';
};

/**
 * Run every check. Each finding has a `level` ("fix" or "soon" or "tip"), a short plain `title`,
 * what to `do` about it, and a list of `items`.
 */
export async function runChecks({ siteUrl, fetch: fetchFn, now = new Date(), certificate = readCertificate, siteJson = null, updateWorkflow = null }) {
  const findings = [];
  const add = (level, title, how, items = []) => findings.push({ level, title, how, items });
  const base = new URL(siteUrl).href;
  const host = new URL(base).hostname;

  const home = await probe(fetchFn, base);
  if (!home || home.status >= 400) {
    add('fix', 'Your website did not open', `We tried ${base} and ${home ? `got the error ${home.status}` : 'could not reach it'}. Open the address yourself. If it is down, check the Actions tab for a failed “Publish website”, and run it again.`);
  } else {
    const { pageCount, problems } = await crawl(base, fetchFn);
    if (problems.pages.length) add('fix', `${plural(problems.pages.length, 'page')} linked from your site did not open`, 'Fix the link in the editor (Show me in the check-up), or restore the page.', problems.pages.map((p) => `${path(p.url)}${p.status ? ` (error ${p.status})` : ' (could not be reached)'}`));
    if (problems.assets.length) add('fix', `${plural(problems.assets.length, 'picture or file')} did not load`, 'The picture or file may have been deleted or renamed. Add it again in Photos & files, then publish.', problems.assets.map((a) => `${path(a.url)}, used on ${path(a.from)}`));
    if (problems.notes.length) add('soon', `${plural(new Set(problems.notes.map((n) => n.url)).size, 'page')} can be easier to use`, 'These small things help visitors using screen readers and slow phones. Pictures are described in Photos & files.', problems.notes.map((n) => `${path(n.url)} ${n.note}`));
    if (problems.outside.length) add('soon', `${plural(problems.outside.length, 'link')} to other websites no longer open`, 'The other website says the page is gone. Change or remove the link in the editor.', problems.outside.map((o) => `${path(o.from)} links to ${o.url} (error ${o.status})`));
    if (problems.heavy.length) add('soon', `${plural(problems.heavy.length, 'picture')} are heavy`, 'Pictures over 1.5 MB make pages slow on a phone. Replace them with smaller ones.', problems.heavy.map((a) => `${path(a.url)} (${(a.size / 1024 / 1024).toFixed(1)} MB)`));
    if (pageCount >= LIMITS.pages) add('tip', 'Your site is large', `We looked at the first ${LIMITS.pages} pages only.`);

    const map = await checkSitemap(base, fetchFn);
    if (map.missing) add('soon', 'Search engines cannot find a sitemap', 'Fill in your website address (Settings, About your site) and publish again. Lightpost makes the sitemap for you.');
    if (map.broken.length) add('fix', `${plural(map.broken.length, 'address')} in your sitemap did not open`, 'Publish again. If it keeps happening, a page may have been deleted without publishing.', map.broken.map((b) => `${path(b.url)}${b.status ? ` (error ${b.status})` : ''}`));
  }

  if (new URL(base).protocol === 'https:') {
    const ends = await certificate(host);
    if (ends) {
      const days = Math.floor((ends - now) / DAY);
      if (days < 0) add('fix', 'Your security certificate has run out', 'Visitors see a warning. Your host normally renews it by itself: check Settings, Pages, and the “Enforce HTTPS” box, or re-save your custom domain.');
      else if (days < LIMITS.certDays) add('soon', `Your security certificate ends in ${plural(days, 'day')}`, 'It should renew by itself. If it has not by the end of the week, re-save your custom domain in GitHub (Settings, Pages).');
    }
  }
  const renew = await domainExpiry(host, fetchFn);
  if (renew) {
    const days = Math.floor((renew - now) / DAY);
    if (days < 0) add('fix', 'Your domain name has expired', 'Renew it where you bought it, or your website will stop opening.');
    else if (days < LIMITS.domainDays) add('soon', `Your domain name renews in ${plural(days, 'day')}`, `Renew it where you bought it (it ends ${renew.toISOString().slice(0, 10)}), or your website will stop opening.`);
  }

  if (siteJson) {
    let issues;
    try {
      issues = checkSite(normalizeSite(siteJson));
    } catch (error) {
      issues = [{ level: 'error', message: error.message }];
    }
    const errors = issues.filter((i) => i.level === 'error');
    const warnings = issues.filter((i) => i.level === 'warning');
    if (errors.length) add('fix', 'The editor’s check-up found problems', 'Open the editor, go to Publish and follow “Must fix”.', errors.map((i) => i.message));
    const edge = (() => {
      try {
        return normalizeSite(siteJson).edge.url;
      } catch {
        return '';
      }
    })();
    if (edge) {
      const state = await edgeHealth(edge, fetchFn);
      if (state === 'down') add('fix', 'Your forms and sign-ups server did not answer', `We tried ${edge} and got no answer. Until it is back, contact forms, sign-ups, bookings and the help desk will not work for visitors. Open the Helper and run “Check my edge server”, or look at the Worker in your Cloudflare account.`);
      else if (state === 'odd') add('soon', 'Your forms and sign-ups address looks wrong', `${edge} answered, but not like a Lightpost edge server. Check the address in Settings.`);
    }
    if (warnings.length) add('soon', 'The editor’s check-up has suggestions', 'Open the editor, go to Publish and look at “Worth fixing”.', warnings.map((i) => i.message));
  }
  if (updateWorkflow !== null && !updateWorkflow.includes('update.mjs')) {
    add('tip', 'Your update button is the older kind', 'It still changes your website without showing you first. To get the newer one, which opens a pull request you can read, copy .github/workflows/update.yml (and healthcheck.yml) from the Lightpost repository into yours. See “Check-ups and updates” in the guide.');
  }
  return findings;
}

/** One plain sentence on why each kind of finding matters, matched on its title. */
const WHY = [
  [/^Your website did not open/, 'Nobody can see your website while this lasts.'],
  [/page.* linked from your site did not open/, 'Visitors who follow those links land on an error page and may leave.'],
  [/picture.* or file.* did not load/, 'Visitors see an empty gap or a broken download where the picture or file should be.'],
  [/can be easier to use/, 'Visitors who use a screen reader, or a slow phone, find these pages harder to read.'],
  [/to other websites no longer open/, 'Visitors reach a dead end, and it makes your site look neglected.'],
  [/are heavy$|is heavy$/, 'Big pictures make a page slow to appear, especially on a phone.'],
  [/^Search engines cannot find a sitemap/, 'Without a sitemap, search engines may take longer to find your pages.'],
  [/in your sitemap did not open/, 'Search engines are told about pages that are not there.'],
  [/security certificate has run out/, 'Browsers warn visitors your site is not safe, and many will turn back.'],
  [/security certificate ends in/, 'If it is not renewed, browsers will warn visitors your site is not safe.'],
  [/domain name has expired/, 'Your address stops working, and someone else could buy it.'],
  [/domain name renews in/, 'If it lapses, your address stops working.'],
  [/forms and sign-ups server did not answer/, 'Messages and sign-ups sent from your site are lost until it is back.'],
  [/forms and sign-ups address looks wrong/, 'Forms and sign-ups on your site probably do not reach you.'],
];
/** A button-like link to the page on GitHub where the fix is done, matched on the finding's title. */
const FIX = [
  [/^(?:Your website did not open|.*security certificate)/, 'settings/pages', 'Open your website’s Pages settings on GitHub'],
  [/did not open$|did not load$|Search engines cannot find a sitemap/, 'actions/workflows/publish.yml', 'Open the publish page on GitHub, then press Run workflow to publish again'],
  [/update button is the older kind/, 'actions/workflows/update.yml', 'Open the update page on GitHub'],
];
export function fixLink(title, repo) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) return '';
  const hit = FIX.find(([pattern]) => pattern.test(title));
  return hit ? `[${hit[2]}](https://github.com/${repo}/${hit[1]})` : '';
}

const whyOf = (title) => WHY.find(([pattern]) => pattern.test(title))?.[1] ?? '';

const HEADINGS = { fix: 'Please fix these', soon: 'Worth doing soon', tip: 'Good to know' };

/** The issue, in plain words. `ok` means there is nothing to fix. */
export function renderReport(findings, { siteUrl, now = new Date(), repo = '' }) {
  const needed = findings.filter((f) => f.level !== 'tip');
  const lines = [MARKER, `We checked **${siteUrl}** on ${now.toISOString().slice(0, 10)}.`, ''];
  if (!needed.length) lines.push('Everything looks good. Nothing needs your attention.');
  for (const level of ['fix', 'soon', 'tip']) {
    const group = findings.filter((f) => f.level === level);
    if (!group.length) continue;
    lines.push(`## ${HEADINGS[level]}`, '');
    for (const f of group) {
      const why = whyOf(f.title);
      lines.push(`### ${f.title}`, '', ...(why ? [`**Why it matters:** ${why}`, ''] : []), f.how, '');
      const link = fixLink(f.title, repo);
      if (link) lines.push(`**Fix it:** ${link}`, '');
      for (const item of f.items.slice(0, LIMITS.listed)) lines.push(`- ${item}`);
      if (f.items.length > LIMITS.listed) lines.push(`- …and ${f.items.length - LIMITS.listed} more`);
      if (f.items.length) lines.push('');
    }
  }
  lines.push('---', 'This note is written for you by your site’s weekly check-up and updated each Monday. It closes by itself when everything is fine. You can also run it any time: Actions, “Check my website”.');
  return { title: TITLE, body: lines.join('\n'), ok: !needed.length };
}

/** Open, update or close the single check-up issue. `api(path, init)` talks to GitHub and returns parsed JSON. */
export async function syncIssue(api, repo, report) {
  const open = (await api(`/repos/${repo}/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=30`)) ?? [];
  const existing = open.find((i) => !i.pull_request && (i.body ?? '').includes(MARKER));
  const send = (method, url, body) => api(url, { method, body: JSON.stringify(body) });
  if (report.ok) {
    if (!existing) return 'nothing to do';
    await send('POST', `/repos/${repo}/issues/${existing.number}/comments`, { body: 'Everything is fine again, so this note is now closed. Thank you!' });
    await send('PATCH', `/repos/${repo}/issues/${existing.number}`, { state: 'closed', state_reason: 'completed' });
    return 'closed';
  }
  if (!existing) {
    await send('POST', `/repos/${repo}/issues`, { title: report.title, body: report.body, labels: [LABEL] });
    return 'opened';
  }
  // Only the date changes from week to week; do not touch the issue (and send nobody an email) for that alone.
  const same = (text) => text.replace(/on \d{4}-\d{2}-\d{2}\./, '');
  if (same(existing.body) === same(report.body)) return 'unchanged';
  await send('PATCH', `/repos/${repo}/issues/${existing.number}`, { title: report.title, body: report.body });
  return 'updated';
}

export function githubApi(fetchFn, token) {
  return async (url, init = {}) => {
    const response = await fetchFn(`https://api.github.com${url}`, {
      ...init,
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28', ...(init.body && { 'content-type': 'application/json' }) },
    });
    if (!response.ok) throw new Error(`GitHub said ${response.status} for ${url}`);
    return response.status === 204 ? null : response.json();
  };
}

/** The whole job. Returns what happened, in words. */
export async function main({ env = process.env, root = ENGINE_ROOT, fetch: fetchFn = globalThis.fetch, log = console.log, certificate = readCertificate, now = new Date() } = {}) {
  let siteJson;
  try {
    siteJson = JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8'));
  } catch {
    log('This folder is not a Lightpost website (no content/site.json), so there is nothing to check.');
    return 'skipped';
  }
  const { repo } = hostSettings(env);
  const api = githubApi(fetchFn, env.GITHUB_TOKEN ?? '');
  let siteUrl = env.SITE_URL ?? '';
  if (!siteUrl && repo) {
    try {
      siteUrl = (await api(`/repos/${repo}/pages`))?.html_url ?? '';
    } catch { /* GitHub Pages is not switched on */ }
  }
  const domain = siteJson?.publish?.domain;
  if (!siteUrl && domain) siteUrl = `https://${domain}/`;
  if (!siteUrl && /^https?:\/\//.test(siteJson?.meta?.url ?? '')) siteUrl = siteJson.meta.url;
  try {
    siteUrl = new URL(siteUrl).href;
  } catch {
    log('Your website has not been published yet, so there is nothing to check. Publish it first.');
    return 'unpublished';
  }
  const updateWorkflow = await readFile(join(root, '.github/workflows/update.yml'), 'utf8').catch(() => null);
  const findings = await runChecks({ siteUrl, fetch: fetchFn, now, certificate, siteJson, updateWorkflow });
  const report = renderReport(findings, { siteUrl, now, repo });
  log(report.body);
  if (!repo || !env.GITHUB_TOKEN) {
    log('No GitHub token here, so no issue was written.');
    return 'reported';
  }
  const result = await syncIssue(api, repo, report);
  log(`Issue: ${result}.`);
  return result;
}

export function fail(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) main().catch(fail);
