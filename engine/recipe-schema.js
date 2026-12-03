// The recipe blog sections, described once like every other section (schema.js adds them to
// SECTIONS) so the editor form, the file clean-up and the AI reference all come from here:
// one recipe, an index of recipes with search and filters, and a shopping list.

export const RECIPE_TYPES = ['recipe', 'recipeindex', 'recipelist'];

/** @param {object} k the field builders schema.js already has */
export function recipeSections({ text, area, rich, toggle, select, list, image, heading, intro }) {
  return {
    recipe: {
      label: 'Recipe', icon: 'coffee', description: 'A recipe with a photo, times, servings, ingredients, steps and notes. Visitors can scale it, switch units, cook with the screen awake, print it and save it. Search engines can show it as a rich result.',
      fields: [
        text('heading', 'Recipe name', { accent: true}),
        image('image', 'Photo of the finished dish', { help: 'Shown at the top, in search results and when the page is shared.' }),
        area('intro', 'Short description', { rows: 3 }),
        text('author', 'Who wrote it (optional)'),
        text('date', 'Date published (optional)', { placeholder: '2031-03-14', help: 'Year-month-day. Search engines use it, and the index shows the newest first.' }),
        text('prepTime', 'Preparation time, in minutes', { placeholder: '15' }),
        text('cookTime', 'Cooking time, in minutes', { placeholder: '30' }),
        text('totalTime', 'Total time, in minutes (optional)', { placeholder: '45', help: 'Left empty, it is the preparation and cooking time added together.' }),
        text('servings', 'How many servings', { placeholder: '4', help: 'A number. Visitors can change it, and the amounts change with it.' }),
        text('makes', 'What the servings are called (optional)', { placeholder: 'servings', help: 'For example “servings”, “cookies” or “slices”.' }),
        text('course', 'Course', { placeholder: 'Dinner', help: 'Used to find and group recipes. Several, separated by commas.' }),
        text('cuisine', 'Cuisine', { placeholder: 'Italian' }),
        text('diet', 'Diets it suits', { help: 'Vegetarian, vegan, gluten-free, dairy-free, halal, kosher, low-fat, low-calorie and low-salt are passed on to search engines.' }),
        text('tags', 'Other tags', { help: 'Several, separated by commas.' }),
        rich('story', 'Story before the recipe (optional)', { help: 'A few paragraphs, if you like. “Jump to recipe” skips past them.' }),
        area('ingredients', 'Ingredients', {
          rows: 10,
          help: 'One on each line, with the amount first (1 1/2 cups, 200 g, 2-3 cloves). A line starting with # is a group heading, like “# For the sauce”. Amounts and units are what the servings box and the unit switch change.',
        }),
        list('steps', 'Steps', 'step', [
          area('text', 'What to do', { rows: 3 }),
          image('image', 'A photo of this step (optional)'),
        ], { max: 60, help: 'Numbered for you. Or paste a whole recipe into “Paste a recipe” above.' }),
        rich('notes', 'Notes and tips (optional)'),
        area('nutrition', 'Nutrition (optional)', { rows: 5, help: 'One on each line, a name and an amount (“Fat: 9 g”). Calories, fat, saturated fat, carbohydrates, sugar, fibre, protein, sodium and cholesterol also go to search engines. Per serving.' }),
        toggle('scale', 'Let visitors change the number of servings', true),
        toggle('units', 'Let visitors switch between US and metric amounts', true),
        toggle('cook', 'Offer cook mode (large text, tick things off, screen stays awake)', true),
        toggle('shopping', 'Let visitors add it to a shopping list', true),
        toggle('favorite', 'Let visitors save it as a favourite on their device', true),
        toggle('print', 'Show a print button', true),
        toggle('feedback', 'Ask visitors to rate it and leave a comment (needs your own Lightpost server, Grow tab)', false),
      ],
      sample: {
        heading: 'Tomato *soup*',
        intro: 'A thick, sweet soup that is ready in half an hour.',
        prepTime: '10', cookTime: '25', servings: '4', course: 'Dinner', cuisine: 'Italian', diet: 'Vegetarian', tags: 'soup, quick',
        ingredients: '2 tbsp olive oil\n1 onion, chopped\n2 cloves garlic\n800 g canned tomatoes\n1 cup vegetable stock\nSalt and pepper',
        steps: [{ text: 'Warm the oil in a pot and cook the onion for five minutes.', image: '' }, { text: 'Add the garlic, tomatoes and stock. Simmer for twenty minutes.', image: '' }, { text: 'Blend until smooth and season to taste.', image: '' }],
      },
    },
    recipeindex: {
      label: 'Recipe index', icon: 'search', description: 'Cards for every recipe on your site, newest first. Visitors can search them and filter by course, cuisine, diet and tag, or show only their favourites.',
      fields: [
        heading, intro,
        select('columns', 'Columns on wide screens', [['3', 'Three'], ['2', 'Two'], ['4', 'Four']]),
        select('group', 'Group the cards', [['', 'Do not group them'], ['course', 'By course'], ['cuisine', 'By cuisine']], { help: 'Groups have their own headings, so they work without JavaScript.' }),
        select('sort', 'Order', [['newest', 'Newest first'], ['az', 'A to Z'], ['pages', 'The order of your pages']]),
        toggle('filters', 'Show a search box and filters', true),
        toggle('details', 'Show the times and tags on each card', true),
        toggle('describe', 'Show the short description on each card', true),
      ],
      sample: { heading: 'All the *recipes*' },
    },
    recipelist: {
      label: 'Shopping list', icon: 'cart', description: 'The shopping list visitors build from your recipes. It is kept on their own device, and they can tick, print or copy it.',
      fields: [
        heading, intro,
        toggle('merge', 'Add up the same ingredient from different recipes', true),
        toggle('plan', 'Show a week planner for the recipes on the list', false),
        text('empty', 'Words while the list is empty', { placeholder: 'Nothing here yet. Open a recipe and choose “Add to shopping list”.' }),
      ],
      sample: { heading: 'Your *shopping list*' },
    },
  };
}
