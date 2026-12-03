// "Scores" and "Grow": how good the site is, quick fixes, and how to get it
// noticed.

import { CATEGORIES, auditSite } from '../../../engine/audit.js';
import { campaignUrl, toolbox } from '../../../engine/toolbox.js';
import { analysePage } from '../../../engine/seo.js';
import { button, check, field, h, input, select } from '../dom.js';
import { renderFields } from '../forms.js';
import { setPath } from '../store.js';
import { box, copyRow } from './extras.js';
import { eventsPanel } from './events.js';
import { inboxPanel } from './inbox.js';
import { membersPanel } from './members.js';

const external = (href, text, attrs = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...attrs }, text);
const grade = (score) => (score >= 90 ? 'good' : score >= 50 ? 'fair' : 'poor');
const WORD = { good: 'Great', fair: 'Needs work', poor: 'Poor' };

function applyFix(app, pageId, fix) {
  app.update((d) => {
    d.pages.find((p) => p.id === pageId)[fix.field] = fix.value;
  }, { rerender: true });
}

/** Every page gets the suggested title and description it is missing. */
export function fixAllSeo(app) {
  const fixes = app.site.pages.filter((p) => !p.private).flatMap((p) => analysePage(app.site, p).checks.filter((c) => c.fix).map((c) => [p.id, c.fix]));
  if (fixes.length) {
    app.update((d) => {
      for (const [pageId, fix] of fixes) d.pages.find((p) => p.id === pageId)[fix.field] = fix.value;
    }, { rerender: true });
  }
  app.toast(fixes.length ? `Filled in ${fixes.length} title(s) and description(s). Read them over, and edit any you like.` : 'Nothing left to fill in automatically.');
}

export function scoresPanel(app) {
  const result = h('div', { 'aria-live': 'polite' }, h('p', {}, 'Checking your pages…'));
  const draw = (report) => {
    const gauges = h('ul', { class: 'gauges' }, CATEGORIES.map(([key, label]) => {
      const value = report.scores[key];
      const ring = h('span', { class: `gauge gauge--${grade(value)}` }, h('b', {}, String(value)));
      ring.style.setProperty('--value', String(value));
      return h('li', {}, ring, h('span', {}, label), h('small', {}, WORD[grade(value)]));
    }));
    const groups = CATEGORIES.map(([key, label]) => {
      const checks = report.checks.filter((c) => c.category === key);
      const open = checks.filter((c) => c.value < 1).sort((a, b) => b.weight * (1 - b.value) - a.weight * (1 - a.value));
      return box(
        app,
        `score:${key}`,
        `${label}: ${open.length ? `${open.length} to improve` : 'all passing'}`,
        h('ul', { class: 'issues' }, open.map((c) => h(
          'li',
          { class: c.value < 0.5 ? 'error' : 'warning' },
          h('strong', {}, c.title),
          h('p', {}, c.advice),
          c.fix ? button(c.fix.label, () => applyFix(app, c.pageId, c.fix), { class: 'primary' }) : null,
          c.pageId || c.tab ? button('Show me', () => app.goTo(c), { class: 'quiet', 'aria-label': `Show me: ${c.title}` }) : null,
        ))),
        h('ul', { class: 'passed' }, checks.filter((c) => c.value >= 1).map((c) => h('li', {}, `✓ ${c.title}`))),
      );
    });
    result.replaceChildren(gauges, ...groups);
  };
  app.auditReady = auditSite(app.site, { read: app.project.read, readFont: app.project.readFont, sizes: app.project.sizes() })
    .then(draw)
    .catch((error) => result.replaceChildren(h('p', { class: 'problem' }, `Could not score the site: ${error.message}`)));

  return [
    h('h2', {}, 'Scores'),
    h('p', { class: 'help' }, 'Lightpost’s own estimates, in the spirit of Google Lighthouse. After publishing, use the Grow tab to run Google’s real test.'),
    button('Fill in missing titles and descriptions', () => fixAllSeo(app), { class: 'wide' }),
    result,
  ];
}

const f = (key, type, label, extra = {}) => ({ key, type, label, ...extra });

const GROW_GROUPS = [
  ['Search engine verification', 'publish', [
    f('googleVerification', 'text', 'Google verification code', { help: 'In Search Console choose “HTML tag” and paste the tag or just its code here, publish, then press Verify there.' }),
    f('bingVerification', 'text', 'Bing verification code'),
  ]],
  ['A button that follows visitors', 'actionBar', [
    f('label', 'text', 'Button text', { placeholder: 'Book a call' }),
    f('href', 'link', 'Goes to'),
    f('text', 'text', 'Words beside it (optional)'),
  ]],
  ['Forms, sign-ups and visit counts on your own server', 'edge', [
    f('url', 'text', 'Your Lightpost server address', { placeholder: 'https://lightpost-edge.you.workers.dev', help: 'Set it up in the Lightpost Helper (“Forms, sign-ups, visitor counts and a help desk”) and paste the address it shows. Then Contact and Email sign-up sections can use it, and you can add a Help desk section.' }),
    f('adminUrl', 'text', 'Address for reading your inbox in the editor (optional)', { placeholder: 'https://lightpost-edge.you.workers.dev', help: 'The editor can only read a server at a workers.dev address. If your server has a name of your own, paste the workers.dev address the Helper showed you here. Visitors still use the address above.' }),
    f('count', 'toggle', 'Count visits on my own server (no cookies, no personal data)', { default: false, help: 'Counts pages and where visitors came from, without cookies or addresses. Mention it in your privacy notice.' }),
  ]],
  ['Visitor counts (optional, cookie-free)', 'analytics', [
    f('provider', 'select', 'Service', { options: [['', 'None'], ['goatcounter', 'GoatCounter (also counts button clicks)'], ['cloudflare', 'Cloudflare Web Analytics']], default: '' }),
    f('code', 'text', 'Your site code or token', { help: 'GoatCounter: the name before .goatcounter.com. Cloudflare: the token in the snippet. Mention it in your privacy notice.' }),
  ]],
];

export function growPanel(app) {
  const site = app.liveUrl;
  const groups = GROW_GROUPS.map(([title, key, fields]) => box(app, `grow:${key}`, title, renderFields(fields, app.site[key], {
    app,
    change: (path, value, structural) => app.update((d) => {
      setPath(d[key], path, value);
    }, { key: structural ? undefined : `${key}.${path}`, rerender: structural }),
  })));

  const indexNow = check('Tell Bing and other IndexNow search engines when I publish', Boolean(app.site.publish.indexNowKey), (on) => app.update((d) => {
    d.publish.indexNowKey = on ? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('') : '';
  }, { rerender: true }));

  const tags = { source: '', medium: '', campaign: '' };
  const output = h('div', {});
  const build = () => {
    output.replaceChildren(site ? copyRow(app, 'Tagged link', campaignUrl(site, tags)) : h('p', { class: 'help' }, 'Add your website address in Settings (or publish once) first.'));
  };
  const tagField = (key, label, placeholder) => field(label, input('', (v) => {
    tags[key] = v;
    build();
  }, { placeholder }));

  return [
    h('h2', {}, 'Grow'),
    site ? h('div', {}, copyRow(app, 'Your website', site), copyRow(app, 'Your sitemap (submit this to search consoles)', `${site}sitemap.xml`)) : h('p', { class: 'help' }, 'Publish first (or add your address in Settings) to unlock the live-site tools.'),
    ...toolbox(site).map((group, i) => box(app, `tools:${i}`, group.title, h('ul', { class: 'tools' }, group.items.map((item) => h(
      'li',
      {},
      item.href ? external(item.href, item.name) : h('span', {}, item.name),
      h('small', {}, item.href ? item.note : `${item.note} (needs your website address)`),
    ))))),
    indexNow,
    ...groups,
    box(app, 'grow:inbox', 'Your inbox and visitors', inboxPanel(app)),
    box(app, 'grow:events', 'Bookings, RSVPs, tickets and gift lists', eventsPanel(app)),
    box(app, 'grow:members', 'Members and customer accounts', membersPanel(app)),
    box(app, 'grow:campaign', 'Campaign links', h('p', { class: 'help' }, 'Tag the links you share so your visitor counts show what worked. Sign-up forms pass the tags along.'), tagField('source', 'Where will you post it?', 'instagram'), tagField('medium', 'What kind of post?', 'bio'), tagField('campaign', 'Campaign name', 'spring-launch'), output),
    h('p', {}, button('Make a QR code', () => app.showTab('qr')), ' ', select([['', 'Add a funnel page…'], ['funnel', 'Free-download landing page + thank-you'], ['signup', 'Email sign-up section']], '', (v) => v && app.addFunnel(v), { 'aria-label': 'Add a funnel page' })),
  ];
}
