// Recipes: reading what an owner types (amounts, units, groups, times, pasted text), the page
// markup, the data search engines read, the index, the shopping list page and the starter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import {
  isoDuration, listOf, recipeFromPage, parseIngredient, parseIngredients, parseMinutes, parseNutrition, parseRecipeText, recipeCards, recipeData, recipeProblems,
  recipeSteps, recipeTimes, servingsOf, shoppingPage, stepsFromLines, takeNumber, wordForms,
} from '../../engine/recipe.js';
import { buildCss } from '../../engine/css.js';
import { searchIndex } from '../../engine/search.js';
import { createStarter, STARTERS } from '../../engine/starters.js';
import { translatableStrings } from '../../engine/translate.js';

const media = {
  dish: { kind: 'image', name: 'dish.webp', alt: 'A bowl of soup', width: 40, height: 30, files: [{ path: 'media/dish.webp', width: 40 }] },
  step: { kind: 'image', name: 'step.webp', alt: '', width: 40, height: 30, files: [{ path: 'media/step.webp', width: 40 }] },
  art: { kind: 'image', name: 'art.webp', alt: '', decorative: true, width: 40, height: 30, files: [{ path: 'media/art.webp', width: 40 }] },
};
const context = { asset: (p) => p, page: (p) => (p.slug ? `${p.slug}/` : './'), product: () => '#', post: () => '#', siteUrl: 'https://cook.example/' };
const recipe = (extra = {}) => createSection('recipe', extra);
const siteOf = (sections, extra = {}) => normalizeSite({ media, meta: { name: 'Cook', language: 'en' }, pages: [{ title: 'Home', slug: '', sections }], ...extra });
const html = (site, page = site.pages[0], ctx = context) => renderPage(site, page, ctx);
const doc = (text) => new JSDOM(text).window.document;
const ld = (text) => [...doc(text).querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));

test('amounts: whole numbers, decimals, fractions, mixed numbers and fraction characters', () => {
  assert.deepEqual(takeNumber('2 cups'), { value: 2, rest: 'cups' });
  assert.equal(takeNumber('1 1/2 cups').value, 1.5);
  assert.equal(takeNumber('1/3 cup').value, 1 / 3);
  assert.equal(takeNumber('½ tsp').value, 0.5);
  assert.equal(takeNumber('1½ lb').value, 1.5);
  assert.equal(takeNumber('2.5 l').value, 2.5);
  assert.equal(takeNumber('1,5 l').value, 1.5);
  assert.equal(takeNumber('0 cups'), null);
  assert.equal(takeNumber('salt'), null);
});

test('plain English words get a singular and a plural', () => {
  assert.deepEqual(wordForms('eggs', true), { one: 'egg', many: 'eggs' });
  assert.deepEqual(wordForms('berries', true), { one: 'berry', many: 'berries' });
  assert.deepEqual(wordForms('tomatoes', true), { one: 'tomato', many: 'tomatoes' });
  assert.deepEqual(wordForms('boxes', true), { one: 'box', many: 'boxes' });
  assert.deepEqual(wordForms('hummus', true), { one: 'hummus', many: 'hummus' });
  assert.deepEqual(wordForms('cheese', true), { one: 'cheese', many: 'cheese' });
  assert.deepEqual(wordForms('egg', false), { one: 'egg', many: 'eggs' });
  assert.deepEqual(wordForms('berry', false), { one: 'berry', many: 'berries' });
  assert.deepEqual(wordForms('dish', false), { one: 'dish', many: 'dishes' });
  assert.deepEqual(wordForms('day', false), { one: 'day', many: 'days' });
});

test('an ingredient line is split into its amount, unit and words', () => {
  const flour = parseIngredient('1 1/2 cups all-purpose flour');
  assert.deepEqual([flour.qty, flour.unit, flour.rest, flour.lead], [1.5, 'cup', 'all-purpose flour', '1 1/2 cups']);
  const eggs = parseIngredient('2 eggs, beaten');
  assert.deepEqual([eggs.qty, eggs.unit, eggs.rest, eggs.word.one, eggs.word.many, eggs.word.tail], [2, '', 'eggs, beaten', 'egg', 'eggs', ', beaten']);
  assert.equal(parseIngredient('1 large onion').word.head, 'large ');
  const cloves = parseIngredient('2-3 cloves garlic');
  assert.deepEqual([cloves.qty, cloves.qmax, cloves.unit, cloves.rest], [2, 3, 'clove', 'garlic']);
  assert.equal(parseIngredient('2 to 3 cloves garlic').qmax, 3);
  assert.equal(parseIngredient('3-2 cloves').qmax, 0, 'a range must go up');
  assert.deepEqual([parseIngredient('1 cup of sugar').rest, parseIngredient('3 Tbsp. olive oil').unit, parseIngredient('1 TSP salt').unit, parseIngredient('2 Cups milk').unit], ['sugar', 'tbsp', 'tsp', 'cup']);
  assert.deepEqual([parseIngredient('2 fl oz milk').unit, parseIngredient('2 fl. oz. milk').rest, parseIngredient('4 fluid ounces water').unit], ['floz', 'milk', 'floz']);
  assert.equal(parseIngredient('1 can (14 oz) tomatoes').rest, '(14 oz) tomatoes');
  assert.equal(parseIngredient('2 (14 oz) cans tomatoes').word, null, 'no word to bend when a bracket comes first');
  assert.deepEqual([parseIngredient('1 bunch parsley').many, parseIngredient('2 sprigs thyme').unit], ['bunches', 'sprig']);
  assert.deepEqual([parseIngredient('Salt to taste').qty, parseIngredient('Salt to taste').rest, parseIngredient(undefined).text], [0, 'Salt to taste', '']);
  assert.equal(parseIngredient('3 15').word, null, 'a number with no name after it');
});

test('the ingredient box becomes groups, with bullets, headings and colons understood', () => {
  const groups = parseIngredients('2 tbsp oil\n- 1 onion\n▢ 1 egg\n\n# For the sauce\n1 cup cream\nFor the topping:\n1/2 cup breadcrumbs\n# Empty group\n# Another');
  assert.deepEqual(groups.map((g) => [g.title, g.items.length]), [['', 3], ['For the sauce', 1], ['For the topping', 1]]);
  assert.deepEqual(parseIngredients(''), []);
  assert.deepEqual(parseIngredients(undefined), []);
});

test('times are minutes, however they are written', () => {
  assert.deepEqual(['45', ' 20 ', '45.4'].map(parseMinutes), [45, 20, 45]);
  assert.equal(parseMinutes('1 hr 10 min'), 70);
  assert.equal(parseMinutes('1h30'), 90);
  assert.equal(parseMinutes('90 minutes'), 90);
  assert.equal(parseMinutes('1.5 hours'), 90);
  assert.equal(parseMinutes('2 days'), 2880);
  assert.equal(parseMinutes('soon'), 0);
  assert.equal(parseMinutes(undefined), 0);
  assert.deepEqual(recipeTimes({ prepTime: '15', cookTime: '30', totalTime: '' }), { prep: 15, cook: 30, total: 45 });
  assert.equal(recipeTimes({ prepTime: '15', cookTime: '30', totalTime: '120' }).total, 120);
  assert.equal(recipeTimes({ prepTime: '', cookTime: '', totalTime: '' }).total, 0);
  assert.deepEqual([0, 45, 60, 70, 125].map(isoDuration), ['', 'PT45M', 'PT1H', 'PT1H10M', 'PT2H5M']);
});

test('small helpers: tag lists, servings and nutrition lines', () => {
  assert.deepEqual(listOf(' a, b ,a,, c'), ['a', 'b', 'c']);
  assert.deepEqual(listOf(undefined), []);
  assert.deepEqual(['4', '6 people', '2.6', '', 'many', '0'].map((servings) => servingsOf({ servings })), [4, 6, 3, 0, 0, 0]);
  assert.deepEqual(parseNutrition('Calories: 200\nFat | 5 g\nProtein 8 g\njust words\n'), [['Calories', '200'], ['Fat', '5 g'], ['Protein', '8 g']]);
  assert.deepEqual(parseNutrition(undefined), []);
  assert.equal(recipeSteps({ steps: [{ text: ' ', image: '' }, { text: 'Stir', image: '' }] }).length, 1);
});

test('pasted text: a titled recipe with headings, times, servings, notes and nutrition', () => {
  const found = parseRecipeText([
    '# Tomato soup', 'A thick, sweet soup.', '',
    'Prep time: 10 min', 'Cook time: 1 hr 10 min', 'Total time: 1h20', 'Serves 6 people', '',
    'Ingredients:', '- 2 tbsp olive oil', '1 onion, chopped', 'For the topping:', '1/2 cup croutons', '',
    '**Instructions**', '1. Warm the oil.', 'Add the onion slowly.', '2) Add tomatoes.', 'Step 3: Blend.', '',
    'Notes', 'Freezes well.', '', 'Nutrition Facts', 'Calories: 180',
  ].join('\n'));
  assert.equal(found.heading, 'Tomato soup');
  assert.equal(found.intro, 'A thick, sweet soup.');
  assert.deepEqual([found.prepTime, found.cookTime, found.totalTime, found.servings, found.makes], ['10', '70', '80', '6', 'people']);
  assert.equal(found.ingredients, '2 tbsp olive oil\n1 onion, chopped\nFor the topping:\n1/2 cup croutons');
  assert.deepEqual(found.steps.map((x) => x.text), ['Warm the oil. Add the onion slowly.', 'Add tomatoes.', 'Blend.']);
  assert.deepEqual([found.notes, found.nutrition], ['Freezes well.', 'Calories: 180']);
  assert.deepEqual(parseRecipeText('Makes 12 cookies\nYield: lots\nServings: 4 servings\nIngredients\n1 egg').makes, '');
  assert.equal(parseRecipeText('Makes 12 cookies').makes, 'cookies');
  assert.equal(parseRecipeText('Yield: lots').servings, '');
  assert.equal(parseRecipeText('Serves 4').makes, '');
});

test('pasted text: with no headings the first run of amounts is the ingredients and the paragraphs after it the method', () => {
  const found = parseRecipeText('Soup\n\nA warm bowl.\n\n2 tbsp oil\n1 onion\n\nHeat the oil in a pot and add the onion slowly.\nSimmer for twenty minutes then serve.');
  assert.deepEqual([found.heading, found.intro, found.ingredients], ['Soup', 'A warm bowl.', '2 tbsp oil\n1 onion']);
  assert.deepEqual(found.steps.map((x) => x.text), ['Heat the oil in a pot and add the onion slowly.', 'Simmer for twenty minutes then serve.']);
  const none = parseRecipeText('Just some words about nothing.');
  assert.deepEqual([none.ingredients, none.steps], ['', []]);
  assert.equal(parseRecipeText('1 cup flour\n2 eggs').heading, '', 'amounts first: no title');
  assert.equal(parseRecipeText(undefined).heading, '');
});

test('steps: numbered lines start steps, other lines follow them, and plain lines are one step each', () => {
  assert.deepEqual(stepsFromLines(['1. Mix', 'well', '2. Bake at', '350 degrees']), ['Mix well', 'Bake at 350 degrees']);
  assert.deepEqual(stepsFromLines(['Mix', 'Bake']), ['Mix', 'Bake']);
  assert.deepEqual(stepsFromLines(['Step 1 Mix', 'Step 2: Bake']), ['Mix', 'Bake']);
});

test('structured data: every field a search engine reads, from the same fields the page shows', () => {
  const s = recipe({
    heading: 'Tomato *soup*', intro: 'A thick soup.', author: 'Sam', date: '2026-11-02', image: 'dish', prepTime: '10', cookTime: '25', servings: '4', makes: 'bowls',
    course: 'Dinner, Lunch', cuisine: 'Italian', diet: 'Vegetarian, Gluten free, Paleo', tags: 'soup, quick',
    ingredients: '2 tbsp oil\n# Topping\n1/2 cup croutons', nutrition: 'Calories: 180\nFat: 5 g\nSaturated fat: 1 g\nTrans fat: 0 g\nCarbs: 20 g\nSugar: 4 g\nFibre: 3 g\nProtein: 6 g\nSodium: 300 mg\nCholesterol: 0 mg\nIron: 2 mg',
    steps: [{ text: 'Warm **the oil**.', image: 'step' }, { text: 'Blend.', image: '' }],
  });
  const asset = (id) => (media[id] ? `https://cook.example/${media[id].files[0].path}` : '');
  const data = recipeData(siteOf([s]), s, { url: 'https://cook.example/soup/', image: asset('dish'), asset });
  assert.equal(data['@type'], 'Recipe');
  assert.equal(data.name, 'Tomato soup');
  assert.deepEqual([data.prepTime, data.cookTime, data.totalTime], ['PT10M', 'PT25M', 'PT35M']);
  assert.deepEqual(data.recipeYield, ['4', '4 bowls']);
  assert.deepEqual([data.recipeCategory, data.recipeCuisine, data.keywords, data.datePublished, data.author.name], ['Dinner, Lunch', 'Italian', 'soup, quick', '2026-11-02', 'Sam']);
  assert.deepEqual(data.suitableForDiet, ['https://schema.org/VegetarianDiet', 'https://schema.org/GlutenFreeDiet']);
  assert.deepEqual(data.recipeIngredient, ['2 tbsp oil', '1/2 cup croutons']);
  assert.deepEqual(data.recipeInstructions.map((x) => [x.position, x.text, x.image]), [[1, 'Warm the oil.', 'https://cook.example/media/step.webp'], [2, 'Blend.', undefined]]);
  assert.deepEqual(data.nutrition, {
    '@type': 'NutritionInformation', servingSize: '1 serving', calories: '180 kcal', fatContent: '5 g', saturatedFatContent: '1 g', transFatContent: '0 g', carbohydrateContent: '20 g',
    sugarContent: '4 g', fiberContent: '3 g', proteinContent: '6 g', sodiumContent: '300 mg', cholesterolContent: '0 mg',
  });
  assert.equal(data.mainEntityOfPage, 'https://cook.example/soup/');
  assert.deepEqual(data.image, ['https://cook.example/media/dish.webp']);
  // Nothing invented: no ratings, and sparse recipes stay sparse.
  assert.ok(!('aggregateRating' in data));
  const bare = recipeData(siteOf([]), recipe({ heading: 'Plain', intro: '', author: '', date: 'someday', prepTime: '', cookTime: '', servings: '', course: '', cuisine: '', diet: '', tags: '', ingredients: '', steps: [], nutrition: 'Calories: 90 kcal' }), { url: '', image: '', asset: () => '' });
  assert.deepEqual(Object.keys(bare).sort(), ['@context', '@type', 'author', 'name', 'nutrition', 'recipeIngredient', 'recipeInstructions']);
  assert.equal(bare.nutrition.calories, '90 kcal');
  assert.equal(recipeData(siteOf([]), recipe({ servings: '2', makes: '', nutrition: '' }), { url: '', image: '', asset: () => '' }).recipeYield[1], '2 servings');
});

test('a recipe page reads without JavaScript: facts, jump link, groups, steps with photos, notes and nutrition', () => {
  const s = recipe({
    heading: 'Tomato *soup*', intro: 'A thick soup.', author: 'Sam', date: '2026-11-02', image: 'dish', prepTime: '10', cookTime: '70', servings: '4', makes: 'bowls', course: 'Dinner', cuisine: 'Dinner', diet: '', tags: 'soup',
    story: 'A **story**.', ingredients: '1 1/2 cups flour\n2 eggs, beaten\n# Topping\nSalt to taste',
    steps: [{ text: 'Mix **well**.', image: 'step' }, { text: 'Bake.', image: 'dish' }, { text: 'Rest.', image: 'art' }, { text: 'Serve.', image: '' }],
    notes: 'Keep it **cold**.', nutrition: 'Calories: 180',
  });
  const site = siteOf([s]);
  const page = doc(html(site));
  assert.equal(page.querySelector('h1.recipe__title').textContent, 'Tomato soup');
  assert.equal(page.querySelector('.recipe__by').textContent, 'By Sam · November 2, 2026');
  assert.match(page.querySelector('.recipe__facts').textContent, /Prep\s*10 min.*Cook\s*1 hr 10 min.*Total\s*1 hr 20 min.*Servings\s*4 bowls/s);
  assert.deepEqual([...page.querySelectorAll('.recipe__tags li')].map((x) => x.textContent), ['Dinner', 'soup'], 'repeats are listed once');
  const jump = page.querySelector('.recipe__jump a');
  assert.equal(jump.getAttribute('href'), `#${s.id}-card`);
  assert.ok(page.getElementById(`${s.id}-card`));
  assert.deepEqual([...page.querySelectorAll('.recipe__group')].map((x) => x.textContent), ['Topping']);
  assert.equal(page.querySelector('.recipe__ingredients .rq').dataset.q, '1.5');
  assert.equal(page.querySelector('.rw').dataset.many, 'eggs');
  assert.equal(page.querySelectorAll('.recipe__ingredients li').length, 3);
  const last = [...page.querySelectorAll('.recipe__ingredients li')].at(-1);
  assert.match(last.textContent, /Salt to taste/);
  assert.ok(!last.querySelector('.rq'));
  assert.equal(page.querySelectorAll('.recipe__steps li').length, 4);
  const alts = [...page.querySelectorAll('.recipe__stepphoto')].map((x) => x.getAttribute('alt'));
  assert.deepEqual(alts, ['Photo for step 1', 'A bowl of soup', ''], 'a missing description is named, a real one kept, a decorative one left empty');
  assert.match(page.querySelector('.recipe__story').innerHTML, /<strong>story<\/strong>/);
  assert.match(page.querySelector('.recipe__notes').innerHTML, /<strong>cold<\/strong>/);
  assert.equal(page.querySelector('.recipe__nutrition dt').textContent, 'Calories');
  // The tools wait for the script; the page does not need them.
  assert.ok(page.querySelector('[data-tools]').hasAttribute('hidden'));
  assert.match(page.querySelector('noscript').textContent, /needs JavaScript/);
  assert.equal(page.querySelector('img.recipe__photo').getAttribute('alt'), 'A bowl of soup');
  // Search engines and sharing.
  const [, data] = ld(html(site));
  assert.equal(data['@type'], 'Recipe');
  assert.equal(data.image[0], 'https://cook.example/media/dish.webp');
  const head = doc(html(site)).head;
  assert.equal(head.querySelector('meta[property="og:type"]').content, 'article');
  assert.equal(head.querySelector('meta[property="og:image"]').content, 'https://cook.example/media/dish.webp');
});

test('only the first section is the page heading, an invalid language keeps the plain date, and a recipe with nothing is still a page', () => {
  const first = siteOf([createSection('text', { heading: 'Hello' }), recipe({ heading: 'Second' })]);
  assert.equal(doc(html(first)).querySelectorAll('h1').length, 1);
  assert.equal(doc(html(first)).querySelector('.recipe__title').tagName, 'H2');
  const odd = siteOf([recipe({ author: '', date: '2026-11-02' })], { meta: { name: 'Cook', language: 'en-aaaa-bbbb' } });
  assert.equal(doc(html(odd)).querySelector('.recipe__by time').textContent, '2026-11-02');
  const empty = siteOf([recipe({ heading: '', intro: '', author: '', date: '', image: '', prepTime: '', cookTime: '', servings: '', course: '', cuisine: '', diet: '', tags: '', story: '', ingredients: '', steps: [], notes: '', nutrition: '' })]);
  const page = doc(html(empty));
  assert.ok(!page.querySelector('.recipe__jump'));
  assert.ok(!page.querySelector('.recipe__facts li'));
  assert.ok(!page.querySelector('.recipe__tags'));
  assert.ok(!page.querySelector('.recipe__by'));
  assert.match(page.querySelector('.recipe__ing').textContent, /Add the ingredients/);
  assert.match(page.querySelector('.recipe__how').textContent, /Add the steps/);
  assert.equal(doc(html(siteOf([recipe({ image: '' })]))).querySelector('meta[property="og:image"]'), null);
});

test('the tools are only there when the owner left them on, and the shopping list page is linked', () => {
  const off = recipe({ scale: false, units: false, cook: false, shopping: false, favorite: false, print: false });
  const page = doc(html(siteOf([off])));
  for (const selector of ['.recipe__scale', '.recipe__units', '.recipe__cook', '.recipe__add', '.recipe__fav', '.recipe__print', '[data-shopping]']) assert.equal(page.querySelector(selector), null, selector);
  assert.equal(doc(html(siteOf([recipe({ servings: '' })]))).querySelector('.recipe__scale'), null, 'no servings, nothing to scale');
  const home = createSection('recipe', {});
  const site = normalizeSite({ media, pages: [{ title: 'Home', slug: '', sections: [home] }, { title: 'List', slug: 'list', sections: [createSection('recipelist', {})] }] });
  assert.equal(doc(html(site)).querySelector('.recipe__viewlist').getAttribute('href'), 'list/');
  const editing = doc(renderPage(site, site.pages[0], { ...context, editing: true }));
  assert.equal(editing.querySelector('.recipe__viewlist'), null, 'the editor never links away');
});

test('the rating form needs the owner’s server; the editor says so when there is none', () => {
  const s = recipe({ feedback: true });
  const none = doc(html(siteOf([s])));
  assert.equal(none.querySelector('.recipe__feedback'), null);
  const live = doc(html(siteOf([s], { edge: { url: 'https://edge.example' } })));
  const form = live.querySelector('.recipe__feedback');
  assert.equal(form.dataset.edgeForm, `https://edge.example/f/recipe-${s.id}`);
  assert.equal(form.querySelectorAll('input[name="Rating"]').length, 5);
  assert.equal(form.querySelector('input[name="Recipe"]').value, 'Tomato soup');
  assert.ok(form.querySelector('.hp input[name="_hp"]'));
  assert.ok(!form.querySelector('input[name="Rating"]').required, 'a comment alone is welcome');
  assert.match(doc(html(siteOf([s], { edge: { url: 'https://edge.example' } }))).head.querySelector('meta[http-equiv="Content-Security-Policy"]').content, /connect-src https:\/\/edge\.example/);
  const editing = doc(renderPage(siteOf([s]), siteOf([s]).pages[0], { ...context, editing: true }));
  assert.match(editing.querySelector('.recipe__feedback .empty').textContent, /Set up your Lightpost server/);
});

test('the index lists every public recipe, sorted, grouped and filterable', () => {
  const make = (heading, extra) => recipe({ heading, ingredients: '1 cup oats\n2 eggs', ...extra });
  const pages = [
    { title: 'Home', slug: '', sections: [createSection('recipeindex', { sort: 'newest', filters: true })] },
    { title: 'B', slug: 'b', sections: [make('Banana *bread*', { date: '2026-01-01', image: 'dish', course: 'Bread, Snack', cuisine: 'American', diet: 'Vegetarian', tags: 'baking', intro: 'Sweet.' })] },
    { title: 'A', slug: 'a', sections: [make('Apple pie', { date: '2026-05-01', course: 'Dessert', cuisine: '', diet: '', tags: '', intro: '', prepTime: '10', cookTime: '20' }), make('Apple crumble', { date: '', course: '', tags: 'baking' })] },
    { title: 'Hidden', slug: 'h', sections: [{ ...make('Secret'), hidden: true }] },
    { title: 'Locked', slug: 'l', access: 'members', sections: [make('Members dish')] },
    { title: 'Unlisted', slug: 'u', unlisted: true, sections: [make('Unlisted dish')] },
  ];
  const site = normalizeSite({ media, pages });
  const names = (text) => [...doc(text).querySelectorAll('.recipe-card__name')].map((x) => x.textContent);
  assert.deepEqual(names(html(site)), ['Apple pie', 'Banana bread', 'Apple crumble'], 'newest first, undated last in page order');
  const [index] = site.pages[0].sections;
  index.sort = 'az';
  assert.deepEqual(names(html(site)), ['Apple crumble', 'Apple pie', 'Banana bread']);
  index.sort = 'pages';
  const page = doc(html(site));
  assert.deepEqual(names(html(site)), ['Banana bread', 'Apple pie', 'Apple crumble']);
  const card = page.querySelector('.recipe-card');
  assert.equal(card.querySelector('a').getAttribute('href'), 'b/');
  assert.equal(card.dataset.course, '|bread|snack|');
  assert.equal(card.dataset.diet, '|vegetarian|');
  assert.match(card.dataset.find, /banana bread.*sweet.*oats/s);
  assert.ok(card.querySelector('img'));
  assert.match(card.querySelector('.recipe-card__meta').textContent, /Bread · American/);
  assert.equal(card.querySelector('.recipe-card__text').textContent, 'Sweet.');
  assert.ok(page.querySelector('[data-recipe-filter]').hasAttribute('hidden'));
  assert.deepEqual([...page.querySelectorAll('select[data-filter="course"] option')].map((o) => o.value), ['', 'bread', 'dessert', 'snack']);
  assert.ok(page.querySelector('select[data-filter="cuisine"]'));
  assert.ok(page.querySelector('select[data-filter="diet"]'));
  assert.ok(page.querySelector('select[data-filter="tags"]'));
  // Two recipes on one page get their own anchors; groups are real headings.
  assert.equal(page.querySelectorAll('.recipe-card')[1].dataset.url, `a/#${site.pages[2].sections[0].id}`);
  index.group = 'course';
  const grouped = doc(html(site));
  assert.deepEqual([...grouped.querySelectorAll('.recipe-group')].map((x) => x.textContent), ['Bread', 'Dessert', 'Snack', 'Any']);
  index.group = 'cuisine';
  assert.deepEqual([...doc(html(site)).querySelectorAll('.recipe-group')].map((x) => x.textContent), ['American', 'Italian', 'Any']);
  Object.assign(index, { group: '', filters: false, details: false, describe: false });
  const plain = doc(html(site));
  assert.equal(plain.querySelector('[data-recipe-filter]'), null);
  assert.equal(plain.querySelector('.recipe-card__meta'), null);
  assert.equal(plain.querySelector('.recipe-card__text'), null);
  // No recipes, no filters; a card with no name still has words.
  const nothing = normalizeSite({ pages: [{ title: 'Home', slug: '', sections: [createSection('recipeindex', {})] }] });
  assert.match(doc(html(nothing)).querySelector('.empty').textContent, /No recipes yet/);
  assert.equal(doc(html(nothing)).querySelector('[data-recipe-filter]'), null);
  const nameless = normalizeSite({ pages: [{ title: 'Home', slug: '', sections: [createSection('recipeindex', {}), recipe({ heading: '' })] }] });
  assert.equal(doc(html(nameless)).querySelector('.recipe-card__name').textContent, 'Recipe photo');
});

test('the index points filters at the shopping list page when there is one', () => {
  const site = normalizeSite({ pages: [{ title: 'Home', slug: '', sections: [createSection('recipeindex', {}), recipe({})] }, { title: 'List', slug: 'list', sections: [createSection('recipelist', {})] }] });
  assert.equal(doc(html(site)).querySelector('[data-recipe-filter]').dataset.list, 'list/');
  assert.equal(shoppingPage(site).page.slug, 'list');
  assert.equal(shoppingPage(normalizeSite({ pages: [{ title: 'Home', sections: [{ ...createSection('recipelist', {}), hidden: true }] }, { title: 'P', slug: 'p', unlisted: true, sections: [createSection('recipelist', {})] }] })), null);
  assert.equal(recipeCards(site).length, 1);
});

test('the shopping list page names its empty state and says it stays on the device', () => {
  const site = siteOf([createSection('recipelist', { heading: 'List', empty: '' })]);
  const page = doc(html(site));
  const box = page.querySelector('[data-shoplist]');
  assert.match(box.textContent, /Nothing here yet/);
  assert.equal(box.dataset.merge, '1');
  assert.match(page.querySelector('.smallprint').textContent, /kept on this device only/);
  const custom = doc(html(siteOf([createSection('recipelist', { empty: 'Empty!', merge: false })])));
  assert.equal(custom.querySelector('[data-shoplist]').dataset.empty, 'Empty!');
  assert.equal(custom.querySelector('[data-shoplist]').dataset.merge, '0');
});

test('the shopping list page can carry a week planner, with day names in the site’s language', () => {
  const planner = (extra, language = 'en') => doc(html(siteOf([createSection('recipelist', { plan: true })], { meta: { name: 'Cook', language, ...extra } }))).querySelector('[data-plan]');
  assert.deepEqual(JSON.parse(planner().dataset.days), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  assert.equal(JSON.parse(planner({}, 'de').dataset.days)[0], 'Montag');
  assert.deepEqual(JSON.parse(planner({}, 'en-aaaa-bbbb').dataset.days), ['1', '2', '3', '4', '5', '6', '7']);
  assert.ok(planner().hasAttribute('hidden'));
  assert.equal(doc(html(siteOf([createSection('recipelist', {})]))).querySelector('[data-plan]'), null);
});

test('the check-up asks for what search engines need from a recipe', () => {
  const messages0 = (extra) => recipeProblems(siteOf([]), { ...recipe(), ...extra }).map(([, w]) => w).join(' | ');
  const none = (extra) => recipeProblems(siteOf([]), { ...recipe(extra), ingredients: '1 egg', steps: [{ text: 'Cook', image: '' }], image: 'dish', prepTime: '5', cookTime: '', servings: '', heading: 'X', author: '', nutrition: '', date: '', ...extra });
  assert.deepEqual(none({}), []);
  assert.match(messages0({ prepTime: '', cookTime: '', date: '14 March' }), /year-month-day.*preparation or cooking time/);
  assert.match(messages0({ nutrition: 'Fat: 9 g' }), /calories/);
  assert.doesNotMatch(messages0({ nutrition: 'Calories: 200' }), /calories/);
  const data = (extra, meta) => recipeData({ meta }, recipe({ heading: 'X', ...extra }), { url: 'u', image: '', asset: () => '' });
  assert.deepEqual(data({ author: 'Ana' }, { name: 'Cook' }).author, { '@type': 'Person', name: 'Ana' });
  assert.deepEqual(data({ author: '' }, { name: 'Cook' }).author, { '@type': 'Organization', name: 'Cook' });
  assert.equal(data({ author: '' }, {}).author, undefined);
  const messages = (extra) => recipeProblems(siteOf([]), { ...recipe(), ...extra }).map(([, words]) => words).join(' | ');
  assert.match(messages({ heading: '' }), /give the recipe a name/);
  assert.match(messages({ ingredients: '' }), /add the ingredients/);
  assert.match(messages({ steps: [] }), /add the steps/);
  assert.match(messages({ image: '' }), /photo of the dish/);
  assert.match(messages({ prepTime: 'soon' }), /preparation time/);
  assert.match(messages({ cookTime: 'soon' }), /cooking time/);
  assert.match(messages({ servings: 'lots' }), /servings/);
  assert.match(messages({ image: 'dish', steps: [{ text: 'x', image: 'step' }] }), /step photo has no description/);
  assert.doesNotMatch(messages({ image: 'dish', steps: [{ text: 'x', image: 'art' }, { text: 'y', image: 'dish' }, { text: 'z', image: 'gone' }] }), /step photo/);
  assert.deepEqual(recipeProblems(siteOf([]), createSection('text', {})), []);
  const site = siteOf([recipe({ steps: [], ingredients: '' })]);
  assert.ok(checkSite(site).some((x) => /add the steps/.test(x.message ?? x.text ?? JSON.stringify(x))));
});

test('the recipe blog starter is a complete, healthy site with data for search engines', async () => {
  assert.ok(STARTERS.recipes);
  const site = createStarter('recipes', 'The Table');
  assert.deepEqual(site.pages.map((p) => p.title), ['Home', 'Recipes', 'Seeded loaf', 'Olive bread', 'Sandwich plate', 'Shopping list']);
  assert.deepEqual(site.pages.flatMap((p) => p.sections).filter((s) => s.type === 'recipe').map((s) => s.image !== ''), [true, true, true], 'each recipe has a sample photo');
  const hero = site.pages[0].sections[0];
  assert.deepEqual(hero.buttons.map((b) => b.href), [`page:${site.pages[1].id}`, `page:${site.pages[5].id}`]);
  const problems = checkSite(site).filter((x) => x.level === 'error');
  assert.deepEqual(problems, []);
  const out = await buildSite(site, { read: async () => new Uint8Array([1]), siteUrl: 'https://cook.example/' });
  const text = (path) => String(out.files.get(path));
  const loaf = text('seeded-loaf/index.html');
  assert.equal(ld(loaf).find((d) => d['@type'] === 'Recipe').name, 'Seeded loaf');
  assert.match(loaf, /initRecipes\(window\)|assets\/site\.[a-f0-9]+\.js/);
  const script = [...out.files.keys()].find((k) => /^assets\/site\.[a-f0-9]+\.js$/.test(k));
  assert.match(text(script), /function initRecipes/);
  const css = [...out.files.keys()].find((k) => /\.css$/.test(k) && /recipe__card/.test(text(k)));
  assert.ok(css, 'the recipe styles ship with the site');
  const plain = normalizeSite({ pages: [{ title: 'Home', sections: [createSection('text', {})] }] });
  assert.ok(!buildCss(plain).includes('.recipe__card'), 'and only when a page has a recipe');
  assert.ok(!text(`index.html`).includes('data-recipe '));
});

test('recipes can be searched and translated like other words', () => {
  const site = siteOf([recipe({ heading: 'Tomato soup', ingredients: '1 egg', steps: [{ text: 'Stir slowly', image: '' }], story: 'Grandma’s story' })]);
  const found = searchIndex(site).find((x) => x.h === 'Tomato soup');
  assert.match(found.x, /Grandma’s story/);
  const keys = translatableStrings(site).map((x) => x.key.split('.').slice(1).join('.'));
  assert.ok(keys.includes('heading') && keys.includes('steps.0.text') && keys.includes('ingredients'));
  assert.ok(!keys.includes('servings') && !keys.includes('prepTime'), 'numbers are not for translating');
});

const page = (data) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

test('a pasted web page’s recipe data is read into the fields, and nothing else is trusted', () => {
  const found = parseRecipeText(page({
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'WebSite' }, {
      '@type': ['Recipe'], name: 'Pea &amp; ham <b>soup</b> &#233;&#x41;', description: 'Warm.', author: [{ '@type': 'Person', name: 'Sam' }, 'Lee'], datePublished: '2026-03-04T10:00',
      prepTime: 'PT15M', cookTime: 'PT1H10M', totalTime: 'P1DT1H', recipeYield: ['Serves 6', '6 servings'], recipeIngredient: ['2 cups peas', '1 ham&nbsp;hock'],
      recipeInstructions: [{ '@type': 'HowToSection', itemListElement: [{ '@type': 'HowToStep', text: 'Boil.' }] }, 'Blend.\nServe.', { name: 'Taste.' }, 5],
      nutrition: { '@type': 'NutritionInformation', servingSize: '1', calories: '200 kcal', saturatedFatContent: '1 g', other: { a: 1 } }, keywords: ['soup', 'quick'], recipeCategory: 'Dinner', recipeCuisine: { name: 'British' },
    }],
  }));
  assert.equal(found.heading, 'Pea & ham soup éA');
  assert.deepEqual([found.prepTime, found.cookTime, found.totalTime, found.servings, found.date, found.author, found.tags, found.course, found.cuisine], ['15', '70', '1500', '6', '2026-03-04', 'Sam, Lee', 'soup, quick', 'Dinner', 'British']);
  assert.equal(found.ingredients, '2 cups peas\n1 ham hock');
  assert.deepEqual(found.steps.map((x) => x.text), ['Boil.', 'Blend.', 'Serve.', 'Taste.']);
  assert.equal(found.nutrition, 'Calories: 200 kcal\nSaturated Fat: 1 g');
  assert.ok(!('image' in found), 'pictures are never copied');
  // Raw data, lists, odd values and pages with none.
  assert.equal(recipeFromPage(JSON.stringify([{ '@type': 'Thing' }, { '@type': 'Recipe', name: 'Bare', recipeYield: 'lots', datePublished: 'soon', recipeIngredient: 'one egg' }])).heading, 'Bare');
  assert.equal(recipeFromPage('{"@type":"Recipe","name":"Raw"}').heading, 'Raw');
  assert.equal(recipeFromPage('<script type="application/ld+json">{oops</script><script type="application/ld+json">{"@type":"Recipe","name":"After"}</script>').heading, 'After');
  assert.equal(recipeFromPage(page({ '@type': 'Article' })), null);
  assert.equal(recipeFromPage('{"@type":"Recipe"'), null);
  assert.equal(recipeFromPage('plain words'), null);
  assert.equal(recipeFromPage(undefined), null);
  assert.deepEqual(Object.keys(recipeFromPage('{"@type":"Recipe","name":"X","prepTime":"soon"}')), ['heading']);
});
