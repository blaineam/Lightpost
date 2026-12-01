# Visitor tools

Small helpers for the people who visit your site. Each is optional, needs no account, and sends nothing to any third party.

## Site-wide search

Add a search box to the top of every page. It looks through the words of your public pages and your products' own pages, and shows the best matches first.

**Turn it on:** in the editor, **Settings → Top of the page → Add a search box**. Optionally show the word "Search" and a `/` shortcut.

In the site file:

```json
"header": { "search": true, "searchPill": true }
```

How it behaves:

- Visitors press **/** (or tap the box) and type. Results appear as they type.
- A match in a **title** ranks above a match in the body. Each result shows a line from the page with the matched words in bold.
- **Arrow keys** move through the results, **Enter** opens the best one, **Escape** closes the box.
- Several words must all appear. Words match at the start or in the middle of a word.
- **Hidden pages** (unlisted, private, locked) are never put in the search data, so they can never be found, even by looking at the files.
- The search data is built when you publish, as one small file the browser fetches only when someone opens search. Nothing is sent anywhere.

Search is written in the site's own language. Its few words ("Search this site", "3 results") are available in [nine languages](reference/languages.md).

## Light and dark switch

Let visitors choose between a light and a dark look. Their choice stays on their own device.

```json
"header": { "themeSwitch": true }
```

In the editor: **Settings → Top of the page → Let visitors switch between light and dark**. Text and backgrounds are checked in both modes, so everything stays readable.

## Copy buttons

A call to action can show a box with something to copy, such as a promo code, an email address or a wallet address, with a **Copy** button. Set `copyText` on the section; `copyLabel` and `copyNote` change the button and the line under it.

## Gallery helpers

A gallery can start with the first 8 to 24 photos and show a **Show all photographs** button, and can group photos by category with buttons above them.

## Pages with their own menu

A page with its own menu leaves the site's search and light/dark switch out, unless you tick **Show the site's search and light/dark switch** in that menu. See [a page's own style and menu](reference/page-style-and-menu.md).
