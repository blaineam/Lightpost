# More than one language

Show the same website in several languages. Visitors choose theirs from a menu at the top, and search engines are told which page is which.

## Add a language

In the editor, open **Settings → Languages**, choose **Add a language**, then write each text in it. Texts you leave empty show in your own words, so you can translate a little at a time.

- Your site's own language is set under **About your site**. It stays at the usual addresses.
- Each added language gets its own folder: `/es/`, `/fr/about/`, `/pt-BR/`. Every page is published in every language.
- A menu with the languages' own names (Español, Français, 日本語) appears in the header. It works without scripts.
- The small words Pathlight adds itself (search, buttons, directions, greetings) switch language too, in [nine languages](reference/languages.md); other languages show them in English.

## What gets translated

Everything you can click and type on a page: headings, paragraphs, buttons, questions and answers, steps, card text, product names and descriptions, plus each page's title and search description, the header button, the banner, the bottom bar and the footer line. **Picture descriptions** (alt text) for the pictures your site uses are translated too, so blind visitors hear them in their own language; pictures marked decorative have none.

Left in your own language, on purpose:

- **Contact details and prices** (email, phone, map position, product prices).
- **Answers in comparison tables** that use the words yes and no.
- Anything inside a custom HTML section.
- **Password-protected pages**: they exist in one language only, and every language links to it.

Every product page exists in every language, at the same address in each (`/es/product/mug/`), so a product keeps one address even when its name is translated.

## Getting help from a translator

In the **Translate** view, **Download spreadsheet** saves a `.csv` file with one row per text: where it is, what it is, your original, and an empty **translation** column. A translator fills in that last column in any spreadsheet app. **Import spreadsheet** reads it back, matching rows by the `key` column, so do not change or delete that column. Rows with an empty translation are skipped, so importing never erases what you already wrote, and rows that do not match this site are reported and skipped. Importing can be undone.

Or write or paste each text in the **Translate** view. It lists the texts in the order they appear on the site, with your original beside each box. Keep words in `*stars*`: they are highlighted. If you use a translator or a machine translation, read it over before you publish; the check marks languages that are still partly empty.

## Right to left languages

Arabic (`ar`), Hebrew (`he`), Persian (`fa`) and Urdu (`ur`) are written from right to left. Add one like any other language, or write your whole site in one (**Settings → About your site**). Pathlight then:

- sets `dir="rtl"` on the page and loads a small extra stylesheet that mirrors what has to change: spacing, borders, rounded corners, positions, shadows and arrows (a button's → becomes ←). Left-to-right pages never load it.
- keeps letters joined: spacing between letters is switched off for Arabic, Persian and Urdu, and slanted text is shown upright, because neither suits those scripts.
- keeps slideshows, the before-and-after slider and the moving word band working in one direction, with their words still reading right to left.
- reverses the arrow keys for tabs and the photo viewer.
- shows the built-in words (search, menu, buttons, greetings) in **Arabic and Hebrew**. Persian and Urdu show them in English until someone adds them.

Mixed text works: English names and numbers inside Arabic sentences sit in the right order, as in any browser. Check how a line that mixes the two ends, since a full stop can land on the wrong side when a sentence ends in English.

## Choosing the visitor's language

When a visitor's device is set to a language you offer, Pathlight can help them find it. Choose under **Settings → Languages → When a visitor's device uses another language**:

- **Offer it with a small notice** (the default). A small bar, written in their language, says the page is also available there, with a button to go and a button to stay. It shows once a visit and does not move anyone by itself, so it is kind to search engines.
- **Switch them automatically.** A first-time visitor arriving from elsewhere goes straight to their language, once. Someone already browsing your site is never moved.
- **Do nothing.** Only the menu.

A visitor's own choice, from the menu or the notice, always wins and is remembered on their device only. Nothing is sent anywhere. Languages are matched by region too (a device set to Portuguese from Portugal gets Brazilian Portuguese if that is what you have), `no` and `nn` match Norwegian, and Simplified and Traditional Chinese are never offered for each other.

## Machine drafts

**Draft the empty ones** (in the Translate view) fills every empty text using your browser's own translator. It runs on your device, so your words are not sent to anyone; the first time you use a language the browser may need to download it. Chrome on a computer has this today, and other browsers are adding it. If yours cannot, use the spreadsheet or an AI assistant.

- Drafts are marked **Draft** and noted by the check until you read them. Typing in a draft marks it read; **Mark all as reviewed** marks the lot.
- Drafting never replaces a text you wrote, and one **Undo** takes a whole batch away.
- Texts with links are left for you, since a translator would change the addresses. Words in `*stars*` lose their stars in drafts, so add them back where you want a highlight.
- Machine drafts are a start. Names, jokes, prices and anything legal deserve a person who speaks the language.

An AI assistant working on your repository can do the same with `node scripts/ai.mjs translate es` (the texts still to translate, as JSON) and `node scripts/ai.mjs translate es --apply es.json` (adds its answers as drafts). It will ask you to read them over.

## For search engines

When your site has a public address, every page gets a `hreflang` link to its twins, with your own language as the default, and the sitemap lists every version. Search is built separately for each language. A translated page is only indexed if it has real translated text, so translate the title and description of each page you want people to find.

## In the site file

```json
{
  "meta": { "language": "en" },
  "languages": ["es", "fr"],
  "translations": {
    "es": {
      "page.home.title": "Inicio",
      "s_hero.heading": "Hecho a *mano*",
      "s_hero.buttons.0.label": "Ver más",
      "site.footer.text": "Hecho con cariño"
    }
  }
}
```

A key is where the text lives: a section id and its setting (`<section id>.items.0.title`), a page (`page.<page id>.title`, `.seoTitle`, `.description`) or the whole site (`site.header.ctaLabel`, `site.footer.text`, `site.banner.text`). Unknown keys are ignored, so a translation can only replace text that exists. The [reference](reference/site-file.md) lists the settings.

## Not yet

- Languages written right to left (Arabic, Hebrew) are not offered: they need their own layout.
- Translating the answers in comparison tables, and the words inside a custom HTML section.
- Machine drafts in browsers that have no built-in translator.
- The built-in words in Persian and Urdu (English until then).
