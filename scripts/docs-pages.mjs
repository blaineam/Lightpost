// Every page of the documentation site: the written guides in docs/, and
// reference pages built from the same definitions the editor and the build use,
// so they cannot fall behind. Page text is Markdown.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { BACKGROUNDS } from '../engine/backdrops.js';
import { FAMILIES, PALETTES, STYLES, TAGS } from '../engine/catalog.js';
import { CHEER_EFFECTS, OCCASIONS } from '../engine/cheer.js';
import { FONT_PAIRS } from '../engine/fonts.js';
import { GOALS } from '../engine/goals.js';
import { LANGUAGES } from '../engine/i18n.js';
import { ICON_NAMES } from '../engine/icons.js';
import { LAYOUTS } from '../engine/layouts.js';
import { createSection } from '../engine/model.js';
import { PAGE_MENU_FIELDS, SECTIONS, STYLE_FIELDS } from '../engine/schema.js';
import { STARTERS } from '../engine/starters.js';
import { EYEBROWS, HEADLINE_SIZES, THEMES, TONES } from '../engine/theme.js';
import { reference } from './reference.mjs';
import { ENGINE_ROOT } from './build.mjs';

/** The left-hand menu, in order. */
export const GROUPS = [
  ['start', 'Start'],
  ['publish', 'Publish'],
  ['build', 'Build your site'],
  ['ai', 'Build with AI'],
  ['reference', 'Reference'],
  ['help', 'Help'],
  ['develop', 'Contribute'],
];

/** Written guides: [source file, page path, group, short summary]. Paths avoid the word "design". */
export const GUIDES = [
  ['docs/01-start-here.md', 'start/quick-start', 'start', 'Make and publish a website in about fifteen minutes, with no technical knowledge.'],
  ['docs/12-concepts.md', 'start/how-it-works', 'start', 'Sites, pages, sections, pictures, the editor and the build, explained in one sitting.'],
  ['docs/02-publish-with-github.md', 'publish/github-pages', 'publish', 'The recommended way: free hosting, edit from any device, one button to publish.'],
  ['docs/20-history-and-backup.md', 'publish/history-and-backup', 'publish', 'See what will change before publishing, restore earlier versions and back up your whole site.'],
  ['docs/03-publish-with-cloudflare.md', 'publish/cloudflare', 'publish', 'The quickest start: drag one file onto Cloudflare Pages.'],
  ['docs/04-publish-with-s3.md', 'publish/amazon-s3', 'publish', 'Host on Amazon Web Services with CloudFront.'],
  ['docs/05-your-own-domain.md', 'publish/your-own-domain', 'publish', 'Use an address like www.yourname.com.'],
  ['docs/06-design-photos-video.md', 'build/looks-photos-video', 'build', 'Styles, fine-tuning, photographs, video and per-page looks.'],
  ['docs/14-visitor-tools.md', 'build/visitor-tools', 'build', 'Site-wide search, a light and dark switch, copy buttons and more for your visitors.'],
  ['docs/13-holiday-cheer.md', 'build/holiday-cheer', 'build', 'Seasonal lights, falling snow, greetings and more, on a schedule or on demand.'],
  ['docs/17-contact-forms-maps-social.md', 'build/contact-maps-social', 'build', 'A form that opens the email app, form services, map links and embeds, and social profile icons.'],
  ['docs/18-more-than-one-language.md', 'build/more-than-one-language', 'build', 'Publish the site in several languages, with a switcher and search-engine links.'],
  ['docs/19-blog-and-news.md', 'build/news-and-blog', 'build', 'Posts with their own pages, a feed people can follow and the site search.'],
  ['docs/21-booking-and-events.md', 'build/bookings-and-events', 'build', 'Events with calendar files, appointments, RSVPs, tickets with check-in and a gift list.'],
  ['docs/21-polls-quizzes-and-games.md', 'build/polls-quizzes-and-games', 'build', 'Polls, quizzes, surveys, calculators, checklists, flashcards and small games, with results you can read and export.'],
  ['docs/23-recipe-blog.md', 'build/recipe-blog', 'build', 'Recipes with scaling, US and metric amounts, cook mode, print cards, an index with search, a shopping list and search-engine data.'],
  ['docs/22-members-and-accounts.md', 'build/members-and-accounts', 'build', 'Sign-in for visitors, pages and files for members, customer orders and subscriptions.'],
  ['docs/20-check-ups-and-updates.md', 'publish/check-ups-and-updates', 'publish', 'The weekly check of your live site, and updating Lightpost with a pull request you can read first.'],
  ['docs/07-selling.md', 'build/selling', 'build', 'Products, payment links and locked downloads.'],
  ['docs/08-funnels-and-growth.md', 'build/funnels-and-growth', 'build', 'Email sign-ups, countdowns, search engines and getting found.'],
  ['docs/09-private-offline-advanced.md', 'build/private-and-offline', 'build', 'Password pages, offline sites and advanced options.'],
  ['docs/10-resume-and-cards.md', 'build/resume-and-cards', 'build', 'Résumés, business cards and QR codes.'],
  ['AGENTS.md', 'ai/build-with-ai', 'ai', 'The instructions an AI assistant follows to build a site with Lightpost.'],
  ['docs/15-faq.md', 'help/faq', 'help', 'Short answers to the questions people ask most.'],
  ['docs/11-troubleshooting.md', 'help/troubleshooting', 'help', 'When something goes wrong.'],
  ['docs/16-glossary.md', 'help/glossary', 'help', 'The words Lightpost uses, in plain language.'],
  ['CHANGELOG.md', 'help/changelog', 'help', 'What changed, newest first.'],
  ['docs/DEVELOPING.md', 'develop/developing', 'develop', 'Run, test and change Lightpost itself.'],
  ['docs/edge-api.md', 'develop/edge-api', 'develop', 'The edge Worker for forms, sign-ups, visit counts and a help desk: endpoints, JSON, keys and limits.'],
];

const code = (value) => `\`${value === '' ? '""' : value}\``;
const keys = (object) => Object.keys(object).map(code).join(' ');
const escapeCell = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const KINDS = { text: 'text', textarea: 'text', markdown: 'Markdown', toggle: 'true or false', color: 'colour', link: 'link', image: 'picture id', video: 'video id', audio: 'audio id', select: 'choice', list: 'list', code: 'code', good: 'locked download' };

/** A table of fields. Nested lists get their own table under the heading. */
function fieldTable(fields) {
  const rows = fields.map((f) => {
    const kind = f.checkout ? 'payment link' : KINDS[f.type] ?? f.type;
    const choices = f.type === 'select' ? f.options.map(([v]) => code(v)).join(' ') : '';
    const note = [f.label, f.help, f.max ? `At most ${f.max}.` : ''].filter(Boolean).join('. ').replace(/\.\./g, '.');
    return `| ${code(f.key)} | ${kind} | ${escapeCell(choices)} | ${escapeCell(note)} |`;
  });
  const out = ['| Setting | Kind | Choices | What it does |', '|---|---|---|---|', ...rows];
  for (const f of fields) {
    if (f.fields?.length) out.push('', `**Inside ${code(f.key)},** each item has:`, '', fieldTable(f.fields));
  }
  return out.join('\n');
}

const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The default form of one section, as the editor adds it, without the random id. */
function example(type) {
  const { id, ...rest } = createSection(type);
  const trimmed = Object.fromEntries(Object.entries(rest).filter(([k, v]) => !(['tone', 'anchor', 'hidden', 'bgColor', 'bgImage', 'bgVideo', 'bgDesign', 'bgIcon', 'bgEffect', 'float', 'entrance', 'space', 'height', 'edge', 'align', 'eyebrow'].includes(k) && (v === '' || v === false || v === 'plain' || v === 'none' || v === 'link'))));
  return JSON.stringify(trimmed, null, 2);
}

function sectionPage(type, def) {
  return {
    path: `reference/sections/${type}`,
    title: `${def.label} (${type})`,
    group: 'reference',
    parent: 'reference/sections',
    summary: sentence(def.description),
    md: `# ${def.label} (\`${type}\`)

${sentence(def.description)}

In \`content/site.json\`, a section is an object with \`"type": "${type}"\` and the settings below.

## A starting point

\`\`\`json
${example(type)}
\`\`\`

## Settings

${fieldTable(def.fields)}

Every section also takes the [settings common to all sections](reference/common-settings.md): background, spacing, entrance, anchor and more.

## See also

[All sections](reference/sections.md) · [The site file](reference/site-file.md) · [Styles and layouts](reference/styles.md)
`,
  };
}

function referenceParts() {
  const full = reference();
  const between = (from, to) => {
    const start = full.indexOf(from);
    const end = to ? full.indexOf(to, start) : full.length;
    return full.slice(start + from.length, end).trim();
  };
  return {
    siteFile: between('## content/site.json', '## Links'),
    links: between('## Links', '## Every section'),
  };
}

function stylesPage() {
  const families = Object.entries(FAMILIES);
  const palettes = Object.entries(PALETTES);
  return {
    path: 'reference/styles',
    title: 'Styles',
    group: 'reference',
    summary: `${STYLES.length} ready-made styles: ${families.length} families, each in the palettes that suit it.`,
    md: `# Styles

Lightpost has ${STYLES.length} ready-made styles. A style is a **family** (the structure and feel: lettering, shapes, headers, cards) joined to a **palette** (the colours), written \`family--palette\`, for example \`broadsheet--ink\`. Set it in \`design.theme\`.

Colours are checked so text is always readable, whatever you pick. To search the library, use \`node scripts/ai.mjs styles dark food\`, or the **Styles** tab in the editor.

## Search words

${TAGS.map(code).join(' ')}

## Palettes

| Palette | Name | Mode | Main colour | Accent |
|---|---|---|---|---|
${palettes.map(([id, p]) => `| ${code(id)} | ${p.label} | ${p.mode} | ${code(p.primary)} | ${code(p.accent)} |`).join('\n')}

Each family below lists the palettes it comes in.

## Families

| Family | Name | What it is like | Words | Palettes |
|---|---|---|---|---|
${families.map(([id, f]) => `| ${code(id)} | ${f.label} | ${escapeCell(f.note)} | ${escapeCell((f.tags ?? []).join(', '))} | ${escapeCell((f.palettes ?? []).join(', '))} |`).join('\n')}

## Classic themes

The eleven original themes still work: ${keys(THEMES)}.

## Fine-tuning

These go over any style, in \`design\`:

| Setting | Choices |
|---|---|
| \`fonts\` | ${keys(FONT_PAIRS)} |
| \`corners\` | \`""\` \`sharp\` \`soft\` \`round\` |
| \`buttons\` | \`""\` \`solid\` \`outline\` \`soft\` |
| \`buttonSize\` | \`""\` \`compact\` |
| \`social\` | \`""\` \`round\` \`filled\` \`plain\` |
| \`motion\` | \`""\` \`none\` \`subtle\` \`lively\` |
| \`mode\` | \`""\` \`light\` \`dark\` \`auto\` |
| \`eyebrow\` | ${Object.entries(EYEBROWS).map(([k, v]) => `${code(k)} (${v})`).join(' ')} |
| \`type\` | ${Object.entries(HEADLINE_SIZES).map(([k, v]) => `${code(k)} (${v})`).join(' ')} |
| \`titles\` | \`""\` \`accent\` |
| \`light\` | \`""\` \`none\` |

See also [layout parts](reference/layouts.md) and [looks, photos and video](build/looks-photos-video.md).
`,
  };
}

function layoutsPage() {
  const axes = Object.entries(LAYOUTS);
  return {
    path: 'reference/layouts',
    title: 'Layout parts',
    group: 'reference',
    summary: 'Swap the opening, header, headings, frames, cards, rhythm and buttons of any style, one part at a time.',
    md: `# Layout parts

\`design.layout\` swaps one part of a style at a time over any style. Each part is one of a few choices. Leave a part out to keep the style's own.

\`\`\`json
"design": { "theme": "hearth--sage", "layout": { "headings": "ruled", "cards": "joined" } }
\`\`\`

${axes.map(([axis, { label, options }]) => `## ${label} (\`${axis}\`)

| Choice | What it looks like |
|---|---|
${Object.entries(options).map(([id, o]) => `| ${code(id)} | ${escapeCell(o.label)} |`).join('\n')}
`).join('\n')}
`,
  };
}

function commonSettingsPage() {
  const { links } = referenceParts();
  return {
    path: 'reference/common-settings',
    title: 'Settings every section shares',
    group: 'reference',
    summary: 'Background, spacing, entrance, anchors, links and highlighted words, which work on every section.',
    md: `# Settings every section shares

A section is \`{ "type": "…", …settings }\`. These work on all of them.

| Setting | Kind | Choices | What it does |
|---|---|---|---|
| \`anchor\` | text | | A name to link to, such as \`prices\`. A link to it is \`#prices\`. |
| \`hidden\` | true or false | | Keep the section in the file but out of the site. |
| \`tone\` | choice | ${TONES.map(code).join(' ')} | The background tone. |
${STYLE_FIELDS.map((f) => `| ${code(f.key)} | ${KINDS[f.type] ?? f.type} | ${f.type === 'select' ? escapeCell(f.options.map(([v]) => code(v)).join(' ')) : ''} | ${escapeCell([f.label, f.help].filter(Boolean).join('. '))} |`).join('\n')}

## Links

${links.replace(/^## /gm, '### ')}

## Highlighted words

Wrap words in a heading in \`*stars*\` to highlight them: \`"Pots made *slowly*"\`.

## A page's own style and menu

A page may have its own \`look\` and \`menu\`, to dress it differently from the rest of the site. See [a page's own style and menu](reference/page-style-and-menu.md).
`,
  };
}

function pageMenuPage() {
  return {
    path: 'reference/page-style-and-menu',
    title: 'A page’s own style and menu',
    group: 'reference',
    summary: 'Give one page its own look, menu and footer.',
    md: `# A page's own style and menu

Most sites use one style throughout. A page can break away: a product page, a landing page for a campaign, a private page.

## \`look\`

\`look\` is \`null\` (follow the site) or an object that overrides some of the site's \`design\`:

\`\`\`json
"look": { "theme": "midnight--ink", "mode": "dark", "corners": "round" }
\`\`\`

It takes \`theme\`, \`layout\`, \`mode\`, \`fonts\`, \`corners\`, \`buttons\`, \`motion\`, \`eyebrow\`, \`type\`, \`titles\`, \`light\` and \`colors\`, with the same choices as [styles](reference/styles.md).

## \`menu\`

\`menu\` is \`null\` (use the site's header and footer) or an object:

${fieldTable(PAGE_MENU_FIELDS)}

Visitors always keep a way back to the home page. Password-protected pages may have their own look but not their own menu, because a menu would give away what the page contains.

In the editor: open a page, then **This page's own style** and **This page's own menu and footer**.
`,
  };
}

function sectionsIndex() {
  const entries = Object.entries(SECTIONS);
  return {
    path: 'reference/sections',
    title: 'Sections',
    group: 'reference',
    summary: `The ${entries.length} kinds of section you can put on a page.`,
    md: `# Sections

A page is a list of sections. There are ${entries.length} kinds. Each page here lists every setting, with a starting point you can copy.

| Section | Type | Good for |
|---|---|---|
${entries.map(([type, def]) => `| [${def.label}](reference/sections/${type}.md) | ${code(type)} | ${escapeCell(sentence(def.description))} |`).join('\n')}

Settings that work on every section (background, spacing, entrance) are on [one shared page](reference/common-settings.md).
`,
  };
}

function siteFilePage() {
  const { siteFile } = referenceParts();
  return {
    path: 'reference/site-file',
    title: 'The site file',
    group: 'reference',
    summary: 'Everything in content/site.json: meta, brand, design, header, footer, pages and media.',
    md: `# The site file

A Lightpost site is one file, \`content/site.json\`, and the pictures in \`content/media/\`. The editor writes it; you can also write it by hand or have an AI assistant write it. \`node scripts/ai.mjs check\` tells you about any setting Lightpost would ignore.

${siteFile.replace(/^```\n/, '```json\n').replace(/^# /gm, '## ')}

## A small complete example

\`\`\`json
{
  "version": 1,
  "meta": { "name": "Juniper Studio", "description": "Small-batch pottery made by hand.", "language": "en" },
  "design": { "theme": "hearth--sage", "type": "calm" },
  "pages": [
    {
      "id": "home",
      "title": "Home",
      "sections": [
        { "type": "hero", "layout": "center", "heading": "Pots made *slowly*", "text": "New pieces on the first Friday of the month.", "buttons": [{ "label": "Say hello", "href": "#contact", "style": "primary" }] },
        { "type": "contact", "anchor": "contact", "heading": "Say *hello*", "email": "studio@juniper.example" }
      ]
    }
  ]
}
\`\`\`

Next: [sections](reference/sections.md), [styles](reference/styles.md), [layout parts](reference/layouts.md).
`,
  };
}

function artPage() {
  return {
    path: 'reference/icons-and-backgrounds',
    title: 'Icons and backgrounds',
    group: 'reference',
    summary: 'The built-in icon names and animated or painted section backgrounds.',
    md: `# Icons and backgrounds

## Backgrounds

Set \`bgDesign\` on a section to one of: ${keys(BACKGROUNDS)}. Choose \`icons\` and set \`bgIcon\` to scatter an icon. A picture or video background (\`bgImage\`, \`bgVideo\`) takes the place of these.

## Icons

Use these names wherever a field asks for an icon:

${ICON_NAMES.map(code).join(' ')}
`,
  };
}

function cheerPage() {
  return {
    path: 'reference/holiday-occasions',
    title: 'Holiday occasions and effects',
    group: 'reference',
    summary: 'The seasons and holidays built into holiday cheer, and its falling effects.',
    md: `# Holiday occasions and effects

Used by \`cheer.items[].id\` and \`cheer.items[].effect\`. See the [holiday cheer guide](build/holiday-cheer.md).

## Occasions

| Id | Occasion | When | Greeting | Effect |
|---|---|---|---|---|
${Object.entries(OCCASIONS).map(([id, o]) => `| ${code(id)} | ${o.label} | ${o.when} | ${escapeCell(o.greeting)} | ${code(o.effect)} |`).join('\n')}

## Effects

${Object.entries(CHEER_EFFECTS).map(([id, label]) => `- ${code(id)}: ${label}`).join('\n')}
`,
  };
}

function startersPage() {
  return {
    path: 'reference/goals-and-starters',
    title: 'Goals, designs and starters',
    group: 'reference',
    summary: 'Every goal and ready-made sample site you can start from.',
    md: `# Goals, designs and starters

\`node scripts/ai.mjs start --goal ID --design ID --name "Name"\` writes a complete sample site, ready to edit.

## Goals and their sample sites

${GOALS.map((g) => `### ${g.label} (${code(g.id)})

${sentence(g.note)}

| Design id | Name | What it is |
|---|---|---|
${g.designs.map((d) => `| ${code(d.id)} | ${d.label} | ${escapeCell(sentence(d.note))} |`).join('\n')}
`).join('\n')}

## Starters

\`start --starter ID\` begins from a plainer starting point: ${keys(STARTERS)}.
`,
  };
}

function languagesPage() {
  return {
    path: 'reference/languages',
    title: 'Languages',
    group: 'reference',
    summary: 'The editor and the words on your published site are available in nine languages.',
    md: `# Languages

The editor, and the small pieces of wording Lightpost puts on a published site (search, buttons, greetings), are available in:

| Code | Language |
|---|---|
${LANGUAGES.map(([c, n]) => `| ${code(c)} | ${n} |`).join('\n')}

Sites can also be published in 28 more languages, including right to left ones (Arabic, Hebrew, Persian, Urdu): set the site's language in \`meta.language\`, and add more with [more than one language](build/more-than-one-language.md). Your own words are yours to write in any language; Lightpost does not translate them. To correct or add a translation, edit \`translations/<code>.json\` and run \`node scripts/build-locales.mjs\`.
`,
  };
}

function cliPage() {
  return {
    path: 'reference/command-line',
    title: 'Command line',
    group: 'reference',
    summary: 'Every command: start, photo, styles, reference, check, tidy, build and the local editor.',
    md: `# Command line

Needs only Node.js 20 or newer. Nothing to install.

| Command | What it does |
|---|---|
| \`node scripts/ai.mjs goals\` | Lists goals and the sample site designs for each. |
| \`node scripts/ai.mjs start --goal ID --design ID --name "Name"\` | Writes a complete sample site in \`content/\`. |
| \`node scripts/ai.mjs start --starter ID --name "Name"\` | Starts from a plainer starter. |
| \`node scripts/ai.mjs photo PATH --id ID --alt "What it shows"\` | Adds a picture and removes its hidden location and camera details. |
| \`node scripts/ai.mjs styles [words]\` | Searches the [style library](reference/styles.md). |
| \`node scripts/ai.mjs reference\` | Prints every section and setting. |
| \`node scripts/ai.mjs translate CODE\` | Lists the texts a language still needs, as JSON. With \`--apply FILE\`, adds translations from a file, marked as drafts. See [more than one language](build/more-than-one-language.md). |
| \`node scripts/ai.mjs check\` | Finds mistakes before you build. |
| \`node scripts/ai.mjs tidy\` | Deletes pictures nothing uses. |
| \`npm run build\` | Writes the website to \`dist/\`. |
| \`npm start\` | Builds, serves, watches and opens the editor. |
| \`node scripts/docs.mjs\` | Builds this documentation site. |

\`start\` will not replace real work unless you add \`--force\`.

## check

\`check\` lists **errors**, which you must fix, and **warnings**, which you should fix or knowingly keep. It catches settings Lightpost would silently ignore, so run it after every edit. \`npm run build\` still succeeds when content has mistakes, so \`check\` is the gate before publishing.

## photo

\`photo\` copies a JPEG, PNG or WebP into \`content/media/\`, reads its size, and cuts out the hidden details cameras add (place, time, device). Do not copy picture files in by hand.

## Environment

- \`E2E_PORT\`: the port the test server uses (tests only). Unset, it is 4188 on CI and a port between 4200 and 4899 worked out from the folder's path elsewhere, so checkouts side by side do not collide.
- The editor stores nothing on a server. Work is saved in the browser, or in your repository when you connect GitHub.
`,
  };
}

function home(pages) {
  return `# Lightpost documentation

Lightpost is a free, open-source website builder. You point, click and type; it publishes a fast, accessible website to GitHub Pages, Cloudflare or Amazon S3. No code, no subscriptions, no tracking.

This documentation is for people who have never made a website, for people who like to see the settings, and for AI assistants asked to build a site for someone.

## Where to begin

| I want to… | Start with |
|---|---|
| Make a website today | [Quick start](start/quick-start.md) |
| Understand how it all fits | [How Lightpost works](start/how-it-works.md) |
| Have an AI build my site | [Build with AI](ai/build-with-ai.md) |
| Look up a setting | [The site file](reference/site-file.md) or [Sections](reference/sections.md) |
| Pick a style | [Styles](reference/styles.md) |
| Fix a problem | [Troubleshooting](help/troubleshooting.md) |

## For AI assistants

Fetch [llms.txt](llms.txt) for a map of this site, or [llms-full.txt](llms-full.txt) for all of it in one plain-text file. Every page is also available as Markdown by replacing the trailing slash with \`.md\`. The rules for building a site are in [Build with AI](ai/build-with-ai.md); read them first.

## All pages

${GROUPS.map(([id, label]) => `### ${label}\n\n${pages.filter((p) => p.group === id && !p.parent).map((p) => `- [${p.title}](${p.path}.md): ${p.summary}`).join('\n')}`).join('\n\n')}
`;
}

/** Reads one written guide. */
async function guide(root, [file, path, group, summary]) {
  let md = await readFile(join(root, file), 'utf8');
  const title = /^#\s+(.+)$/m.exec(md)?.[1]?.replace(/`/g, '') ?? path;
  // The changelog's own heading would repeat the page title.
  if (file === 'CHANGELOG.md') md = md.replace(/^# Changes\s*\n/, '# Changelog\n');
  return { path, title: file === 'CHANGELOG.md' ? 'Changelog' : title, group, summary, md, source: file };
}

export async function pages(root = ENGINE_ROOT) {
  const written = await Promise.all(GUIDES.map((g) => guide(root, g)));
  const reference_ = [
    siteFilePage(), sectionsIndex(), ...Object.entries(SECTIONS).map(([type, def]) => sectionPage(type, def)), commonSettingsPage(), pageMenuPage(),
    stylesPage(), layoutsPage(), artPage(), cheerPage(), startersPage(), languagesPage(), cliPage(),
  ];
  const all = [...written, ...reference_];
  const order = new Map(GROUPS.map(([id], n) => [id, n]));
  const guideOrder = new Map(GUIDES.map((g, n) => [g[1], n]));
  const referenceOrder = ['reference/site-file', 'reference/sections', 'reference/common-settings', 'reference/page-style-and-menu', 'reference/styles', 'reference/layouts', 'reference/icons-and-backgrounds', 'reference/goals-and-starters', 'reference/holiday-occasions', 'reference/languages', 'reference/command-line'];
  const rank = (p) => (p.group === 'reference' ? (p.parent ? 1000 + Object.keys(SECTIONS).indexOf(p.path.split('/').pop()) : referenceOrder.indexOf(p.path)) : guideOrder.get(p.path) ?? 0);
  all.sort((a, b) => order.get(a.group) - order.get(b.group) || rank(a) - rank(b));
  const index = { path: '', title: 'Lightpost documentation', group: 'start', summary: 'Everything about building a website with Lightpost, for people and for AI assistants.', md: home(all), home: true };
  return [index, ...all];
}
