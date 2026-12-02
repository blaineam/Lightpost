# Building a website with Lightpost (instructions for AI assistants)

Someone has given you this repository and asked you to build their website.
Lightpost turns one file, `content/site.json`, and the pictures in
`content/media/` into a fast, accessible static website. You write that file.
You need Node.js 20 or newer. Nothing has to be installed.

## Rules

1. **Ask before you build.** Get the answers below. Ask a few at a time, in
   plain words. Offer sensible choices to someone who is unsure.
2. **Never invent facts.** No made-up reviews, quotes, customers, prices,
   numbers, awards, qualifications, addresses or opening hours. If you have no
   real content for a section, leave the section out and say so. You may draft
   wording from what they told you, and you must show it to them.
3. **Use only pictures they give you** or ones they approve and are allowed to
   use. Sample photos are placeholders: replace or remove them. Add pictures
   with `node scripts/ai.mjs photo`, which removes hidden location data. Do not
   copy picture files in by hand.
4. **Use sections, not code.** Do not write HTML, CSS or JavaScript, and leave
   `custom` empty, unless they ask and understand it can break their site.
5. **Change only `content/`.** `engine/`, `studio/` and `scripts/` are the
   program; the Update action replaces them.
6. **No secrets.** Never put passwords, keys or tokens in any file. Password
   pages and paid downloads are encrypted by the editor, so ask the owner to set
   those up there (`npm start`). Editing JSON cannot protect a page.
7. **Publishing is the owner's decision.** Assume the repository and website are
   public. Ask before you push, publish, create accounts or buy anything.
   Domains and payment accounts are theirs to create.

## What to ask

1. What should the website do for them? (sell, get customers, promote a brand,
   get hired, grow an audience, release music, show work, share an event, or
   just a page of links)
2. What is it called, and in one sentence, what is it?
3. What is the one thing a visitor should do? (call, book, buy, email, follow)
4. What words, links and prices do they already have? Ask them to paste them.
5. Which photos can they share, and what is in each one?
6. A logo or favourite colours? A website whose feel they like? Light or dark?
7. Which language is the site in?
8. Where should it live? A free GitHub Pages address is the simplest.

## Steps

```bash
node scripts/ai.mjs goals
node scripts/ai.mjs start --goal customers --design restaurant-farmstand--terracotta --name "Their Name"
node scripts/ai.mjs photo ~/Pictures/shopfront.jpg --id shopfront --alt "The green shopfront on Elm Street"
node scripts/ai.mjs check
npm run build
npm start
```

- `start` writes a complete sample site. It will not replace real work unless you
  add `--force`; ask first.
- Replace every sample word and photo. Delete sections they do not need.
- `check` lists errors (fix them all) and warnings (fix them, or tell the owner
  why not). It catches settings Lightpost would silently ignore, so **run it
  after every edit**.
- When you have finished replacing pictures, `node scripts/ai.mjs tidy` deletes
  the ones nothing uses, including unused samples. It only touches
  `content/media/`. The repository may be public, so ask first if any unused
  picture is the owner's own.
- `npm run build` writes the website to `dist/`. **It still succeeds when the
  content has mistakes**, printing them as it goes. `check` is the gate: do not
  call the site ready until `check` reports no errors.
- `npm start` opens the editor with a live preview, where the owner can click any
  words and change them. Give them the address it prints. If you can take
  screenshots, look at every page at phone width and desktop width before you
  say it is ready.

Every section, field, style and option is listed in
[docs/ai/reference.md](docs/ai/reference.md). Read it before editing.

## Translating the site

If the owner wants more than one language, ask which, then:

```bash
node scripts/ai.mjs translate es              # JSON: the texts still to translate
node scripts/ai.mjs translate es --apply es.json
```

Write `es.json` as the list the first command printed, with a `translation` added
to each item (or as `{ "key": "text" }`). Translate every text you are given,
keeping the meaning, tone and any `*starred*` words. Do not translate links,
prices or names of products. Texts with a link in them are not listed: leave
them. Everything you add is marked as a **draft**; tell the owner to read the
drafts over in the editor (Settings, Languages) before publishing, or use
`--reviewed` only when they have. See [docs/18-more-than-one-language.md](docs/18-more-than-one-language.md).

## Selling things

A product's buy button needs an `https://` payment link from the owner's own
Stripe, PayPal or similar account (see
[docs/07-selling.md](docs/07-selling.md)).
It cannot be an email address. To take orders by email or phone instead, use a
`plans` section, or any button, with a `mailto:` or `tel:` link.

## A small complete example

```json
{
  "version": 1,
  "meta": { "name": "Juniper Studio", "description": "Small-batch pottery made by hand.", "language": "en" },
  "design": { "theme": "hearth", "layout": { "headings": "left" }, "type": "calm" },
  "brand": { "colors": { "primary": "#7a3b2e" } },
  "pages": [
    {
      "id": "home",
      "title": "Home",
      "sections": [
        { "type": "hero", "layout": "center", "heading": "Pots made *slowly*", "text": "New pieces on the first Friday of the month.", "buttons": [{ "label": "Say hello", "href": "#contact", "style": "primary" }] },
        { "type": "cards", "heading": "What I make", "items": [{ "icon": "coffee", "title": "Mugs", "text": "Wide handles, glazed inside and out." }] },
        { "type": "contact", "anchor": "contact", "heading": "Say *hello*", "email": "studio@juniper.example" }
      ]
    }
  ]
}
```

## Designing well

- Pick one style that suits them, then change little. Lightpost keeps text
  readable whatever colours you choose.
- Lead with their best photo and one clear sentence. One main button per screen.
- Short sections. Vary them: words, pictures, cards, a quote only if it is real.
- Give every picture a description. Write a `description` for each page.
- A link page is one `links` section. A product page can have its own `look` and
  `menu`.

## Handing over

Tell them, plainly: what you built, what you wrote yourself that they should
check, what is still missing, and how to change it later (the editor, or by
asking you). For publishing, follow
[docs/01-start-here.md](docs/01-start-here.md) with them.
