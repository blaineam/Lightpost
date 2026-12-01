# How Porchlight works

Everything in Porchlight comes down to a few ideas. Once you know them, the editor, the settings and the command line all make sense.

## One file and a folder of pictures

A website is described by **one file**, `content/site.json`, and the pictures, videos and sounds in `content/media/`. That is all of it. The editor writes the file for you as you click and type; an AI assistant or a person with a text editor can write it directly. Nothing about your site lives on a Porchlight server, because there is no Porchlight server.

> **Tip:** Because the site is only a file and a folder, you can keep it in a Git repository, back it up by copying it, and move it between hosts whenever you like.

## Pages and sections

A site is a list of **pages**. The first page is your home page. Each page has a title, an address (its *slug*) and a list of **sections**, stacked from top to bottom.

A section is one block of the page: a welcome banner, some words, a photo gallery, a price list, a contact form. There are [28 kinds](reference/sections.md). You add them, reorder them, hide them and delete them. Every section can have its own background, spacing and entrance.

## Style, layout and fine-tuning

How the site looks is separate from what it says.

- A **style** is a family (lettering, shapes, headers, cards) in a palette (colours), such as `broadsheet--ink`. There are [960](reference/styles.md).
- A **layout part** swaps one piece of a style, such as the headings or the cards, without changing the rest. See [layout parts](reference/layouts.md).
- **Fine-tuning** adjusts light or dark, lettering, corners, buttons and motion.
- A page can have its **own look and menu** when it should feel different.

Whatever you choose, Porchlight checks every text and background pairing and adjusts colours so text stays readable.

## Pictures are owned media

Pictures you add are copied into your site, resized into several sizes, and stripped of hidden location and camera details. Each has an **alt** description for people who cannot see it. Sample photos that come with the designs are copied in the same way, so replacing them is just replacing a picture.

## The editor and the build

There are two programs, and both are plain files you can read.

| | What it does | When it runs |
|---|---|---|
| **The editor** (`studio/`) | A visual page you click and type on. Saves your site to your browser, or to your GitHub repository. | In your browser. |
| **The build** (`scripts/build.mjs`) | Turns `site.json` and your pictures into the finished website in `dist/`: HTML, one small style sheet, one small script, resized pictures, a sitemap and search data. | On your computer with `npm run build`, or automatically on GitHub when you publish. |

The editor and the build share the same engine (`engine/`), so what you see in the editor is what the build makes.

## What gets published

The finished site is **static**: ordinary files that any host can serve. There is no database to break and no server to patch. A published site has no tracking and loads no third-party scripts unless you add one. Optionally the editor itself is published at `/studio/` so you can edit from any device; it holds none of your private data.

## Where it can live

| Host | Cost | Good for |
|---|---|---|
| [GitHub Pages](publish/github-pages.md) | Free | Editing from any device with one-button publishing. Recommended. |
| [Cloudflare Pages](publish/cloudflare.md) | Free | The quickest start: drag one file. |
| [Amazon S3](publish/amazon-s3.md) | Pay as you go | People who already use AWS. |
| Offline | Free | A site you never put online. See [private and offline](build/private-and-offline.md). |

## Privacy and safety

- **Passwords and paid downloads** are encrypted in the editor. Editing the JSON cannot protect a page.
- **Secrets** (passwords, API keys, tokens) never go in `site.json`. `node scripts/ai.mjs check` looks for them.
- A published site's repository may be public. Assume everything you put in it can be seen.

## Next

- Make a site: [quick start](start/quick-start.md).
- Look something up: [the site file](reference/site-file.md).
- Ask an AI to do it: [build with AI](ai/build-with-ai.md).
