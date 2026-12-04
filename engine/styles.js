// The layout and art direction of published sites. Rules only reference colour
// tokens (the photo scrim, lightbox and photo labels, which sit on pictures,
// are the exceptions), so the contrast guarantee covers every one of them.

export const BASE = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-body);font-size:clamp(1.02rem,.97rem + .25vw,1.18rem);line-height:1.65;overflow-wrap:break-word;min-height:100vh;display:flex;flex-direction:column;overflow-x:clip;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;font-kerning:normal}
main{flex:1}
main:focus{outline:none}
img,video,iframe{max-width:100%;display:block}
img{height:auto}
h1,h2,h3,h4{font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:var(--tracking);line-height:var(--leading);text-transform:var(--transform);margin:0 0 .5em;text-wrap:balance;overflow-wrap:anywhere}
h2{font-size:calc(clamp(2.15rem,1.2rem + 3.4vw,4.2rem) * var(--scale))}
h3{font-size:calc(clamp(1.3rem,1.12rem + .65vw,1.7rem) * var(--scale));letter-spacing:calc(var(--tracking) * .55);line-height:1.18}
p,ul,ol,blockquote,figure,dl,address{margin:0 0 1rem}
address{font-style:normal}
figure{margin:0}
p{text-wrap:pretty}
ul[class],ol[class]{list-style:none;padding:0}
a{color:var(--link);text-underline-offset:.2em;text-decoration-thickness:.07em}
a:hover{text-decoration-thickness:.15em}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
::selection{background:var(--mark);color:var(--mark-text)}
.sr-only{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.skip{position:absolute;left:1rem;top:-10rem;background:var(--btn-bg);color:var(--btn-text);padding:.6rem 1rem;border-radius:var(--radius);z-index:100}
.skip:focus{top:1rem}
.wrap{width:100%;max-width:74rem;margin:0 auto;padding:0 clamp(1.25rem,5vw,3rem)}
.wrap--narrow{max-width:50rem}
.wrap--tiny{max-width:38rem}
.wrap--wide{max-width:90rem}
.icon{width:1.4rem;height:1.4rem;flex:none}
.art{display:block;width:100%;height:100%}

/* ---------- sections, backgrounds and edges ---------- */
.section{--pad:calc(clamp(3.75rem,9vw,8rem) * var(--space));background:var(--bg);color:var(--text);padding:var(--pad) 0;position:relative;isolation:isolate}
.section.space-compact{--pad:calc(clamp(2rem,4vw,3.5rem) * var(--space))}
.section.space-roomy{--pad:calc(clamp(5.5rem,13vw,12rem) * var(--space))}
.tall-tall,.tall-screen{display:flex;flex-direction:column;justify-content:center}
.tall-tall{min-height:74vh}
.tall-screen{min-height:100vh;min-height:100svh}
.bg,.bg__scrim{position:absolute;inset:0;overflow:hidden;z-index:-2}
.bg__scrim{z-index:-1;background:var(--scrim)}
.bg__img{position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;object-fit:cover}
.bgfx{position:absolute;inset:0;overflow:hidden;z-index:-1;pointer-events:none}
.bgfx>i{position:absolute;inset:0;display:block}
.bgpause{position:absolute;right:1rem;bottom:1rem;z-index:3;display:grid;place-items:center;width:2.9rem;height:2.9rem;border-radius:50%;border:1px solid rgba(255,255,255,.55);background:rgba(10,10,14,.72);color:#fff;cursor:pointer;font:inherit}
.bgpause::before{content:"";width:.8rem;height:.95rem;border-inline:.27rem solid currentColor;box-sizing:border-box}
.bgpause[data-paused]::before{width:0;height:0;border-block:.55rem solid transparent;border-left:.9rem solid currentColor;border-right:0;margin-left:.2rem}
.parallax-ready .bgfx[data-parallax]>i{inset:-18%;will-change:transform}
.parallax-ready [data-parallax="reverse"] .bg__img{top:-15%;height:130%;will-change:transform}
.parallax-ready [data-parallax="drift"] .bg__img,.parallax-ready [data-parallax="turn"] .bg__img{left:-12%;top:-12%;width:124%;height:124%;will-change:transform}
@media print{.bgfx,.bgpause{display:none}}
.has-bg{color:#fff;background:#000}
.parallax-ready [data-parallax="parallax"] .bg__img{top:-10%;height:120%;will-change:transform}
.parallax-ready [data-parallax="deep"] .bg__img{top:-25%;height:150%;will-change:transform}
.parallax-ready [data-parallax="zoom"] .bg__img{will-change:transform}
.edge-line::before{height:1px;left:7%;right:7%;bottom:auto;top:0;background:var(--line)}
.edge{--edge:clamp(1.75rem,4.5vw,4.5rem)}
.edge::before{content:"";position:absolute;left:0;right:0;bottom:calc(100% - 1px);height:var(--edge);background:var(--bg);z-index:1;pointer-events:none}
.edge-slant::before{clip-path:polygon(0 100%,100% 0,100% 100%)}
.edge-curve::before{clip-path:ellipse(75% 100% at 50% 100%)}
.edge-arch::before{height:calc(var(--edge) * 1.7);clip-path:ellipse(52% 100% at 50% 100%)}
.edge-wave::before{clip-path:polygon(0 55%,6% 40%,12% 30%,18% 28%,25% 36%,32% 52%,38% 66%,44% 74%,50% 72%,56% 60%,62% 42%,68% 26%,75% 18%,82% 22%,88% 36%,94% 52%,100% 62%,100% 100%,0 100%)}
.has-bg.edge::before{display:none}
.align-left .section__head{text-align:left;margin-left:0}
.align-center .section__head,.align-center .wrap{text-align:center}
.align-center .section__head{margin-left:auto;margin-right:auto}
.align-center .actions{justify-content:center}

.section__head{margin:0 auto clamp(2.25rem,4.5vw,3.75rem);text-align:center;max-width:50rem}
.section__title{margin-bottom:.35em}
.section__intro{color:var(--muted);font-size:1.15em;max-width:38rem;margin-left:auto;margin-right:auto}
.section__head>:last-child{margin-bottom:0}
.rich>:last-child{margin-bottom:0}
.rich mark,.plan__features mark{background:var(--mark);color:var(--mark-text);padding:0 .2em;border-radius:.2em}
.t-center{text-align:center}
.t-right{text-align:right}
ul.t-center,ol.t-center{list-style-position:inside;padding-left:0!important}
.t-large{font-size:1.32em;line-height:1.5}
.t-small{font-size:.84em;color:var(--muted)}
.t-accent{color:var(--accent)}
.rich blockquote{border-left:3px solid var(--accent);padding-left:1.1rem;font-family:var(--font-heading);font-size:1.3em;line-height:1.35}
.rich ul{padding-left:1.2rem}
.rich li::marker{color:var(--accent)}
.eyebrow{color:var(--accent);font-weight:700;margin-bottom:1.1rem;line-height:1.3}
.caption,.smallprint,.fineprint{color:var(--muted);font-size:.88em;text-align:center;margin-top:1rem}
.empty{border:2px dashed var(--control);border-radius:var(--radius);padding:1.75rem;text-align:center;color:var(--muted)}
.empty--page{margin:4rem auto;max-width:30rem}

/* Titles inside boxes stay box-sized even when they must be an h2. */
:is(.card,.product,.plan,.step,.menu__group,.cv__row) :is(h2,h3){font-size:calc(clamp(1.25rem,1.1rem + .5vw,1.55rem) * var(--scale));letter-spacing:calc(var(--tracking) * .5);line-height:1.2;overflow-wrap:break-word}

/* ---------- buttons ---------- */
.actions{display:flex;flex-wrap:wrap;gap:.85rem;margin-top:2rem}
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:.6em;min-height:3.25rem;padding:.8rem 1.65rem;border:2px solid var(--btn-bg);border-radius:var(--radius-btn);background:var(--btn-bg);color:var(--btn-text);font:inherit;font-size:.98em;font-weight:700;letter-spacing:-.005em;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer}
.btn:hover{text-decoration:underline}
.actions>a.btn:first-child::after,.cta .actions>a.btn:first-child::after{content:"\\2192";font-weight:400;font-size:1.15em;line-height:1}
.btn--small{min-height:2.75rem;padding:.5rem 1.15rem;font-size:.9em}
.btn--ghost,.buttons-outline .btn{background:transparent;color:var(--text)}
.buttons-soft .btn--ghost{background:color-mix(in srgb,var(--text) 11%,transparent);border-color:color-mix(in srgb,var(--text) 22%,transparent);color:var(--text)}
.buttons-soft .btn--ghost:hover{background:color-mix(in srgb,var(--text) 20%,transparent)}
.bsize-compact .btn:not(.btn--small){min-height:2.5rem;padding:0 1.1rem;font-size:.86rem}
.buttons-outline .btn:hover{background:var(--btn-bg);color:var(--btn-text)}
.buttons-outline .btn--ghost:hover{background:var(--surface);color:var(--text)}

/* ---------- header and footer ---------- */
.banner{background:var(--bg);color:var(--text);text-align:center;padding:.65rem 1rem;font-weight:700;font-size:.9em}
.banner a{color:var(--link)}
.site-header{background:var(--bg);color:var(--text);z-index:30;position:relative;border-bottom:1px solid var(--line)}
.site-header.is-sticky{position:sticky;top:0}
.site-header .wrap{display:flex;align-items:center;gap:1rem;min-height:4.6rem;padding-top:.55rem;padding-bottom:.55rem}
.brand{display:flex;align-items:center;gap:.7rem;margin-right:auto;color:var(--text);text-decoration:none;font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:calc(var(--tracking) * .5);text-transform:var(--transform);font-size:1.32rem;line-height:1.15;min-width:0;min-height:2.75rem}
.brand__logo{max-height:3rem;width:auto;max-width:min(12rem,38vw);object-fit:contain;flex:0 1 auto;min-width:0}
.brand__logo--page{width:2.1rem;height:2.1rem;border-radius:24%;object-fit:cover;flex:0 0 auto}
.brand__name{flex:1 1 auto;min-width:6.5rem;overflow-wrap:break-word}
.nav ul{display:flex;flex-wrap:wrap;gap:.2rem;list-style:none;margin:0;padding:0}
.nav a,.menu-toggle a{display:block;padding:.65rem .85rem;color:var(--text);text-decoration:none;font-weight:600;font-size:.9em;border-radius:var(--radius-btn)}
.nav a:hover{background:var(--surface)}
.nav a[aria-current],.menu-toggle a[aria-current]{color:var(--link);text-decoration:underline;text-underline-offset:.45em;text-decoration-thickness:2px}
.nav__list{align-items:center}
.mega>summary{display:flex;align-items:center;gap:.4rem;padding:.65rem .85rem;color:var(--text);font-weight:600;font-size:.9em;border-radius:var(--radius-btn);cursor:pointer;list-style:none;min-height:2.75rem;box-sizing:border-box}
.mega>summary::-webkit-details-marker{display:none}
.mega>summary:hover,.mega[open]>summary{background:var(--surface)}
.mega>summary.is-here{color:var(--link)}
.mega__chevron{width:.45rem;height:.45rem;border-right:2px solid currentColor;border-bottom:2px solid currentColor;rotate:45deg;translate:0 -.15rem;transition:rotate .15s}
.mega[open] .mega__chevron{rotate:225deg;translate:0 .1rem}
.nav .mega__panel{position:absolute;top:calc(100% + .35rem);left:0;z-index:40;box-sizing:border-box;display:flex;gap:1.5rem;padding:1.25rem;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:var(--radius-large);box-shadow:0 30px 60px -20px rgba(0,0,0,.35)}
.site-header .wrap{position:relative}
.nav .mega-item--list{position:relative}
.nav .mega-item--mega .mega__panel{left:1rem}
.nav .mega-item--center .mega__panel{left:50%;translate:-50% 0}
.nav .mega-item--mega.mega-item--end .mega__panel{left:auto;right:1rem}
.nav .mega-item--list.mega-item--end .mega__panel{left:auto;right:0}
.nav .mega__panel--list{min-width:15rem;max-width:calc(100vw - 2rem)}
.nav .mega__panel--wide{width:max-content;min-width:min(34rem,100%);max-width:100%}
.nav .mega-item .mega__panel--full{left:1rem;right:1rem;translate:none;width:auto}
.mega__cols{display:flex;flex:1 1 auto;gap:1.75rem;flex-wrap:wrap}
.mega__col{flex:1 1 11rem;min-width:0}
.mega__panel ul{display:block;margin:0;padding:0;list-style:none}
.mega__title{margin:0 0 .5rem;font-size:.72rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.mega__feature{align-self:flex-start;flex:0 0 14rem;max-width:100%;display:flex;flex-direction:column;gap:.5rem;padding:1rem;background:var(--surface);border-radius:var(--radius)}
.mega__feature p{margin:0;font-size:.9rem}.mega__feature .mega__title{color:var(--text);font-size:.8rem}
.mega__picture{width:100%;height:auto;aspect-ratio:3/2;object-fit:cover;border-radius:calc(var(--radius) / 2)}
.site-header.site-header .mega__panel a.mega__link{display:block;padding:.55rem .7rem;color:var(--text);font-size:.92rem;font-weight:600;font-family:var(--font-body);text-transform:none;letter-spacing:normal;border:0;margin:0;border-radius:calc(var(--radius) / 2);text-decoration:none;background:transparent}
.site-header.site-header .mega__panel a.mega__link::before{content:none}
.site-header.site-header .mega__panel a.mega__link:hover,.site-header.site-header .mega__panel a.mega__link:focus-visible{background:var(--surface);color:var(--text)}
.site-header.site-header .mega__panel a.mega__link[aria-current]{color:var(--link);text-decoration:none;background:var(--surface)}
.mega__label{display:block}.mega__desc{display:block;margin-top:.1rem;font-weight:400;font-size:.85em;color:var(--muted)}
.site-header.site-header .mega__panel a.btn{display:inline-flex;align-self:flex-start;color:var(--btn-text);background:var(--btn-bg);text-transform:none;letter-spacing:normal}
.menu-toggle .mega>summary{font-family:var(--font-heading);font-size:1.4rem;padding:.7rem 1rem;border:0;justify-content:space-between;min-height:0;font-weight:inherit}
.menu-toggle .mega__panel{position:static;display:block;translate:none;min-width:0;max-width:none;margin:0 0 .5rem;padding:.25rem .5rem .75rem 1rem;border:0;box-shadow:none;border-left:2px solid var(--line);border-radius:0;background:transparent}
.menu-toggle .mega__cols{display:block}.menu-toggle .mega__col{margin-bottom:.75rem}
.menu-toggle .mega__feature{margin-top:.5rem;max-width:none}
.site-header.site-header .menu-toggle .mega__panel a.mega__link{font-size:1rem}
.menu-toggle{display:none;flex:none}
.menu-toggle summary{display:flex;align-items:center;gap:.55rem;min-height:2.75rem;padding:0 1rem;border:1px solid var(--control);border-radius:var(--radius-btn);cursor:pointer;list-style:none;font-weight:700;font-size:.9em}
.menu-toggle summary::-webkit-details-marker{display:none}
.menu-toggle__bars{width:1rem;height:.7rem;border-top:2px solid currentColor;border-bottom:2px solid currentColor;position:relative}
.menu-toggle__bars::after{content:"";position:absolute;left:0;right:0;top:calc(50% - 1px);border-top:2px solid currentColor}
.menu-toggle nav{position:absolute;left:.75rem;right:.75rem;top:calc(100% + .4rem);background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-large);box-shadow:0 30px 60px rgba(0,0,0,.28);max-height:70vh;overflow:auto}
.menu-toggle ul{list-style:none;margin:0;padding:.6rem}
.menu-toggle a{font-family:var(--font-heading);font-size:1.4rem;padding:.7rem 1rem}
.site-header.site-header--clear.is-over{position:absolute;left:0;right:0;top:auto;z-index:30;background:linear-gradient(rgba(0,0,0,.72),rgba(0,0,0,.36) 70%,transparent);border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none}
.site-header.site-header--clear.is-over.is-sticky.is-stuck{position:fixed;top:0;background:var(--bg);border-bottom:1px solid var(--line)}
.site-header--clear.is-over+main>.hero:first-child{padding-top:6.5rem}
.site-header--clear.is-over .menu-toggle nav{background:#0b0d12}
.site-header .brand{min-width:0;flex:0 1 auto}.site-header .brand__name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.header-tools{display:flex;align-items:center;gap:.25rem;margin-left:auto}
.header-tools+.btn,.header-tools+.menu-toggle{margin-left:.5rem}
.nav+.header-tools{margin-left:1rem}
.tool{display:grid;place-items:center;width:2.75rem;height:2.75rem;padding:0;border:0;border-radius:var(--radius-btn);background:transparent;color:var(--text);cursor:pointer}
.lang-notice{position:fixed;left:50%;bottom:1rem;z-index:60;transform:translateX(-50%);display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.6rem 1rem;width:min(42rem,calc(100% - 1.5rem));padding:.9rem 1.1rem;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:var(--radius-large);box-shadow:0 24px 60px -20px rgba(0,0,0,.5)}
.lang-notice p{margin:0;flex:1 1 14rem}
.langs{position:relative}
.langs summary{display:inline-flex;align-items:center;gap:.4rem;min-height:2.75rem;padding:.4rem .7rem;border-radius:var(--radius-btn);cursor:pointer;list-style:none;color:var(--text);font-size:.92em;font-weight:600}
.langs summary::-webkit-details-marker{display:none}
.langs summary:hover{background:var(--surface)}
.langs ul{position:absolute;right:0;top:calc(100% + .3rem);z-index:30;min-width:11rem;margin:0;padding:.4rem;list-style:none;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 18px 40px -18px rgba(0,0,0,.4)}
.langs a{display:block;padding:.55rem .8rem;border-radius:calc(var(--radius) / 2);color:var(--text);text-decoration:none}
.langs a:hover,.langs a[aria-current]{background:var(--surface);font-weight:700}
.tool--pill{display:inline-flex;align-items:center;width:auto;height:2.3rem;padding:0 .8rem;gap:.5rem;border:1px solid var(--line);border-radius:999px;font:inherit;font-size:.8rem;font-weight:600}
.tool--pill kbd{font:inherit;font-size:.68rem;opacity:.75;border:1px solid var(--line);border-radius:4px;padding:0 .35rem}
@media (max-width:640px){.tool--pill kbd{display:none}.tool--pill span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.tool--pill{width:2.75rem;height:2.75rem;padding:0}}
.tool:hover{background:var(--line)}.tool svg{width:1.3rem;height:1.3rem}.tool[hidden]{display:none}
[data-theme-switch] .ic-sun,[data-theme-switch][data-state="dark"] .ic-moon{display:none}
[data-theme-switch][data-state="dark"] .ic-sun{display:block}
.finder{width:min(36rem,calc(100% - 2rem));max-height:80vh;margin:8vh auto auto;padding:1rem;border:1px solid var(--line);border-radius:var(--radius-large);background:var(--bg);color:var(--text);box-shadow:0 30px 80px -20px rgba(0,0,0,.6)}
.finder::backdrop{background:rgba(0,0,0,.55)}
.finder__box{display:flex;gap:.5rem}
.finder__box input{flex:1;min-width:0;min-height:3rem;font:inherit;padding:0 1rem;color:var(--text);background:var(--surface);border:1px solid var(--control);border-radius:var(--radius)}
.finder__list{list-style:none;margin:1rem 0 0;padding:0;overflow:auto;max-height:55vh}
.finder__list a{display:block;padding:.7rem .85rem;border-radius:var(--radius);color:inherit;text-decoration:none}
.finder__list a:hover,.finder__list a:focus-visible{background:var(--surface);outline:2px solid var(--focus)}
.finder__list small{display:block;color:var(--muted)}
.finder__list .finder__snippet{font-size:.82rem;margin-top:.15rem}
.finder__list mark{background:var(--mark);color:var(--mark-text);border-radius:3px;padding:0 .1em}
.finder__none{margin:1rem 0 0;color:var(--muted)}
@media print{.header-tools,.finder{display:none}}
.site-header--pill{background:transparent;border:0;padding:.7rem clamp(.6rem,2vw,1.5rem) 0;margin-bottom:-5.1rem}
.site-header--pill+main>.section:first-child{padding-top:calc(var(--pad) + 4.2rem)}
.site-header--pill+main>.hero--cover:first-child{padding-top:7rem}
.site-header--pill .wrap{max-width:70rem;min-height:4rem;padding:.4rem .6rem .4rem 1.35rem;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-btn);box-shadow:0 14px 40px -18px rgba(0,0,0,.35)}
.site-header--pill.is-sticky{top:0}
.site-header--centered .wrap{flex-direction:column;text-align:center;gap:.35rem;padding-top:1.4rem}
.site-header--centered .brand{margin-right:0;font-size:1.9rem}
@media (max-width:820px){
.nav{display:none}.menu-toggle{display:block}.site-header .btn--small{display:none}
.site-header--centered .wrap{flex-direction:row;padding-top:.55rem}.site-header--centered .brand{margin-right:auto;font-size:1.25rem}
.brand{font-size:1.1rem}.brand__logo{max-height:2.5rem;max-width:30vw}
.site-header--pill .wrap{padding-left:1.1rem}
}

.site-footer{background:var(--bg);color:var(--text);padding:clamp(3.5rem,7vw,6rem) 0 0;text-align:center;font-size:.93em;overflow:hidden}
.site-footer p{margin:1rem 0 0;color:var(--muted)}
.site-footer .wrap{padding-bottom:2.5rem}
.footer-nav ul{display:flex;flex-wrap:wrap;justify-content:center;gap:.35rem 1.75rem;list-style:none;padding:0;margin:0 0 1.5rem}
.footer-nav a{display:inline-block;padding:.5rem 0;color:var(--text);font-family:var(--font-heading);font-size:1.3em;text-decoration:none;text-transform:var(--transform)}
.footer-nav a:hover{text-decoration:underline}
.backlink{display:grid;place-items:center;width:2.75rem;height:2.75rem;flex:none;margin-right:-.35rem;color:var(--text);text-decoration:none;font-size:1.2rem;border-radius:var(--radius-btn)}
.backlink:hover{background:var(--surface)}
.footer-more ul{display:flex;flex-wrap:wrap;justify-content:center;gap:.15rem 1.35rem;list-style:none;padding:1.25rem 0;margin:0 0 1.5rem;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.footer-more a{display:inline-block;padding:.5rem 0;color:var(--muted);text-decoration:none;font-size:.92em}
.footer-more a:hover{text-decoration:underline}
.site-footer .wordmark{font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:var(--tracking);text-transform:var(--transform);font-size:clamp(2.75rem,11vw,9rem);line-height:.95;margin-top:2.5rem;color:var(--text);overflow-wrap:anywhere;text-wrap:balance}
.cta .social{margin-top:2rem}
.social-round .social a{border-radius:50%}
.social-filled .social a{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.social-filled .social a:hover{background:var(--text);border-color:var(--text);color:var(--bg)}
.social-plain .social a{border-color:transparent;width:2.6rem;height:2.6rem}
.social-plain .social a:hover{background:transparent;color:var(--accent)}
.social--big a{width:4rem;height:4rem}
.socials--cards .social{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:1rem}
.socials--cards .social a{width:auto;height:auto;flex-direction:column;gap:.6rem;padding:1.4rem 1rem;border-radius:var(--radius-large);background:var(--surface);font-weight:700;text-decoration:none}
.socials--cards .social a .icon{width:2rem;height:2rem}
.copybox{display:flex;flex-wrap:wrap;gap:.75rem 1.25rem;align-items:center;justify-content:space-between;max-width:46rem;margin:2.25rem auto 0;padding:.8rem 1rem;text-align:left;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:var(--radius)}
.copybox__line{display:flex;align-items:center;gap:.5rem;min-width:0;flex:1 1 14rem;justify-content:flex-end}
.copybox__words{display:flex;flex-direction:column;gap:.15rem;min-width:0;flex:1 1 14rem}.copybox__words small{color:var(--muted);font-size:.82rem}
.copybox code{overflow-wrap:anywhere;font-size:.85rem}
.social{display:flex;justify-content:center;flex-wrap:wrap;gap:.5rem;list-style:none;margin:0;padding:0}
.social a{display:grid;place-items:center;width:3.1rem;height:3.1rem;border-radius:var(--radius-btn);color:var(--text);border:1px solid var(--line)}
.social a:hover{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}

.actionbar{position:sticky;bottom:0;z-index:25;background:transparent;color:var(--text);padding:0 .75rem max(.75rem,env(safe-area-inset-bottom));pointer-events:none}
.actionbar--soft .btn{background:var(--surface);color:var(--text);border:1px solid var(--line)}
.actionbar--corner{display:flex;justify-content:flex-end}.actionbar--corner .btn{pointer-events:auto;box-shadow:0 16px 40px -14px rgba(0,0,0,.6)}
.actionbar__inner{pointer-events:auto;display:flex;align-items:center;justify-content:center;gap:1.25rem;width:fit-content;max-width:100%;margin:0 auto;padding:.55rem .6rem .55rem 1.35rem;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-btn);box-shadow:0 18px 45px -12px rgba(0,0,0,.45)}
.actionbar__inner p{margin:0;font-weight:700;font-size:.92em;line-height:1.3}
.actionbar__inner>:only-child{margin:0 auto}
@media (max-width:520px){.actionbar__inner{width:100%;justify-content:space-between;gap:.75rem;padding-left:1rem}}

/* ---------- device frames and app icons ---------- */
.device{position:relative;margin:0 auto;width:100%;background:#111114;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 45px 80px -35px rgba(0,0,0,.6)}
.device__screen{overflow:hidden;background:#000}
.device__screen img{width:100%;height:auto;display:block}
.media .device--phone{max-width:21rem}
.hero--peek .device--phone{max-width:23rem}
.device--phone{max-width:18.5rem;padding:.55rem;border-radius:3rem}
.device--phone .device__screen{border-radius:2.5rem}
.device--phone::before{content:"";position:absolute;top:1.15rem;left:50%;width:27%;height:1.35rem;margin-left:-13.5%;border-radius:99px;background:#050506;z-index:2}
.device--tablet{max-width:31rem;padding:.85rem;border-radius:1.9rem}
.device--tablet .device__screen{border-radius:1.1rem}
.device--window{max-width:46rem;padding:2.1rem 0 0;border-radius:.85rem;background:#26272d;overflow:hidden}
.device--window::before{content:"";position:absolute;top:.72rem;left:.9rem;width:.68rem;height:.68rem;border-radius:50%;background:#ff5f57;box-shadow:1.15rem 0 0 #febc2e,2.3rem 0 0 #28c840}
.device--watch{max-width:13.5rem;padding:.7rem;border-radius:3.6rem}
.device--watch .device__screen{border-radius:2.95rem}
.device--watch::after{content:"";position:absolute;right:-.45rem;top:28%;width:.45rem;height:3rem;border-radius:0 .3rem .3rem 0;background:#35363c}
.appicon{width:6rem;height:6rem;object-fit:cover}
.appicon--app{border-radius:22.4%;box-shadow:0 18px 34px -16px rgba(0,0,0,.5)}
.appicon--circle{width:11rem;height:11rem;border-radius:50%;box-shadow:0 18px 40px -18px rgba(0,0,0,.55)}
.appicon--plain{width:auto;max-width:14rem;object-fit:contain}
.hero__copy>.appicon{margin-bottom:1.35rem}
.hero--center .hero__copy>.appicon,.hero--simple .hero__copy>.appicon,.cta .appicon,.hero--glass .hero__copy>.appicon{display:block;margin-left:auto;margin-right:auto}
.cta .appicon{margin-bottom:1.5rem}
.textlink{display:inline-flex;align-items:center;gap:.4em;min-height:2.75rem;font-weight:700;font-size:.94em;color:var(--link)}
.textlink::after{content:"\\2192"}
.actions>.textlink{align-self:center}

/* ---------- welcome banner ---------- */
.hero{overflow-x:clip}
.hero__title{font-size:calc(clamp(2.9rem,1.3rem + 6.6vw,6.6rem) * var(--scale));margin-bottom:.3em;line-height:calc(var(--leading) - .03)}
.hero__text{font-size:clamp(1.12rem,1rem + .75vw,1.5rem);line-height:1.55;color:var(--muted);max-width:36rem}
.hero__copy>:last-child{margin-bottom:0}
.hero--center .wrap,.hero--simple .wrap{text-align:center}
.hero--center .hero__title{max-width:62rem;margin-left:auto;margin-right:auto}
.hero--center .hero__text,.hero--simple .hero__text{margin-left:auto;margin-right:auto}
.hero--center .actions,.hero--simple .actions{justify-content:center}
.hero--center.hero--noimage{padding-top:calc(var(--pad) * 1.25);padding-bottom:calc(var(--pad) * 1.25)}
.hero--center .hero__media{margin:clamp(2.75rem,6vw,5rem) auto 0;max-width:64rem}
.hero--center .frame .hero__img{width:100%;aspect-ratio:16/9;object-fit:cover}
.hero--simple{padding-bottom:calc(var(--pad) * .55)}
.hero--simple .hero__title{font-size:calc(clamp(2.3rem,1.4rem + 3vw,4rem) * var(--scale))}
.hero--split .wrap{display:grid;gap:clamp(2.75rem,5vw,5rem);align-items:center}
.hero--split .hero__title{font-size:calc(clamp(2.8rem,1.4rem + 5vw,5.4rem) * var(--scale))}
.hero--split .frame{aspect-ratio:4/5;max-height:80vh;width:100%;margin:0 auto}
.hero--split .hero__media{max-width:34rem;width:100%;justify-self:center}
@media (min-width:900px){.hero--split:not(.hero--noimage) .wrap{grid-template-columns:1.12fr .88fr}}
.hero--editorial .hero__copy{display:grid;gap:0 4rem}
.hero--editorial .hero__title{grid-column:1/-1;font-size:calc(clamp(3.3rem,1rem + 10vw,10.5rem) * var(--scale));line-height:calc(var(--leading) - .07);text-wrap:balance}
.hero--editorial .eyebrow{grid-column:1/-1}
.hero--editorial .actions{margin-top:0;align-self:start}
@media (min-width:900px){.hero--editorial .hero__copy{grid-template-columns:1.3fr 1fr}.hero--editorial .actions{justify-content:flex-end}}
.hero--editorial .hero__media{margin-top:clamp(2.5rem,5vw,4.5rem)}
.hero--editorial .frame{aspect-ratio:21/9;width:100%}
@media (max-width:700px){.hero--editorial .frame{aspect-ratio:4/5}}
.hero--center .hero__media--device{max-width:50rem}
.hero--peek{padding-bottom:0;overflow:hidden}
.hero--peek .hero__media{max-height:27rem;overflow:hidden}
.hero--peek .hero__media .device{border-bottom-left-radius:0;border-bottom-right-radius:0}
.hero--peek.hero--split .wrap{align-items:end}
.hero--glass{display:flex;align-items:center;justify-content:center;min-height:100vh;min-height:100svh}
.hero--glass .hero__copy{max-width:40rem;margin:0 auto;text-align:center;padding:clamp(1.75rem,5vw,3.5rem);border-radius:var(--radius-large);background:rgba(12,12,16,.52);border:1px solid rgba(255,255,255,.22);-webkit-backdrop-filter:blur(18px) saturate(1.25);backdrop-filter:blur(18px) saturate(1.25)}
.hero--glass .hero__title{font-size:calc(clamp(2.4rem,1.5rem + 3.6vw,4.4rem) * var(--scale))}
.hero--glass .hero__text{margin-left:auto;margin-right:auto}
.hero--glass .actions{justify-content:center}
.hero--fade{display:flex;align-items:center;min-height:min(88vh,50rem);overflow:hidden}
.hero--fade .wrap{position:relative;z-index:1}
.hero--fade .hero__copy{max-width:31rem}
.hero--fade .hero__title{font-size:calc(clamp(2.6rem,1.5rem + 3.4vw,4.6rem) * var(--scale))}
.hero--fade .hero__text{font-size:1.12em}
.hero__fade{position:absolute;top:0;bottom:0;right:0;width:62%;z-index:0}
.hero__fadeimg{width:100%;height:100%;object-fit:cover;-webkit-mask-image:linear-gradient(90deg,transparent,#000 34%);mask-image:linear-gradient(90deg,transparent,#000 34%)}
/* On narrow screens the words never sit on the photo: it moves above them. */
@media (max-width:899px){.hero--fade{display:flex;flex-direction:column;padding-top:0}.hero__fade{position:relative;width:100%;height:46vh}.hero__fadeimg{-webkit-mask-image:linear-gradient(180deg,#000 62%,transparent);mask-image:linear-gradient(180deg,#000 62%,transparent)}.hero--fade .wrap{margin-top:-1.5rem}}
@media (min-width:900px){.hero--fade .hero__title{max-width:34rem}}
.hero--cover{display:flex;flex-direction:column;justify-content:flex-end;min-height:min(92vh,54rem);min-height:min(92svh,54rem)}
.hero--cover .hero__copy{max-width:58rem}
.hero__hello{font-size:clamp(1.9rem,1.4rem + 1.6vw,2.7rem);line-height:1.1;margin:0 0 .9rem}
.hero__text.rich p{margin:0 0 .6em}.hero__text.rich a{color:inherit;text-decoration-thickness:2px;text-underline-offset:.2em;text-decoration-color:var(--accent)}
.hero--center .hero__text.rich{margin-left:auto;margin-right:auto}
.hero__jumps{list-style:none;display:inline-flex;flex-wrap:wrap;gap:.2rem;margin:1.25rem 0 0;padding:.25rem;border:1px solid var(--line);border-radius:calc(var(--radius-btn) + .25rem);background:rgba(127,127,127,.14);max-width:100%}
.hero__jumps li{margin:0}.hero__jumps a{display:flex;align-items:center;min-height:2.5rem;padding:0 1rem;border-radius:var(--radius-btn);color:var(--text);text-decoration:none;font-size:.9rem;font-weight:600}
@media (max-width:520px){.hero__jumps{display:grid;grid-template-columns:1fr 1fr;width:100%}.hero__jumps a{justify-content:center}}
.hero__jumps li:first-child a{background:var(--text);color:var(--bg)}
.hero__jumps a:hover,.hero__jumps a:focus-visible{background:var(--text);color:var(--bg)}
.hero__facts{list-style:none;display:flex;flex-wrap:wrap;gap:1.25rem 3rem;margin:2.5rem 0 0;padding:0}
.hero__facts li{display:flex;flex-direction:column;margin:0}
.hero__facts strong{font-family:var(--font-heading);font-weight:var(--heading-weight);font-size:2rem;line-height:1.1}
.hero__facts span{font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.hero--center :is(.hero__facts){justify-content:center}
.hero.hero--cover.hero--low{min-height:100vh;min-height:100svh;text-align:left;padding-bottom:3rem}
.hero--low .hero__copy{margin:0;max-width:48rem;text-align:left}
.hero--low .hero__copy>*{margin-left:0}.hero--low .hero__copy .actions{justify-content:flex-start}
.hero--cover .hero__title{font-size:calc(clamp(3.1rem,1.2rem + 8vw,8rem) * var(--scale))}

.hero__media{position:relative}
.frame{position:relative;overflow:hidden;border-radius:var(--radius-large);z-index:1}
.frame>img,.frame>svg{width:100%;height:100%;object-fit:cover}
.frame__deco{display:none;position:absolute;pointer-events:none}

/* ---------- picture and text ---------- */
.split{display:grid;gap:clamp(2.5rem,6vw,6rem);align-items:center}
.split__media{position:relative;width:100%;max-width:34rem;justify-self:center}
.split__media .frame{aspect-ratio:4/5}
.shape-natural .frame{aspect-ratio:auto}
.shape-natural .frame>svg{aspect-ratio:4/5}
.shape-square .frame{aspect-ratio:1}
.section .shape-circle .frame{aspect-ratio:1;border-radius:50%}
.shape-tall .frame{aspect-ratio:3/4}
@media (min-width:900px){.split{grid-template-columns:1fr 1fr}.split--solo{grid-template-columns:1fr}.split--right .split__media{order:2}}
.split--solo{max-width:46rem;margin:0 auto}
.prose--center,.prose--statement{text-align:center}
.prose--statement .rich{font-family:var(--font-heading);font-size:clamp(1.55rem,1rem + 2.2vw,2.7rem);line-height:1.32;letter-spacing:calc(var(--tracking) * .5)}
.prose--statement .rich::before{content:"";display:block;width:3rem;height:3px;margin:0 auto 1.75rem;background:var(--accent)}
.split__media--device .split__caption,.split__caption{color:var(--muted);font-size:.84em;text-align:center;margin-top:1.1rem}
.split__media--device{max-width:48rem}
.prose .section__head{text-align:inherit}
.prose--left .section__head{margin-left:0}

/* ---------- grids and cards ---------- */
.grid{display:grid;gap:clamp(1rem,2vw,1.75rem);grid-template-columns:minmax(0,1fr);margin:0}
@media (min-width:680px){.grid.cols-2,.grid.cols-3,.grid.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:1000px){.grid.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}}
.card,.product,.quote,.plan{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-large)}
.card{padding:clamp(1.5rem,2.6vw,2.4rem);display:flex;flex-direction:column;align-items:flex-start;position:relative}
.card>:last-child{margin-bottom:0}
.card__icon{display:grid;place-items:center;width:3.6rem;height:3.6rem;border-radius:var(--radius);background:var(--btn-bg);color:var(--btn-text);margin-bottom:1.75rem}
.card__icon .icon{width:1.7rem;height:1.7rem}
.card__img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--radius);margin-bottom:1.4rem}
.card__text{color:var(--muted)}
.card__link{font-weight:700;margin-top:auto;padding:.5rem 0}
.card__link::after{content:" \\2192"}
.card__number{font-family:var(--font-heading);font-size:clamp(2.75rem,5vw,4.5rem);line-height:1;color:var(--accent);margin-bottom:2rem}
.cards--plain .card,.cards--people .card{background:transparent;border:0;padding:.5rem 0;box-shadow:none}
.cards--people .card{align-items:center;text-align:center}
.cards--people .card__img{width:12rem;aspect-ratio:1;border-radius:50%}
@media (min-width:1000px){
.cards--bento .grid.cols-3 .card:first-child,.cards--bento .grid.cols-4 .card:first-child{grid-column:span 2;grid-row:span 2;justify-content:flex-end;background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.cards--bento .grid .card:first-child .card__text,.cards--bento .grid .card:first-child .card__link{color:var(--btn-text)}
.cards--bento .grid .card:first-child .card__icon{background:var(--btn-text);color:var(--btn-bg)}
.cards--bento .grid .card:first-child .card__title{font-size:calc(clamp(1.9rem,3.4vw,3.4rem) * var(--scale))}
}

.cards>.wrap>.actions,.faq .actions{justify-content:center}
.card__emoji{display:block;font-size:2.4rem;line-height:1;margin-bottom:1.25rem}
.cards--showcase .card{position:relative;overflow:hidden;isolation:isolate;display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:1.5rem}
.card__tint{position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden;opacity:.36;-webkit-mask:radial-gradient(75% 65% at 0 0,#000,transparent);mask:radial-gradient(75% 65% at 0 0,#000,transparent)}
.card__tint img{width:95%;height:auto;margin:-15% 0 0 -15%;filter:blur(42px) saturate(1.8);max-width:none}
.cards--showcase .card .appicon{width:4.5rem;height:4.5rem;max-width:none;margin:0 0 1.1rem}
.cards--showcase .card .card__title.card__title{font-family:var(--font-body);font-weight:650;font-size:1.4rem;letter-spacing:-.015em;text-transform:none;margin:0 0 .35rem}
.cards--showcase .card__text{font-size:.95rem;color:var(--muted);margin:0 0 .9rem}
.cards--showcase .tags{justify-content:flex-start;margin:0 0 1.1rem}
.cards--showcase .card__link{margin-top:auto;font-weight:700;font-size:.92rem;text-decoration:none;background:none;border:0;box-shadow:none;color:var(--link);padding:0;min-height:0}
.cards--showcase .card__link::before{content:none}
.cards--showcase .card__link::after{content:"";position:absolute;inset:0}
.cards--showcase .card:focus-within{outline:2px solid var(--focus);outline-offset:2px}
.cards--quicklinks .grid{gap:.6rem}
.cards--quicklinks .card.card{padding:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:none}
.cards--quicklinks .card__row{display:flex;align-items:center;gap:.85rem;padding:.95rem 1rem;height:100%;color:inherit;text-decoration:none}
.cards--quicklinks .card__icon.card__icon{flex:0 0 auto;display:grid;place-items:center;width:2.4rem;height:2.4rem;margin:0;border:0;border-radius:.65rem;background:var(--glow1);color:var(--link);box-shadow:none}
.cards--quicklinks .card__icon svg{width:1.25rem;height:1.25rem}
.cards--quicklinks .card__words,.cards--facts .card__words{display:flex;flex-direction:column;min-width:0}
.cards--quicklinks .card__title.card__title{font-family:var(--font-body);font-size:.98rem;letter-spacing:0;text-transform:none}
.cards--quicklinks .card__text{font-size:.8rem;color:var(--muted);line-height:1.4}
.cards--facts .grid{display:flex;flex-wrap:wrap;justify-content:center;gap:.75rem 2.75rem;padding:1.4rem 0;border-block:1px solid var(--line)}
.cards--facts .card.card.card{background:none;border:0;box-shadow:none;padding:0}
.cards--facts .card__row{display:flex;align-items:center;gap:.55rem;color:inherit;text-decoration:none}
.cards--facts .card__emoji,.cards--facts .card__icon{font-size:1.1rem;margin:0;width:auto;height:auto;background:none;border:0;box-shadow:none}
.cards--facts .card__title.card__title{font-family:var(--font-body);font-size:.98rem;font-weight:600;letter-spacing:0;text-transform:none;margin:0}
.cards--facts .card__text{font-size:.85rem;color:var(--muted)}
.tags{display:flex;flex-wrap:wrap;gap:.35rem;list-style:none;padding:0;margin:0 0 1rem}
.tags li{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.72rem;color:var(--muted);border:1px solid var(--line);border-radius:.4rem;padding:.15rem .5rem}
.shot[hidden]{display:none}
.media--boxed .split{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-large);overflow:hidden;gap:0}
.media--boxed .split__media{max-width:none;align-self:stretch}
.media--boxed .split__media .frame{border-radius:0;height:100%;width:100%;min-height:20rem;aspect-ratio:auto}
.media--boxed .split__media .frame>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.media--boxed .split>*{min-width:0}
.media--boxed .frame__deco{display:none!important}
.media--boxed .split__copy{padding:clamp(1.5rem,4vw,3.5rem)}
.stats--quiet{padding-top:calc(var(--pad) * .35);padding-bottom:calc(var(--pad) * .35)}
.stats--quiet .statrow{display:flex;flex-wrap:wrap;gap:1rem 2.75rem;text-align:left}
.stats--quiet .statrow li{padding:0}
.stats--quiet .stat__value{font-size:calc(2.25rem * var(--scale));color:var(--text)}
.stats--quiet .stat__label{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;margin-top:.15rem}
.cards--tiles .card .appicon{width:4rem;height:4rem;margin-bottom:1.35rem}
.cards--tiles .card{padding:1.35rem}
.cards--tiles .card__icon{width:3rem;height:3rem;margin-bottom:1.1rem}
.cards--tiles .card__text{font-size:.92em}
.cards--apps .card{align-items:center;text-align:center}
.cards--apps .card .appicon{width:7rem;height:7rem;margin-bottom:1.35rem}
.cards--apps .card__link{margin-top:auto;padding:.65rem 1.4rem;border-radius:var(--radius-btn);background:var(--btn-bg);color:var(--btn-text);text-decoration:none;font-size:.9em}
.cards--apps .card__text{font-size:.94em}
.cards--rows .card{padding:0}
.card__row{display:flex;gap:1rem;align-items:center;width:100%;min-height:5rem;padding:1rem 1.15rem;color:var(--text);text-decoration:none}
a.card__row:hover .card__title{text-decoration:underline}
.card__row .appicon{width:3.25rem;height:3.25rem;flex:none}
.card__row .card__icon,.card__row .card__emoji{margin:0;flex:none}
.card__words{display:flex;flex-direction:column;min-width:0}
.card__words .card__title{font-size:1.05em}
.card__words .card__text{font-size:.86em;line-height:1.45}
.badgeline{display:flex;flex-wrap:wrap;justify-content:center;list-style:none;padding:0;margin:0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.cards--strip .badgeline .card{flex:1 1 12rem;background:transparent;border:0;border-radius:0;box-shadow:none;padding:0}
.cards--strip .badgeline .card::before{display:none}
.cards--strip .card__row{justify-content:center;min-height:4.25rem}
.cards--strip .card__icon{width:2.4rem;height:2.4rem}
.cards--strip .card__emoji{font-size:1.5rem}

/* ---------- résumé ---------- */
.cv{text-align:left}
.cv__head{display:flex;flex-wrap:wrap;gap:1.5rem;align-items:center;padding-bottom:2rem;border-bottom:3px solid var(--accent)}
.cv__head>div{flex:1 1 18rem;min-width:0}
.cv__photo{width:7.5rem;height:7.5rem;border-radius:50%;object-fit:cover}
.cv__name{font-size:calc(clamp(2.3rem,1.6rem + 2.8vw,3.8rem) * var(--scale));margin-bottom:.15em}
.cv__headline{font-size:1.2em;color:var(--accent);font-weight:700;margin-bottom:.75rem}
.cv__contact{display:flex;flex-wrap:wrap;gap:.2rem 1.25rem;list-style:none;padding:0;margin:0;font-size:.92em;color:var(--muted)}
.cv__contact a{display:inline-block;padding:.2rem 0}
.cv__save{margin:0}
.cv__block{margin-top:2.5rem}
.cv__block>h2{font-family:var(--font-body);font-size:.78rem;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--accent);border-bottom:1px solid var(--line);padding-bottom:.5rem;margin-bottom:1.25rem}
.cv__entry{margin-bottom:1.6rem}
.cv__row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:.1rem 1rem}
.cv__row h3{font-size:1.18em;margin:0}
.cv__dates{margin:0;color:var(--muted);font-size:.9em;font-variant-numeric:tabular-nums}
.cv__where{color:var(--muted);font-weight:600;margin:.15rem 0 .6rem}
.cv__entry ul{padding-left:1.15rem;margin:.4rem 0 0}
.cv__entry li{margin-bottom:.3rem}
.cv__entry li::marker{color:var(--accent)}
.cv__skills{margin-bottom:1rem}
.cv__skills h3{font-family:var(--font-body);font-size:.95em;font-weight:700;margin-bottom:.45rem;letter-spacing:0}
.cv__skills ul{display:flex;flex-wrap:wrap;gap:.4rem;list-style:none;padding:0;margin:0}
.cv__skills li{border:1px solid var(--line);border-radius:var(--radius-btn);padding:.2rem .75rem;font-size:.88em;background:var(--surface)}
.print-only{display:none}

/* ---------- comparison table ---------- */
.table-scroll{overflow-x:auto;border-radius:var(--radius)}
.compare-table{width:100%;border-collapse:collapse;min-width:32rem;font-size:.95em}
.compare-table th,.compare-table td{padding:1rem 1.1rem;border-bottom:1px solid var(--line);text-align:center}
.compare-table tbody th{text-align:left;font-weight:600}
.compare-table thead th{font-family:var(--font-heading);font-size:1.2em}
.compare-table .is-best{background:var(--surface);font-weight:700}
.tick{color:var(--accent);font-weight:800;font-size:1.25em}
.cross{color:var(--muted)}
.section__kicker{display:table;margin-left:auto;margin-right:auto}

/* ---------- data table ---------- */
.data-table{width:100%;border-collapse:collapse;font-size:.95em}
.data-table caption{caption-side:top;text-align:start;font-family:var(--font-heading);font-size:1.15em;font-weight:700;padding:0 .25rem .75rem}
.data-table th,.data-table td{padding:.75rem 1rem;border-bottom:1px solid var(--line);vertical-align:top;min-width:6.5rem;overflow-wrap:break-word}
.data-table thead th{font-weight:700;border-bottom:2px solid var(--line);background:var(--surface)}
.data-table tbody th{font-weight:600}
.data-table .t-start{text-align:start}.data-table .t-end{text-align:end;font-variant-numeric:tabular-nums}.data-table .t-center{text-align:center}
.data-table.is-striped tbody tr:nth-child(even){background:var(--surface)}
.data-table .sort{font:inherit;color:inherit;background:none;border:0;padding:.15rem 0;margin:0;cursor:pointer;text-align:inherit;display:inline-flex;gap:.4em;align-items:center}
.data-table .sort:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.data-table th[aria-sort=ascending] .sort::after{content:"\\25B2";font-size:.7em}
.data-table th[aria-sort=descending] .sort::after{content:"\\25BC";font-size:.7em}
.data-table th[aria-sort=none] .sort::after{content:"\\21C5";font-size:.8em;opacity:.55}
.table-filter{max-width:22rem;margin:0 auto 1rem}
.table-filter label{display:grid;gap:.3rem;font-weight:600;font-size:.92em}
.table-filter input{font:inherit;padding:.6rem .8rem;border:1px solid var(--control);border-radius:var(--radius-btn);background:var(--bg);color:var(--text)}
.table-filter__none{color:var(--muted);margin:.6rem 0 0}
.data-table tr[hidden]{display:none}
.data-table.is-pinned :is(th,td):first-child{position:sticky;inset-inline-start:0;background:var(--bg);z-index:1}
.data-table.is-pinned.is-striped tbody tr:nth-child(even) :is(th,td):first-child{background:var(--surface)}
.data-table tfoot th,.data-table tfoot td{font-weight:700;border-top:2px solid var(--line);border-bottom:0}
.data-scroll{max-width:100%}
.data-scroll:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (max-width:600px){
.data-table.is-stacked,.data-table.is-stacked tbody,.data-table.is-stacked tfoot,.data-table.is-stacked tr,.data-table.is-stacked th,.data-table.is-stacked td{display:block}
.data-table.is-stacked thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.data-table.is-stacked tr{border-bottom:2px solid var(--line);padding:.5rem 0}
.data-table.is-stacked th,.data-table.is-stacked td{border:0;padding:.3rem .25rem;text-align:start;min-width:0}
.data-table.is-stacked td[data-label]::before{content:attr(data-label) ": ";font-weight:700}
}

/* ---------- gallery ---------- */
.shots{margin:0;display:grid;gap:clamp(.6rem,1.4vw,1.15rem);grid-template-columns:repeat(2,minmax(0,1fr))}
.shot figcaption{color:var(--muted);font-size:.86em;padding:.6rem .15rem 0}
.shot img,.shot .art{width:100%;border-radius:var(--radius)}
.zoom{display:block;overflow:hidden;border-radius:var(--radius);cursor:zoom-in}
.shots--grid .shot img,.shots--feature .shot img,.shots--strip .shot img,.shot .art{aspect-ratio:1;object-fit:cover}
.shots--masonry{display:block;columns:2;column-gap:clamp(.6rem,1.4vw,1.15rem)}
.shots--masonry .shot{break-inside:avoid;margin-bottom:clamp(.6rem,1.4vw,1.15rem)}
.shots--masonry .shot--ghost:nth-child(odd) .art{aspect-ratio:3/4}
.shots--feature .shot:first-child{grid-column:1/-1}
.shots--feature .shot:first-child img{aspect-ratio:16/9}
.shots--strip{grid-auto-flow:column;grid-auto-columns:min(80%,26rem);grid-template-columns:none;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:1rem}
.shots--strip .shot{scroll-snap-align:start}
@media (max-width:420px){.shots--grid,.shots--feature{grid-template-columns:minmax(0,1fr)}.shots--masonry{columns:1}}
@media (min-width:760px){.shots.cols-3,.shots.cols-4{grid-template-columns:repeat(3,minmax(0,1fr))}.shots--masonry.cols-3,.shots--masonry.cols-4{columns:3}.shots--strip.cols-3,.shots--strip.cols-4,.shots--strip.cols-2{grid-template-columns:none}}
@media (min-width:1100px){.shots.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.shots--masonry.cols-4{columns:4}.shots--strip.cols-4{grid-template-columns:none}}

.gallery--segmented .catalog__chips{gap:.1rem;padding:.25rem;border:1px solid var(--line);border-radius:999px;background:color-mix(in srgb,var(--text) 8%,transparent)}
.gallery--segmented .chip{min-height:2.2rem;padding:.2rem .95rem;border:0;font-size:.78rem}
.gallery--segmented .chip[aria-pressed="true"]{background:var(--text);color:var(--bg)}
.gallery-bar{display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:center;margin:0 0 1.5rem}
.gallery-bar>*{margin:0}.gallery-bar .catalog__tools{flex-direction:row;gap:0;margin:0}.gallery-bar .catalog__status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.x-headings-left .gallery-bar{justify-content:space-between}
.shots.is-capped>.shot--extra{display:none}
.gallery-under{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.5rem;justify-content:center}.gallery-under .actions{margin:0}
.x-headings-left .gallery-under{justify-content:flex-start}
.gallery-tools{display:flex;flex-wrap:wrap;gap:.75rem 1.25rem;align-items:center;justify-content:center;margin:0 0 1.75rem}
.gallery-sort{display:flex;align-items:center;gap:.6rem;font-size:.9em;font-weight:600}
.gallery-sort select{font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--control);border-radius:var(--radius);padding:.45rem .7rem;min-height:2.75rem}
.lightbox [data-act="play"]{margin-left:auto;margin-right:.75rem}

/* ---------- tabs and grouped timelines ---------- */
.tabs-box{display:grid;gap:2.5rem}
.tabs-box.is-ready{gap:1.75rem}
.tabs-bar{display:flex;flex-wrap:wrap;justify-content:center;gap:.4rem;border-bottom:1px solid var(--line);padding-bottom:.9rem}
.tabs-bar button{font:inherit;font-weight:700;font-size:.95em;min-height:2.85rem;padding:.55rem 1.15rem;border:1px solid var(--control);border-radius:var(--radius-btn);background:transparent;color:var(--text);cursor:pointer}
.tabs-bar button[aria-selected="true"]{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.tab{display:grid;gap:2rem;align-items:center}
.tab[hidden]{display:none}
@media (min-width:820px){.tab--pictured{grid-template-columns:1fr 1fr}}
.tab__img{width:100%;border-radius:var(--radius-large)}
.tabs-box.is-ready .tab__title{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.archive{display:grid;gap:1.75rem}
.archive__year{display:grid;gap:.6rem 1.5rem}
@media (min-width:800px){.archive__year{grid-template-columns:6.5rem minmax(0,1fr)}}
.archive__label.archive__label{font-family:var(--font-heading);font-size:2rem;font-weight:var(--heading-weight);color:var(--muted);margin:.15rem 0 0;line-height:1.1}
.archive__grid{list-style:none;margin:0;padding:0;display:grid;align-items:start;gap:.5rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))}
.archive__grid>li{margin:0;padding:0;border:0;min-height:0}
.process--archive .archive__grid{row-gap:.5rem}
.tile{margin:0;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);color:var(--text)}
.tile>summary,.tile--plain{display:flex;align-items:center;gap:.75rem;padding:.65rem .8rem;min-height:3.6rem;list-style:none}
.tile>summary{cursor:pointer}.tile>summary::-webkit-details-marker{display:none}
.tile__pic{flex:0 0 auto;width:2.35rem;height:2.35rem;border-radius:24%;object-fit:cover}
.tile__words{display:flex;flex-direction:column;min-width:0;flex:1}
.tile__title{font-size:.95rem;line-height:1.3}
.tile__text{font-size:.78rem;color:var(--muted);line-height:1.4}
.tile__more{flex:0 0 auto;width:.5rem;height:.5rem;border:solid var(--muted);border-width:0 2px 2px 0;rotate:45deg;margin-right:.25rem}
.tile[open] .tile__more{rotate:225deg}
.tile__story{padding:0 .9rem .8rem;font-size:.9rem;line-height:1.55;color:var(--muted)}.tile__story>:last-child{margin-bottom:0}
.archive__rest>summary{list-style:none;cursor:pointer;width:fit-content}.archive__rest>summary::-webkit-details-marker{display:none}
.archive__rest>summary:focus-visible .btn{outline:3px solid var(--focus);outline-offset:3px}
.archive__rest[open]>summary{margin-bottom:1.75rem}.archive__rest[open]>summary{display:none}
.archive__rest .archive__year+.archive__year{margin-top:1.75rem}
.eras{display:grid;gap:.7rem}
.era{border:1px solid var(--line);border-radius:var(--radius-large);background:var(--surface);color:var(--text)}
.era>summary{display:flex;justify-content:space-between;align-items:center;gap:1rem;cursor:pointer;padding:1rem 1.35rem;font-family:var(--font-heading);font-size:1.6em;list-style:none;min-height:3.5rem}
.era>summary::-webkit-details-marker{display:none}
.era>summary small{font-family:var(--font-body);font-size:.55em;color:var(--muted);border:1px solid var(--control);border-radius:99px;padding:.15rem .7rem}
.eras .era__list{list-style:none;margin:0;padding:0 1.35rem 1.1rem;display:grid;gap:0}
.era__item{padding:.85rem 0;border-top:1px solid var(--line)}
.era__item>*,.era__words>:last-child{margin-bottom:0}
.eras--pictured .era__list{grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:.6rem}
.eras--pictured .era__item{display:flex;gap:.75rem;align-items:flex-start;padding:.7rem .8rem;border:1px solid var(--line);border-radius:var(--radius)}
.eras--pictured .era__pic{flex:0 0 auto;width:2.6rem;height:2.6rem;border-radius:24%;object-fit:cover}
.eras--pictured .step__title{font-size:1.02rem;margin:0 0 .1rem;font-family:var(--font-body);letter-spacing:0;text-transform:none}
.eras--pictured .step__text{font-size:.85rem;color:var(--muted);line-height:1.45}
@media print{.tabs-bar,.gallery-tools{display:none}.tab[hidden]{display:grid}}

/* ---------- slideshow ---------- */
.slideshow--full{padding-left:0;padding-right:0}
.slideshow--full.slideshow--bare{padding-top:0;padding-bottom:0}
.slider{position:relative}
.slider__track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}
.slider__track::-webkit-scrollbar{display:none}
.slide{flex:0 0 100%;scroll-snap-align:start;position:relative;min-width:0}
.slide__media{position:relative;overflow:hidden;aspect-ratio:16/8}
.slide__media>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ratio-classic .slide__media{aspect-ratio:4/3}
.ratio-tall .slide__media{aspect-ratio:4/5}
.ratio-screen .slide__media{aspect-ratio:auto;height:88vh;height:88svh}
.slide__title{margin-bottom:.35em}
.slide__body>:last-child{margin-bottom:0}
.slide__body .actions{margin-top:1.35rem}
.slider--full .slide--words{display:grid}
.slider--full .slide--words .slide__media{grid-area:1/1;aspect-ratio:auto;height:100%;min-height:min(76vh,42rem)}
.slider--full.ratio-screen .slide--words .slide__media{min-height:92vh;min-height:92svh}
.slider--full .slide--words .slide__media::after{content:"";position:absolute;inset:0;background:var(--scrim)}
.slider--full .slide__body{grid-area:1/1;align-self:end;z-index:1;width:100%;max-width:74rem;margin:0 auto;padding:6rem clamp(1.25rem,5vw,3rem) 5.5rem}
.slider--full .slide__body>*{max-width:44rem}
.slider--full .slide__body .slide__title{font-size:calc(clamp(2.3rem,1.2rem + 4.6vw,5.2rem) * var(--scale))}
.slider--framed .slide__media{border-radius:var(--radius-large)}
.slider--framed .slide__body{text-align:center;max-width:40rem;margin:1.5rem auto 0;padding:0 1rem}
.slider--framed .slide__body .actions{justify-content:center}
.slider--carousel .slider__track{gap:clamp(.9rem,2vw,1.5rem);padding-bottom:.25rem}
.slider--carousel .slide{flex-basis:84%}
@media (min-width:700px){.slider--carousel .slide{flex-basis:46%}}
@media (min-width:1050px){.slider--carousel .slide{flex-basis:31.5%}}
.slider--carousel .slide__media{border-radius:var(--radius-large);aspect-ratio:4/5}
.slider--carousel.ratio-wide .slide__media,.slider--carousel.ratio-classic .slide__media{aspect-ratio:4/3}
.slider--carousel .slide__body{padding:1.1rem .2rem 0}
.slider--carousel .slide__title{font-size:calc(1.45rem * var(--scale))}
.slider__controls{position:relative;z-index:3;display:none;align-items:center;justify-content:center;gap:.6rem;margin-top:1.5rem;flex-wrap:wrap}
.slider.is-ready .slider__controls{display:flex}
.slider__controls button{display:grid;place-items:center;min-width:2.9rem;height:2.9rem;border:1px solid var(--control);border-radius:var(--radius-btn);background:var(--bg);color:var(--text);font:inherit;font-size:1.4rem;line-height:1;cursor:pointer}
.slider__controls button:hover{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.slider__dots{display:flex;flex-wrap:wrap;justify-content:center}
.slider__controls .slider__dots button{min-width:1.75rem;width:1.75rem;height:2.9rem;border:0;background:transparent;position:relative}
.slider__dots button::before{content:"";width:.6rem;height:.6rem;border-radius:99px;background:var(--control);transition:width .3s ease}
.slider__dots button[aria-current="true"]::before{width:1.5rem;background:var(--accent)}
.slider__play::before{content:"";width:.7rem;height:.85rem;border-left:.24rem solid currentColor;border-right:.24rem solid currentColor}
.slider__play[data-paused]::before{width:0;height:0;border-style:solid;border-width:.5rem 0 .5rem .8rem;border-color:transparent transparent transparent currentColor}
.slider--full.is-ready .slider__controls{position:absolute;left:0;right:0;bottom:1rem;margin:0}
.slider--full .slider__controls button{background:#141414;border-color:#8a8a8a;color:#fff}
.slider--full .slider__controls .slider__dots button{background:transparent}
.slider--full .slider__dots button::before{background:#cfcfcf}
.slider--full .slider__dots button[aria-current="true"]::before{background:#fff}
.slider.is-fade .slider__track{display:grid;overflow:hidden}
.slider.is-fade .slide{grid-area:1/1;opacity:0;visibility:hidden;transition:opacity .9s ease,visibility 0s .9s}
.slider.is-fade .slide.is-current{opacity:1;visibility:visible;transition:opacity .9s ease}

/* ---------- before and after ---------- */
.compare{position:relative;max-width:62rem;margin:0 auto;display:grid;gap:1rem}
.compare__item{position:relative;overflow:hidden;border-radius:var(--radius-large)}
.compare__img{width:100%;height:100%;object-fit:cover}
.compare__item .art{aspect-ratio:4/3}
.compare figcaption{position:absolute;top:.9rem;left:.9rem;background:#141414;color:#fff;font-size:.78rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:.35rem .8rem;border-radius:99px}
.compare__item--after figcaption{left:auto;right:.9rem}
.compare__range,.compare__line{display:none}
@media (min-width:700px){.compare{grid-template-columns:1fr 1fr}}
.compare.is-ready{display:block;--pos:50%}
.compare.is-ready .compare__item--before{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--pos)) 0 0)}
.compare.is-ready .compare__line{display:block;position:absolute;top:0;bottom:0;left:var(--pos);width:3px;margin-left:-1.5px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.compare.is-ready .compare__line::after{content:"\\2039\\00a0\\00a0\\203a";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:3.2rem;height:3.2rem;border-radius:50%;background:#fff;color:#111;font-size:1.5rem;font-weight:700;white-space:nowrap;box-shadow:0 6px 24px rgba(0,0,0,.4)}
.compare.is-ready .compare__range{display:block;position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;touch-action:pan-y}
.compare.is-ready:focus-within{outline:3px solid var(--focus);outline-offset:3px;border-radius:var(--radius-large)}

/* ---------- link page ---------- */
.linktree{text-align:center;min-height:100vh;min-height:100svh}
.avatar-ring{width:9.5rem;height:9.5rem;margin:0 auto 1.5rem;padding:.3rem;border-radius:50%;border:2px solid var(--accent)}
.avatar{width:100%;height:100%;border-radius:50%;object-fit:cover}
.linktree__title{font-size:calc(clamp(2.1rem,1.5rem + 2.6vw,3.4rem) * var(--scale))}
.linktree__bio{color:var(--muted);font-size:1.1em}
.linklist{display:grid;gap:1rem;margin:2.25rem 0}
.linkrow{display:flex;align-items:center;gap:.9rem;min-height:4.5rem;padding:.7rem .8rem;background:var(--surface);border:1px solid var(--control);border-radius:var(--radius-btn);color:var(--text);text-decoration:none;text-align:left}
.linkrow__icon{display:grid;place-items:center;width:3rem;height:3rem;flex:none;border-radius:var(--radius-btn);background:var(--bg)}
.linkrow__body{flex:1;display:flex;flex-direction:column;text-align:center;padding-right:3.4rem;min-width:0}
.linkrow__label{font-weight:700;font-size:1.06em}
.linkrow__note{font-size:.84em;color:var(--muted)}
.linktree--tiles .linklist{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:760px){.linktree--tiles .linklist{grid-template-columns:repeat(3,minmax(0,1fr))}}
.linktree--tiles .linkrow{flex-direction:column;justify-content:center;gap:.6rem;min-height:9.5rem;padding:1.1rem .8rem;text-align:center}
.linktree--tiles .linkrow__body{padding-right:0;align-items:center}
.linktree--quiet .linklist{gap:0}
.linktree--quiet .linkrow{min-height:3.6rem;padding:.5rem .2rem;background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0}
.linktree--quiet .linkrow__icon{background:transparent;width:2.2rem;height:2.2rem}
.linktree--quiet .linkrow__body{align-items:flex-start;padding-right:0;text-align:left}
.linktree--quiet .linkrow::after{content:"\\203a";margin-left:auto;color:var(--muted);font-size:1.4em}
.linktree--quiet .linkrow--featured{background:var(--btn-bg);border-bottom-color:var(--btn-bg);border-radius:var(--radius-btn);padding:.6rem .9rem}
.linkrow--featured{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.linkrow--featured .linkrow__note{color:var(--btn-text)}
.linkrow--featured .linkrow__icon{background:var(--btn-text);color:var(--btn-bg)}

/* ---------- shop and product pages ---------- */
.product{overflow:hidden;display:flex;flex-direction:column}
.product__media{overflow:hidden;aspect-ratio:4/5}
.product__img{width:100%;height:100%;object-fit:cover}
.product__cover{display:block}
.product__body{padding:1.4rem 1.5rem 1.6rem;display:flex;flex-direction:column;flex:1;align-items:flex-start}
.product__link{color:var(--text);text-decoration:none}
.product__link:hover{text-decoration:underline}
.product__name{margin-bottom:.3rem}
.product__price{font-weight:700;font-size:1.2em;margin-bottom:.6rem;color:var(--accent)}
.product__desc{color:var(--muted);font-size:.94em}
.product__body>.btn,.choices,.soldout{margin-top:auto}
.product__body>.btn{align-self:stretch}
.product[hidden]{display:none}
.post{overflow:hidden;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-large)}
.post__media{overflow:hidden;aspect-ratio:16/10}
.post__img{width:100%;height:100%;object-fit:cover}
.post__cover{display:block}
.post__body{padding:1.3rem 1.5rem 1.5rem;display:flex;flex-direction:column;gap:.4rem;flex:1;align-items:flex-start}
.post__meta{margin:0;color:var(--muted);font-size:.85em}
.post__link{color:var(--text);text-decoration:none}
.post__link:hover{text-decoration:underline}
.post__title{margin:0}
.post__summary{margin:0;color:var(--muted);font-size:.95em}
.post__tags{display:flex;flex-wrap:wrap;gap:.4rem;list-style:none;margin:.4rem 0 0;padding:0}
.post__tags li{font-size:.78em;padding:.15rem .65rem;border:1px solid var(--line);border-radius:999px;color:var(--muted)}
.posts--list{gap:1rem}
@media (min-width:680px){.posts--list .post{flex-direction:row}.posts--list .post__media,.posts--list .post__cover{flex:0 0 12rem;aspect-ratio:auto}.posts--list .post__cover .post__media{height:100%}}
.posts__more{text-align:center;margin-top:1.75rem}
.post-page__head{margin-bottom:1.5rem}
.post-page__img{display:block;width:100%;height:auto;border-radius:var(--radius-large);margin-top:1rem}
.post-page__nav{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid var(--line)}
.post-page__nav a{display:flex;flex-direction:column;gap:.15rem;text-decoration:none;color:var(--text)}
.post-page__nav a:hover span{text-decoration:underline}
.post-page__nav small{color:var(--muted)}
.post-page__next{text-align:end;grid-column:2}
.badge{display:inline-block;background:var(--mark);color:var(--mark-text);border-radius:var(--radius-btn);font-size:.72em;font-weight:800;text-transform:uppercase;letter-spacing:.09em;padding:.28rem .8rem;margin-bottom:.8rem}
.choices{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:0}
.soldout{font-weight:700;color:var(--muted);border:1px dashed var(--control);border-radius:var(--radius);padding:.7rem;width:100%;text-align:center;margin-bottom:0}
.catalog__tools{display:flex;flex-direction:column;align-items:center;gap:1rem;margin:0 auto 2.5rem}
.catalog__tools[hidden]{display:none}
.catalog__search{font:inherit;width:100%;max-width:28rem;min-height:3.25rem;padding:.7rem 1.35rem;background:var(--bg);color:var(--text);border:1px solid var(--control);border-radius:var(--radius-btn)}
.catalog__chips{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem}
.chip{font:inherit;font-size:.9em;font-weight:700;min-height:2.75rem;padding:.4rem 1.15rem;background:transparent;color:var(--text);border:1px solid var(--control);border-radius:var(--radius-btn);cursor:pointer}
.chip[aria-pressed="true"]{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.catalog__status{margin:0;color:var(--muted);font-size:.9em}
.catalog__status:empty{display:none}
.detail{padding-top:2rem}
.detail__grid{display:grid;gap:clamp(2rem,5vw,4.5rem);align-items:start}
@media (min-width:900px){.detail__grid{grid-template-columns:1.15fr .85fr}.detail__info{position:sticky;top:6.5rem}}
.detail__photos{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem;margin:0}
.detail__photos li:first-child{grid-column:1/-1}
.detail__photos img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--radius)}
.detail__photos .detail__main{aspect-ratio:auto;border-radius:var(--radius-large)}
.detail__photos .frame{aspect-ratio:4/5}
.detail__title{font-size:calc(clamp(2.3rem,1.6rem + 2.6vw,4rem) * var(--scale))}
.detail__lead{font-size:1.15em;color:var(--muted)}
.detail__info .btn{width:100%;margin-bottom:1.5rem}
.detail__info .choices .btn{width:auto}
.detail__info .choices{margin-bottom:1.5rem}

/* ---------- pricing and steps ---------- */
.plans{align-items:stretch}
.plan{padding:clamp(1.6rem,2.6vw,2.4rem);display:flex;flex-direction:column;align-items:flex-start;position:relative}
.plans--rows.cols-1{max-width:62rem}
.plans--rows .plan{display:grid;gap:.3rem 2rem;align-items:center}
@media (min-width:860px){
.plans--rows .plan{grid-template-columns:minmax(11rem,1.1fr) minmax(8rem,.8fr) minmax(0,1.5fr) auto;padding:1.5rem 2rem}
.plans--rows .plan__name{grid-column:1;grid-row:1}
.plans--rows .plan__desc{grid-column:1;grid-row:2;margin:0}
.plans--rows .plan__price{grid-column:2;grid-row:1/3;margin:0}
.plans--rows .plan__features{grid-column:3;grid-row:1/3;margin:0}
.plans--rows .plan>.btn{grid-column:4;grid-row:1/3}
.plans--rows .badge{position:absolute;top:-.8rem;left:2rem;margin:0}
}
.plan--best{border:3px solid var(--btn-bg);box-shadow:0 30px 60px -30px rgba(0,0,0,.4)}
.plan__name{margin-bottom:.5rem}
.plan__price{color:var(--muted);margin-bottom:.9rem}
.plan__price span{font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:var(--tracking);font-size:clamp(2.4rem,4vw,3.4rem);line-height:1;color:var(--text)}
.plan__desc{color:var(--muted)}
.plan__features,.ticks{list-style:none;padding:0;margin:.5rem 0 1.75rem;width:100%}
.plan__features li,.ticks li{position:relative;padding:.5rem 0 .5rem 2rem;text-align:left}
.plan__features li::before,.ticks li::before{content:"";position:absolute;left:.25rem;top:.95rem;width:.85rem;height:.45rem;border-left:3px solid var(--accent);border-bottom:3px solid var(--accent);transform:rotate(-45deg)}
.plan>.btn{align-self:stretch;margin-top:auto}
.steps{list-style:none;padding:0;margin:0;display:grid;gap:clamp(1.25rem,2.5vw,2rem)}
.process--numbered .steps{grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}
.process--numbered .step{border-top:2px solid var(--line);padding-top:1.5rem}
.step__number{display:grid;place-items:center;width:3.4rem;height:3.4rem;border-radius:var(--radius-btn);background:var(--btn-bg);color:var(--btn-text);font-family:var(--font-heading);font-size:1.5rem;margin-bottom:1.35rem}
.step__text{color:var(--muted);margin-bottom:0}
.process--timeline .steps{gap:0}
.process--timeline .step{display:grid;gap:.35rem 2rem;position:relative;padding:0 0 2.25rem 2.25rem}
.process--timeline .step::before{content:"";position:absolute;left:.42rem;top:.5rem;bottom:-.5rem;width:2px;background:var(--line)}
.process--timeline .step:last-child{padding-bottom:0}
.process--timeline .step:last-child::before{display:none}
.process--timeline .step::after{content:"";position:absolute;left:0;top:.35rem;width:1rem;height:1rem;border-radius:50%;background:var(--accent);box-shadow:0 0 0 5px var(--bg)}
.step__label{color:var(--accent);font-weight:800;margin:0}
@media (min-width:700px){.process--timeline .step{grid-template-columns:9rem 1fr}}

/* ---------- moving word band ---------- */
.band{padding:clamp(1.25rem,3vw,2.25rem) 0;overflow:hidden}
.ribbon{overflow:hidden;white-space:nowrap}
.ribbon__row{display:flex;width:max-content;will-change:transform}
.ribbon__set{display:flex;align-items:center;list-style:none;margin:0;padding:0}
.ribbon__set li{display:flex;align-items:center;font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:var(--tracking);text-transform:var(--transform);font-size:calc(clamp(2.4rem,6vw,5.5rem) * var(--scale));line-height:1.15}
.ribbon--medium .ribbon__set li{font-size:calc(clamp(1.5rem,3vw,2.5rem) * var(--scale))}
.ribbon__set li::after{content:"";width:.34em;height:.34em;margin:0 .6em;background:var(--accent);clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)}

/* ---------- sign-up, countdown, private pages, downloads ---------- */
.signup__panel{display:grid;gap:clamp(2rem,4vw,4rem);align-items:center;padding:clamp(1.5rem,5vw,4rem);background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-large)}
.signup__panel>:only-child{text-align:center;max-width:36rem;margin:0 auto}
@media (min-width:900px){.signup__panel{grid-template-columns:1.1fr .9fr}.signup__panel>:only-child{grid-column:1/-1}}
.signup__copy .section__intro{margin-left:0}
.signup__img{border-radius:var(--radius);margin-bottom:1.5rem;max-height:18rem;width:100%;object-fit:cover}
.form__status{margin:.75rem 0 0;min-height:1.5em}
.form__status.is-bad{color:var(--danger,#b3261e)}
.help__thread{display:grid;gap:1rem}
.help__link{width:100%;font:inherit}
.help__messages{list-style:none;padding:0;margin:0;display:grid;gap:.75rem}
.help__message{padding:.75rem 1rem;border:1px solid var(--line);border-radius:var(--radius)}
.help__message--owner{background:var(--surface)}
.help__message time{opacity:.7;font-size:.85em}
.help__message p{margin:.25rem 0 0;white-space:pre-wrap}
.events{list-style:none;padding:0;margin:0;display:grid;gap:1rem}
.event{display:grid;grid-template-columns:4.5rem 1fr;gap:1rem;padding:1rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
.event__date{display:grid;align-content:center;justify-items:center;border-radius:var(--radius);background:var(--btn-bg);color:var(--btn-text);padding:.4rem;line-height:1.1}
.event__date b{font-size:1.6rem}
.event__date span{text-transform:uppercase;font-size:.8rem;letter-spacing:.06em}
.event__title{margin:0 0 .25rem}
.event__when,.event__place,.event__text{margin:.15rem 0}
.event__place{color:var(--muted)}
.event .actions{margin-top:.75rem}
.book__days,.book__times{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}
.book__days [aria-pressed=true],.book__times [aria-pressed=true]{background:var(--accent);color:var(--btn-text,#fff)}
.book__chosen{font-weight:600}
.book__times .is-full{opacity:.7;border-style:dashed}
.book__days .btn,.book__times .btn{min-height:44px}
.book .actions,.tix .actions{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}
.wait{margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--line)}
.wait__title{margin:0 0 .5rem;font-size:1.1rem}
.book :focus-visible,.tix :focus-visible,.rsvp :focus-visible,.gift :focus-visible,.wait :focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.book [tabindex="-1"]:focus,.tix [tabindex="-1"]:focus,.wait [tabindex="-1"]:focus{outline:none}
.book .form__status.is-bad,.tix .form__status.is-bad,.rsvp .form__status.is-bad,.gift .form__status.is-bad,.wait .form__status.is-bad{font-weight:600}
.book input,.book select,.book textarea,.tix input,.tix select,.rsvp input,.rsvp select,.rsvp textarea,.gift input,.gift select,.wait input{font-size:16px;max-width:100%}
.help__link{width:100%;max-width:100%;overflow:hidden;text-overflow:ellipsis}
@media (max-width:520px){.book__days{flex-wrap:nowrap;overflow-x:auto;padding-bottom:.25rem;-webkit-overflow-scrolling:touch}.book .btn,.tix .btn,.wait .btn,.gift .btn{width:100%}.book__days .btn,.book__times .btn{flex:0 0 auto;width:auto}.gift .gift__state .btn{margin-right:0}}
@media (prefers-reduced-motion:reduce){.book *,.tix *,.gift *{transition:none!important}}
.rsvp fieldset,.rsvp__answer{border:0;padding:0;margin:1rem 0;min-width:0}
.rsvp select,.rsvp input:not([type=radio]),.rsvp textarea,.book input,.book select,.book textarea,.tix input,.tix select,.wait input,.wait select,.gift input,.gift select{width:100%;min-width:0;max-width:100%;box-sizing:border-box}
.book,.tix,.rsvp,.gift,.wait{overflow-wrap:anywhere}
/* A menu's own width is that of its longest choice, and some engines let that widen the whole page, whatever the box says.
   Giving it no width of its own and the full width as its minimum keeps it inside its box. */
.book select,.tix select,.rsvp select,.wait select,.gift select,.book input,.tix input,.rsvp input:not([type=radio]),.wait input,.gift input,.book textarea,.rsvp textarea{width:0;min-width:100%}
.book,.tix,.rsvp,.gift,.wait,.book__form,.wait form{min-width:0;max-width:100%}
/* Some engines count the long text inside a menu as part of the page's width, even when the menu itself is the right size.
   These sections hold their contents: anything past the edge is cut, not scrolled to. The side room keeps focus rings whole. */
.book,.tix,.rsvp,.wait,.gifts{overflow-x:clip;padding-inline:6px;margin-inline:-6px}
.book .actions .btn,.tix .actions .btn,.wait .btn{margin:0;box-sizing:border-box;max-width:100%}
.rsvp__answer legend{font-weight:600;margin-bottom:.5rem}
.tix__code{font-size:1.6rem;font-weight:700;letter-spacing:.12em}
.gifts{list-style:none;padding:0;margin:0;display:grid;gap:1rem}
.gift{display:grid;gap:.75rem;padding:1rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
@media (min-width:700px){.gift{grid-template-columns:1fr 1fr;align-items:start}}
.gift__name{margin:0 0 .25rem}
.gift__price{margin:0;color:var(--muted)}
.gift__status{font-weight:600;margin:0 0 .5rem}
.gift__state .btn{margin:0 .5rem .5rem 0}
@media print{.book,.tix,.gift__state .btn{display:none}}
.signup__form .btn{width:100%;align-self:stretch}
.signup__form .fineprint{margin:.75rem 0 0}
.consent{display:flex;gap:.7rem;align-items:flex-start;font-weight:400!important}
.consent input{width:1.35rem!important;height:1.35rem;margin:.15rem 0 0;flex:none;accent-color:var(--btn-bg)}
.countdown{text-align:center}
.count__date{font-weight:700;color:var(--accent)}
.count__units{display:none;margin:1.75rem 0 0}
.count.is-ready .count__units{display:block}
.count__units ul{display:flex;justify-content:center;gap:clamp(.4rem,2vw,1.25rem);list-style:none;padding:0;margin:0}
.count__units li{flex:1;max-width:9rem;padding:1.1rem .25rem;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius)}
.count__units span{display:block;font-family:var(--font-heading);font-weight:var(--heading-weight);font-size:clamp(2rem,7vw,4.5rem);line-height:1;font-variant-numeric:tabular-nums}
.count__units small{display:block;font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-top:.5rem}
.count__done{font-family:var(--font-heading);font-size:clamp(2rem,5vw,3.5rem);margin-top:1.5rem}
.countdown .actions{justify-content:center}
.gate{min-height:70vh;display:flex;align-items:center;text-align:center}
.gate__form .btn{align-self:stretch}
.gate__status,.unlock__status{margin-top:1rem;font-weight:700;color:var(--accent)}
.account__who{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem;overflow-wrap:anywhere}
.account__block{padding:1.25rem 0;border-top:1px solid var(--line)}
.account__block h3{margin:0 0 .75rem}
.account__list{list-style:none;padding:0;margin:0;display:grid;gap:.6rem}
.account__list li{overflow-wrap:anywhere}
.account__more{margin:1.25rem 0}
.account__note{font-size:.9em;color:var(--muted)}
.account__more summary{cursor:pointer;min-height:2.75rem;display:flex;align-items:center}
.account .btn,.member-gate .btn{min-height:2.75rem}
.help__link{width:100%;box-sizing:border-box;font:inherit;padding:.6rem .75rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);color:inherit}
.gate__actions{display:flex;flex-wrap:wrap;gap:.75rem;justify-content:center}
.paywall{border-top:1px solid var(--line);padding-top:1.5rem;text-align:center}
.member-gate .empty{text-align:center}
.comments{margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid var(--line)}
.comments__title{margin:0 0 1rem}
.comments__list{list-style:none;padding:0;margin:0 0 1.5rem;display:grid;gap:1rem}
.comments__item p{margin:.25rem 0 .5rem;white-space:pre-wrap;overflow-wrap:anywhere}
.comments textarea{width:100%;box-sizing:border-box;font:inherit}
@media (max-width:520px){.account .form .btn{width:100%}}
.unlock__grid{display:grid;gap:clamp(2rem,5vw,4.5rem);align-items:center}
@media (min-width:900px){.unlock__grid{grid-template-columns:.85fr 1.15fr}}
.unlock__media{max-width:26rem;width:100%;justify-self:center}
.unlock__img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:var(--radius-large);box-shadow:0 40px 70px -35px rgba(0,0,0,.55)}
.digital .section__intro{margin-left:0}
.unlock__details{margin-top:2rem;border:1px solid var(--control);border-radius:var(--radius);padding:0 1.25rem}
.unlock__details summary{display:flex;align-items:center;gap:.7rem;min-height:3.5rem;font-weight:700;cursor:pointer}
.unlock__details[open]{padding-bottom:1.25rem}
.unlock__result[hidden],.unlock__form[hidden]{display:none}

/* ---------- media players and embeds ---------- */
.embed{position:relative;aspect-ratio:16/9;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-large);overflow:hidden}
.embed--portrait{aspect-ratio:9/16;max-width:23rem;margin:0 auto}
.embed--audio{aspect-ratio:auto}
.embed--h152{height:9.5rem}
.embed--h166{height:10.4rem}
.embed--h380{height:23.75rem}
.embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.embed__poster{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.embed__play{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6rem;text-align:center;padding:1rem;text-decoration:none;color:var(--text);font-weight:700}
.embed__poster+.embed__play{background:var(--scrim);color:#fff}
.embed__icon{width:4.5rem;height:4.5rem;padding:1.25rem;border-radius:50%;background:var(--btn-bg);color:var(--btn-text);box-shadow:0 12px 30px -8px rgba(0,0,0,.45);transition:transform .25s ease}
.embed__play:hover .embed__icon{transform:scale(1.1)}
.embed__play small{font-weight:400;font-size:.76em}
.embed--h152 .embed__icon,.embed--h166 .embed__icon{width:3rem;height:3rem;padding:.8rem}
.embed--h152 .embed__play small,.embed--h166 .embed__play small{display:none}
.player{width:100%;border-radius:var(--radius)}
.html-embed{width:100%;border:0;border-radius:var(--radius);height:28rem}
.html-embed--small{height:14rem}
.html-embed--large{height:44rem}
.html-embed--xlarge{height:62rem}

/* ---------- quotes, menus, numbers, logos, questions ---------- */
.quote{padding:clamp(1.6rem,2.8vw,2.6rem);position:relative}
.quote figure{display:flex;flex-direction:column;height:100%}
.quote figure::before{content:"\\201C";font-family:var(--font-heading);font-size:5.5rem;line-height:.75;height:2.6rem;color:var(--accent)}
.quote blockquote{font-family:var(--font-heading);font-size:1.32em;line-height:1.4;letter-spacing:calc(var(--tracking) * .35);margin:0 0 1.75rem}
.quote figcaption{display:flex;align-items:center;gap:.9rem;margin-top:auto}
.quote figcaption span span,.quote__detail{display:block;color:var(--muted);font-size:.86em}
.quote__face{width:3.5rem;height:3.5rem;border-radius:50%;object-fit:cover}
.grid.cols-1{max-width:46rem;margin:0 auto}
.menu__groups{columns:1;column-gap:4.5rem}
.menu__group{break-inside:avoid;margin-bottom:3rem}
.menu__group ul{list-style:none;padding:0;margin:0}
.menu__title{border-bottom:2px solid var(--accent);padding-bottom:.6rem;margin-bottom:1.35rem}
.entry{margin-bottom:1.35rem}
.entry__line{display:flex;align-items:baseline;gap:.65rem}
.entry__name{font-family:var(--font-heading);font-size:1.22em;min-width:0}
.entry__dots{flex:1;min-width:1rem;border-bottom:2px dotted var(--control)}
.entry__price{font-weight:700;white-space:nowrap}
.entry__desc{color:var(--muted);font-size:.93em;margin:.2rem 0 0}
@media (min-width:900px){.menu__groups{columns:2}.menu__group:only-child{column-span:all;max-width:38rem;margin-left:auto;margin-right:auto}}
.statrow{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:2.5rem 1rem;text-align:center;margin:0}
.statrow li{padding:0 .5rem}
.stat__value{display:block;font-family:var(--font-heading);font-weight:var(--heading-weight);letter-spacing:var(--tracking);font-size:calc(clamp(3.4rem,2rem + 5.5vw,7rem) * var(--scale));line-height:1;color:var(--accent)}
.stat__label{display:block;color:var(--muted);margin-top:.5rem;font-weight:600}
.logorow{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:1.75rem 3.5rem;margin:0;font-family:var(--font-heading);font-size:1.4em;color:var(--muted)}
.logo-img{max-height:3.75rem;width:auto;max-width:11rem;object-fit:contain}
.logo-link{display:block;color:var(--muted)}
.qa{border-bottom:1px solid var(--line)}
.qa:first-of-type{border-top:1px solid var(--line)}
.qa summary{cursor:pointer;font-family:var(--font-heading);font-size:1.3em;line-height:1.3;padding:1.4rem 3.5rem 1.4rem 0;position:relative;list-style:none}
.qa summary::-webkit-details-marker{display:none}
.qa summary::after{content:"+";position:absolute;right:0;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:2.4rem;height:2.4rem;border-radius:50%;border:1px solid var(--control);font-family:var(--font-body);font-size:1.15em;line-height:1;transition:transform .3s ease}
.qa[open] summary::after{transform:translateY(-50%) rotate(45deg);background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text)}
.faq--compact .qa summary{font-family:var(--font-body);font-size:.98rem;font-weight:650;padding:.95rem 2.2rem .95rem 0}
.faq--compact .qa summary::after{content:"▼";width:auto;height:auto;border:0;background:none;font-size:.62rem;color:var(--text)}
.faq--compact .qa[open] summary::after{transform:translateY(-50%) rotate(180deg);background:none;color:inherit}
.faq--compact .qa .rich{padding-bottom:1.1rem;font-size:.95rem}
.qa .rich{padding-bottom:1.5rem;color:var(--muted);max-width:38rem}

/* ---------- contact and forms ---------- */
.contact__grid{display:grid;gap:clamp(2.5rem,5vw,5rem)}
@media (min-width:900px){.contact__grid{grid-template-columns:1fr 1fr}.contact__grid--solo{grid-template-columns:1fr}}
.contact__grid--solo{max-width:40rem;margin:0 auto}
.maplinks{display:flex;flex-wrap:wrap;gap:.3rem 1rem}
.form__note{margin:.8rem 0 0;font-size:.85em;color:var(--muted)}
.contact__map{max-width:62rem;margin:clamp(2rem,4vw,3.5rem) auto 0}
.embed--map{aspect-ratio:16/9}
@media (max-width:640px){.embed--map{aspect-ratio:4/3}}
.contact--center .contact__grid--solo{text-align:center}
.contact--center .contact__list li{justify-content:center;text-align:left}
.contact--center .form{margin-top:2rem;text-align:left}
.contact--buttons .contact__grid--solo{max-width:46rem}
.contact--buttons .contact__list{display:grid;gap:.9rem;margin:2rem 0 0;padding:0}
.contact--buttons .contact__list li{padding:1.1rem 1.3rem;border:1px solid var(--control);border-radius:var(--radius-large);background:var(--surface);align-items:center}
.contact--buttons .contact__list a{font-weight:700;font-size:1.1em;color:var(--text)}
.contact .section__intro{margin-left:0}
.contact__list li{display:flex;gap:1.1rem;align-items:flex-start;padding:1.1rem 0;border-bottom:1px solid var(--line);margin:0}
.contact__list .icon{color:var(--accent);margin-top:.15rem}
.contact__list address{margin:0}
.contact__list a{display:inline-block;padding:.1rem 0}
.hours{margin:0;width:100%}
.hours div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 1rem}
.hours dt{font-weight:700}
.hours dd{margin:0}
.form{display:flex;flex-direction:column;gap:.4rem;text-align:left}
.form label{font-weight:700;font-size:.88em;margin-top:.8rem}
.form input,.form textarea{font:inherit;width:100%;min-height:3.25rem;padding:.8rem 1rem;background:var(--bg);color:var(--text);border:1px solid var(--control);border-radius:var(--radius)}
.form .btn{margin-top:1.35rem;align-self:flex-start}
.hp{position:absolute;left:-9999px}

.cta{text-align:center}
.cta__title{font-size:calc(clamp(2.5rem,1.3rem + 5vw,5.5rem) * var(--scale))}
.cta__text{color:var(--muted);font-size:1.22em;max-width:34rem;margin-left:auto;margin-right:auto}
.cta .actions{justify-content:center}

/* ---------- photo viewer ---------- */
.lightbox{border:0;padding:0;width:100vw;height:100vh;height:100dvh;max-width:100vw;max-height:100vh;max-height:100dvh;background:#000;color:#fff}
.lightbox[open]{display:grid;grid-template-rows:auto 1fr auto}
.lightbox::backdrop{background:#000}
.lightbox__bar{display:flex;justify-content:space-between;align-items:center;padding:.6rem 1rem}
.lightbox img{width:100%;height:100%;object-fit:contain;min-height:0}
.lightbox button{font:inherit;background:#1c1c1c;color:#fff;border:1px solid #8a8a8a;border-radius:999px;min-width:2.9rem;min-height:2.9rem;padding:0 1rem;cursor:pointer}
.lightbox__foot{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.6rem 1rem}
.lightbox__caption{margin:0;text-align:center;flex:1}

@media print{.site-header,.skip,.banner,.actionbar,.slider__controls{display:none}.reveal-ready [data-reveal]{opacity:1!important;transform:none!important}}
`;

// Every published page prints cleanly: no navigation or floating controls,
// plain dark-on-white colours, link addresses spelled out, and cards, rows and
// table rows kept whole. A résumé site adds its own, stricter sheet after this.
export const PRINT = `
@page{margin:16mm 14mm}
@media print{
:root{color-scheme:light}
*,*::before,*::after{--bg:#fff;--surface:#fff;--text:#111;--muted:#444;--line:#8a8a8a;--accent:#111;--btn-bg:#fff;--btn-text:#111;--scrim:transparent;animation:none!important;transition:none!important;box-shadow:none!important;text-shadow:none!important;backdrop-filter:none!important;background-image:none!important;background-color:transparent!important;color:#111!important;border-color:#8a8a8a}
html,body{background:#fff!important;font-size:11pt;line-height:1.45;min-height:0}
.site-header,.site-footer .footer-nav,.footer-more,.skip,.banner,.actionbar,.header-tools,.finder,.langs,.menu-toggle,.nav,.bg,.bg__scrim,.bgfx,.bgpause,.edge::before,.edge::after,.cheer,.lightbox,.slider__controls,.slider__dots,.tabs-bar,.gallery-tools,.gallery-bar,.catalog__tools,.catalog__chips,.catalog__status,.form,.hp,[data-copy],.embed,.html-embed,iframe,video,audio,.player,.hero__scroll,.cv__save,.book,.tix,.book__wait,.tix__wait,.form__status{display:none!important}
.reveal-ready [data-reveal],[data-reveal]{opacity:1!important;transform:none!important}
main,.section,.wrap{display:block;padding-top:0;padding-bottom:0;min-height:0!important;height:auto!important;position:static!important}
.section{padding:10pt 0!important;border:0}
.wrap,.wrap--wide,.wrap--narrow,.wrap--tiny{max-width:none;padding-inline:0}
.has-bg *{color:#111!important}
.btn,.chip{border:1pt solid #111!important;text-decoration:none;min-height:0;padding:.3rem .8rem}
h1,h2,h3,h4,figcaption,summary,caption{break-after:avoid;page-break-after:avoid}
p,li,blockquote{orphans:3;widows:3}
.card,.product,.quote,.plan,.step,.shot,.slide,figure,details,tr,li.post,.post,.copybox,.cv__entry,.detail__media,.event,.gift{break-inside:avoid;page-break-inside:avoid}
img,svg,canvas{max-width:100%!important;break-inside:avoid;height:auto}
img{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.slider,.slides,.shots--strip{display:block!important;overflow:visible!important}
.slide{flex:none}
details>summary{list-style:none}
details::details-content{content-visibility:visible;display:block}
.tab[hidden]{display:block!important}
a{text-decoration:underline}
main a[href^="http"]:not([href*="//localhost"])::after{content:" (" attr(href) ")";font-size:.85em;font-weight:400;overflow-wrap:anywhere;word-break:break-all}
a[href^="http"].btn::after,.card__row[href]::after{display:none}
.table-scroll{overflow:visible!important}
table{min-width:0!important;width:100%;border-collapse:collapse}
thead{display:table-header-group}
tfoot{display:table-footer-group}
th,td{border-bottom:.5pt solid #8a8a8a!important}
thead th{border-bottom:1.25pt solid #111!important;font-weight:700}
.data-table .sort::after{content:none!important}
.table-filter{display:none!important}
.data-table.is-pinned :is(th,td):first-child{position:static!important}
.data-table.is-striped tbody tr:nth-child(even){background:#f0f0f0!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.data-table.is-stacked,.data-table.is-stacked tbody{display:table!important}
.data-table.is-stacked tbody{display:table-row-group!important}
.data-table.is-stacked tr{display:table-row!important}
.data-table.is-stacked th,.data-table.is-stacked td{display:table-cell!important}
.data-table.is-stacked thead{position:static!important;width:auto!important;height:auto!important;overflow:visible!important;clip-path:none!important;display:table-header-group!important}
.data-table.is-stacked td[data-label]::before{content:none}
.event{border-bottom:.5pt solid #8a8a8a;padding:6pt 0}
.gift__state{font-weight:700}
.site-footer{padding:10pt 0;border-top:.5pt solid #8a8a8a}
}
`;

// Added only to sites with a résumé: its PDF is one clean black-on-white
// column of real text, which people and applicant tracking systems can read.
export const RESUME_PRINT = (paper) => `
@page{size:${paper};margin:14mm 15mm}
@media print{
html,body{background:#fff!important;color:#111!important;font-size:10.4pt;line-height:1.42;min-height:0;display:block}
body *{animation:none!important;transition:none!important;box-shadow:none!important;text-shadow:none!important}
.site-header,.site-footer,.banner,.actionbar,.skip,.cv__save,main>.section:not(.resume),.bg,.bg__scrim,.edge::before{display:none!important}
.section.resume{padding:0!important;background:#fff!important;color:#111!important}
.resume .wrap{max-width:none;padding:0}
.cv *{color:#111!important;background:transparent!important;border-color:#999!important}
.cv a{text-decoration:none}
.print-only{display:inline!important}
li.print-only{display:list-item!important}
.cv__head{padding-bottom:8pt;border-bottom:1.5pt solid #222!important}
.cv__photo{width:56pt;height:56pt}
.cv__name{font-size:22pt}
.cv__headline{font-size:12pt}
.cv__contact{gap:0 12pt}
.cv__block{margin-top:11pt}
.cv__block>h2{font-size:9.5pt;margin-bottom:6pt;break-after:avoid}
.cv__entry{margin-bottom:8pt;break-inside:avoid}
.cv__row h3{font-size:11.5pt}
.cv__skills{margin-bottom:5pt}
.cv__skills h3{font-size:10.4pt;display:inline}
.cv__skills ul{display:inline}
.cv__skills li{display:inline;border:0!important;padding:0;font-size:10.4pt}
.cv__skills li+li::before{content:", "}
}
`;

/** One block per art-direction choice; combined by the classes on <body>. */
export const DIRECTION = `
/* ===== highlighted words ===== */
.hl{font-style:normal}
.accent-italic .hl{font-style:italic;font-weight:inherit;color:var(--accent);letter-spacing:-.01em;padding-right:.04em}
.accent-gradient .hl{background-image:linear-gradient(100deg,var(--link),var(--grad-mid) 55%,var(--accent));-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .06em .08em 0}
.accent-underline .hl{color:var(--accent);font-style:italic;background:linear-gradient(var(--glow2),var(--glow2)) 0 88%/100% .2em no-repeat;-webkit-box-decoration-break:clone;box-decoration-break:clone;padding-right:.06em}
/* Its own line box, so the band can never cover the line above. */
.accent-marker .hl{display:inline-block;background:var(--mark);color:var(--mark-text);line-height:1.12;padding:0 .16em .02em;margin:.07em 0 .03em;border-radius:calc(var(--radius) * .5)}
@media (forced-colors:active){.hl{color:CanvasText!important;background:none!important}}

/* ===== small line above headlines ===== */
.eyebrow-caps .eyebrow{text-transform:uppercase;letter-spacing:.16em;font-size:.76em;color:var(--link)}
.eyebrow-pill .eyebrow{display:inline-flex;align-items:center;gap:.65em;padding:.45rem 1.1rem;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--text);font-size:.82em}
.eyebrow-pill .eyebrow::before{content:"";width:.55em;height:.55em;border-radius:50%;background:var(--accent);box-shadow:0 0 0 .3em var(--mark)}
.eyebrow-rule .eyebrow{display:inline-flex;align-items:center;gap:1em;text-transform:uppercase;letter-spacing:.24em;font-size:.72em}
.eyebrow-rule .eyebrow::before{content:"";width:3rem;height:1px;background:currentColor}
.eyebrow-script .eyebrow{font-family:var(--font-script);font-weight:600;font-size:1.85em;transform:rotate(-3deg);transform-origin:left bottom;display:inline-block;margin-bottom:.5rem;line-height:1.1}
.eyebrow-tag .eyebrow{display:inline-block;background:var(--mark);color:var(--mark-text);padding:.3rem .8rem;text-transform:uppercase;letter-spacing:.14em;font-size:.74em;transform:rotate(-1.5deg)}
.hero__copy>div.eyebrow,.hero__copy>p.eyebrow{align-self:start}

.tone-deep:not(.has-bg){background:radial-gradient(1px 1px at 18% 24%,var(--muted) 50%,transparent 52%) 0 0/13rem 11rem,radial-gradient(1px 1px at 72% 68%,var(--muted) 50%,transparent 52%) 3rem 2rem/17rem 13rem,radial-gradient(1.5px 1.5px at 42% 82%,var(--line) 50%,transparent 52%) 1rem 5rem/9rem 15rem,radial-gradient(60rem 38rem at 78% -8%,var(--glow2),transparent 70%),radial-gradient(48rem 36rem at 8% 108%,var(--glow1),transparent 70%),var(--bg)!important}
.accent-gradient .tone-deep .hl{background-image:linear-gradient(100deg,var(--accent),var(--link))}

/* ===== backdrops (colour washes that text is checked against) ===== */
.backdrop-mesh .tone-plain.hero:not(.has-bg),.backdrop-mesh .tone-plain.linktree,.backdrop-mesh .tone-plain.gate{background:radial-gradient(52rem 38rem at 86% 6%,var(--glow2),transparent 68%),radial-gradient(48rem 40rem at 6% 28%,var(--glow1),transparent 66%),radial-gradient(40rem 30rem at 62% 108%,var(--glow1),transparent 70%),var(--bg)}
.backdrop-mesh .tone-soft:not(.has-bg){background:radial-gradient(50rem 34rem at 100% 0,var(--glow1),transparent 70%),radial-gradient(44rem 30rem at 0 100%,var(--glow2),transparent 70%),var(--bg)}
.backdrop-mesh .tone-brand.cta:not(.has-bg),.backdrop-mesh .site-footer{background:radial-gradient(46rem 30rem at 12% 0,var(--glow1),transparent 68%),radial-gradient(42rem 30rem at 92% 100%,var(--glow2),transparent 68%),var(--bg)}
.backdrop-glow .section:not(.has-bg),.backdrop-glow .site-footer{background:radial-gradient(36rem 28rem at 88% -4%,var(--glow2),transparent 70%),var(--bg)}
.backdrop-glow .section:nth-of-type(even):not(.has-bg){background:radial-gradient(38rem 28rem at 4% 8%,var(--glow1),transparent 70%),var(--bg)}
.backdrop-glow .hero:not(.has-bg),.backdrop-glow .linktree{background:radial-gradient(54rem 34rem at 50% -8%,var(--glow1),transparent 70%),radial-gradient(34rem 26rem at 90% 70%,var(--glow2),transparent 70%),var(--bg)}
.backdrop-paper .section:not(.has-bg),.backdrop-paper .site-footer{background-image:var(--grain),radial-gradient(60rem 40rem at 90% 0,var(--glow2),transparent 75%);background-color:var(--bg)}
.backdrop-blobs .hero:not(.has-bg),.backdrop-blobs .linktree,.backdrop-blobs .cta:not(.has-bg){overflow:clip}
.backdrop-blobs .hero:not(.has-bg)::after,.backdrop-blobs .linktree::after,.backdrop-blobs .cta:not(.has-bg)::after,.backdrop-blobs .hero:not(.has-bg)>.wrap::before,.backdrop-blobs .cta>.wrap::before{content:"";position:absolute;z-index:-1;pointer-events:none;width:clamp(15rem,36vw,34rem);aspect-ratio:1;border-radius:58% 42% 63% 37% / 45% 55% 45% 55%;background:var(--glow2);right:-9rem;top:-7rem}
.backdrop-blobs .hero:not(.has-bg)>.wrap::before,.backdrop-blobs .cta>.wrap::before{background:var(--glow1);left:-12rem;right:auto;top:auto;bottom:-14rem;border-radius:41% 59% 38% 62% / 58% 37% 63% 42%}
.backdrop-grid .section:not(.has-bg),.backdrop-grid .site-footer{background-image:linear-gradient(var(--glow1) 1px,transparent 1px),linear-gradient(90deg,var(--glow1) 1px,transparent 1px);background-size:3rem 3rem;background-position:50% 0;background-color:var(--bg)}
.backdrop-blocks .hero:not(.has-bg){background:linear-gradient(115deg,transparent 62%,var(--glow2) 62% 78%,var(--glow1) 78%),var(--bg)}
.backdrop-blocks .section+.section{border-top:3px solid var(--text)}

/* ===== boxes ===== */
.cards-soft :is(.card,.product,.quote,.plan,.signup__panel,.linkrow,.count__units li){border-color:var(--line);box-shadow:0 1px 2px rgba(0,0,0,.05),0 22px 45px -28px rgba(0,0,0,.28)}
.cards-soft :is(.card,.product,.quote){border-color:transparent}
.cards-raised :is(.card,.product,.quote,.plan,.signup__panel){background:var(--bg);box-shadow:0 2px 3px rgba(0,0,0,.05),0 30px 60px -34px rgba(0,0,0,.35)}
.cards-raised .card::before{content:"";position:absolute;left:2rem;right:2rem;top:-1px;height:4px;border-radius:0 0 6px 6px;background:var(--accent)}
.cards-raised .cards--plain .card::before,.cards-raised .cards--people .card::before{display:none}
.cards-glass :is(.card,.product,.quote,.plan,.signup__panel,.linkrow:not(.linkrow--featured),.count__units li){border:1px solid var(--line);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 30px 60px -35px rgba(0,0,0,.8)}
[class*="cards-"] :is(.cards--plain,.cards--people) .card{background:transparent;border:0;box-shadow:none}
.cards-glass .card__icon{box-shadow:0 0 34px -4px var(--btn-bg)}
.cards-glass .btn:not(.btn--ghost):not(.btn--small){box-shadow:0 10px 38px -12px var(--btn-bg)}
.cards-line :is(.card,.quote){background:transparent;border:0;border-top:1px solid var(--control);border-radius:0;padding-left:0;padding-right:1rem}
.cards-line :is(.product){background:transparent;border:0;border-radius:0}
.cards-line .product__body{padding-left:0;padding-right:0}
.cards-line :is(.plan,.signup__panel){background:transparent;border-color:var(--control)}
.cards-line .card__icon{background:transparent;color:var(--accent);border:1px solid var(--control)}
.cards-line .cards--bento .card:first-child{padding:2.5rem}
.cards-flat :is(.card,.quote,.plan,.signup__panel){border:0}
.cards-flat .product{background:transparent;border:0;border-radius:0}
.cards-flat .product__media{border-radius:var(--radius-large) var(--radius-large) 0 0}
.cards-flat .product__body{padding-left:.25rem;padding-right:.25rem}
.cards-flat .plan--best{border:2px solid var(--btn-bg)}
.cards-hard :is(.card,.product,.quote,.plan,.signup__panel,.linkrow,.count__units li,.frame,.form input,.form textarea){border:3px solid var(--text);box-shadow:8px 8px 0 var(--accent)}
.cards-hard :is(.form input,.form textarea){box-shadow:none}
.cards-hard .btn{border-width:3px;text-transform:uppercase;letter-spacing:.05em;box-shadow:5px 5px 0 var(--text)}
.cards-hard .btn--small{box-shadow:3px 3px 0 var(--text)}
.cards-hard .grid>li:nth-child(even) .card__icon{transform:rotate(-5deg)}

/* ===== photo shapes ===== */
.shape-arch .hero__media .frame,.shape-arch .split__media.shape-natural .frame,.shape-arch .split__media.shape-tall .frame,.shape-arch .unlock__img{border-radius:999rem 999rem var(--radius-large) var(--radius-large)}
.shape-arch .hero--center .hero__media .frame,.shape-arch .hero--editorial .hero__media .frame{border-radius:var(--radius-large)}
.shape-arch .hero--split .frame__deco,.shape-arch .split__media .frame__deco{display:block;inset:-1rem -1rem 2rem -1rem;border:1.5px solid var(--accent);border-bottom:0;border-radius:999rem 999rem 0 0}
.shape-blob .hero--split .frame,.shape-blob .split__media.shape-natural .frame{border-radius:62% 38% 46% 54% / 55% 45% 55% 45%;aspect-ratio:1}
.shape-blob .hero--split .frame__deco,.shape-blob .split__media .frame__deco{display:block;inset:-4% -5% 3% 6%;background:var(--glow2);border-radius:42% 58% 63% 37% / 45% 52% 48% 55%;z-index:0}
.shape-rounded .hero--split .frame__deco{display:block;inset:2.25rem -1.5rem -1.5rem 2.25rem;border-radius:var(--radius-large);background:linear-gradient(135deg,var(--glow1),var(--glow2));z-index:0}
.shape-rounded .hero--split .frame{box-shadow:0 40px 80px -40px rgba(0,0,0,.45)}
.shape-sharp .hero--split .frame__deco{display:block;inset:1.25rem -1.25rem -1.25rem 1.25rem;border:2px solid var(--accent)}

/* ===== theme signatures ===== */
.theme-journal .section__head{text-align:left;margin-left:0;max-width:none}
.theme-journal .section__head .section__intro{margin-left:0}
.theme-journal .cta .hero__title,.theme-journal .hero__title{font-weight:400}
.theme-gallery .section__head{text-align:left;margin-left:0}
.theme-gallery .hero__title,.theme-atelier .hero__title{font-weight:400}
.theme-gallery .nav a,.theme-atelier .nav a{text-transform:uppercase;letter-spacing:.16em;font-size:.72em}
.theme-gallery .btn,.theme-atelier .btn{text-transform:uppercase;letter-spacing:.17em;font-size:.78em;font-weight:700}
.theme-atelier .section__head{max-width:42rem}
.theme-marquee .site-header{border-bottom:3px solid var(--text)}
.theme-marquee .hero__title{text-wrap:balance;line-height:.96}
.theme-workbench .nav a::before{content:"/";color:var(--accent);margin-right:.15em}
.theme-workbench .section__title::before{content:"## ";color:var(--accent);font-size:.6em;vertical-align:.18em}
.theme-hearth .section__head::after,.theme-coastal .section__head::after{content:"";display:block;width:4.5rem;height:.6rem;margin:1.25rem auto 0;background:var(--accent);clip-path:polygon(0 60%,12% 20%,25% 60%,37% 20%,50% 60%,62% 20%,75% 60%,87% 20%,100% 60%,100% 90%,87% 50%,75% 90%,62% 50%,50% 90%,37% 50%,25% 90%,12% 50%,0 90%)}
.theme-hearth .align-left .section__head::after,.theme-coastal .align-left .section__head::after{margin-left:0}
`;

export const MOTION = `
@view-transition{navigation:auto}
@media (prefers-reduced-motion:no-preference){
.motion-subtle :is(.btn,.linkrow,.card,.product,.plan,.quote,.social a),.motion-lively :is(.btn,.linkrow,.card,.product,.plan,.quote,.social a){transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s ease,background-color .2s ease,color .2s ease}
.motion-subtle :is(.btn,.linkrow,.social a):hover{transform:translateY(-2px)}
.motion-lively :is(.btn,.linkrow):hover{transform:translateY(-3px) scale(1.025)}
.motion-lively .social a:hover{transform:translateY(-4px) rotate(-6deg)}
.motion-lively :is(.card,.product,.quote):hover{transform:translateY(-8px)}
.cards-hard.motion-lively :is(.card,.product,.quote):hover{transform:translate(-4px,-4px);box-shadow:13px 13px 0 var(--accent)}
.cards-hard .btn:active{transform:translate(4px,4px);box-shadow:0 0 0 var(--text)}
.actions>a.btn:first-child::after{transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.actions>a.btn:first-child:hover::after{transform:translateX(5px)}
.motion-subtle :is(.zoom,.product__media,.slide__media) img,.motion-lively :is(.zoom,.product__media,.slide__media) img{transition:transform .9s cubic-bezier(.2,.8,.2,1)}
.motion-subtle :is(.zoom,.product):hover img{transform:scale(1.035)}
.motion-lively :is(.zoom,.product):hover img{transform:scale(1.08)}
.motion-subtle .hero__copy>*{animation:rise .9s cubic-bezier(.2,.8,.2,1) both}
.motion-lively .hero__copy>*{animation:rise-far 1s cubic-bezier(.16,1,.3,1) both}
.hero__copy>*:nth-child(2){animation-delay:.1s}
.hero__copy>*:nth-child(3){animation-delay:.22s}
.hero__copy>*:nth-child(4){animation-delay:.34s}
.motion-subtle .hero__media,.motion-lively .hero__media{animation:unveil 1.3s .18s cubic-bezier(.16,1,.3,1) both}
.motion-lively .hero--cover>.bg .bg__img{animation:settle 2.4s cubic-bezier(.16,1,.3,1) both}
.motion-lively .hero__media .art,.motion-lively .split__media .art{animation:breathe 5s ease-out both}
.reveal-ready [data-reveal]{opacity:0;transition:opacity .85s cubic-bezier(.2,.7,.2,1),transform .85s cubic-bezier(.2,.8,.2,1),box-shadow .35s ease}
.reveal-ready.motion-subtle [data-reveal]{transform:translateY(22px)}
.reveal-ready.motion-lively [data-reveal]{transform:translateY(52px) scale(.955)}
.reveal-ready .enter-fade [data-reveal]{transform:none!important}
.reveal-ready .enter-rise [data-reveal]{transform:translateY(60px)!important}
.reveal-ready .enter-zoom [data-reveal]{transform:scale(.86)!important}
.reveal-ready .enter-left [data-reveal]{transform:translateX(-70px)!important}
.reveal-ready .enter-right [data-reveal]{transform:translateX(70px)!important}
.reveal-ready .enter-none [data-reveal],.reveal-ready.motion-none .section:not([class*="enter-"]) [data-reveal]{opacity:1;transform:none!important;transition:none}
.reveal-ready [data-reveal]:nth-child(3n+2){transition-delay:.11s}
.reveal-ready [data-reveal]:nth-child(3n+3){transition-delay:.22s}
.reveal-ready [data-reveal].is-in{opacity:1;transform:none!important}
.reveal-ready [data-reveal].is-done{transition-delay:0s}
.slider__dots button::before{transition:width .35s ease,background-color .2s ease}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}@view-transition{navigation:none}.slider.is-fade .slide{transition:none}}
@keyframes rise{from{opacity:0;transform:translateY(18px)}}
@keyframes rise-far{from{opacity:0;transform:translateY(48px)}}
@keyframes unveil{from{opacity:0;transform:translateY(40px) scale(.96)}}
@keyframes settle{from{transform:scale(1.14)}}
@keyframes breathe{from{transform:scale(1.16)}}
`;
