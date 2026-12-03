// Styles for recipes, the recipe index and the shopping list. Only the colour tokens are used, so
// contrast follows the site's design. Nothing here depends on colour alone (done things are struck
// through, the chosen unit is bold and underlined, filled stars are filled shapes), nothing moves,
// and the print rules leave one clean recipe card with no menus.

export const RECIPE_CSS = `
.recipe{display:grid;gap:1.25rem}
.recipe__head{display:grid;gap:.6rem}
.recipe__title{margin:0}
.recipe__by,.recipe__desc{margin:0}
.recipe__by{color:var(--muted)}
.recipe__facts{list-style:none;margin:.4rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:.5rem 1.5rem}
.recipe__facts li{display:grid;gap:.1rem}
.recipe__label{font-size:.8em;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.recipe__value{font-weight:700}
.recipe__tags{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.4rem}
.recipe__tags li{border:1px solid var(--control);border-radius:99px;padding:.15rem .75rem;font-size:.9em}
.recipe__jump{margin:.4rem 0 0}
.recipe__photo{width:100%;height:auto;max-height:34rem;object-fit:cover;border-radius:var(--radius)}
.recipe__story{max-width:65ch}
.recipe__tools{display:grid;gap:.75rem;padding:1rem;border:1px solid var(--control);border-radius:var(--radius);background:var(--surface)}
.recipe__tools[hidden]{display:none}
.recipe__scale,.recipe__units,.recipe__buttons{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
.recipe__people{width:5rem;min-height:2.75rem;text-align:center;font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius)}
.recipe__step,.recipe__unit,.recipe__tools .btn{min-height:2.75rem;min-width:2.75rem}
.recipe__step{font:inherit;font-size:1.3em;font-weight:700;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius);cursor:pointer}
.recipe__unit{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius);padding:.3rem .9rem;cursor:pointer}
.recipe__unit[aria-pressed="true"]{font-weight:700;text-decoration:underline;text-underline-offset:.25em;border-color:var(--text);box-shadow:inset 0 0 0 1px var(--text)}
.recipe__tools button[aria-pressed="true"].btn{font-weight:700;box-shadow:inset 0 0 0 2px var(--text)}
.recipe__tools :focus-visible,.recipe__feedback :focus-visible,.recipe-filter :focus-visible,.shoplist :focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.recipe__live{margin:0;min-height:1.4em;color:var(--muted);font-size:.9em}
.recipe__nojs{margin:0;color:var(--muted)}
.recipe__card{display:grid;gap:1.5rem;padding:1.25rem;border:1px solid var(--control);border-radius:var(--radius)}
.recipe__card:focus{outline:3px solid var(--focus)}
.recipe__cols{display:grid;gap:2rem;grid-template-columns:minmax(0,1fr)}
@media (min-width:760px){.recipe__cols{grid-template-columns:minmax(0,1fr) minmax(0,1.5fr)}}
.recipe__card :is(h2,h3){margin:0 0 .6rem;font-size:calc(clamp(1.3rem,1.12rem + .65vw,1.7rem) * var(--scale));letter-spacing:calc(var(--tracking) * .55);line-height:1.18}
.recipe__shopping :is(h2,h3){font-size:calc(clamp(1.3rem,1.12rem + .65vw,1.7rem) * var(--scale));line-height:1.18}
.recipe__group{margin:1rem 0 .4rem;font-size:1em}
.recipe__ingredients,.recipe__steps{margin:0;padding:0 0 0 1.3rem;display:grid;gap:.55rem}
.recipe__ingredients{list-style:none;padding:0}
.recipe__steps{gap:1rem}
.recipe__stepphoto{display:block;margin-top:.6rem;max-width:100%;height:auto;border-radius:var(--radius)}
.recipe__text p{margin:0}
.recipe__tick{display:none}
.recipe__notes,.recipe__nutrition{border-top:1px solid var(--control);padding-top:1rem}
.recipe__nutrition dl{margin:0;display:flex;flex-wrap:wrap;gap:.5rem 1.5rem}
.recipe__nutrition dt{font-size:.85em;color:var(--muted)}
.recipe__nutrition dd{margin:0;font-weight:700}
.recipe__feedback{display:grid;gap:.5rem;max-width:36rem}
.recipe__rate{border:0;margin:0;padding:0}
.recipe__rate legend{font-weight:700;padding:0;margin-bottom:.3rem}
.recipe__stars{display:inline-flex;flex-direction:row-reverse;gap:.15rem}
.recipe__stars input{position:absolute;opacity:0;width:1px;height:1px}
.recipe__stars label{cursor:pointer;font-size:2rem;line-height:1;padding:.1rem .2rem}
.recipe__stars label::before{content:"☆"}
.recipe__stars input:checked~label::before,.recipe__stars label:hover::before,.recipe__stars label:hover~label::before{content:"★"}
.recipe__stars input:focus-visible+label{outline:3px solid var(--focus);outline-offset:2px}
li.is-done{text-decoration:line-through;opacity:.65}
.is-cooking .recipe__tick{display:inline-block;width:1.6rem;height:1.6rem;margin:0 .6rem 0 0;vertical-align:middle;accent-color:var(--accent)}
.is-cooking li{cursor:pointer}
.recipe.is-cooking{font-size:1.3rem;line-height:1.6}
.recipe.is-cooking .recipe__photo,.recipe.is-cooking .recipe__story,.recipe.is-cooking .recipe__desc,.recipe.is-cooking .recipe__tags,.recipe.is-cooking .recipe__jump,.recipe.is-cooking .recipe__feedback,.recipe.is-cooking .recipe__shopping,.recipe.is-cooking .recipe__nutrition,.recipe.is-cooking .recipe__by{display:none}
.recipe.is-cooking .recipe__cols{grid-template-columns:minmax(0,1fr)}
.lp-cooking .site-header,.lp-cooking .site-footer,.lp-cooking .banner,.lp-cooking .actionbar,.lp-cooking main>.section:not(.recipe-section){display:none!important}
.recipe__shopping[hidden]{display:none}
.shoplist{display:grid;gap:1rem}
.shoplist__group h3{margin:.8rem 0 .3rem;font-size:1em}
.shoplist__items{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
.shoplist__items li{display:flex;gap:.6rem;align-items:center;min-height:2.5rem}
.shoplist__items input{width:1.4rem;height:1.4rem;flex:none;accent-color:var(--accent)}
.shoplist__from{margin:0;padding:0;list-style:none;display:grid;gap:.3rem}
.shoplist__from li{display:flex;gap:.6rem;align-items:center;justify-content:space-between}
.shoplist__tools{display:flex;flex-wrap:wrap;gap:.5rem;margin:.6rem 0}
.shoplist__tools[hidden]{display:none}
.shoplist__plan[hidden]{display:none}
.shoplist__day{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:.5rem;align-items:center;margin:0 0 .4rem}
.shoplist__day label{font-weight:700}
.shoplist__day select{font:inherit;min-height:2.75rem;max-width:100%;padding:.4rem .6rem;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius)}
@media (max-width:480px){.shoplist__day{grid-template-columns:minmax(0,1fr)}}
.recipe-filter{display:flex;flex-wrap:wrap;gap:.75rem 1rem;align-items:end;margin:0 0 1.5rem}
.recipe-filter[hidden],.recipe-filter__none[hidden]{display:none}
.recipe-filter__field{display:grid;gap:.25rem;font-weight:700}
.recipe-filter__field input,.recipe-filter__field select{font:inherit;min-height:2.75rem;padding:.4rem .8rem;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius);font-weight:400}
.recipe-filter__search{flex:1 1 14rem}
.recipe-filter__check{display:flex;gap:.5rem;align-items:center;min-height:2.75rem}
.recipe-filter__check input{width:1.3rem;height:1.3rem;accent-color:var(--accent)}
.recipe-filter__count{margin:0;flex-basis:100%;color:var(--muted)}
.recipe-grid{list-style:none;margin:0;padding:0}
.recipe-group{margin:2rem 0 .8rem}
.recipe-card{display:grid;gap:.4rem;align-content:start;position:relative}
.recipe-card[hidden]{display:none}
.recipe-card__link{display:grid;gap:.5rem;color:inherit;text-decoration:none}
.recipe-card__pic{display:block;aspect-ratio:4/3;overflow:hidden;border-radius:var(--radius);background:var(--surface)}
.recipe-card__img{width:100%;height:100%;object-fit:cover}
.recipe-card__name{font-weight:700;font-size:1.15em;text-decoration:underline;text-underline-offset:.2em}
.recipe-card__text,.recipe-card__meta{margin:0}
.recipe-card__meta{color:var(--muted);font-size:.9em}
.recipe-card__fav{justify-self:start;min-height:2.5rem;font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius);padding:.2rem .8rem;cursor:pointer}
.recipe-card__fav[aria-pressed="true"]{font-weight:700;box-shadow:inset 0 0 0 1px var(--text)}
@media print{
body:has(.recipe) main>.section:not(.recipe-section){display:none!important}
body:has(.shoplist[data-standalone]) main>.section:not(.recipe-list-section){display:none!important}
.recipe__tools,.recipe__jump,.recipe__story,.recipe__feedback,.recipe__shopping,.recipe__nojs,.recipe__live,.recipe__stepphoto,.recipe__tick,.shoplist__tools,.shoplist__from,.shoplist__fromhead,.recipe-filter,.recipe-card__fav{display:none!important}
.recipe{gap:8pt;font-size:10pt;line-height:1.35}
.recipe__title{font-size:20pt}
.recipe__photo{max-height:120pt;width:auto;max-width:40%;float:right;margin:0 0 6pt 10pt}
.recipe__card{border:0;padding:0;gap:8pt}
.recipe__cols{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:14pt}
.recipe__ingredients,.recipe__steps{gap:3pt}
.recipe__steps{gap:5pt}
.recipe__ing,.recipe__how li,.recipe__notes,.recipe__nutrition{break-inside:avoid}
.recipe__nutrition,.recipe__notes{padding-top:6pt}
li.is-done{text-decoration:none;opacity:1}
.shoplist__day select{appearance:none;border:0;padding:0}
}
`;
