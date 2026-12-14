// The look shared by every public Lightpost Hosted page (the home, features, pricing, comparison and questions pages, the terms and
// the report form): one stylesheet, the logo, a small set of inline icons and the page frame. No scripts, no third-party requests;
// the display font is served from this site (see engine/funnel-assets). Light and dark follow the visitor's system.
// Nothing here uses yellow, gold or amber.

import { FUNNEL_FILES } from './funnel-assets.generated.js';

export const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The address a packed file is served at (its name carries a content hash, so it can be cached for good). */
export const assetUrl = (logical) => `/assets/${FUNNEL_FILES[logical].name}`;

const ICONS = {
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/>',
  shield: '<path d="M12 3l7.5 2.8v5.6c0 4.5-3.2 8.1-7.5 9.6-4.3-1.5-7.5-5.1-7.5-9.6V5.8z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  bolt: '<path d="M13 3L5.5 13.5H11L10 21l7.5-10.5H12z"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4.5l-4 15"/>',
  key: '<circle cx="8" cy="15" r="3.8"/><path d="M10.8 12.2L19 4M15.5 7.5L18 10M13.5 9.5L15.5 11.5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  rocket: '<path d="M14 4c3.5.2 6 2.7 6 6-2.2 3-5 5.5-8.2 7L7 12.2C8.500 9 11 6.200 14 4zM7 12.200L4 13l1.500 3M12 17l-.8 3-3-1.500"/><circle cx="15" cy="9" r="1.400"/>',
  pen: '<path d="M4 20l1-4L16.500 4.500a2 2 0 012.800 0l.2.2a2 2 0 010 2.800L8 19zM14 7l3 3"/>',
  user: '<circle cx="12" cy="8.500" r="3.800"/><path d="M4.500 20c.8-3.800 3.800-6 7.500-6s6.700 2.200 7.500 6"/>',
  heart: '<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0112 7.400a4.300 4.300 0 017.500 2.400C19.500 15.400 12 20 12 20z"/>',
};

/** An inline icon: decorative (hidden from screen readers), drawn with the surrounding text colour. */
export const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/** The mark: a lamp-post seen as a beam of light. Fills with the page's accent gradient. */
export const MARK = '<svg class="mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><defs><linearGradient id="lpg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset=".55" stop-color="#38bdf8"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#lpg)"/><path d="M16 6.500c-3 0-5.200 2.200-5.200 5 0 1.900 1 3.200 2.200 4.200V20h6v-4.300c1.200-1 2.200-2.300 2.200-4.200 0-2.800-2.200-5-5.200-5z" fill="#fff" fill-opacity=".95"/><path d="M13.500 22.500h5M14.500 25h3" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/></svg>';

export const SHELL_CSS = `
:root{color-scheme:light dark;--bg:#f5f7fb;--bg2:#eaeff8;--surface:#fff;--glass:rgba(255,255,255,.72);--ink:#0b1220;--soft:#475069;--faint:#576079;--line:rgba(11,18,32,.11);--accent:#0b6e8f;--accent-ink:#0a5a76;--on:#fff;--beam:linear-gradient(115deg,#0d9488 0%,#0284c7 48%,#6d28d9 100%);--glow1:rgba(45,212,191,.28);--glow2:rgba(99,102,241,.22);--shadow:0 1px 2px rgba(11,18,32,.06),0 12px 32px -8px rgba(11,18,32,.18),0 40px 80px -24px rgba(11,18,32,.22);--r:1.1rem;--display:"Lightpost Display",ui-rounded,"Avenir Next","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;--body:system-ui,-apple-system,"Segoe UI Variable Text","Segoe UI",Roboto,"Helvetica Neue","Noto Sans","Hiragino Sans","PingFang SC","Malgun Gothic",sans-serif}
@media(prefers-color-scheme:dark){:root{--bg:#070b16;--bg2:#0c1222;--surface:#0f1628;--glass:rgba(18,26,48,.66);--ink:#eef2ff;--soft:#a9b4d0;--faint:#8591ae;--line:rgba(180,196,255,.14);--accent:#5eead4;--accent-ink:#7dd3fc;--on:#04121f;--beam:linear-gradient(115deg,#2dd4bf 0%,#38bdf8 50%,#a78bfa 100%);--glow1:rgba(45,212,191,.2);--glow2:rgba(124,92,255,.26);--shadow:0 1px 2px rgba(0,0,0,.4),0 18px 40px -10px rgba(0,0,0,.6),0 50px 90px -30px rgba(0,0,0,.7)}}
*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;scroll-padding-top:5rem}
body{margin:0;font:1.0625rem/1.65 var(--body);color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased;overflow-x:clip}
img,svg{max-width:100%;display:block}a{color:var(--accent-ink);text-underline-offset:.2em}a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent-ink);outline-offset:3px;border-radius:.35rem}
.skip{position:absolute;inset-inline-start:1rem;top:-4rem;background:var(--surface);color:var(--ink);padding:.6rem 1rem;border-radius:.6rem;z-index:20;box-shadow:var(--shadow)}.skip:focus{top:1rem}
.wrap{width:min(100% - 2.5rem,72rem);margin-inline:auto}
header.top{position:sticky;top:0;z-index:10;backdrop-filter:saturate(1.6) blur(14px);-webkit-backdrop-filter:saturate(1.6) blur(14px);background:color-mix(in srgb,var(--bg) 78%,transparent);border-bottom:1px solid var(--line)}
header.top .wrap{display:flex;align-items:center;gap:.75rem 1.5rem;justify-content:space-between;min-height:4rem;flex-wrap:wrap;padding-block:.5rem}
.brand{display:inline-flex;align-items:center;gap:.6rem;font:700 1.12rem/1 var(--display);color:var(--ink);text-decoration:none;letter-spacing:-.01em}
nav.main{display:flex;align-items:center;flex-wrap:wrap;gap:.25rem .35rem}nav.main a{color:var(--soft);text-decoration:none;padding:.45rem .8rem;border-radius:999px;font-size:.97rem;font-weight:500}nav.main a:hover{color:var(--ink);background:color-mix(in srgb,var(--ink) 7%,transparent)}nav.main a[aria-current=page]{color:var(--ink);background:color-mix(in srgb,var(--ink) 9%,transparent)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.55rem;border-radius:999px;padding:.85rem 1.5rem;font:600 1.02rem/1.2 var(--body);text-decoration:none;border:1px solid transparent;transition:transform .2s ease,box-shadow .2s ease,background .2s ease}
.btn .ic{width:1.1rem;height:1.1rem}.btn.primary{background:var(--beam);color:#fff;box-shadow:0 6px 18px -4px rgba(2,132,199,.55),inset 0 1px 0 rgba(255,255,255,.25)}.btn.primary:hover{transform:translateY(-2px);box-shadow:0 12px 26px -6px rgba(2,132,199,.6),inset 0 1px 0 rgba(255,255,255,.3)}
@media(prefers-color-scheme:dark){.btn.primary{color:var(--on)}}
.btn.line{color:var(--ink);background:var(--glass);border-color:var(--line)}.btn.line:hover{border-color:color-mix(in srgb,var(--ink) 30%,transparent);transform:translateY(-2px)}.btn.small{padding:.55rem 1.05rem;font-size:.95rem}
h1,h2,h3{font-family:var(--display);letter-spacing:-.025em;line-height:1.06;margin:0;font-weight:700;text-wrap:balance}
:lang(ja) :is(h1,h2,h3),:lang(ko) :is(h1,h2,h3),:lang(zh-Hans) :is(h1,h2,h3){letter-spacing:0;line-height:1.25}
h1{font-size:clamp(2.4rem,1rem + 4.2vw,4.1rem);font-weight:800;overflow-wrap:break-word;hyphens:auto}h2{font-size:clamp(1.9rem,1.1rem + 3vw,3.1rem)}h3{font-size:1.28rem;line-height:1.2;letter-spacing:-.015em}
.grad{background:var(--beam);-webkit-background-clip:text;background-clip:text;color:transparent}
.lede{font-size:clamp(1.12rem,1rem + .55vw,1.38rem);color:var(--soft);max-width:38rem;margin:1.4rem 0 0;text-wrap:pretty}
.eyebrow{display:inline-flex;align-items:center;gap:.55rem;font-size:.9rem;font-weight:600;color:var(--soft);background:var(--glass);border:1px solid var(--line);border-radius:999px;padding:.35rem .9rem .35rem .7rem;backdrop-filter:blur(8px)}
.eyebrow i{width:.55rem;height:.55rem;border-radius:50%;background:var(--beam);box-shadow:0 0 0 4px color-mix(in srgb,#2dd4bf 25%,transparent)}
.hero{position:relative;padding:clamp(2.5rem,6vw,5rem) 0 clamp(2.5rem,5vw,4.5rem);isolation:isolate;overflow-x:clip}
.hero::before{content:"";position:absolute;inset:-6rem -20vw auto -20vw;height:46rem;z-index:-1;background:radial-gradient(38rem 24rem at 72% 30%,var(--glow2),transparent 70%),radial-gradient(34rem 22rem at 22% 12%,var(--glow1),transparent 70%)}
.hero .cols{display:grid;gap:clamp(2.5rem,5vw,4rem);align-items:center}
@media(min-width:62rem){.hero .cols{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}.stage{margin-inline-end:-2rem}}
.cta-row{display:flex;flex-wrap:wrap;gap:.8rem;margin-top:2rem}.fine{color:var(--faint);font-size:.95rem;margin:1.1rem 0 0}.fine strong{color:var(--soft);font-weight:600}
.proof{display:flex;flex-wrap:wrap;gap:.6rem 1.4rem;list-style:none;padding:0;margin:2rem 0 0;color:var(--soft);font-size:.97rem}.proof li{display:flex;align-items:center;gap:.5rem}.proof .ic{width:1.15rem;height:1.15rem;color:var(--accent-ink)}
details.why{margin-top:.9rem;color:var(--soft);font-size:.97rem;max-width:36rem}details.why summary{cursor:pointer;color:var(--accent-ink);font-weight:600;list-style:none;display:inline-flex;gap:.4rem;align-items:center}details.why summary::-webkit-details-marker{display:none}details.why summary::after{content:"+";font-weight:700}details.why[open] summary::after{content:"\\2212"}details.why p{margin:.5rem 0 0}
.stage{position:relative;padding:0 0 3.5rem}
.win{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow);overflow:hidden;transform:perspective(1800px) rotateY(-5deg) rotateX(2deg);transform-origin:70% 50%}
@media(max-width:61.99rem){.win{transform:none}}
.win .bar{display:flex;gap:.4rem;padding:.65rem .9rem;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--ink) 4%,var(--surface))}.win .bar i{width:.62rem;height:.62rem;border-radius:50%;background:color-mix(in srgb,var(--ink) 18%,transparent)}
.win img{width:100%;height:auto}
.phone{position:absolute;inset-inline-end:-.5rem;bottom:0;width:30%;max-width:12.5rem;aspect-ratio:390/844;background:#0b1220;border-radius:1.9rem;padding:.4rem;box-shadow:var(--shadow);border:1px solid color-mix(in srgb,#fff 18%,transparent);animation:drift 9s ease-in-out infinite}
.phone img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:1.5rem}
.chip{position:absolute;inset-inline-start:-.5rem;bottom:2.6rem;display:flex;align-items:center;gap:.6rem;background:var(--glass);border:1px solid var(--line);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:1rem;padding:.7rem 1rem;box-shadow:var(--shadow);font-size:.92rem;font-weight:600;animation:drift 11s ease-in-out -3s infinite}
.chip .ic{width:1.5rem;height:1.5rem;padding:.25rem;border-radius:50%;background:var(--beam);color:#fff}.chip small{display:block;color:var(--faint);font-weight:500;font-size:.8rem}
@keyframes drift{0%,100%{transform:translateY(0)}50%{transform:translateY(-.55rem)}}
section.block{padding:clamp(3rem,7vw,6rem) 0}section.alt{background:linear-gradient(180deg,transparent,var(--bg2) 12%,var(--bg2) 88%,transparent)}
.head{max-width:44rem;margin-bottom:clamp(1.8rem,4vw,3rem)}.head p{color:var(--soft);font-size:1.15rem;margin:1rem 0 0;text-wrap:pretty}.kicker{font:600 .85rem/1 var(--body);text-transform:uppercase;letter-spacing:.12em;color:var(--accent-ink);margin:0 0 .9rem}:lang(ja) .kicker,:lang(ko) .kicker,:lang(zh-Hans) .kicker{letter-spacing:.04em;text-transform:none}
.steps{display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr));list-style:none;padding:0;margin:0;counter-reset:s}
.step{position:relative;background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:1.25rem;display:flex;flex-direction:column;gap:.8rem;counter-increment:s;box-shadow:0 1px 2px rgba(11,18,32,.04)}
.step .num{width:2.1rem;height:2.1rem;border-radius:50%;background:var(--beam);color:#fff;font:700 1rem/2.1rem var(--display);text-align:center}.step .num::before{content:counter(s)}
@media(prefers-color-scheme:dark){.step .num{color:var(--on)}}
.step p{margin:0;color:var(--soft)}.shot{border-radius:.8rem;overflow:hidden;border:1px solid var(--line);background:var(--surface);aspect-ratio:16/10}.shot img{width:100%;height:100%;object-fit:cover;object-position:top left}
.gallery{display:flex;gap:1.1rem;overflow-x:auto;scroll-snap-type:x mandatory;padding:.5rem .25rem 1.4rem;margin-inline:-.25rem;scrollbar-width:thin}.gallery:focus-visible{outline-offset:-3px}
.tile{flex:0 0 min(84vw,22rem);scroll-snap-align:start;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;box-shadow:0 1px 2px rgba(11,18,32,.05),0 14px 30px -18px rgba(11,18,32,.3)}
.tile .pic{position:relative;aspect-ratio:16/11;background:var(--bg2);overflow:hidden}.tile .pic img.d{width:100%;height:100%;object-fit:cover;object-position:top}
.tile .pic .ph{position:absolute;inset-inline-end:.7rem;bottom:-1.4rem;width:26%;aspect-ratio:390/844;background:#0b1220;border-radius:.9rem;padding:.18rem;box-shadow:var(--shadow)}.tile .pic .ph img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:.72rem}
.tile figcaption{padding:.9rem 1.1rem 1.05rem;font:600 1.02rem/1.3 var(--display)}.tile figcaption span{display:block;font:400 .9rem/1.4 var(--body);color:var(--faint);margin-top:.15rem}
.pair{display:grid;gap:1.5rem;align-items:center;grid-template-columns:1fr}@media(min-width:56rem){.pair{grid-template-columns:1fr auto 1fr}}
.pair .arrow{justify-self:center;width:3.2rem;height:3.2rem;border-radius:50%;background:var(--beam);color:#fff;display:grid;place-items:center;box-shadow:0 10px 24px -8px rgba(2,132,199,.6)}.pair .arrow .ic{width:1.5rem;height:1.5rem}@media(max-width:55.99rem){.pair .arrow{transform:rotate(90deg)}}
.pair .label{font:600 .9rem/1 var(--body);color:var(--faint);margin:0 0 .7rem;text-transform:uppercase;letter-spacing:.1em}:lang(ja) .pair .label,:lang(ko) .pair .label,:lang(zh-Hans) .pair .label{letter-spacing:.03em;text-transform:none}
.grid{display:grid;gap:1.1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))}
.card{position:relative;background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:1.4rem;transition:transform .25s ease,border-color .25s ease}.card:hover{transform:translateY(-3px);border-color:color-mix(in srgb,var(--accent-ink) 45%,var(--line))}
.card .ic{width:2.6rem;height:2.6rem;padding:.55rem;border-radius:.8rem;color:var(--accent-ink);background:color-mix(in srgb,var(--accent-ink) 12%,transparent);margin-bottom:1rem}.card p{margin:.5rem 0 0;color:var(--soft)}
.plans{display:grid;gap:1.1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));max-width:46rem}
.plan{position:relative;background:var(--glass);border:1px solid var(--line);border-radius:calc(var(--r) + .3rem);padding:1.7rem}.plan.best{background:linear-gradient(var(--surface),var(--surface)) padding-box,var(--beam) border-box;border:1.5px solid transparent;box-shadow:var(--shadow)}
.plan .pname{font-size:1.1rem;font-weight:700;color:var(--soft);margin:0}.price{font:800 clamp(2.6rem,2rem + 2vw,3.5rem)/1 var(--display);letter-spacing:-.03em;margin:.7rem 0 .15rem;font-variant-numeric:tabular-nums}.plan .per{color:var(--faint);margin:0}.tag{position:absolute;inset-inline-end:1.2rem;top:-.8rem;background:var(--beam);color:#fff;font:700 .78rem/1 var(--body);padding:.4rem .75rem;border-radius:999px;letter-spacing:.02em}
@media(prefers-color-scheme:dark){.tag{color:var(--on)}}
.ticks{list-style:none;padding:0;margin:1rem 0 0;display:grid;gap:.6rem}.ticks li{display:flex;gap:.7rem;color:var(--soft)}.ticks .ic{flex:none;width:1.3rem;height:1.3rem;margin-top:.2rem;color:var(--accent-ink)}
.note{background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:1.1rem 1.3rem;margin:1.6rem 0 0;color:var(--soft);max-width:46rem}.note strong{color:var(--ink)}
.cta-band{margin:clamp(3rem,6vw,5rem) auto;text-align:center;padding:clamp(2.2rem,5vw,4rem) 1.5rem;border-radius:calc(var(--r) + .6rem);background:radial-gradient(40rem 16rem at 50% 0%,var(--glow2),transparent 70%),radial-gradient(30rem 14rem at 15% 100%,var(--glow1),transparent 70%),var(--glass);border:1px solid var(--line);box-shadow:var(--shadow)}.cta-band p{color:var(--soft);max-width:34rem;margin:1rem auto 0;font-size:1.12rem}.cta-band .cta-row{justify-content:center}
details.q{border-top:1px solid var(--line);padding:1.1rem .25rem}details.q:last-of-type{border-bottom:1px solid var(--line)}details.q summary{cursor:pointer;font:600 1.12rem/1.4 var(--display);display:flex;justify-content:space-between;gap:1rem;align-items:center;list-style:none}details.q summary::-webkit-details-marker{display:none}details.q summary::after{content:"+";flex:none;width:1.9rem;height:1.9rem;border-radius:50%;border:1px solid var(--line);display:grid;place-items:center;font:500 1.2rem/1 var(--body);color:var(--soft);transition:transform .2s}details.q[open] summary::after{content:"\\2212"}details.q p{margin:.7rem 0 0;color:var(--soft);max-width:44rem}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:var(--r);background:var(--glass)}.scroll:focus-visible{outline-offset:-3px}table{border-collapse:collapse;width:100%;min-width:44rem;font-size:.98rem}th,td{padding:.85rem 1rem;text-align:start;vertical-align:top;border-bottom:1px solid var(--line)}tbody tr:last-child :is(th,td){border-bottom:0}thead th{font:600 .95rem/1.3 var(--display);background:color-mix(in srgb,var(--ink) 4%,transparent)}tbody th{font-weight:600}th.us,td.us{background:color-mix(in srgb,var(--accent-ink) 10%,transparent)}td{color:var(--soft)}td.us{color:var(--ink);font-weight:600}
footer.foot{border-top:1px solid var(--line);margin-top:clamp(2rem,5vw,4rem);padding:2.2rem 0 3rem;color:var(--soft);font-size:.96rem}footer.foot .row{display:flex;flex-wrap:wrap;gap:.6rem 1.5rem;margin:.7rem 0}footer.foot a{color:var(--soft)}footer.foot a:hover{color:var(--ink)}.langs{display:flex;flex-wrap:wrap;gap:.2rem .9rem}.langs a[aria-current]{color:var(--ink);font-weight:600;text-decoration:none}
.prose{max-width:44rem;margin-inline:auto;padding:clamp(2rem,5vw,3.5rem) 0}.prose h1{font-size:clamp(2rem,1.2rem + 3vw,3rem)}.prose h2{font-size:1.4rem;margin-top:2.4rem}.prose :is(p,li){color:var(--soft)}.prose aside{background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:.4rem 1.3rem 1rem;margin:1.4rem 0}.prose nav.toc{display:flex;flex-wrap:wrap;gap:.4rem .6rem;margin:1rem 0}.prose nav.toc a{font-size:.92rem;background:var(--glass);border:1px solid var(--line);border-radius:999px;padding:.3rem .8rem;text-decoration:none;color:var(--soft)}
.form label{display:block;margin:1.1rem 0 .35rem;font-weight:600;color:var(--ink)}.form :is(input,select,textarea){font:inherit;width:100%;padding:.75rem .9rem;border-radius:.8rem;border:1px solid var(--line);background:var(--surface);color:var(--ink)}.form button{font:600 1rem var(--body);width:auto;margin-top:1.2rem;padding:.85rem 1.6rem;border:0;border-radius:999px;background:var(--beam);color:#fff;cursor:pointer}@media(prefers-color-scheme:dark){.form button{color:var(--on)}}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.win.flat{transform:none}.shot.approve{display:grid;place-items:center;aspect-ratio:16/10;background:radial-gradient(18rem 10rem at 70% 20%,var(--glow2),transparent 70%),radial-gradient(16rem 10rem at 20% 90%,var(--glow1),transparent 70%),var(--bg2)}.ac{display:grid;gap:.6rem;width:min(88%,16rem)}.ac p{display:flex;align-items:center;gap:.6rem;margin:0;padding:.65rem .85rem;background:var(--glass);border:1px solid var(--line);border-radius:.8rem;color:var(--ink);font-size:.93rem;font-weight:600;backdrop-filter:blur(8px)}.ac .ic{flex:none;width:1.4rem;height:1.4rem;color:var(--accent-ink)}
.reveal{animation:rise .7s cubic-bezier(.2,.7,.2,1) both}.reveal.d1{animation-delay:.08s}.reveal.d2{animation-delay:.16s}.reveal.d3{animation-delay:.24s}
@keyframes rise{from{transform:translateY(14px)}to{transform:none}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.win{transform:none}}
@media(max-width:40rem){header.top{position:static}header.top .wrap{justify-content:center}nav.main{justify-content:center}.phone{width:34%}.chip{inset-inline-start:0;bottom:1.2rem}.stage{padding-bottom:2.2rem}}
`;

const FONT_CSS = `@font-face{font-family:"Lightpost Display";src:url(${assetUrl('display-latin-ext.woff2')}) format("woff2");font-weight:200 800;font-display:swap;unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"Lightpost Display";src:url(${assetUrl('display-latin.woff2')}) format("woff2");font-weight:200 800;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
`;

/** The whole stylesheet: the display font, then the shared look. */
export const PAGE_CSS = FONT_CSS + SHELL_CSS;

/** The theme colours for the browser bar, and the font preload, for a page head. */
export const HEAD_BITS = `<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#f5f7fb" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#070b16" media="(prefers-color-scheme: dark)"><link rel="preload" href="${assetUrl('display-latin.woff2')}" as="font" type="font/woff2" crossorigin>`;
