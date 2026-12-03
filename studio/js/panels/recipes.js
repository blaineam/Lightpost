// The recipe form's extra: paste a recipe as plain text and have it read into the fields, and
// see how each ingredient line was understood (its amount, its unit and its words), so a
// mistake shows before a visitor scales the recipe.

import { parseIngredients, parseRecipeText } from '../../../engine/recipe.js';
import { button, field, h, textarea } from '../dom.js';

/** What was recognised on each ingredient line, as short readable rows. */
export function readIngredients(text) {
  return parseIngredients(text).flatMap((group) => [
    group.title ? { group: group.title } : null,
    ...group.items.map((i) => ({ line: i.text, amount: i.qty ? `${i.lead}` : '', name: i.rest })),
  ]).filter(Boolean);
}

/**
 * @param {object} app the editor
 * @param {object} section the recipe
 * @param {(values: object) => void} patch set several fields at once (one step to undo)
 */
export function recipeTools(app, section, patch) {
  let pasted = '';
  const fill = () => {
    const found = parseRecipeText(pasted);
    if (!found.ingredients && !found.steps.length) return app.toast('Nothing in that text looked like a recipe.', { tone: 'bad' });
    patch(Object.fromEntries(Object.entries(found).filter(([, value]) => (Array.isArray(value) ? value.length : value))));
    pasted = '';
    return app.toast('Your text is now in the fields below. Check it over.', { action: 'Undo', onAction: () => app.undo() });
  };
  const rows = readIngredients(section.ingredients);
  return h(
    'div',
    { class: 'recipe-tools' },
    h('p', { class: 'help' }, 'Have the recipe as plain text, or as the source of a web page you have the right to use? Paste all of it here. Lightpost reads what it can into the fields below (the page’s recipe data when it has some), and you fix the rest. Pictures are never copied.'),
    field('Paste a recipe', textarea('', (v) => { pasted = v; }, { rows: 8, placeholder: 'Tomato soup\nServes 4\n\nIngredients\n2 tbsp olive oil\n1 onion\n\nMethod\n1. Soften the onion.\n2. Add the tomatoes.' })),
    h('div', { class: 'row' }, button('Fill in the fields', fill)),
    rows.length
      ? h(
        'details',
        { class: 'box' },
        h('summary', {}, 'How your ingredients are read'),
        h('p', { class: 'help' }, 'The amount is what the servings box and the US and metric buttons change. A line with no amount stays as written.'),
        h('ul', { class: 'recipe-tools__read' }, rows.map((r) => (r.group
          ? h('li', {}, h('strong', {}, r.group))
          : h('li', {}, r.amount ? h('strong', {}, r.amount) : null, r.amount ? ' ' : '', r.name)))),
      )
      : null,
  );
}
