// The structural choices a style is built from. Each is independent, and only
// the chosen rules are published. They use colour tokens exclusively (or swap
// a text colour with its own background), so no combination can lose contrast.

const wide = '@media (min-width:900px)';
// Heroes that arrange words beside or above a picture.
const HERO = ':is(.hero--split,.hero--center,.hero--editorial):not(.has-bg)';

const option = (label, css = '') => ({ label, css });
const plain = option('Plain');

export const LAYOUTS = {
  opening: {
    label: 'Opening section',
    options: {
      plain,
      mirrored: option('Picture first', `${wide}{.x-opening-mirrored .hero--split .wrap{grid-template-columns:.9fr 1.1fr}.x-opening-mirrored .hero--split .hero__media{order:-1}}`),
      stacked: option('Centred, picture below', `.x-opening-stacked .hero--split .wrap{grid-template-columns:minmax(0,1fr)!important;text-align:center}.x-opening-stacked .hero--split .actions{justify-content:center}.x-opening-stacked .hero--split .hero__text{margin-inline:auto}.x-opening-stacked .hero--split .hero__title{font-size:calc(clamp(2.9rem,1.2rem + 8vw,8rem) * var(--scale))}.x-opening-stacked .hero--split .hero__media{max-width:66rem}.x-opening-stacked .hero--split .frame{aspect-ratio:16/9;max-height:none;border-radius:var(--radius-large)}.x-opening-stacked .hero--split .frame__deco{display:none}@media (max-width:700px){.x-opening-stacked .hero--split .frame{aspect-ratio:4/5}}`),
      overlap: option('Words over the picture’s edge', `${wide}{.x-opening-overlap .hero--split .wrap{grid-template-columns:repeat(12,minmax(0,1fr));gap:0}.x-opening-overlap .hero--split .hero__copy{grid-area:1/1/2/8;z-index:2;background:var(--bg);padding:clamp(2rem,3.5vw,3.5rem);border-radius:var(--radius-large);box-shadow:0 40px 80px -45px rgba(0,0,0,.5);align-self:center}.x-opening-overlap .hero--split .hero__media{grid-area:1/6/2/13;max-width:none}.x-opening-overlap .hero--split .frame{aspect-ratio:5/6}.x-opening-overlap .hero--split .frame__deco{display:none}.x-opening-overlap .hero--split .hero__title{font-size:calc(clamp(2.6rem,1.2rem + 3.8vw,4.8rem) * var(--scale))}}`),
      framed: option('Inside a rounded panel', `.x-opening-framed ${HERO}>.wrap{background:var(--surface);border:1px solid var(--line);border-radius:calc(var(--radius-large) * 1.4);padding-block:clamp(2rem,5vw,4.5rem);max-width:min(84rem,calc(100% - 1.5rem))}.x-opening-framed ${HERO}{padding-top:calc(var(--pad) * .3);padding-bottom:calc(var(--pad) * .3)}`),
      poster: option('Poster headline', `.x-opening-poster .hero--split .wrap{grid-template-columns:minmax(0,1fr)!important;gap:2rem}.x-opening-poster .hero__title{font-size:calc(clamp(3.4rem,.4rem + 13vw,12rem) * var(--scale))!important;line-height:.9}.x-opening-poster .hero--split .hero__media{max-width:none}.x-opening-poster .hero--split .frame{aspect-ratio:21/9;max-height:none;border-radius:var(--radius-large)}.x-opening-poster .hero--split .frame__deco{display:none}@media (max-width:700px){.x-opening-poster .hero--split .frame{aspect-ratio:1}}`),
      tall: option('Tall picture to the edge', `${wide}{.x-opening-tall .hero--split:not(.hero--noimage){padding:0}.x-opening-tall .hero--split .wrap{max-width:none;padding:0;grid-template-columns:1fr 1fr;gap:0;align-items:stretch}.x-opening-tall .hero--split .hero__copy{align-self:center;padding:calc(var(--pad) * .9) clamp(2rem,6vw,7rem)}.x-opening-tall .hero--split .hero__media{max-width:none;order:0}.x-opening-tall .hero--split .frame{height:100%;min-height:42rem;max-height:none;aspect-ratio:auto;border-radius:0}.x-opening-tall .hero--split .frame__deco{display:none}.x-opening-tall .hero--split .hero__title{font-size:calc(clamp(2.8rem,1rem + 4.4vw,5.4rem) * var(--scale))}}`),
      banner: option('Picture above the words', `.x-opening-banner .hero--split{padding-top:0}.x-opening-banner .hero--split .wrap{display:flex;flex-direction:column;max-width:none;padding:0;gap:clamp(2rem,4vw,3.5rem)}.x-opening-banner .hero--split .hero__media{order:-1;max-width:none}.x-opening-banner .hero--split .frame{aspect-ratio:21/9;max-height:34rem;border-radius:0}.x-opening-banner .hero--split .frame__deco{display:none}.x-opening-banner .hero--split .hero__copy{width:100%;max-width:74rem;margin:0 auto;padding:0 clamp(1.25rem,5vw,3rem)}@media (max-width:700px){.x-opening-banner .hero--split .frame{aspect-ratio:4/3}}`),
      billboard: option('Words on a card below the picture', `.x-opening-billboard .hero--split .wrap{display:flex;flex-direction:column;gap:0}.x-opening-billboard .hero--split .hero__media{order:-1;max-width:none}.x-opening-billboard .hero--split .frame{aspect-ratio:16/8;max-height:36rem}.x-opening-billboard .hero--split .frame__deco{display:none}.x-opening-billboard .hero--split .hero__copy{position:relative;z-index:2;background:var(--bg);width:min(48rem,92%);margin-top:-5rem;padding:clamp(1.5rem,3.5vw,3rem);border:1px solid var(--line);border-radius:var(--radius-large);box-shadow:0 30px 60px -40px rgba(0,0,0,.5);align-self:flex-start}@media (max-width:700px){.x-opening-billboard .hero--split .frame{aspect-ratio:1}.x-opening-billboard .hero--split .hero__copy{margin-top:-2.5rem;align-self:center}}`),
      offset: option('Wide headline, picture set low', `${wide}{.x-opening-offset .hero--split .wrap{grid-template-columns:repeat(12,minmax(0,1fr));gap:2rem;align-items:start}.x-opening-offset .hero--split .hero__copy{grid-column:1/13}.x-opening-offset .hero--split .hero__title{font-size:calc(clamp(3rem,1rem + 7.5vw,8rem) * var(--scale));max-width:13ch}.x-opening-offset .hero--split .hero__media{grid-column:5/13;max-width:none;margin-top:-2rem}.x-opening-offset .hero--split .frame{aspect-ratio:16/10}.x-opening-offset .hero--split .frame__deco{display:none}}`),
      letter: option('A small picture and a letter', `.x-opening-letter .hero--split .wrap{display:flex;flex-direction:column;align-items:center;text-align:center;max-width:46rem;gap:1.75rem}.x-opening-letter .hero--split .hero__media{order:-1;max-width:13rem}.x-opening-letter .hero--split .frame{aspect-ratio:1;border-radius:50%}.x-opening-letter .hero--split .frame__deco{display:none}.x-opening-letter .hero--split .actions{justify-content:center}.x-opening-letter .hero--split .hero__text{margin-inline:auto}.x-opening-letter .hero--split .hero__title{font-size:calc(clamp(2.4rem,1.4rem + 3.6vw,4.4rem) * var(--scale))}`),
      slice: option('Angled picture', `${wide}{.x-opening-slice .hero--split:not(.hero--noimage){padding:0}.x-opening-slice .hero--split .wrap{max-width:none;padding:0;grid-template-columns:1fr 1fr;gap:0;align-items:stretch}.x-opening-slice .hero--split .hero__copy{align-self:center;padding:var(--pad) clamp(2rem,5vw,6rem)}.x-opening-slice .hero--split .hero__media{max-width:none}.x-opening-slice .hero--split .frame{height:100%;min-height:38rem;max-height:none;aspect-ratio:auto;border-radius:0;clip-path:polygon(18% 0,100% 0,100% 100%,0 100%)}.x-opening-slice .hero--split .frame__deco{display:none}.x-opening-slice .hero--split .hero__title{font-size:calc(clamp(2.8rem,1rem + 4.2vw,5.2rem) * var(--scale))}}`),
      masthead: option('Headline between rules', `${wide}{.x-opening-masthead .hero--split .wrap{grid-template-columns:1fr 1fr;gap:2.5rem 4rem}.x-opening-masthead .hero--split .hero__copy{display:contents}.x-opening-masthead .hero--split .hero__copy>*{grid-column:1}.x-opening-masthead .hero--split .hero__title{grid-column:1/-1;grid-row:1;text-align:center;border-block:3px double var(--control);padding:.25em 0;margin:0;font-size:calc(clamp(3rem,1rem + 7vw,7.5rem) * var(--scale))}.x-opening-masthead .hero--split .hero__media{grid-column:2;grid-row:2/span 4}.x-opening-masthead .hero--split .frame{aspect-ratio:5/4}.x-opening-masthead .hero--split .frame__deco{display:none}}`),
      inverse: option('Words on a dark block', `.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy{background:var(--text);padding:clamp(1.75rem,4vw,3.5rem);border-radius:var(--radius-large)}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy :is(h1,p,.eyebrow,.hl,.hero__text){color:var(--bg)}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy .hl{background:none;-webkit-background-clip:border-box;background-clip:border-box;padding:0;margin:0}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy .eyebrow{background:none;border-color:var(--bg);box-shadow:none}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy .eyebrow::before{background:var(--bg);box-shadow:none}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy .btn{background:var(--bg);border-color:var(--bg);color:var(--text)}.x-opening-inverse :is(.hero--split,.hero--center,.hero--editorial):not(.has-bg) .hero__copy .btn--ghost{background:transparent;color:var(--bg)}`),
      block: option('Bold colour block', `.x-opening-block ${HERO}{background:linear-gradient(var(--text),var(--text)) 0 100%/100% .9rem no-repeat,var(--surface)}.x-opening-block ${HERO} .hero__copy{border-left:.6rem solid var(--btn-bg);padding-left:clamp(1.25rem,3vw,2.5rem)}.x-opening-block .hero--center .hero__copy{border-left:0;border-top:.6rem solid var(--btn-bg);padding:2rem 0 0;width:fit-content;max-width:100%;margin-inline:auto}`),
    },
  },
  voice: {
    label: 'Headline voice',
    options: {
      plain,
      capitals: option('Capitals', '.x-voice-capitals :is(.hero__title,.section__title){text-transform:uppercase;letter-spacing:.015em}.x-voice-capitals .hero__title{font-size:calc(clamp(2.5rem,1.1rem + 5.2vw,5.6rem) * var(--scale))}'),
      lower: option('All lowercase', '.x-voice-lower :is(.hero__title,.section__title,.brand__name,.footer-nav a){text-transform:lowercase}'),
      giant: option('Extra large', '.x-voice-giant .hero__title{font-size:calc(clamp(3rem,1rem + 9vw,9.5rem) * var(--scale));line-height:.94}.x-voice-giant .section__title{font-size:calc(clamp(2.5rem,1rem + 5vw,6rem) * var(--scale))}@media (min-width:900px){.x-voice-giant .hero--split .hero__title{font-size:calc(clamp(3rem,1rem + 6vw,6.6rem) * var(--scale))}}'),
      quiet: option('Quiet and light', '.x-voice-quiet :is(.hero__title,.section__title){font-weight:300;letter-spacing:-.012em}.x-voice-quiet .hero__title{font-size:calc(clamp(2.5rem,1.4rem + 4vw,4.9rem) * var(--scale));line-height:1.1}.x-voice-quiet .section__title{font-size:calc(clamp(1.9rem,1.2rem + 2.2vw,3rem) * var(--scale))}'),
      slanted: option('Italic', '.x-voice-slanted :is(.hero__title,.section__title){font-style:italic}.x-voice-slanted .hl{font-style:normal}'),
      airy: option('Wide spacing', '.x-voice-airy :is(.hero__title,.section__title){letter-spacing:.07em;line-height:1.2;text-transform:uppercase;font-weight:500}.x-voice-airy .hero__title{font-size:calc(clamp(2rem,1rem + 4vw,4.4rem) * var(--scale))}'),
      stamped: option('Underlined', '.x-voice-stamped .section__title{display:inline-block;border-bottom:.14em solid var(--btn-bg);padding-bottom:.12em}'),
    },
  },
  headings: {
    label: 'Section headings',
    options: {
      plain,
      left: option('To the left', '.x-headings-left :is(.section,.site-header)>.wrap:not(.wrap--narrow,.wrap--tiny){max-width:87rem;padding-inline:clamp(1.25rem,4.4vw,3.5rem)}.x-headings-left .section:not(.cta) .section__head{text-align:left;margin-left:0;max-width:46rem}.x-headings-left .section:not(.cta) .section__intro{margin-left:0}'),
      side: option('Title beside introduction', `${wide}{.x-headings-side .section:not(.cta) .section__head:has(.section__intro){display:grid;grid-template-columns:1.1fr 1fr;gap:0 4rem;align-items:end;max-width:none;text-align:left}.x-headings-side .section__head:has(.section__intro) .section__intro{margin:0 0 .4rem}.x-headings-side .section__head:has(.section__intro) .eyebrow{grid-column:1/-1;justify-self:start}}`),
      ruled: option('Under a full rule', '.x-headings-ruled .section:not(.cta) .section__head{max-width:none;text-align:left;border-top:2px solid var(--text);padding-top:1.4rem}.x-headings-ruled .section:not(.cta) .section__intro{margin-left:0}'),
      numbered: option('Numbered', '.x-headings-numbered main{counter-reset:part}.x-headings-numbered .section:not(.cta) .section__head{counter-increment:part;text-align:left;margin-left:0;max-width:46rem}.x-headings-numbered .section:not(.cta) .section__intro{margin-left:0}.x-headings-numbered .section:not(.cta) .section__head::before{content:counter(part,decimal-leading-zero);display:block;font-family:var(--font-heading);font-size:1.05rem;color:var(--accent);border-bottom:1px solid var(--accent);width:3.5rem;padding-bottom:.35rem;margin-bottom:1.1rem}'),
      tab: option('On a colour tab', '.x-headings-tab .section:not(.cta) .section__title{display:inline-block;background:var(--mark);color:var(--mark-text);padding:.12em .45em .18em;border-radius:var(--radius);transform:rotate(-1deg)}.x-headings-tab .section__title .hl{background:none;color:inherit;-webkit-background-clip:border-box;background-clip:border-box;padding:0;margin:0}'),
      flanked: option('Between two lines', '.x-headings-flanked .section:not(.cta):not(.align-left) .section__title{display:flex;align-items:center;justify-content:center;gap:1.25rem}.x-headings-flanked .section:not(.cta):not(.align-left) .section__title::before,.x-headings-flanked .section:not(.cta):not(.align-left) .section__title::after{content:"";height:1px;flex:1 1 1rem;max-width:7rem;background:var(--control)}'),
    },
  },
  header: {
    label: 'Header',
    options: {
      plain,
      airy: option('No dividing line', '.x-header-airy .site-header:not(.site-header--pill){border-bottom:0}.x-header-airy .site-header:not(.site-header--pill) .wrap{min-height:5.75rem}'),
      solid: option('Dark and solid', '.x-header-solid .site-header:not(.site-header--pill){background:var(--text);border-bottom:0}.x-header-solid .site-header:not(.site-header--pill) :is(.brand,.nav a,.backlink,.menu-toggle summary){color:var(--bg)}.x-header-solid .site-header:not(.site-header--pill) .nav a:hover,.x-header-solid .site-header:not(.site-header--pill) .nav a[aria-current]{background:var(--bg);color:var(--text)}.x-header-solid .site-header:not(.site-header--pill) .menu-toggle summary{border-color:var(--bg)}.x-header-solid .site-header:not(.site-header--pill) .menu-toggle nav a{color:var(--text)}.x-header-solid .site-header:not(.site-header--pill) .wrap>.btn{background:var(--bg);border-color:var(--bg);color:var(--text);outline:0;box-shadow:none}.x-header-solid .site-header .brand__logo{background:var(--bg);padding:.25em .45em;border-radius:var(--radius)}.x-header-solid .site-header:not(.site-header--pill) .nav .mega>summary{color:var(--bg)}.x-header-solid .site-header:not(.site-header--pill) .nav .mega>summary:hover,.x-header-solid .site-header:not(.site-header--pill) .nav .mega[open]>summary{background:var(--bg);color:var(--text)}.x-header-solid .site-header:not(.site-header--pill) .menu-toggle .mega>summary{color:var(--text)}'),
      boxed: option('Boxed', '.x-header-boxed .site-header:not(.site-header--pill){border-bottom:0;padding:.75rem .75rem 0}.x-header-boxed .site-header:not(.site-header--pill) .wrap{border:2px solid var(--text);border-radius:var(--radius);min-height:4.2rem}'),
      big: option('Large nameplate', '.x-header-big .site-header .brand{font-size:clamp(1.35rem,1rem + 1.8vw,2.4rem)}.x-header-big .site-header:not(.site-header--pill) .wrap{min-height:6rem;border-bottom:3px double var(--control)}.x-header-big .site-header:not(.site-header--pill){border-bottom:0}'),
      caps: option('Small capitals menu', '.x-header-caps .nav a{text-transform:uppercase;letter-spacing:.16em;font-size:.72em}'),
      tabs: option('Menu as buttons', '.x-header-tabs .nav a{border:1px solid var(--control);margin-left:.15rem}.x-header-tabs .nav a[aria-current]{background:var(--btn-bg);border-color:var(--btn-bg);color:var(--btn-text);text-decoration:none}'),
    },
  },
  frames: {
    label: 'Picture frames',
    options: {
      plain,
      print: option('Printed photograph', '.x-frames-print :is(.hero--split,.split__media) .frame{background:var(--surface);padding:.7rem .7rem 2.4rem;border:1px solid var(--line);border-radius:3px;box-shadow:0 30px 55px -32px rgba(0,0,0,.5);rotate:-1.4deg}.x-frames-print .split--right .split__media .frame{rotate:1.4deg}.x-frames-print :is(.hero--split,.split__media) .frame>:is(img,svg){border-radius:1px}.x-frames-print .frame__deco{display:none!important}.x-frames-print .shot img,.x-frames-print .shot .art{border:.5rem solid var(--surface);outline:1px solid var(--line);border-radius:2px}'),
      block: option('Colour block behind', '.x-frames-block :is(.hero--split,.split__media) .frame{box-shadow:1.1rem 1.1rem 0 var(--btn-bg);margin-bottom:1.1rem}.x-frames-block .split--right .split__media .frame{box-shadow:-1.1rem 1.1rem 0 var(--btn-bg)}.x-frames-block .frame__deco{display:none!important}.x-frames-block :is(.hero--split,.split__media){padding-inline:0 1.1rem}'),
      keyline: option('Offset outline', '.x-frames-keyline :is(.hero--split,.split__media) .frame__deco{display:block!important;inset:1.1rem -1.1rem -1.1rem 1.1rem!important;border:1.5px solid var(--text)!important;background:none!important;border-radius:var(--radius-large)!important;z-index:0}.x-frames-keyline :is(.hero--split,.split__media){padding-inline:0 1.1rem}'),
      arch: option('Arched', '.x-frames-arch :is(.hero--split,.split__media) .frame,.x-frames-arch .shot img{border-radius:999rem 999rem var(--radius) var(--radius)}.x-frames-arch .frame__deco{display:none!important}.x-frames-arch .shot img{aspect-ratio:3/4;object-fit:cover}'),
      circle: option('Circles', '.x-frames-circle .hero--split .frame,.x-frames-circle .split__media .frame{border-radius:50%;aspect-ratio:1}.x-frames-circle .frame__deco{display:none!important}'),
      mat: option('Gallery mat', '.x-frames-mat :is(.hero--split,.split__media,.hero--center,.hero--editorial) .frame{border:1px solid var(--control);padding:clamp(.6rem,1.6vw,1.4rem);border-radius:0;background:var(--surface)}.x-frames-mat .frame__deco{display:none!important}.x-frames-mat .shot img,.x-frames-mat .shot .art,.x-frames-mat .zoom{border-radius:0}'),
      edge: option('Square and flush', '.x-frames-edge .frame,.x-frames-edge .shot img,.x-frames-edge .shot .art,.x-frames-edge .zoom,.x-frames-edge .card__img,.x-frames-edge .product__media{border-radius:0}.x-frames-edge .frame__deco{display:none!important}.x-frames-edge .shots{gap:2px}'),
    },
  },
  cards: {
    label: 'Card layout',
    options: {
      plain,
      stagger: option('Staggered', `${wide}{.x-cards-stagger .section:not(.menu) .grid.cols-3>li:nth-child(3n+2),.x-cards-stagger .grid.cols-2>li:nth-child(even),.x-cards-stagger .grid.cols-4>li:nth-child(even){translate:0 2.75rem}.x-cards-stagger .grid:is(.cols-2,.cols-3,.cols-4){padding-bottom:2.75rem}}`),
      lead: option('First one large', `${wide}{.x-cards-lead .grid.cols-3>li:first-child{grid-column:span 2}.x-cards-lead .grid.cols-3>li:first-child .card{background:var(--text);color:var(--bg);border-color:var(--text)}.x-cards-lead .grid.cols-3>li:first-child .card :is(h2,h3,.card__text,a:not(.btn)){color:var(--bg)}.x-cards-lead .grid.cols-3>li:first-child .card .hl{background:none;color:inherit;-webkit-background-clip:border-box;background-clip:border-box}}`),
      joined: option('Joined grid', '.x-cards-joined .grid:not(.cards--rows){gap:0;border:1px solid var(--control);border-radius:var(--radius-large);overflow:hidden}.x-cards-joined .grid:not(.cards--rows)>li{border-right:1px solid var(--control);border-bottom:1px solid var(--control);margin:0 -1px -1px 0}.x-cards-joined .grid:not(.cards--rows) :is(.card,.product,.quote){border:0;border-radius:0;box-shadow:none;background:transparent;height:100%;padding-inline:clamp(1.25rem,2.4vw,2.25rem)}.x-cards-joined .grid:not(.cards--rows) .card::before{display:none}'),
      list: option('One under another', `.x-cards-list .cards .grid{grid-template-columns:minmax(0,1fr)!important;max-width:52rem;margin-inline:auto;gap:0}.x-cards-list .cards .card{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 1.5rem;align-content:start;background:none;border:0;border-bottom:1px solid var(--control);border-radius:0;box-shadow:none;padding:1.75rem 0}.x-cards-list .cards .card::before{display:none}.x-cards-list .cards .card>*{grid-column:2}.x-cards-list .cards .card>:is(.card__icon,.card__img){grid-column:1;grid-row:1/span 4;margin:0;width:3.25rem;height:3.25rem;object-fit:cover}`),
      tilted: option('Pinned notes', '.x-cards-tilted .grid>li:nth-child(odd)>:is(.card,.quote,.product){rotate:-1.2deg}.x-cards-tilted .grid>li:nth-child(even)>:is(.card,.quote,.product){rotate:1.4deg}.x-cards-tilted .grid :is(.card,.quote){box-shadow:0 18px 30px -22px rgba(0,0,0,.55);border:1px solid var(--line)}'),
      topline: option('Colour top edge', '.x-cards-topline :is(.card,.quote,.plan,.product){border:0;border-top:.35rem solid var(--btn-bg);border-radius:0 0 var(--radius) var(--radius);box-shadow:none}.x-cards-topline .card::before{display:none}'),
    },
  },
  rhythm: {
    label: 'Between sections',
    options: {
      plain,
      hairline: option('Fine lines', '.x-rhythm-hairline main>.section+.section{border-top:1px solid color-mix(in srgb,var(--text) 11%,transparent)}'),
      heavy: option('Heavy rules', '.x-rhythm-heavy main>.section+.section{border-top:.5rem solid var(--text)}'),
      sheets: option('Stacked sheets', '.x-rhythm-sheets main>.section+.section{border-radius:2.5rem 2.5rem 0 0;margin-top:-2.5rem;box-shadow:0 -18px 40px -30px rgba(0,0,0,.45)}.x-rhythm-sheets main>.section:not(:last-child){padding-bottom:calc(var(--pad) + 2.5rem)}'),
      islands: option('Floating islands', '.x-rhythm-islands main>.section:not(.hero):not(.ribbon-section):not(:first-child){margin:.75rem;border-radius:calc(var(--radius-large) * 1.5);overflow:clip}.x-rhythm-islands main>.section.tone-plain:not(.hero):not(:first-child){border:1px solid var(--line)}'),
      stitched: option('Stitched', '.x-rhythm-stitched main>.section+.section{border-top:2px dashed var(--control)}'),
      generous: option('Wide open', '.x-rhythm-generous main>.section:not(.hero){--pad:calc(clamp(5rem,12vw,11rem) * var(--space))}'),
      compact: option('Close together', '.x-rhythm-compact main>.section:not(.hero){--pad:calc(clamp(2.5rem,5vw,4.5rem) * var(--space))}.x-rhythm-compact .section__head{margin-bottom:1.75rem}'),
    },
  },
  buttons: {
    label: 'Button shape',
    options: {
      plain,
      raised: option('Raised', '.x-buttons-raised .btn{border:2px solid var(--text);box-shadow:0 .35rem 0 var(--text)}.x-buttons-raised .btn:active{translate:0 .2rem;box-shadow:0 .15rem 0 var(--text)}'),
      offset: option('Offset shadow', '.x-buttons-offset .btn{border:2px solid var(--text);border-radius:0;box-shadow:.4rem .4rem 0 var(--text)}'),
      capsule: option('Large capsules', '.x-buttons-capsule .btn{border-radius:99px;min-height:3.6rem;padding-inline:2.2rem;font-size:1.02em}'),
      square: option('Square capitals', '.x-buttons-square .btn{border-radius:0;text-transform:uppercase;letter-spacing:.14em;font-size:.78em;font-weight:700}'),
      link: option('Underlined words', '.x-buttons-link .btn--ghost{border-width:0 0 2px;border-style:solid;border-color:var(--text);border-radius:0;padding-inline:.15rem;min-height:2.75rem}'),
      outlined: option('Double outline', '.x-buttons-outlined .btn:not(.btn--ghost){outline:1.5px solid var(--btn-bg);outline-offset:3px}.x-buttons-outlined .btn:focus-visible{outline:3px solid var(--focus);outline-offset:5px}'),
    },
  },
  texture: {
    label: 'Background texture',
    options: {
      plain,
      dots: option('Dots', '.x-texture-dots main>.section:not(.has-bg):not(.tone-brand):nth-of-type(odd){background-image:radial-gradient(var(--glow1) 1.6px,transparent 1.8px);background-size:1.35rem 1.35rem;background-color:var(--bg)}'),
      stripes: option('Fine stripes', '.x-texture-stripes .hero:not(.has-bg),.x-texture-stripes .site-footer{background:repeating-linear-gradient(135deg,var(--bg) 0 14px,var(--glow1) 14px 16px),var(--bg)}'),
      ruled: option('Ruled paper', '.x-texture-ruled main>.section:not(.has-bg):nth-of-type(even){background:repeating-linear-gradient(var(--bg) 0 2.15rem,var(--glow1) 2.15rem calc(2.15rem + 1px)),var(--bg)}'),
      sunrise: option('Rising colour', '.x-texture-sunrise .hero:not(.has-bg){background:linear-gradient(180deg,var(--bg) 20%,var(--glow1) 68%,var(--glow2)),var(--bg)}.x-texture-sunrise .site-footer{background:linear-gradient(180deg,var(--bg),var(--glow1)),var(--bg)}'),
      spotlight: option('Spotlight', '.x-texture-spotlight main>.section:not(.has-bg):nth-of-type(odd){background:radial-gradient(75% 65% at 50% 0,var(--glow1),transparent 75%),var(--bg)}'),
      halves: option('Split colour', `${wide}{.x-texture-halves .hero:not(.has-bg){background:linear-gradient(90deg,var(--bg) 0 58%,var(--glow2) 58%),var(--bg)}}.x-texture-halves main>.split-section:not(.has-bg){background:linear-gradient(180deg,var(--glow1) 0 32%,var(--bg) 32%),var(--bg)}`),
      rings: option('Rings', '.x-texture-rings .hero:not(.has-bg),.x-texture-rings .cta:not(.has-bg){background:repeating-radial-gradient(circle at 88% 12%,var(--bg) 0 3.4rem,var(--glow1) 3.4rem calc(3.4rem + 2px)),var(--bg)}'),
    },
  },
  split: {
    label: 'Picture and text',
    options: {
      plain,
      overlap: option('Words overlap the picture', `${wide}{.x-split-overlap .split:not(.split--solo){grid-template-columns:repeat(12,minmax(0,1fr));gap:0;align-items:center}.x-split-overlap .split:not(.split--solo) .split__media{grid-area:1/1/2/8;max-width:none}.x-split-overlap .split:not(.split--solo) .split__copy{grid-area:1/7/2/13;z-index:2;background:var(--bg);padding:clamp(1.75rem,3vw,3rem);border-radius:var(--radius-large);box-shadow:0 30px 60px -40px rgba(0,0,0,.45)}.x-split-overlap .split--right .split__media{grid-area:1/6/2/13}.x-split-overlap .split--right .split__copy{grid-area:1/1/2/7}}`),
      wide: option('Picture takes two thirds', `${wide}{.x-split-wide .split:not(.split--solo){grid-template-columns:1.7fr 1fr}.x-split-wide .split--right:not(.split--solo){grid-template-columns:1fr 1.7fr}.x-split-wide .split__media{max-width:none}.x-split-wide .split__media .frame{aspect-ratio:5/4}}`),
      stack: option('Wide picture, words beneath', '.x-split-stack .split{grid-template-columns:minmax(0,1fr)!important;justify-items:center;text-align:center;gap:2.5rem}.x-split-stack .split__media{max-width:none;order:-1}.x-split-stack .split__media .frame{aspect-ratio:21/9}.x-split-stack .split__copy{max-width:42rem}.x-split-stack .split__copy .actions{justify-content:center}.x-split-stack .split__copy .section__head{text-align:center;margin-inline:auto}@media (max-width:700px){.x-split-stack .split__media .frame{aspect-ratio:4/3}}'),
      panel: option('In a bordered panel', '.x-split-panel .split{border:1px solid var(--control);border-radius:var(--radius-large);padding:clamp(1.25rem,3.5vw,3.5rem)}'),
      narrow: option('Small picture, big words', `${wide}{.x-split-narrow .split:not(.split--solo){grid-template-columns:.6fr 1.4fr}.x-split-narrow .split--right:not(.split--solo){grid-template-columns:1.4fr .6fr}.x-split-narrow .split__copy{font-size:1.18em}}`),
    },
  },
  gallery: {
    label: 'Photo gallery',
    options: {
      plain,
      snug: option('Close together', '.x-gallery-snug .shots,.x-gallery-snug .shots--masonry{gap:.5rem;column-gap:.5rem}.x-gallery-snug .shots--masonry .shot{margin-bottom:.5rem}.x-gallery-snug .shot img{border-radius:calc(var(--radius) * .7)}@media (max-width:420px){.x-gallery-snug .shots--masonry{columns:2}}'),
      seamless: option('Edge to edge', '.x-gallery-seamless .gallery .wrap--wide{max-width:none;padding-inline:0}.x-gallery-seamless .gallery .section__head{padding-inline:1.25rem}.x-gallery-seamless .shots{gap:0}.x-gallery-seamless .shots--masonry{column-gap:0}.x-gallery-seamless .shots--masonry .shot{margin:0}.x-gallery-seamless .shot img,.x-gallery-seamless .shot .art,.x-gallery-seamless .zoom{border-radius:0}'),
      mosaic: option('One large, others around', `${wide}{.x-gallery-mosaic .shots--grid.cols-3,.x-gallery-mosaic .shots--grid.cols-4{grid-auto-flow:dense}.x-gallery-mosaic .shots--grid:is(.cols-3,.cols-4)>.shot:first-child{grid-column:span 2;grid-row:span 2}.x-gallery-mosaic .shots--grid>.shot:first-child img,.x-gallery-mosaic .shots--grid>.shot:first-child .art{height:100%}}`),
      scattered: option('Scattered prints', '.x-gallery-scattered .shots{gap:1.5rem;padding:.75rem}.x-gallery-scattered .shot:nth-child(3n+1){rotate:-2deg}.x-gallery-scattered .shot:nth-child(3n+2){rotate:1.5deg}.x-gallery-scattered .shot:nth-child(3n){rotate:-.6deg}.x-gallery-scattered .shot img,.x-gallery-scattered .shot .art{box-shadow:0 22px 36px -24px rgba(0,0,0,.55)}'),
      portraits: option('Tall portraits', '.x-gallery-portraits .shots--grid .shot img,.x-gallery-portraits .shots--grid .shot .art,.x-gallery-portraits .shots--strip .shot img{aspect-ratio:3/4}'),
      spaced: option('Lots of space', '.x-gallery-spaced .shots{gap:clamp(1.5rem,4.5vw,4rem)}.x-gallery-spaced .shots--masonry{column-gap:clamp(1.5rem,4.5vw,4rem)}.x-gallery-spaced .shots--masonry .shot{margin-bottom:clamp(1.5rem,4.5vw,4rem)}'),
    },
  },
  quotes: {
    label: 'Quotes',
    options: {
      plain,
      statement: option('One big statement', '.x-quotes-statement .quote.quote.quote{background:none;border:0;box-shadow:none;text-align:center;font-size:1.25em}.x-quotes-statement .quote figcaption{justify-content:center}.x-quotes-statement .quote blockquote p{font-family:var(--font-heading);font-size:1.2em;line-height:1.35}'),
      verse: option('A quiet verse or motto', '.x-quotes-verse .quote.quote.quote{background:none;border:0;box-shadow:none;text-align:center;padding:0}.x-quotes-verse .quotes .grid{display:block;max-width:46rem;margin-inline:auto}.x-quotes-verse .quote figure::before{display:none}.x-quotes-verse .quote blockquote,.x-quotes-verse .quote blockquote p{font-family:var(--font-heading);font-style:italic;font-weight:400;font-size:1.42rem;line-height:1.75;color:var(--muted)}.x-quotes-verse .quote figcaption{justify-content:center;text-transform:uppercase;letter-spacing:.18em;font-size:.72rem;color:var(--muted)}.x-quotes-verse .quote figcaption strong{font-weight:600}'),
      bubble: option('Speech bubbles', '.x-quotes-bubble .quote.quote.quote{background:var(--surface);border:2px solid var(--control);border-radius:2rem 2rem 2rem .35rem}'),
      marked: option('Marked down the side', '.x-quotes-marked .quote{background:none;box-shadow:none;border:0;border-left:.5rem solid var(--btn-bg);border-radius:0}'),
    },
  },
  footer: {
    label: 'Footer',
    options: {
      plain,
      aligned: option('Aligned left', '.x-footer-aligned .site-footer{text-align:left}.x-footer-aligned .site-footer :is(.footer-nav ul,.footer-more ul,.social){justify-content:flex-start}'),
      quiet: option('Small and quiet', '.x-footer-quiet .site-footer{padding-top:2.5rem}.x-footer-quiet .site-footer .wordmark{display:none}.x-footer-quiet .footer-nav a{font-size:1em;font-family:var(--font-body)}'),
      blend: option('Same colour as the page', '.x-footer-blend .site-footer{border-top:1px solid var(--line);padding-top:2.5rem}.x-footer-blend .site-footer .wordmark{display:none}'),
      line: option('One quiet line', '.x-footer-line .site-footer{border-top:1px solid var(--line);padding-block:1.1rem}.x-footer-line .site-footer .wrap{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.4rem 1.5rem;font-size:.82rem}.x-footer-line .site-footer .wordmark{display:none}.x-footer-line .site-footer .wrap>*,.x-footer-line .site-footer .wrap nav.footer-more,.x-footer-line .site-footer .wrap nav.footer-more ul{margin:0;border:0;padding:0}.x-footer-line .site-footer .footer-line{order:-1}.x-footer-line .site-footer .social a{width:2.75rem;height:2.75rem;border:0}'),
      capped: option('Under a thick bar', '.x-footer-capped .site-footer{border-top:1rem solid var(--btn-bg)}'),
      panel: option('A rounded panel', '.x-footer-panel .site-footer{margin:.75rem;border-radius:calc(var(--radius-large) * 1.5)}'),
      columns: option('Menu in a column', `${wide}{.x-footer-columns .site-footer{text-align:left}.x-footer-columns .footer-nav ul{flex-direction:column;justify-content:flex-start;gap:0}.x-footer-columns .footer-nav{float:right;min-width:14rem;margin-left:3rem}.x-footer-columns .site-footer .social{justify-content:flex-start}.x-footer-columns .site-footer .wordmark{clear:both}}`),
    },
  },
};

/** Keep only choices that exist. */
export function cleanLayout(raw) {
  const out = {};
  for (const [axis, { options }] of Object.entries(LAYOUTS)) {
    const value = raw && typeof raw === 'object' && Object.hasOwn(raw, axis) ? raw[axis] : '';
    if (typeof value === 'string' && Object.hasOwn(options, value)) out[axis] = value;
  }
  return out;
}

const chosen = (layout) => Object.entries(cleanLayout(layout)).filter(([, value]) => value !== 'plain');

export const layoutClasses = (layout) => chosen(layout).map(([axis, value]) => `x-${axis}-${value}`);

// Circles, tilts and offset blocks suit a picture beside the words. Across the
// whole width they turn into huge ovals and crooked banners, so wide openings
// keep a plain, level picture.
const WIDE = ['banner', 'billboard', 'poster', 'stacked'];
const ODD = ['circle', 'print', 'block', 'arch'];

const level = (layout) => {
  const { opening, frames } = cleanLayout(layout);
  if (!WIDE.includes(opening) || !ODD.includes(frames)) return '';
  const hero = `.x-opening-${opening}.x-frames-${frames} .hero--split .frame`;
  return `${hero}{border-radius:var(--radius-large);rotate:0deg;box-shadow:none;padding:0;border:0;margin-bottom:0;aspect-ratio:16/9;background:none}@media (max-width:700px){${hero}{aspect-ratio:4/5}}.x-opening-${opening}.x-frames-${frames} .hero--split .hero__media{padding-inline:0}`;
};

export const layoutCss = (layout) => [...chosen(layout).map(([axis, value]) => LAYOUTS[axis].options[value].css), level(layout)].filter(Boolean).join('\n');
