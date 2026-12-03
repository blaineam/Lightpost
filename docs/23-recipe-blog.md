# A recipe blog

Lightpost can run a recipe blog: a page for each recipe, an index with search and filters, and tools for the people who cook from it. You build it in the editor with plain words, with no code. Every recipe reads, prints and shows up in search engines without JavaScript. The script only adds the extras.

The quickest start is the **Recipe blog** starting point (a home page, an index, three sample recipes and a shopping list page). Or press **+ New recipe** beside **+ New page** to add a page that holds one recipe, or **Add a section** and choose **Recipe**, **Recipe index** or **Shopping list**.

| Section | What it is |
|---|---|
| **Recipe** | One recipe: photo, times, servings, ingredients in groups, numbered steps with optional photos, notes and nutrition |
| **Recipe index** | Cards for every recipe on your site, with search and filters |
| **Shopping list** | The list visitors build from your recipes |

## Writing a recipe

Give each recipe its own page (**+ New recipe**). In the form:

- **Recipe name, photo and short description.** The photo is what search engines and social sites show, so choose a good one and describe it for people who cannot see it.
- **Times and servings.** Write minutes ("15"). The total is the preparation and cooking time added up, unless you write your own. Servings is a number ("4"); **What the servings are called** can be "cookies" or "slices".
- **Course, cuisine, diets and tags.** Separate several with commas. They are what visitors filter by in the index.
- **Story before the recipe.** Optional. A visitor who just wants the recipe uses **Jump to recipe**, which skips past it.
- **Ingredients.** One on each line, amount first: `1 1/2 cups flour`, `200 g butter`, `2-3 cloves garlic`, `1 egg`. A line starting with `#` is a group heading, like `# For the sauce`.
- **Steps.** One box for each step, numbered for you, each with an optional photo.
- **Notes and tips** and **Nutrition** (a name and an amount on each line, per serving).

### Paste a whole recipe

Under **Paste a recipe**, paste plain text from a note, an email or another page and press **Fill in the fields**. Lightpost reads the name; "Prep time", "Cook time", "Total time" and "Serves", "Makes" or "Yield" lines; headings such as **Ingredients**, **Instructions**, **Method**, **Notes** and **Nutrition**; numbered or plain steps; and group headings like "For the sauce:". With no headings at all, the first run of amounts becomes the ingredients and the paragraphs after it the steps. **Import from a web page.** You can also paste the source of a web page you have the right to use (in a browser: view source, select all, copy). Most recipe sites publish their recipe as structured data, and Lightpost reads it into the same fields: name, description, author, date, times, servings, course, cuisine, tags, ingredients, steps and nutrition. Nothing is fetched from the internet, and pictures are never copied: add your own photo. Please write in your own words, or ask the author, before publishing someone else's recipe.

It fills only what it finds, shows a message you can **Undo**, and under **How your ingredients are read** shows what it made of each line, so you can see what the servings box will change.

## What visitors can do

These all need JavaScript and are switched on with the toggles in the form. Without JavaScript the recipe is simply the page, which prints well.

- **Change the servings.** The amounts follow. Fractions stay fractions (1 ½ cups), "2 eggs" becomes "3 eggs", and ranges stay ranges (2–3 cloves). Lines with no amount ("salt to taste") stay as written.
- **US or metric.** Cups, spoons and ounces become millilitres and grams, and back. Visitors choose **As written**, **US** or **Metric**, and the choice is remembered on their device. Counted things (cloves, cans, slices) and pinches are scaled but never converted.
- **Cook mode.** Large text, nothing else on the page, a tick box beside each ingredient and step, and the screen kept awake where the browser allows it (it says when it cannot). **Escape** or **Leave cook mode** goes back.
- **Shopping list.** **Add to shopping list** adds the recipe at the servings shown. A visitor can add several recipes; the same ingredient is added up. They can tick items, copy the list, print it or clear it. Tick **Show a week planner** on the shopping list section and visitors can give each day of the week one of the recipes on their list (kept on their device, and printed with the list). Add a **Shopping list** section on a page of its own (the starter has one) and every recipe links to it; without one the list shows at the bottom of the recipe. It is kept in the visitor's browser only. Nothing is sent to anyone.
- **Favourites.** **Save as a favourite** is kept on the visitor's device. In the index they can show only their favourites.
- **Print.** **Print recipe** prints just the recipe card: no menu, header, footer, story or comments, with the ingredients and steps side by side so a recipe fits one page.

## The index

A **Recipe index** lists every recipe on your site that is not hidden, private or locked. Choose the order (newest first by date, A to Z, or your page order), how many columns, and whether to **Group the cards** by course or cuisine. The groups are real headings, so they work without JavaScript. With JavaScript, visitors also get a search box (it looks through names, descriptions, tags and ingredients) and course, cuisine, diet and tag filters, with a count announced for screen readers.

## Search engines and sharing

For each recipe Lightpost writes the structured data (schema.org `Recipe`) that search engines use to show a recipe with its photo and times: name, photo, description, author, date, preparation, cooking and total time, servings, course, cuisine, keywords, diets, every ingredient, every step (with its photo) and nutrition. It comes from the same fields the page shows, so the two never disagree. It is written when you give the site its web address in the publish settings. The page also gets Open Graph tags (type "article", and the recipe photo as the picture).

Lightpost never writes ratings into that data. Making up star ratings is against the search engines' rules. When a recipe has no author, the site's name is given as the author, which search engines recommend. The **check-up** warns when a recipe is missing its photo, ingredients or steps, or has a date that is not year-month-day, and suggests adding a preparation or cooking time and, if you list nutrition, the calories. Those are what search engines ask for before they show a recipe with its photo, times and calories.

## Ratings and comments (optional)

Tick **Ask visitors to rate it and leave a comment** and the recipe gets a small form: one to five stars, a name and a comment. It needs your own Lightpost server (see *Contact forms, maps and social*) and works like any other form there: the answers arrive in your **Inbox** under the name `recipe-` followed by the section's id, with the recipe's name, and you can download them. Comments are not shown on the page, so there is nothing to moderate. Everything else works without a server.

## Languages, accessibility and phones

Every word the page shows (labels, buttons, messages) is translated into your site's other languages. The tools are real buttons and form controls with labels, the servings box is a number field, the unit switch and cook mode say whether they are on, changes are announced politely, and the page respects "reduce motion" (nothing moves). Done things are struck through as well as dimmed, and a chosen unit is bold and underlined, so colour is never the only sign. On phones the tools wrap, buttons are at least 44 pixels high and the ingredients sit above the steps.

## What it does not do

- It does not convert "a can of tomatoes" or other things with no weight or volume in the line. Oven temperatures such as "350°F" follow the US and metric buttons, rounded to the nearest 5; where you wrote both ("220°C (425°F)"), your own words stay.
- Scaling changes the number in front of each line. A step that says "add half the butter" is not rewritten.
- The shopping list adds up lines that have the same words and the same unit. "1 cup milk" and "250 ml milk" stay as two lines.
- Favourites and the shopping list live in one browser on one device, so they are not shared between a phone and a laptop.
