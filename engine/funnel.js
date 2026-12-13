// The public pages of Lightpost Hosted: a short landing page that sells, and depth pages for features, pricing, how it
// compares and the questions people ask. Plain HTML with no scripts, in nine languages (engine/funnel-text/<lang>.json,
// English is the source). Numbers that change (prices, trial days, the verification fee, limits) are passed in, never
// written into the text, so the page cannot disagree with checkout. Accent colour is blue; nothing here uses yellow or gold.

import de from './funnel-text/de.json' with { type: 'json' };
import en from './funnel-text/en.json' with { type: 'json' };
import es from './funnel-text/es.json' with { type: 'json' };
import fr from './funnel-text/fr.json' with { type: 'json' };
import it from './funnel-text/it.json' with { type: 'json' };
import ja from './funnel-text/ja.json' with { type: 'json' };
import ko from './funnel-text/ko.json' with { type: 'json' };
import ptBR from './funnel-text/pt-BR.json' with { type: 'json' };
import zhHans from './funnel-text/zh-Hans.json' with { type: 'json' };
import { domainNote } from './domain-note.js';
import { supportNote } from './support-note.js';
import { termsLanguage } from './terms.js';

export const FUNNEL_TEXT = { en, de, es, fr, it, ja, ko, 'pt-BR': ptBR, 'zh-Hans': zhHans };
export const FUNNEL_LOCALES = Object.keys(FUNNEL_TEXT);
export const FUNNEL_PAGES = { '/': 'home', '/features': 'features', '/pricing': 'pricing', '/compare': 'compare', '/faq': 'faq' };
const NATIVE = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', it: 'Italiano', ja: '日本語', ko: '한국어', 'pt-BR': 'Português (Brasil)', 'zh-Hans': '简体中文' };

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

export const funnelLanguage = termsLanguage;

const STYLE = `:root{--ink:#14202b;--soft:#4a5b6b;--line:#d5dde5;--bg:#fff;--tint:#eef4fa;--accent:#1857b6;--on:#fff}
@media(prefers-color-scheme:dark){:root{--ink:#e8eef4;--soft:#a9b8c6;--line:#2c3a47;--bg:#0f1720;--tint:#17222d;--accent:#7db3ff;--on:#0f1720}}
*{box-sizing:border-box}body{margin:0;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--accent)}header,main,footer{max-width:62rem;margin:0 auto;padding:0 1.25rem}
header{display:flex;flex-wrap:wrap;gap:.75rem 1.5rem;align-items:center;justify-content:space-between;padding-top:1rem;padding-bottom:1rem}
.brand{font-weight:700;font-size:1.15rem;color:var(--ink);text-decoration:none}nav{display:flex;flex-wrap:wrap;gap:.25rem 1.1rem}nav a{color:var(--ink);text-decoration:none;padding:.25rem 0;border-bottom:2px solid transparent}nav a[aria-current=page]{border-color:var(--accent)}
.hero{padding:3rem 0 2rem}h1{font-size:clamp(2rem,5vw,3rem);line-height:1.15;margin:0 0 1rem}h2{font-size:1.5rem;margin:2.5rem 0 .75rem}h3{font-size:1.1rem;margin:0 0 .35rem}
.lede{font-size:1.2rem;color:var(--soft);max-width:40rem}.cta{display:inline-block;background:var(--accent);color:var(--on);padding:.8rem 1.4rem;border-radius:.6rem;font-weight:600;text-decoration:none}
.ghost{display:inline-block;margin-left:.75rem;padding:.8rem 0}.small{color:var(--soft);font-size:.95rem}
.grid{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}.card{background:var(--tint);border-radius:.8rem;padding:1.1rem 1.2rem}.card p{margin:0;color:var(--soft)}
ol.steps{padding-left:1.25rem}ol.steps li{margin:.4rem 0}.plans{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));margin:1rem 0}
.plan{border:1px solid var(--line);border-radius:.8rem;padding:1.2rem}.plan.best{border:2px solid var(--accent)}.price{font-size:2rem;font-weight:700}.tag{font-size:.85rem;color:var(--accent);font-weight:600}
details{border-bottom:1px solid var(--line);padding:.75rem 0}summary{cursor:pointer;font-weight:600}details p{margin:.5rem 0 0;color:var(--soft)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:40rem}th,td{border-bottom:1px solid var(--line);padding:.6rem .7rem;text-align:left;vertical-align:top}thead th{background:var(--tint)}th.us,td.us{background:color-mix(in srgb,var(--accent) 9%,transparent)}
.note{background:var(--tint);border-radius:.8rem;padding:.9rem 1.1rem;margin:1.5rem 0;color:var(--soft)}footer{border-top:1px solid var(--line);margin-top:3rem;padding-top:1.25rem;padding-bottom:2rem;color:var(--soft);font-size:.95rem}footer a{margin-right:1rem}.langs{margin-top:.75rem}.langs a{margin-right:.6rem}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;

const COMPARE_ROWS = [
  ['row_export', ['yes', 'usually_not', 'partly', 'yes']],
  ['row_ads', ['yes', 'paid_plans', 'paid_plans', 'yes']],
  ['row_passkey', ['yes', 'varies', 'varies', 'via_account']],
  ['row_editor', ['yes', 'yes', 'yes', 'no']],
  ['row_forms', ['yes', 'often_addon', 'often_plugin', 'third_party']],
  ['row_domain', ['no', 'often_first_year', 'often_yearly', 'no']],
  ['row_server', ['none', 'none', 'none', 'builds_setup']],
  ['row_price', ['price_us', 'price_builders', 'price_blogs', 'price_static']],
];
const COLUMNS = ['col_us', 'col_builders', 'col_blogs', 'col_static'];

/**
 * One page. `facts`: { monthly, yearly, days, fee, storage, traffic } as display text; `editorUrl` is where "Start" goes;
 * `reportUrl` and `termsUrl` are the platform's own pages; `explicitLang` keeps the language in the links when it was chosen.
 */
export function funnelPage(page, lang, { facts, editorUrl, reportUrl = '/report', termsUrl = '/terms', origin = '', explicitLang = false, contact = '', gate = '' } = {}) {
  const key = FUNNEL_TEXT[lang] ? lang : 'en';
  const t = (k) => escape(fill(FUNNEL_TEXT[key][k] ?? FUNNEL_TEXT.en[k], facts));
  const q = explicitLang ? `?lang=${encodeURIComponent(key)}` : '';
  const link = (path) => `${path}${q}`;
  const nav = [['/features', 'nav_features'], ['/pricing', 'nav_pricing'], ['/compare', 'nav_compare'], ['/faq', 'nav_faq']]
    .map(([path, k]) => `<a href="${link(path)}"${FUNNEL_PAGES[path] === page ? ' aria-current="page"' : ''}>${t(k)}</a>`).join('');
  const startLabel = t(gate === 'invite' ? 'invite_have' : gate === 'approval' ? 'approve_have' : 'nav_start');
  const start = `<a class="cta" href="${escape(editorUrl)}">${startLabel}</a>`;
  const banner = gate ? `<div class="note" role="note"><strong>${t(`${gate === 'invite' ? 'invite' : 'approve'}_badge`)}</strong> ${t(`${gate === 'invite' ? 'invite' : 'approve'}_text`)}</div>` : '';

  const card = (title, text) => `<div class="card"><h3>${t(title)}</h3><p>${t(text)}</p></div>`;
  const bodies = {
    home: () => `<section class="hero"><h1>${t('home_title')}</h1><p class="lede">${t('home_lede')}</p>
<p><a class="cta" href="${escape(editorUrl)}">${gate ? startLabel : t('home_cta')}</a><a class="ghost" href="${link('/pricing')}">${t('home_prices')}</a></p><p class="small">${t('home_cta_sub')}</p></section>
<section class="grid">${card('pillar1_title', 'pillar1_text')}${card('pillar2_title', 'pillar2_text')}${card('pillar3_title', 'pillar3_text')}</section>
<h2>${t('how_title')}</h2><ol class="steps"><li>${t('how1')}</li><li>${t('how2')}</li><li>${t('how3')}</li></ol>
<div class="note"><strong>${t('free_title')}</strong> ${t('free_text')}</div>`,
    features: () => `<h1>${t('features_title')}</h1><section class="grid">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => card(`f${n}_title`, `f${n}_text`)).join('')}</section><p>${start}</p>`,
    pricing: () => `<h1>${t('pricing_title')}</h1>
<section class="plans"><div class="plan"><h2>${t('plan_monthly')}</h2><p class="price">${escape(facts.monthly)}</p><p class="small">${t('per_month')}</p></div>
<div class="plan best"><p class="tag">${t('plan_best')}</p><h2>${t('plan_yearly')}</h2><p class="price">${escape(facts.yearly)}</p><p class="small">${t('per_year')}</p></div></section>
<h2>${t('included_title')}</h2><ul><li>${t('inc1')}</li><li>${t('inc2')}</li><li>${t('inc3')}</li><li>${t('inc4')}</li></ul>
<h2>${t('not_title')}</h2><ul><li>${t('not1')}</li></ul><p class="small">${escape(domainNote(key))}</p>
<h2>${t('trial_title')}</h2><p>${t('trial_text')}</p><p>${start}</p>`,
    compare: () => `<h1>${t('compare_title')}</h1><p class="lede">${t('compare_intro')}</p>
<div class="scroll"><table><thead><tr><th scope="col"></th>${COLUMNS.map((c, i) => `<th scope="col"${i === 0 ? ' class="us"' : ''}>${t(c)}</th>`).join('')}</tr></thead>
<tbody>${COMPARE_ROWS.map(([row, cells]) => `<tr><th scope="row">${t(row)}</th>${cells.map((c, i) => `<td${i === 0 ? ' class="us"' : ''}>${t(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<h2>${t('compare_others_title')}</h2><p>${t('compare_others_text')}</p><p>${start}</p>`,
    faq: () => `<h1>${t('faq_title')}</h1>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<details><summary>${t(`q${n}`)}</summary><p>${t(`a${n}`)}</p></details>`).join('')}<p>${start}</p>`,
  };
  const title = page === 'home' ? t('home_title') : t({ features: 'features_title', pricing: 'pricing_title', compare: 'compare_title', faq: 'faq_title' }[page]);
  const description = t('home_lede');
  const path = Object.keys(FUNNEL_PAGES).find((p) => FUNNEL_PAGES[p] === page);
  const alternates = origin ? FUNNEL_LOCALES.map((l) => `<link rel="alternate" hreflang="${escape(l)}" href="${escape(origin)}${path}?lang=${encodeURIComponent(l)}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${escape(origin)}${path}">` : '';
  const langs = FUNNEL_LOCALES.map((l) => `<a href="${path}?lang=${encodeURIComponent(l)}" lang="${escape(l)}" hreflang="${escape(l)}"${l === key ? ' aria-current="true"' : ''}>${escape(NATIVE[l])}</a>`).join('');
  return `<!doctype html><html lang="${escape(key)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Lightpost Hosted</title><meta name="description" content="${description}">${alternates}<style>${STYLE}</style></head>
<body><header><a class="brand" href="${link('/')}">Lightpost Hosted</a><nav aria-label="Main">${nav}${`<a href="${escape(editorUrl)}">${startLabel}</a>`}</nav></header>
<main>${banner}${bodies[page]()}</main>
<footer><p>${escape(supportNote(key))}</p><p><a href="${escape(termsUrl)}${q}">${t('footer_terms')}</a><a href="${escape(reportUrl)}">${t('footer_report')}</a><a href="${escape(editorUrl)}">${t('footer_free')}</a>${contact ? `<a href="mailto:${escape(contact)}">${t('footer_contact')}</a>` : ''}</p><p class="langs" aria-label="Language">${langs}</p></footer></body></html>`;
}
