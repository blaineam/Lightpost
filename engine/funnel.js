// The public pages of Lightpost Hosted: a landing page that sells and depth pages for features, pricing, how it compares and the
// questions people ask. Plain HTML and CSS with no scripts, in nine languages (engine/funnel-text/<lang>.json, English is the
// source). Numbers that change (prices, trial days, the verification fee, limits) are passed in, never written into the text, so
// the page cannot disagree with checkout. The look is shared with the terms and report pages (engine/shell.js); the pictures are
// real captures of the editor and of sites made with it (scripts/funnel-capture.sh). Nothing here uses yellow or gold.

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
import { HEAD_BITS, MARK, PAGE_CSS, assetUrl, escape, icon } from './shell.js';
export { assetUrl };
import { termsLanguage } from './terms.js';

export const FUNNEL_TEXT = { en, de, es, fr, it, ja, ko, 'pt-BR': ptBR, 'zh-Hans': zhHans };
export const FUNNEL_LOCALES = Object.keys(FUNNEL_TEXT);
export const FUNNEL_PAGES = { '/': 'home', '/features': 'features', '/pricing': 'pricing', '/compare': 'compare', '/faq': 'faq' };
const NATIVE = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', it: 'Italiano', ja: '日本語', ko: '한국어', 'pt-BR': 'Português (Brasil)', 'zh-Hans': '简体中文' };

const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

export const funnelLanguage = termsLanguage;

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


const dims = { 'editor-editing': [1500, 937], 'editor-starters': [900, 562] };

const GALLERY = ['restaurant', 'portfolio', 'shop', 'recipes', 'business'];
const ICON_FOR = { f1: 'rocket', f2: 'globe', f3: 'key', f4: 'layers', f5: 'check', f6: 'download', f7: 'shield', f8: 'mail' };

/**
 * One page. `facts`: { monthly, yearly, days, fee, storage, traffic } as display text; `editorUrl` is where "Start" goes;
 * `reportUrl` and `termsUrl` are the platform's own pages; `explicitLang` keeps the language in the links when it was chosen.
 * `gate` is how new accounts come in ('approval', 'invite' or '' for open).
 */
export function funnelPage(page, lang, { facts, editorUrl, reportUrl = '/report', termsUrl = '/terms', origin = '', explicitLang = false, contact = '', gate = '' } = {}) {
  const key = FUNNEL_TEXT[lang] ? lang : 'en';
  const raw = (k) => fill(FUNNEL_TEXT[key][k] ?? FUNNEL_TEXT.en[k], facts);
  const t = (k) => escape(raw(k));
  // *words* in a heading take the accent gradient.
  const hot = (k) => t(k).replace(/\*([^*]+)\*/g, '<span class="grad">$1</span>');
  const q = explicitLang ? `?lang=${encodeURIComponent(key)}` : '';
  const link = (path) => `${path}${q}`;
  const nav = [['/features', 'nav_features'], ['/pricing', 'nav_pricing'], ['/compare', 'nav_compare'], ['/faq', 'nav_faq']]
    .map(([path, k]) => `<a href="${link(path)}"${FUNNEL_PAGES[path] === page ? ' aria-current="page"' : ''}>${t(k)}</a>`).join('');
  const startLabel = t(gate === 'invite' ? 'invite_have' : gate === 'approval' ? 'approve_have' : 'nav_start');
  const arrow = icon('arrow');
  // While sign-up is gated, the button opens the editor at its account request (#hosted), not at the start screen.
  const startUrl = gate ? `${editorUrl}#hosted` : editorUrl;
  const start = (extra = '') => `<a class="btn primary${extra}" href="${escape(startUrl)}">${startLabel}${arrow}</a>`;
  const pill = gate ? `<p class="eyebrow reveal"><i></i>${t(`${gate === 'invite' ? 'invite' : 'approve'}_badge`)}</p>` : `<p class="eyebrow reveal"><i></i>Lightpost Hosted</p>`;
  const gateNote = gate ? `<p class="fine reveal d3"><strong>${t(`${gate === 'invite' ? 'invite' : 'approve'}_short`)}</strong></p><details class="why reveal d3"><summary>${t('approve_more')}</summary><p>${t(`${gate === 'invite' ? 'invite' : 'approve'}_text`)}</p></details>` : '';

  const img = (name, alt, { w, h, cls = '', eager = false } = {}) => `<img${cls ? ` class="${cls}"` : ''} src="${assetUrl(`${name}.webp`)}" alt="${escape(alt)}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
  const shot = (name, alt, size, opts = {}) => {
    const [w, h] = size;
    return `<picture><source media="(prefers-color-scheme: dark)" srcset="${assetUrl(`${name}-dark.webp`)}">${img(`${name}-light`, alt, { w, h, ...opts })}</picture>`;
  };
  const editorShot = (eager) => shot('editor-editing', t('alt_editor'), dims['editor-editing'], { eager });

  const hero = (titleKey, ledeKey, extra = '') => `<section class="hero"><div class="wrap cols"><div>${pill}<h1 class="reveal d1">${hot(titleKey)}</h1><p class="lede reveal d2">${t(ledeKey)}</p>${extra}</div>${page === 'home' ? `<div class="stage reveal d2" aria-hidden="false"><div class="win"><div class="bar" aria-hidden="true"><i></i><i></i><i></i></div>${editorShot(true)}</div><div class="phone">${img('site-business-phone', t('alt_phone'), { w: 360, h: 779, eager: true })}</div><div class="chip" aria-hidden="true">${icon('check')}<span>${t('chip_title')}<small>${t('chip_text')}</small></span></div></div>` : ''}</div></section>`;
  const plain = (titleKey, ledeKey) => `<section class="hero"><div class="wrap">${pill}<h1 class="reveal d1">${hot(titleKey)}</h1><p class="lede reveal d2">${t(ledeKey)}</p></div></section>`;
  const band = `<div class="wrap"><div class="cta-band"><h2>${t('final_title')}</h2><p>${t('final_text')}</p><div class="cta-row">${start()}<a class="btn line" href="${link('/pricing')}">${t('home_prices')}</a></div></div></div>`;
  const card = (k, name) => `<div class="card">${icon(name)}<h3>${t(`${k}_title`)}</h3><p>${t(`${k}_text`)}</p></div>`;
  const keep = ['f6:download', 'f2:globe', 'f7:shield', 'speed:bolt', 'f3:key', 'oss:code'].map((x) => card(...x.split(':'))).join('');

  const plans = `<div class="plans"><div class="plan"><p class="pname">${t('plan_monthly')}</p><p class="price">${escape(facts.monthly)}</p><p class="per">${t('per_month')}</p></div>
<div class="plan best"><p class="tag">${t('plan_best')}</p><p class="pname">${t('plan_yearly')}</p><p class="price">${escape(facts.yearly)}</p><p class="per">${t('per_year')}</p></div></div>`;
  const included = `<ul class="ticks">${['inc1', 'inc2', 'inc3', 'inc4'].map((k) => `<li>${icon('check')}<span>${t(k)}</span></li>`).join('')}</ul>`;

  const bodies = {
    home: () => `${hero('home_title', 'home_lede', `<div class="cta-row reveal d3">${start()}<a class="btn line" href="#how">${t('see_how')}</a></div>${gateNote}<ul class="proof reveal d3">${['proof1:code', 'proof2:download', 'proof3:shield', 'proof4:globe'].map((x) => { const [k, i] = x.split(':'); return `<li>${icon(i)}${t(k)}</li>`; }).join('')}</ul>`)}
<section class="block" id="how"><div class="wrap"><div class="head"><p class="kicker">${t('how_title')}</p><h2>${t('how_sub')}</h2></div>
<ol class="steps"><li class="step"><span class="num"></span><div class="shot">${shot('editor-starters', t('alt_starters'), dims['editor-starters'])}</div><h3>${t('step1_title')}</h3><p>${t('how1')}</p></li>
<li class="step"><span class="num"></span><div class="shot approve" aria-hidden="true"><div class="ac"><p>${icon('user')}${t('card_a')}</p><p>${icon('check')}${t('card_b')}</p><p>${icon('shield')}${t('card_c')}</p></div></div><h3>${t('step2_title')}</h3><p>${t('how2')}</p></li>
<li class="step"><span class="num"></span><div class="shot">${img('site-restaurant-desktop', t('alt_site'), { w: 760, h: 475 })}</div><h3>${t('step3_title')}</h3><p>${t('how3')}</p></li></ol></div></section>
<section class="block alt"><div class="wrap"><div class="head"><p class="kicker">${t('gal_kicker')}</p><h2>${t('gal_title')}</h2><p>${t('gal_sub')}</p></div>
<div class="gallery" role="region" aria-label="${t('gal_title')}" tabindex="0">${GALLERY.map((id) => `<figure class="tile" style="margin:0"><div class="pic">${img(`site-${id}-desktop`, t('alt_site'), { w: 760, h: 475, cls: 'd' })}<div class="ph">${img(`site-${id}-phone`, t('alt_phone'), { w: 360, h: 779 })}</div></div><figcaption>${t(`g_${id}`)}<span>${t('g_starter')}</span></figcaption></figure>`).join('')}</div></div></section>
<section class="block"><div class="wrap"><div class="head"><p class="kicker">${t('ba_kicker')}</p><h2>${t('ba_title')}</h2><p>${t('ba_text')}</p></div>
<div class="pair"><div><p class="label">${t('ba_edit')}</p><div class="win flat"><div class="bar" aria-hidden="true"><i></i><i></i><i></i></div>${editorShot(false)}</div></div><div class="arrow" aria-hidden="true">${arrow}</div><div><p class="label">${t('ba_live')}</p><div class="win flat"><div class="bar" aria-hidden="true"><i></i><i></i><i></i></div>${img('site-business-desktop', t('alt_site'), { w: 760, h: 475 })}</div></div></div></div></section>
<section class="block alt"><div class="wrap"><div class="head"><p class="kicker">${t('keep_kicker')}</p><h2>${t('keep_title')}</h2><p>${t('keep_sub')}</p></div><div class="grid">${keep}</div></div></section>
<section class="block"><div class="wrap"><div class="head"><p class="kicker">${t('nav_pricing')}</p><h2>${t('price_title')}</h2><p>${t('price_sub')}</p></div>${plans}<p class="fine">${t('home_cta_sub')}</p><div class="cta-row">${start()}<a class="btn line" href="${link('/pricing')}">${t('home_prices')}</a></div></div></section>
${band}
<div class="wrap"><div class="note"><strong>${t('free_title')}</strong> ${t('free_text')}</div></div>`,
    features: () => `${plain('features_title', 'features_lede')}<section class="block"><div class="wrap"><div class="grid">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => card(`f${n}`, ICON_FOR[`f${n}`])).join('')}</div></div></section>${band}`,
    pricing: () => `${plain('pricing_title', 'price_sub')}<section class="block"><div class="wrap">${plans}${included}<h2 style="margin-top:2.5rem;font-size:1.5rem">${t('not_title')}</h2><ul class="ticks"><li>${icon('arrow')}<span>${t('not1')} ${escape(domainNote(key))}</span></li></ul>
<div class="note"><strong>${t('trial_title')}.</strong> ${t('trial_text')}</div></div></section>${band}`,
    compare: () => `${plain('compare_title', 'compare_intro')}<section class="block"><div class="wrap"><div class="scroll" role="region" aria-label="${t('compare_title')}" tabindex="0"><table><thead><tr><th scope="col"><span class="vh">${t('compare_title')}</span></th>${COLUMNS.map((c, i) => `<th scope="col"${i === 0 ? ' class="us"' : ''}>${t(c)}</th>`).join('')}</tr></thead>
<tbody>${COMPARE_ROWS.map(([row, cells]) => `<tr><th scope="row">${t(row)}</th>${cells.map((c, i) => `<td${i === 0 ? ' class="us"' : ''}>${t(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<div class="note"><strong>${t('compare_others_title')}.</strong> ${t('compare_others_text')}</div></div></section>${band}`,
    faq: () => `${plain('faq_title', 'faq_lede')}<section class="block"><div class="wrap" style="max-width:52rem">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<details class="q"><summary>${t(`q${n}`)}</summary><p>${t(`a${n}`)}</p></details>`).join('')}</div></section>${band}`,
  };
  const title = page === 'home' ? t('home_title').replace(/\*/g, '') : t({ features: 'features_title', pricing: 'pricing_title', compare: 'compare_title', faq: 'faq_title' }[page]);
  const description = t('home_lede');
  const path = Object.keys(FUNNEL_PAGES).find((p) => FUNNEL_PAGES[p] === page);
  const alternates = origin ? FUNNEL_LOCALES.map((l) => `<link rel="alternate" hreflang="${escape(l)}" href="${escape(origin)}${path}?lang=${encodeURIComponent(l)}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${escape(origin)}${path}">` : '';
  const social = origin ? `<meta property="og:title" content="${title} · Lightpost Hosted"><meta property="og:description" content="${description}"><meta property="og:type" content="website"><meta property="og:image" content="${escape(origin)}${assetUrl('editor-editing-light.webp')}"><meta name="twitter:card" content="summary_large_image">` : '';
  const langs = FUNNEL_LOCALES.map((l) => `<a href="${path}?lang=${encodeURIComponent(l)}" lang="${escape(l)}" hreflang="${escape(l)}"${l === key ? ' aria-current="true"' : ''}>${escape(NATIVE[l])}</a>`).join('');
  return `<!doctype html><html lang="${escape(key)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Lightpost Hosted</title><meta name="description" content="${description}">${social}${alternates}${HEAD_BITS}<style>${PAGE_CSS}</style></head>
<body><a class="skip" href="#main">${t('skip')}</a><header class="top"><div class="wrap"><a class="brand" href="${link('/')}">${MARK}Lightpost <span style="font-weight:500;color:var(--faint)">Hosted</span></a><nav class="main" aria-label="Main">${nav}${start(' small')}</nav></div></header>
<main id="main">${bodies[page]()}</main>
<footer class="foot"><div class="wrap"><p>${escape(supportNote(key))}</p><div class="row"><a href="${escape(termsUrl)}${q}">${t('footer_terms')}</a><a href="${escape(reportUrl)}">${t('footer_report')}</a><a href="${escape(editorUrl)}">${t('footer_free')}</a>${contact ? `<a href="mailto:${escape(contact)}">${t('footer_contact')}</a>` : ''}</div><p class="langs" aria-label="Language">${langs}</p></div></footer></body></html>
`;
}
