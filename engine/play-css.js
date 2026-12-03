// Looks for polls, quizzes, surveys, calculators, checklists, flashcards and the games. Only the
// colour tokens are used, so contrast follows the site's design. Right and wrong are shown by
// shape and words as well as by colour. Motion is off for visitors who prefer less.

export const PLAY_CSS = `
.play [hidden]{display:none!important}
.play__app{display:grid;gap:1.25rem;text-align:left}
.play__nojs{display:block}
.play__app.is-live .play__nojs,.play__app.is-live .play__pairlist{display:none}
.play__list{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem}
.play fieldset{border:0;margin:0;padding:0;min-width:0}
.play legend{font-weight:700;font-size:1.1em;padding:0;margin-bottom:.6rem;max-width:100%}
.play__choice{display:flex;gap:.75rem;align-items:flex-start;padding:.75rem 1rem;margin:.4rem 0;border:1px solid var(--control);border-radius:var(--radius);background:var(--bg);cursor:pointer;font-weight:400;min-height:3rem}
.play__choice:hover{background:var(--surface)}
.play__choice:has(input:checked){border-color:var(--text);box-shadow:inset 0 0 0 1px var(--text)}
.play__choice:has(input:focus-visible){outline:3px solid var(--focus);outline-offset:2px}
.play__choice input{margin-top:.3rem;flex:none;width:1.15rem;height:1.15rem;accent-color:var(--accent)}
.play__input,.play select,.play__number input,.play__field select{font:inherit;width:100%;min-height:3rem;padding:.7rem 1rem;color:var(--text);background:var(--bg);border:1px solid var(--control);border-radius:var(--radius)}
.play__req{color:var(--muted)}
.play__scale{display:flex;flex-wrap:wrap;gap:.4rem}
.play__dot{display:block;cursor:pointer}
.play__dot input{position:absolute;opacity:0;width:1px;height:1px}
.play__dot span{display:grid;place-items:center;min-width:3rem;min-height:3rem;border:1px solid var(--control);border-radius:var(--radius);font-weight:700;background:var(--bg)}
.play__dot input:checked+span{background:var(--text);color:var(--bg);border-color:var(--text)}
.play__dot input:focus-visible+span{outline:3px solid var(--focus);outline-offset:2px}
.play__ends{display:flex;justify-content:space-between;margin:.4rem 0 0}
.play__nav,.play__actions{display:flex;gap:.75rem;flex-wrap:wrap;align-items:center}
.play__timer{display:grid;gap:.5rem;margin-bottom:1rem}.play__clock{margin:0;font-weight:700;font-variant-numeric:tabular-nums}.play__name{margin:0 0 1rem}.play__name label{display:grid;gap:.4rem;font-weight:600}.play__reward{padding:1rem;border:2px dashed var(--text);border-radius:var(--radius)}.play__reward p{margin:0}.play__board ol{margin:.5rem 0 0;padding-left:1.5rem}.play__board li{padding:.15rem 0}
.play__progress{margin:0;color:var(--muted);font-size:.9em}
.play__problem,.play__why{margin:.6rem 0 0;padding:.5rem .8rem;border-left:4px solid var(--text);background:var(--surface)}
.play__why::before{content:"✗ ";font-weight:700}
.play__why.is-right::before{content:"✓ "}
.play__why:not(.is-right){border-left-style:dashed}
.play__result{padding:1.5rem;border:2px solid var(--text);border-radius:var(--radius);background:var(--surface);display:grid;gap:1rem}
.play__result:focus{outline:3px solid var(--focus)}
.play__score{margin:0;font-size:1.4em;font-weight:700}
.play__tier h3{margin:0 0 .4rem}
.play__pic{border-radius:var(--radius);max-height:20rem;width:auto;margin-bottom:1rem}
.play__review{margin:0;padding-left:1.4rem;display:grid;gap:.4rem}
.play__review .is-right::marker{content:"✓ "}
.play__review .is-wrong::marker{content:"✗ "}
.play__bars{list-style:none;margin:0;padding:0;display:grid;gap:.8rem}
.play__bar{display:grid;gap:.25rem}
.play__label{font-weight:700}
.play__track{display:block;height:.9rem;border:1px solid var(--text);border-radius:99px;overflow:hidden;background:var(--bg)}
.play__fill{display:block;height:100%;width:var(--w,0%);background:var(--text);transition:width .5s}
.play__num{font-size:.9em;color:var(--muted)}
.play__field{display:grid;gap:.3rem;margin-bottom:.9rem}
.play__field label{font-weight:700}
.play__number{display:flex;gap:.6rem;align-items:center}
.play__unit{color:var(--muted)}
.play__answers{display:grid;gap:.6rem;margin:1rem 0 0;padding:1.2rem;border:2px solid var(--text);border-radius:var(--radius);background:var(--surface)}
.play__answer{display:flex;justify-content:space-between;gap:1rem;align-items:baseline;flex-wrap:wrap}
.play__answer dt{font-weight:700}.play__answer dd{margin:0;font-size:1.5em;font-weight:700}
.play__group h3{margin:1rem 0 .4rem}
.play__checks{list-style:none;margin:0;padding:0}
.play__meter{width:100%;height:.9rem;accent-color:var(--accent)}
.play__cardlist{list-style:none;margin:0;padding:0;display:grid;gap:.6rem}
.play__app.is-live .play__cardlist{display:none}
.play__fc{display:grid;gap:.2rem;padding:.8rem 1rem;border:1px solid var(--control);border-radius:var(--radius)}
.play__card{display:grid;place-items:center;width:100%;min-height:14rem;padding:2rem;font:inherit;font-size:1.5em;font-weight:700;text-align:center;color:var(--text);background:var(--surface);border:2px solid var(--text);border-radius:var(--radius-large,var(--radius));cursor:pointer}
.play__card.is-back{background:var(--text);color:var(--bg)}
.play__card:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
.play__grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--cols,4),minmax(0,1fr));gap:.6rem}
.play__tile{width:100%;aspect-ratio:1;display:grid;place-items:center;padding:.4rem;font:inherit;font-weight:700;color:var(--text);background:var(--surface);border:2px solid var(--text);border-radius:var(--radius);cursor:pointer;overflow-wrap:anywhere}
.play__tile[data-state=down]{background:var(--text)}
.play__tile[data-state=up]{background:var(--bg)}
.play__tile[data-state=matched]{background:var(--surface);border-style:dashed}
.play__tile:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
.play__rows{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
.play__row{display:flex;gap:.4rem}
.play__letter{display:grid;place-items:center;width:3rem;height:3rem;font-weight:700;text-transform:uppercase;border:2px solid var(--text);border-radius:var(--radius)}
.play__letter[data-state=hit]{background:var(--text);color:var(--bg)}
.play__letter[data-state=near]{border-style:dashed;border-width:4px}
.play__letter[data-state=miss]{color:var(--muted);border-color:var(--control)}
@media (prefers-reduced-motion:reduce){.play__fill{transition:none}}
@media print{
.play__nav,.play__actions,.play__meter,[data-share],[data-again],.play__nojs,.play__live,.play form .btn{display:none!important}
.play .play__q[hidden]{display:block!important}
.play__app.is-live .play__pairlist{display:block}
.play__app.is-live .play__cardlist{display:grid}
.play__card,.play__grid{display:none}
.play__result{border:1pt solid #111}
.play__choice{border:0;padding:.1rem 0;min-height:0}
.play__choice input{width:.9rem;height:.9rem}
.play__problem{display:none!important}
}
`;
