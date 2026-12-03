// Recipes: what the owner's plain lines mean (amounts, units, groups, times, pasted text), the
// page markup, the schema.org Recipe data for search engines, and the cards for the index. The
// behaviour in the visitor's browser (scaling, units, cook mode, the shopping list, favourites)
// is engine/recipe-client.js. Every recipe renders as real, readable HTML first, and prints that
// way; the script only adds to it.

import { inline } from './markdown.js';
import { RECIPE_TYPES } from './recipe-schema.js';
import { plainMarkdown } from './seo.js';
import { esc, plainText } from './safe.js';

export { RECIPE_TYPES };

/** Wording the page and the script need. Each is translated with the site's other wording. */
export const RECIPE_SITE_STRINGS = [
  'Jump to recipe', 'Prep', 'Cook', 'Total', 'Servings', '{0} min', '{0} hr', '{0} hr {1} min', 'Ingredients', 'Steps', 'Notes and tips', 'Nutrition (per serving)', 'Photo for step {0}',
  'This recipe needs JavaScript for the servings box, cook mode and shopping list. You can still read all of it.',
  'Fewer servings', 'More servings', 'Amounts', 'As written', 'US', 'Metric', 'Amounts changed for {0} servings.', 'Cook mode', 'Leave cook mode',
  'The screen will stay on while you cook.', 'Your browser cannot keep the screen on, so it may dim.', 'Done: {0}', 'Add to shopping list', 'Added to your shopping list.', 'View shopping list',
  'Save as a favourite', 'Saved as a favourite', 'Print recipe', 'Rate this recipe', '{0} star', '{0} stars', 'Your comment', 'Send feedback', 'Thank you for your feedback.',
  'Search recipes', 'Course', 'Cuisine', 'Diet', 'Any', 'Only my favourites', 'Clear filters', '1 recipe shown', '{0} recipes shown', 'No recipes match. Try fewer filters.', 'No recipes yet.',
  'Shopping list', 'Your shopping list is kept on this device only.', 'Nothing here yet. Open a recipe and choose “Add to shopping list”.', 'Copy list', 'Print list', 'Clear list', 'Copied to your clipboard.',
  'Your list was cleared.', 'Remove {0}', 'From these recipes', 'This list needs JavaScript. Open each recipe to read its ingredients.', 'Recipe photo', 'Tags', 'Plan the week', 'Nothing planned',
];

// ---- numbers, units and times --------------------------------------------------------------

const GLYPHS = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6 };
const GLYPH = '[¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]';
const NUMBER = new RegExp(`^(?:(\\d+)\\s+(\\d+)/(\\d+)|(\\d+)/(\\d+)|(\\d+(?:[.,]\\d+)?)\\s*(${GLYPH})?|(${GLYPH}))`);

/** The amount at the start of `text`: "1 1/2", "½", "2.5", "1/3". */
export function takeNumber(text) {
  const m = NUMBER.exec(text);
  if (!m) return null;
  let value;
  if (m[1]) value = Number(m[1]) + Number(m[2]) / Number(m[3]);
  else if (m[4]) value = Number(m[4]) / Number(m[5]);
  else if (m[6]) value = Number(m[6].replace(',', '.')) + (m[7] ? GLYPHS[m[7]] : 0);
  else value = GLYPHS[m[8]];
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, rest: text.slice(m[0].length) };
}

// Each family: the unit it means, then the words people write (singular, plural).
const UNIT_FAMILIES = [
  ['tsp', ['teaspoon', 'teaspoons'], ['tsp', 'tsp'], ['tsp.', 'tsp.'], ['t', 't']],
  ['tbsp', ['tablespoon', 'tablespoons'], ['tbsp', 'tbsp'], ['tbsp.', 'tbsp.'], ['tbs', 'tbs'], ['T', 'T']],
  ['cup', ['cup', 'cups'], ['c', 'c']],
  ['pint', ['pint', 'pints'], ['pt', 'pt']],
  ['quart', ['quart', 'quarts'], ['qt', 'qt']],
  ['gallon', ['gallon', 'gallons'], ['gal', 'gal']],
  ['oz', ['ounce', 'ounces'], ['oz', 'oz'], ['oz.', 'oz.']],
  ['lb', ['pound', 'pounds'], ['lb', 'lb'], ['lbs', 'lbs'], ['lb.', 'lb.']],
  ['g', ['gram', 'grams'], ['g', 'g'], ['gr', 'gr']],
  ['kg', ['kilogram', 'kilograms'], ['kg', 'kg'], ['kilo', 'kilos']],
  ['ml', ['millilitre', 'millilitres'], ['milliliter', 'milliliters'], ['ml', 'ml']],
  ['l', ['litre', 'litres'], ['liter', 'liters'], ['l', 'l']],
];
// Counted things: scaled, never converted.
const COUNT_UNITS = ['clove', 'can', 'slice', 'stick', 'pinch', 'dash', 'bunch', 'head', 'sprig', 'piece', 'package', 'jar', 'handful', 'stalk', 'bottle', 'bag', 'box', 'sheet', 'fillet', 'knob'];

const UNIT_WORDS = new Map();
for (const [unit, ...forms] of UNIT_FAMILIES) for (const form of forms) for (const word of form) UNIT_WORDS.set(word, { unit, one: form[0], many: form[1] });
for (const word of COUNT_UNITS) {
  const many = word.endsWith('ch') ? `${word}es` : `${word}s`;
  UNIT_WORDS.set(word, { unit: word, one: word, many });
  UNIT_WORDS.set(many, { unit: word, one: word, many });
}

/** The two shapes of a plain English word: "egg" and "eggs". */
export function wordForms(word, many) {
  const bare = word.toLowerCase();
  if (many) {
    if (/(ies)$/.test(bare)) return { one: `${word.slice(0, -3)}y`, many: word };
    if (/(ch|sh|x|ss|o)es$/.test(bare)) return { one: word.slice(0, -2), many: word };
    if (/(us|ss)$/.test(bare) || !bare.endsWith('s')) return { one: word, many: word };
    return { one: word.slice(0, -1), many: word };
  }
  if (/[^aeiou]y$/.test(bare)) return { one: word, many: `${word.slice(0, -1)}ies` };
  if (/(ch|sh|x|s|z)$/.test(bare)) return { one: word, many: `${word}es` };
  return { one: word, many: `${word}s` };
}

const FL_OZ = ['fl', 'oz'].join(' ');

/** "1 1/2 cups flour" → what the amount, the unit and the rest are. Lines without an amount keep their words. */
export function parseIngredient(line) {
  const text = String(line ?? '').trim();
  const first = takeNumber(text);
  const plain = { text, lead: '', qty: 0, qmax: 0, unit: '', one: '', many: '', rest: text, word: null };
  if (!first) return plain;
  let qty = first.value;
  let qmax = 0;
  let rest = first.rest;
  const range = /^\s*(?:-|–|—|to)\s*/.exec(rest);
  const second = range ? takeNumber(rest.slice(range[0].length)) : null;
  if (second && second.value > qty) {
    qmax = second.value;
    rest = second.rest;
  }
  rest = rest.replace(/^\s+/, '');
  const made = (unit, one, many, tail) => ({ ...plain, lead: text.slice(0, text.length - tail.length).trim(), qty, qmax, unit, one, many, rest: tail });
  const spaced = /^(?:fl\.? ?oz\.?|fluid ounces?)(?=[\s,]|$)\s*/i.exec(rest);
  if (spaced) return made('floz', FL_OZ, FL_OZ, rest.slice(spaced[0].length).replace(/^of\s+/i, ''));
  const found = /^([A-Za-z.]+)(?=[\s,;:)]|$)/.exec(rest);
  const unit = found && (UNIT_WORDS.get(found[1]) ?? UNIT_WORDS.get(found[1].replace(/\.$/, '')) ?? UNIT_WORDS.get(found[1].toLowerCase()));
  if (unit) return made(unit.unit, unit.one, unit.many, rest.slice(found[1].length).replace(/^[\s.]+/, '').replace(/^of\s+/i, ''));
  // No unit: the last word of the name's first phrase counts (2 large onions, 1 egg yolk), so it can follow the amount.
  const phrase = /^([^,(;]*?)([A-Za-z]+)(\s*(?:[,(;].*)?)$/s.exec(rest);
  const forms = phrase && wordForms(phrase[2], qty > 1 || qmax > 0);
  return { ...made('', '', '', rest), word: forms && { ...forms, head: phrase[1], tail: phrase[3] } };
}

/** The ingredient box as groups of parsed lines. A line starting with # (or ending with a colon) starts a group. */
export function parseIngredients(text) {
  const groups = [];
  for (const raw of String(text ?? '').split('\n').slice(0, 400)) {
    const line = raw.trim().replace(/^[-*•▢☐□]\s*/, '');
    if (!line) continue;
    const named = /^#+\s*(.*)$/.exec(line) ?? (/^[^\d½¼¾⅓⅔]{2,40}:$/.test(line) ? [line, line.slice(0, -1)] : null);
    if (named) {
      groups.push({ title: named[1].trim(), items: [] });
      continue;
    }
    if (!groups.length) groups.push({ title: '', items: [] });
    groups.at(-1).items.push(parseIngredient(line));
  }
  return groups.filter((g) => g.items.length);
}

/** Minutes from what people write: "45", "1 hr 10 min", "1h30", "90 minutes". */
export function parseMinutes(value) {
  const words = String(value ?? '').toLowerCase();
  const compact = /(\d+)\s*h(?:ours?|rs?)?\s*(\d+)\s*$/.exec(words);
  if (compact) return Number(compact[1]) * 60 + Number(compact[2]);
  const plain = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(words);
  if (plain) return Math.round(Number(plain[1]));
  let total = 0;
  for (const m of words.matchAll(/(\d+(?:\.\d+)?)\s*(d(?:ays?)?|h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?)\b/g)) {
    const n = Number(m[1]);
    total += m[2].startsWith('d') ? n * 1440 : m[2].startsWith('h') ? n * 60 : n;
  }
  return Math.round(total);
}

/** The preparation, cooking and total minutes. The total is the other two added up when it was left empty. */
export function recipeTimes(s) {
  const prep = parseMinutes(s.prepTime);
  const cook = parseMinutes(s.cookTime);
  return { prep, cook, total: parseMinutes(s.totalTime) || prep + cook };
}

/** "PT1H10M" for search engines. */
export const isoDuration = (minutes) => (minutes > 0 ? `PT${minutes >= 60 ? `${Math.floor(minutes / 60)}H` : ''}${minutes % 60 ? `${minutes % 60}M` : ''}` : '');

const humanTime = (t, minutes) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return t('{0} min', rest);
  return rest ? t('{0} hr {1} min', hours, rest) : t('{0} hr', hours);
};

/** Comma-separated words, trimmed, without repeats. */
export const listOf = (value) => [...new Set(String(value ?? '').split(',').map((x) => x.trim()).filter(Boolean))];

/** The servings as a number, or 0 when the owner wrote none. */
export function servingsOf(s) {
  const found = takeNumber(String(s.servings ?? '').trim());
  return found ? Math.max(1, Math.round(found.value)) : 0;
}

/** Lines of the nutrition box as [name, amount] pairs. */
export function parseNutrition(text) {
  const out = [];
  for (const raw of String(text ?? '').split('\n').slice(0, 30)) {
    const line = raw.trim();
    const split = /^([^:|]+?)\s*[:|]\s*(.+)$/.exec(line) ?? /^([A-Za-z][A-Za-z ]*?)\s+(\d.*)$/.exec(line);
    if (split) out.push([split[1].trim(), split[2].trim()]);
  }
  return out;
}

const NUTRIENTS = [
  [/^calor/i, 'calories'], [/^sat/i, 'saturatedFatContent'], [/^trans/i, 'transFatContent'], [/^(total )?fat/i, 'fatContent'], [/^carb/i, 'carbohydrateContent'],
  [/^sugar/i, 'sugarContent'], [/^fib(er|re)/i, 'fiberContent'], [/^protein/i, 'proteinContent'], [/^sodium|^salt/i, 'sodiumContent'], [/^cholest/i, 'cholesterolContent'],
];
const DIETS = {
  vegetarian: 'VegetarianDiet', vegan: 'VeganDiet', glutenfree: 'GlutenFreeDiet', dairyfree: 'LowLactoseDiet', halal: 'HalalDiet', kosher: 'KosherDiet', lowfat: 'LowFatDiet', lowcalorie: 'LowCalorieDiet', lowsalt: 'LowSaltDiet',
};

// ---- the steps -----------------------------------------------------------------------------

/** Steps that have words. */
export const recipeSteps = (s) => s.steps.filter((x) => x.text.trim());

// ---- structured data -----------------------------------------------------------------------

/** The schema.org Recipe for search engines, from the same fields the page shows. */
export function recipeData(site, s, { url, image, asset }) {
  const { prep, cook, total } = recipeTimes(s);
  const groups = parseIngredients(s.ingredients);
  const steps = recipeSteps(s);
  const people = servingsOf(s);
  const diets = listOf(s.diet).map((d) => DIETS[d.toLowerCase().replace(/[^a-z]/g, '')]).filter(Boolean);
  const facts = Object.fromEntries(parseNutrition(s.nutrition).map(([name, amount]) => {
    const key = NUTRIENTS.find(([re]) => re.test(name))?.[1];
    return key ? [key, key === 'calories' && /^\d+(\.\d+)?$/.test(amount) ? `${amount} ${'kcal'}` : amount] : null;
  }).filter(Boolean));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(s.date.trim()) ? s.date.trim() : '';
  const keywords = listOf(s.tags).join(', ');
  const siteName = String(site?.meta?.name ?? '').trim();
  const author = s.author.trim() ? { '@type': 'Person', name: s.author.trim() } : siteName ? { '@type': 'Organization', name: siteName } : null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: plainText(s.heading),
    ...(url && { mainEntityOfPage: url }),
    ...(image && { image: [image] }),
    ...(s.intro.trim() && { description: s.intro.trim() }),
    ...(author && { author }),
    ...(day && { datePublished: day }),
    ...(prep && { prepTime: isoDuration(prep) }),
    ...(cook && { cookTime: isoDuration(cook) }),
    ...(total && { totalTime: isoDuration(total) }),
    ...(people && { recipeYield: [String(people), `${people} ${s.makes.trim() || 'servings'}`] }),
    ...(s.course.trim() && { recipeCategory: listOf(s.course).join(', ') }),
    ...(s.cuisine.trim() && { recipeCuisine: listOf(s.cuisine).join(', ') }),
    ...(keywords && { keywords }),
    ...(diets.length && { suitableForDiet: diets.map((d) => `https://schema.org/${d}`) }),
    recipeIngredient: groups.flatMap((g) => g.items.map((i) => i.text)),
    recipeInstructions: steps.map((x, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      text: plainMarkdown(x.text),
      ...(asset(x.image) && { image: asset(x.image) }),
    })),
    ...(Object.keys(facts).length && { nutrition: { '@type': 'NutritionInformation', servingSize: '1 serving', ...facts } }),
  };
}

// ---- pasted text ---------------------------------------------------------------------------

const HEADINGS = [
  ['ingredients', /^ingredients?$/i],
  ['steps', /^(instructions?|directions?|method|steps?|preparation|procedure|how to make it)$/i],
  ['notes', /^(notes?|tips?|notes (and|&) tips|cook.?s notes?|chef.?s notes?)$/i],
  ['nutrition', /^nutrition( facts| information)?$/i],
];
const headingOf = (line) => {
  const bare = line.replace(/^[#*\s]+|[*\s:]+$/g, '');
  return HEADINGS.find(([, re]) => re.test(bare))?.[0] ?? '';
};
const quantityLine = (line) => /^[-*•▢☐□]?\s*(\d|[¼½¾⅓⅔⅛]|(?:a )?(?:pinch|dash|handful)\b|salt\b|pepper\b)/i.test(line);

/**
 * Plain text from another page or a note, made into the recipe's fields. Understands the usual
 * headings (Ingredients, Instructions, Notes), "Prep time: 15 min", "Serves 4", numbered steps
 * and, with no headings at all, a block of amounts followed by a block of steps.
 */
export function parseRecipeText(text) {
  const imported = recipeFromPage(text);
  if (imported) return imported;
  const out = BLANK();
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').slice(0, 800).map((l) => l.trim());
  const found = { ingredients: [], steps: [], notes: [], nutrition: [] };
  const preface = [];
  let mode = '';
  for (const line of lines) {
    const section = line && line.length < 40 ? headingOf(line) : '';
    if (section) {
      mode = section;
      continue;
    }
    const meta = line && (mode === '' || mode === 'ingredients') ? META.exec(line) : null;
    if (meta) applyMeta(out, meta);
    else if (!mode) preface.push(line);
    else if (line) found[mode].push(line);
  }
  const at = preface.findIndex(Boolean);
  if (at >= 0 && !quantityLine(preface[at])) out.heading = preface.splice(at, 1)[0].replace(/^#+\s*/, '');
  const blocks = preface.join('\n').split(/\n\s*\n/).map((b) => b.split('\n').filter(Boolean)).filter((b) => b.length);
  let { ingredients, steps } = found;
  let intro = blocks;
  if (!ingredients.length && !steps.length) {
    // No headings: the first run of amounts is the ingredients and whatever follows is the method.
    const start = blocks.findIndex((b) => b.filter(quantityLine).length >= b.length / 2);
    if (start >= 0) {
      ingredients = blocks[start];
      steps = blocks.slice(start + 1).flat();
      intro = blocks.slice(0, start);
    }
  }
  out.ingredients = ingredients.map((l) => l.replace(/^[-*•▢☐□]\s*/, '')).join('\n');
  out.steps = stepsFromLines(steps).map((x) => ({ text: x, image: '' }));
  out.notes = found.notes.join('\n');
  out.nutrition = found.nutrition.join('\n');
  out.intro = intro.flat().join(' ').slice(0, 400);
  return out;
}

const BLANK = () => ({ heading: '', intro: '', prepTime: '', cookTime: '', totalTime: '', servings: '', makes: '', ingredients: '', steps: [], notes: '', nutrition: '' });

const decode = (value) => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, code) => {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[code.toLowerCase()];
  if (named) return named;
  return String.fromCodePoint(code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
}).replace(/\s+/g, ' ').trim();

const textOf = (value) => (Array.isArray(value) ? value.map(textOf).filter(Boolean).join(', ') : typeof value === 'object' && value ? textOf(value.name) : decode(value));

/** Every step of schema.org instructions: plain strings, HowToStep and HowToSection. */
function howTo(value) {
  if (typeof value === 'string') return value.split('\n').map(decode).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(howTo);
  if (value && typeof value === 'object') return value.itemListElement ? howTo(value.itemListElement) : howTo(value.text ?? value.name ?? '');
  return [];
}

const findRecipe = (node) => {
  if (Array.isArray(node)) return node.map(findRecipe).find(Boolean);
  if (!node || typeof node !== 'object') return null;
  const kinds = [node['@type']].flat();
  return kinds.includes('Recipe') ? node : findRecipe(node['@graph']);
};

/**
 * A recipe someone pasted as a web page's source (or its structured data): the schema.org Recipe
 * most recipe sites publish, read into the same fields. Nothing is fetched, and pictures are
 * never copied. Returns null when the text holds none.
 */
export function recipeFromPage(text) {
  const source = String(text ?? '');
  const blocks = [...source.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  if (!blocks.length && /^\s*[[{]/.test(source)) blocks.push(source);
  let found = null;
  for (const block of blocks) {
    try {
      found ??= findRecipe(JSON.parse(block));
    } catch {
      // A block that is not JSON is skipped.
    }
  }
  if (!found) return null;
  const out = BLANK();
  const author = textOf(found.author);
  Object.assign(out, {
    heading: textOf(found.name),
    intro: textOf(found.description).slice(0, 400),
    prepTime: String(isoMinutes(found.prepTime) || ''),
    cookTime: String(isoMinutes(found.cookTime) || ''),
    totalTime: String(isoMinutes(found.totalTime) || ''),
    ingredients: [found.recipeIngredient].flat().filter(Boolean).map(decode).join('\n'),
    steps: howTo(found.recipeInstructions).map((x) => ({ text: x, image: '' })),
    author,
    course: textOf(found.recipeCategory),
    cuisine: textOf(found.recipeCuisine),
    tags: textOf(found.keywords),
    nutrition: Object.entries(found.nutrition ?? {}).filter(([k, v]) => !k.startsWith('@') && typeof v !== 'object' && k !== 'servingSize').map(([k, v]) => `${k.replace(/Content$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}: ${decode(v)}`).join('\n'),
  });
  const yielded = takeNumber(textOf(found.recipeYield).replace(/^\D*/, ''));
  out.servings = yielded ? String(Math.max(1, Math.round(yielded.value))) : '';
  const date = /^\d{4}-\d{2}-\d{2}/.exec(String(found.datePublished ?? ''));
  out.date = date ? date[0] : '';
  return Object.fromEntries(Object.entries(out).filter(([, v]) => (Array.isArray(v) ? v.length : v)));
}

/** "PT1H10M" → 70 minutes. */
function isoMinutes(value) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i.exec(String(value ?? ''));
  return m ? Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

const META = /^(prep(?:aration)?(?: time)?|cook(?:ing)?(?: time)?|total(?: time)?|serves|servings?|yields?|makes)\s*[:\-]?\s*(.{1,40})$/i;

/** "Serves 4", "Prep time: 1 hr 10 min" and "Makes 12 cookies" set their own fields. */
function applyMeta(out, [, name, value]) {
  const key = name.toLowerCase();
  if (key.startsWith('prep')) out.prepTime = String(parseMinutes(value) || '');
  else if (key.startsWith('cook')) out.cookTime = String(parseMinutes(value) || '');
  else if (key.startsWith('total')) out.totalTime = String(parseMinutes(value) || '');
  else {
    const n = takeNumber(value);
    out.servings = n ? String(Math.max(1, Math.round(n.value))) : '';
    const word = n ? n.rest.trim() : '';
    out.makes = /^[A-Za-z ]{2,24}$/.test(word) && !/^servings?$/i.test(word) ? word : '';
  }
}

/** Lines of method as steps: a numbered line starts a new step, and a line with no number follows the one before. */
export function stepsFromLines(lines) {
  const mark = /^(?:step\s*\d+[.):-]?|\d+[.):-])\s*(.*)$/i;
  const numbered = lines.some((l) => mark.test(l));
  const out = [];
  for (const line of lines) {
    const match = mark.exec(line);
    if (match) out.push(match[1]);
    else if (numbered && out.length) out[out.length - 1] += ` ${line}`;
    else out.push(line);
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

// ---- cards for the index and the shopping list ---------------------------------------------

/** Every recipe the site shows, with the page it lives on, for the index. */
export function recipeCards(site) {
  const out = [];
  site.pages.forEach((page, pageIndex) => {
    if (page.unlisted || page.private || page.protected || page.access) return;
    const sections = page.sections.filter((s) => s.type === 'recipe' && !s.hidden && !s.access);
    for (const section of sections) out.push({ page, section, pageIndex, several: sections.length > 1 });
  });
  return out;
}

/** The page that holds the site's shopping list, if the owner made one. */
export function shoppingPage(site) {
  for (const page of site.pages) {
    if (page.unlisted || page.private || page.protected || page.access) continue;
    const section = page.sections.find((s) => s.type === 'recipelist' && !s.hidden);
    if (section) return { page, section };
  }
  return null;
}

// ---- problems the check-up reports ---------------------------------------------------------

/** [level, words] pairs for the site check-up. */
export function recipeProblems(site, s) {
  if (s.type !== 'recipe') return [];
  const out = [];
  if (!s.heading.trim()) out.push(['warning', 'give the recipe a name.']);
  if (!parseIngredients(s.ingredients).length) out.push(['warning', 'add the ingredients.']);
  if (!recipeSteps(s).length) out.push(['warning', 'add the steps.']);
  if (!site.media[s.image]) out.push(['warning', 'add a photo of the dish. Search engines want one to show your recipe with a picture.']);
  if (s.prepTime.trim() && !parseMinutes(s.prepTime)) out.push(['warning', 'the preparation time is not a number of minutes.']);
  if (s.cookTime.trim() && !parseMinutes(s.cookTime)) out.push(['warning', 'the cooking time is not a number of minutes.']);
  if (s.servings.trim() && !servingsOf(s)) out.push(['warning', 'the number of servings is not a number.']);
  if (s.date.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(s.date.trim())) out.push(['warning', 'the date should be year-month-day, like 2031-03-14, or search engines ignore it.']);
  if (!parseMinutes(s.prepTime) && !parseMinutes(s.cookTime) && !parseMinutes(s.totalTime)) out.push(['tip', 'add the preparation or cooking time. Search engines show it beside your recipe.']);
  if (s.nutrition.trim() && !/calor|kcal|energy/i.test(s.nutrition)) out.push(['tip', 'add the calories to the nutrition. Search engines show them beside your recipe.']);
  for (const step of recipeSteps(s)) if (step.image && site.media[step.image] && !site.media[step.image].alt && !site.media[step.image].decorative) out.push(['warning', 'a step photo has no description yet.']);
  return out;
}

// ---- page markup ---------------------------------------------------------------------------

const edgeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40) || 'form';

/** A day written out in the page's language. */
function longDay(day, language) {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  } catch {
    return day;
  }
}

function ingredientHtml(item) {
  if (!item.qty) return `<span class="ri">${esc(item.rest)}</span>`;
  const data = [`data-q="${item.qty}"`, item.qmax && `data-qmax="${item.qmax}"`, item.unit && `data-u="${esc(item.unit)}" data-one="${esc(item.one)}" data-many="${esc(item.many)}"`].filter(Boolean).join(' ');
  const name = item.word
    ? `${esc(item.word.head)}<span class="rw" data-one="${esc(item.word.one)}" data-many="${esc(item.word.many)}">${esc(item.rest.slice(item.word.head.length, item.rest.length - item.word.tail.length))}</span>${esc(item.word.tail)}`
    : esc(item.rest);
  return `<span class="rq" ${data}>${esc(item.lead)}</span> <span class="ri">${name}</span>`;
}

const toggleButton = (cls, label, extra = '') => `<button type="button" class="btn btn--ghost btn--small ${cls}"${extra}>${esc(label)}</button>`;

function toolBar(h, s, people, shop) {
  const t = h.t;
  const scale = s.scale && people
    ? `<div class="recipe__scale"><button type="button" class="recipe__step" data-dir="-1" aria-label="${esc(t('Fewer servings'))}">−</button><input class="recipe__people" type="number" inputmode="numeric" min="1" max="999" value="${people}" aria-label="${esc(t('Servings'))}"><button type="button" class="recipe__step" data-dir="1" aria-label="${esc(t('More servings'))}">+</button></div>`
    : '';
  const units = s.units
    ? `<div class="recipe__units" role="group" aria-label="${esc(t('Amounts'))}">${[['', 'As written'], ['us', 'US'], ['metric', 'Metric']].map(([v, label]) => `<button type="button" class="recipe__unit" data-system="${v}" aria-pressed="${v ? 'false' : 'true'}">${esc(t(label))}</button>`).join('')}</div>`
    : '';
  const buttons = [
    s.cook && toggleButton('recipe__cook', t('Cook mode'), ' aria-pressed="false"'),
    s.shopping && toggleButton('recipe__add', t('Add to shopping list')),
    s.favorite && toggleButton('recipe__fav', t('Save as a favourite'), ' aria-pressed="false"'),
    s.print && toggleButton('recipe__print', t('Print recipe')),
  ].filter(Boolean).join('');
  const link = shop ? `<a class="recipe__viewlist" href="${esc(shop)}" hidden>${esc(t('View shopping list'))}</a>` : '';
  return `<div class="recipe__tools" data-tools hidden>${scale}${units}<div class="recipe__buttons">${buttons}${link}</div><p class="recipe__live" role="status" aria-live="polite"></p></div>`;
}

function feedbackForm(h, s) {
  if (!s.feedback || !(h.edge.url || h.ctx.editing)) return '';
  h.edge.used = Boolean(h.edge.url);
  const t = h.t;
  const stars = [5, 4, 3, 2, 1].map((n) => `<input type="radio" name="Rating" id="${s.id}-star${n}" value="${n}"><label for="${s.id}-star${n}"><span class="sr-only">${esc(n === 1 ? t('{0} star', n) : t('{0} stars', n))}</span></label>`).join('');
  const notice = h.edge.url ? '' : '<p class="empty">Set up your Lightpost server in the Grow tab. Until then, visitors will not see this form.</p>';
  return `<form class="form recipe__feedback" data-edge-form="${esc(`${h.edge.url}/f/${edgeId(`recipe-${s.id}`)}`)}" data-edge-sent="${esc(t('Thank you for your feedback.'))}"><fieldset class="recipe__rate"><legend>${esc(t('Rate this recipe'))}</legend><div class="recipe__stars">${stars}</div></fieldset><input type="hidden" name="Recipe" value="${esc(plainText(s.heading))}"><label for="${s.id}-name">${esc(t('Your name'))}</label><input id="${s.id}-name" name="Name" autocomplete="name"><label for="${s.id}-comment">${esc(t('Your comment'))}</label><textarea id="${s.id}-comment" name="Comment" rows="4"></textarea><div class="hp" aria-hidden="true"><label for="${s.id}-company">${esc(t('Leave empty'))}</label><input id="${s.id}-company" name="_hp" tabindex="-1" autocomplete="off"></div><button class="btn" type="submit">${esc(t('Send feedback'))}</button><p class="form__status" role="status" aria-live="polite"></p>${notice}</form>`;
}

/** One recipe: the heading and facts, the photo, the story, then the card to cook from. */
export function renderRecipe(h, s, { first }) {
  const t = h.t;
  const { prep, cook, total } = recipeTimes(s);
  const people = servingsOf(s);
  const groups = parseIngredients(s.ingredients);
  const steps = recipeSteps(s);
  const tag = first ? 'h1' : 'h2';
  // The card's headings sit one level below the recipe's name, whichever level that is.
  const sub = first ? 'h2' : 'h3';
  const sub2 = first ? 'h3' : 'h4';
  const name = h.title(tag, 'section__title recipe__title', `${s.id}.heading`, s.heading, 'Recipe name');
  const desc = h.field('p', 'recipe__desc', `${s.id}.intro`, s.intro, 'Short description');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(s.date.trim()) ? s.date.trim() : '';
  const by = [s.author.trim() && t('By {0}', s.author.trim()), day && `<time datetime="${day}">${esc(longDay(day, h.site.meta.language))}</time>`].filter(Boolean);
  const byline = by.length ? `<p class="recipe__by">${by.map((x, i) => (i ? ` · ${x}` : x.startsWith('<') ? x : esc(x))).join('')}</p>` : '';
  const fact = (label, value) => `<li><span class="recipe__label">${esc(t(label))}</span> <span class="recipe__value">${value}</span></li>`;
  const makes = s.makes.trim();
  const facts = [
    prep && fact('Prep', esc(humanTime(t, prep))),
    cook && fact('Cook', esc(humanTime(t, cook))),
    total && fact('Total', esc(humanTime(t, total))),
    people && fact('Servings', `<span class="recipe__count">${people}</span>${makes ? ` ${esc(makes)}` : ''}`),
  ].filter(Boolean).join('');
  const chips = [...listOf(s.course), ...listOf(s.cuisine), ...listOf(s.diet), ...listOf(s.tags)];
  const tags = chips.length ? `<ul class="recipe__tags" aria-label="${esc(t('Tags'))}">${[...new Set(chips)].map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '';
  const card = `${s.id}-card`;
  const jump = steps.length || groups.length ? `<p class="recipe__jump"><a class="btn" href="#${esc(card)}">${esc(t('Jump to recipe'))}</a></p>` : '';
  const photo = h.image(s.image, { cls: 'recipe__photo', eager: first, sizes: '(min-width: 900px) 880px, 100vw' });
  const story = s.story.trim() || h.ctx.editing ? h.rich('recipe__story rich', `${s.id}.story`, s.story) : '';
  const ingredients = groups.length
    ? groups.map((g) => `${g.title ? `<${sub2} class="recipe__group">${esc(g.title)}</${sub2}>` : ''}<ul class="recipe__ingredients">${g.items.map((i) => `<li>${ingredientHtml(i)}</li>`).join('')}</ul>`).join('')
    : '<p class="empty">Add the ingredients.</p>';
  const method = steps.length
    ? `<ol class="recipe__steps">${steps.map((x, i) => `<li><div class="recipe__text">${inline(x.text)}</div>${h.image(x.image, { cls: 'recipe__stepphoto', sizes: '(min-width: 900px) 420px, 100vw', alt: stepAlt(h, x.image, i) })}</li>`).join('')}</ol>`
    : '<p class="empty">Add the steps.</p>';
  const notes = s.notes.trim() ? `<div class="recipe__notes"><${sub}>${esc(t('Notes and tips'))}</${sub}>${h.rich('rich', `${s.id}.notes`, s.notes)}</div>` : '';
  const facts2 = parseNutrition(s.nutrition);
  const nutrition = facts2.length ? `<div class="recipe__nutrition"><${sub}>${esc(t('Nutrition (per serving)'))}</${sub}><dl>${facts2.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>` : '';
  const shop = shopHref(h);
  const attrs = `data-recipe data-servings="${people}" data-title="${esc(plainText(s.heading))}" data-url="${esc(h.ctx.page(h.page))}"`;
  const cardHtml = `<div class="recipe__card" id="${esc(card)}" tabindex="-1"><div class="recipe__cols"><div class="recipe__ing"><${sub}>${esc(t('Ingredients'))}</${sub}>${ingredients}</div><div class="recipe__how"><${sub}>${esc(t('Steps'))}</${sub}>${method}</div></div>${notes}${nutrition}</div>`;
  const list = s.shopping ? `<div class="recipe__shopping" data-shopping hidden><${sub}>${esc(t('Shopping list'))}</${sub}><div class="shoplist" data-shoplist></div></div>` : '';
  const nojs = `<noscript><p class="recipe__nojs">${esc(t('This recipe needs JavaScript for the servings box, cook mode and shopping list. You can still read all of it.'))}</p></noscript>`;
  return {
    cls: 'recipe-section',
    html: `<div class="wrap wrap--narrow"><article class="recipe" ${attrs}><header class="recipe__head">${name}${byline}${desc}<ul class="recipe__facts">${facts}</ul>${tags}${jump}</header>${photo}${story}${toolBar(h, s, people, shop)}${nojs}${cardHtml}${list}${feedbackForm(h, s)}</article></div>`,
  };
}

/** A step photo with no description of its own is still named, for people who cannot see it. */
const stepAlt = (h, id, i) => {
  const m = h.site.media[id];
  return m && !m.decorative && !m.alt ? h.t('Photo for step {0}', i + 1) : undefined;
};

/** The address of the shopping list page, when the owner made one. */
function shopHref(h) {
  const found = shoppingPage(h.site);
  return found && !h.ctx.editing ? h.ctx.page(found.page) : '';
}

/** The cards for every recipe, with search and filters that the script brings to life. */
export function renderRecipeIndex(h, s, head) {
  const t = h.t;
  const cards = recipeCards(h.site);
  const dated = (c) => (/^\d{4}-\d{2}-\d{2}$/.test(c.section.date.trim()) ? c.section.date.trim() : '');
  const sorted = [...cards].sort((a, b) => {
    if (s.sort === 'az') return plainText(a.section.heading).localeCompare(plainText(b.section.heading), h.site.meta.language);
    if (s.sort === 'newest') return dated(b).localeCompare(dated(a)) || a.pageIndex - b.pageIndex;
    return a.pageIndex - b.pageIndex;
  });
  const values = (key) => [...new Set(sorted.flatMap((c) => listOf(c.section[key])))].sort((a, b) => a.localeCompare(b, h.site.meta.language));
  const tagWords = values('tags');
  const card = ({ page, section, several }) => {
    const { total } = recipeTimes(section);
    const href = h.ctx.page(page) + (several ? `#${section.anchor || section.id}` : '');
    const course = listOf(section.course);
    const cuisine = listOf(section.cuisine);
    const diet = listOf(section.diet);
    const own = listOf(section.tags);
    const key = (words) => `|${words.map((w) => w.toLowerCase()).join('|')}|`;
    const find = [plainText(section.heading), section.intro, ...course, ...cuisine, ...diet, ...own, ...parseIngredients(section.ingredients).flatMap((g) => g.items.map((i) => i.rest))].join(' ').toLowerCase();
    const picture = h.image(section.image, { cls: 'recipe-card__img', sizes: '(min-width: 900px) 30vw, 100vw', alt: '' });
    const meta = s.details ? `<p class="recipe-card__meta">${[total && esc(humanTime(t, total)), course[0] && esc(course[0]), cuisine[0] && esc(cuisine[0])].filter(Boolean).join(' · ')}</p>` : '';
    return `<li class="recipe-card" data-recipe-card data-url="${esc(href)}" data-title="${esc(plainText(section.heading))}" data-find="${esc(find)}" data-course="${esc(key(course))}" data-cuisine="${esc(key(cuisine))}" data-diet="${esc(key(diet))}" data-tags="${esc(key(own))}"><a class="recipe-card__link" href="${esc(href)}">${picture ? `<span class="recipe-card__pic">${picture}</span>` : ''}<span class="recipe-card__name">${esc(plainText(section.heading) || t('Recipe photo'))}</span></a>${s.describe && section.intro.trim() ? `<p class="recipe-card__text">${esc(section.intro.trim())}</p>` : ''}${meta}</li>`;
  };
  const grid = (list, title = '') => `${title ? `<h3 class="recipe-group">${esc(title)}</h3>` : ''}<ul class="grid cols-${s.columns} recipe-grid" data-recipe-grid>${list.map(card).join('')}</ul>`;
  let body;
  if (!sorted.length) body = `<p class="empty">${esc(t('No recipes yet.'))}</p>`;
  else if (s.group) {
    const names = values(s.group);
    const groups = names.map((n) => grid(sorted.filter((c) => listOf(c.section[s.group]).includes(n)), n));
    const rest = sorted.filter((c) => !listOf(c.section[s.group]).length);
    body = groups.join('') + (rest.length ? grid(rest, t('Any')) : '');
  } else body = grid(sorted);
  const option = (label, words) => (words.length ? `<label class="recipe-filter__field"><span>${esc(t(label))}</span><select data-filter="${label.toLowerCase()}"><option value="">${esc(t('Any'))}</option>${words.map((w) => `<option value="${esc(w.toLowerCase())}">${esc(w)}</option>`).join('')}</select></label>` : '');
  const tagSelect = tagWords.length ? `<label class="recipe-filter__field"><span>${esc(t('Tags'))}</span><select data-filter="tags"><option value="">${esc(t('Any'))}</option>${tagWords.map((w) => `<option value="${esc(w.toLowerCase())}">${esc(w)}</option>`).join('')}</select></label>` : '';
  const filters = s.filters && sorted.length
    ? `<form class="recipe-filter" role="search" data-recipe-filter data-list="${esc(shoppingPage(h.site) && !h.ctx.editing ? h.ctx.page(shoppingPage(h.site).page) : '')}" hidden><label class="recipe-filter__field recipe-filter__search"><span>${esc(t('Search recipes'))}</span><input type="search" data-filter="find" autocomplete="off"></label>${option('Course', values('course'))}${option('Cuisine', values('cuisine'))}${option('Diet', values('diet'))}${tagSelect}<label class="recipe-filter__check"><input type="checkbox" data-filter="favorites"> <span>${esc(t('Only my favourites'))}</span></label><button type="button" class="btn btn--ghost btn--small" data-clear>${esc(t('Clear filters'))}</button><p class="recipe-filter__count" role="status" aria-live="polite"></p></form><p class="recipe-filter__none" data-none hidden>${esc(t('No recipes match. Try fewer filters.'))}</p>`
    : '';
  return { cls: 'recipe-index', html: `<div class="wrap">${head}${filters}${body}</div>` };
}

/** The shopping list: visitors build it on their own device from the recipes they add. */
export function renderRecipeList(h, s, head) {
  const t = h.t;
  const empty = s.empty.trim() || t('Nothing here yet. Open a recipe and choose “Add to shopping list”.');
  const days = Array.from({ length: 7 }, (_, i) => {
    try {
      return new Intl.DateTimeFormat(h.site.meta.language, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + i)));
    } catch {
      return String(i + 1);
    }
  });
  const plan = s.plan ? `<div class="shoplist__plan" data-plan data-days="${esc(JSON.stringify(days))}" data-none="${esc(t('Nothing planned'))}" hidden><h3>${esc(t('Plan the week'))}</h3><div data-plan-days></div></div>` : '';
  return {
    cls: 'recipe-list-section',
    html: `<div class="wrap wrap--narrow">${head}<div class="shoplist" data-shoplist data-merge="${s.merge ? 1 : 0}" data-empty="${esc(empty)}" data-standalone><p class="empty">${esc(empty)}</p></div>${plan}<p class="smallprint">${esc(t('Your shopping list is kept on this device only.'))}</p><noscript><p>${esc(t('This list needs JavaScript. Open each recipe to read its ingredients.'))}</p></noscript></div>`,
  };
}

