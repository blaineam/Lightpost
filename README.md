# Lightpost

**A free, open-source website builder that publishes fast, accessible, private
static websites. No server to run, no subscription.**

Pick what you want your website to do, choose a finished sample design, and make
it yours by clicking on the page and typing. Publish to GitHub Pages, Cloudflare,
Amazon S3, a USB stick or your own folder.

[**Try the editor**](https://wemiller.com/tools/lightpost/studio/) ·
[**Start here (no technical knowledge needed)**](docs/01-start-here.md) ·
[**Documentation**](https://wemiller.com/tools/lightpost/docs/) ·
[About](https://wemiller.com/tools/lightpost/)

## Build it with your AI

Already use an AI assistant that can work with files and run commands? Paste this:

```text
Clone https://github.com/blaineam/lightpost and follow AGENTS.md to build my website. Ask me your questions first.
```

It will interview you, build the site, check it for mistakes and show it to you.
It is told not to invent reviews, prices or facts, and to ask before anything is
published. Read what it writes before you publish. You can still change
everything yourself in the editor.

## What you get

| | |
|---|---|
| **Start from a goal** | Sell, get customers, promote a brand or album, get hired, grow fans, show work, share an event. Full sample sites and a "Make it yours" checklist. |
| **Edit on the page** | Click and type. Formatting toolbar. Unlimited undo that survives restarts. Named drafts. |
| **Holiday cheer** | Seasonal lights, drifting shapes and greetings, on a calendar or by hand. Visitors can switch it off. |
| **A front door for each page** | Give a product or event page its own style, menu and footer. |
| **Design that holds up** | 960 styles from 120 layouts with bundled fonts and artwork generated from your colours. Every text/background pair is derived and checked against WCAG AA, so colour choices cannot make text unreadable. Logos that would disappear get a backing. |
| **Sections** | Heroes, galleries, slideshows, before/after, parallax photos, cards, pricing, comparison tables, timelines, countdowns, sign-ups, catalogs with product pages, menus, FAQs, contact, résumé, media, HTML embeds and more. |
| **Selling** | Stripe, PayPal and other payment links. CSV product import/export. Encrypted digital downloads. |
| **Privacy and control** | Password-protected pages, unlisted pages, offline editing, sites that never go public. |
| **Growth** | Landing pages, funnels, campaign links, optional cookie-free analytics, search-console links, IndexNow. |
| **Scores** | Built-in accessibility, SEO, speed and best-practice checks with one-tap fixes. |
| **Extras** | Branded QR codes, business cards for print shops and Avery sheets, résumé builder with a writing coach and PDF export. |
| **A few questions to start** | An optional, skippable interview (what it is for, who for, its name, what you offer, how people reach you, whether visitors should book, answer a poll or sign in, the feel you like) that builds a starter site from your own words and invents nothing. |
| **Several languages** | Publish the same site in as many languages as you like, each at its own address (`/es/`, `/fr/about/`), with a language menu and the right tags for search engines. Translate in the editor, with a spreadsheet, or with machine drafts you review. See [More than one language](docs/18-more-than-one-language.md). |
| **Site search** | An optional search box on every page that looks through your public pages and products, in the browser, with nothing sent anywhere. See [Visitor tools](docs/14-visitor-tools.md). |
| **News and blog** | Posts with a page each, a feed, drafts and posts dated for later. |
| **Check-ups and updates** | A weekly check of your live site (links, pictures, certificate, domain renewal, sitemap, accessibility basics) that opens one plain-words GitHub issue and closes it when all is well. Updates arrive as a pull request that explains what changed and leaves your content alone. |
| **Languages** | Editor and built-in site wording in English, 简体中文, 日本語, Deutsch, Français, Español, 한국어, Português (Brasil) and Italiano. |

## Make your own website

New to domains and hosting? Use the **Lightpost Helper**: a small free program for your computer that
buys your domain, turns on free hosting and sets up the technical settings for you, step by step.
Get it from the editor's Publish tab: on Windows from the
[Microsoft Store](https://apps.microsoft.com/detail/9PMPBWLH4X17), on a Mac or Linux from the
[releases page](https://github.com/blaineam/lightpost/releases/latest) (which also has a plain Windows `.exe`). See
[your own domain](docs/05-your-own-domain.md). Or do it by hand:

1. Press **Use this template** → **Create a new repository** (Public).
2. In it: **Settings → Pages → Source: GitHub Actions**.
3. **Actions → Publish website → Run workflow**.
4. Add `edit/` to your site's address to open your editor.

Full walkthroughs: [GitHub](docs/02-publish-with-github.md) ·
[Cloudflare](docs/03-publish-with-cloudflare.md) ·
[Amazon S3](docs/04-publish-with-s3.md) ·
[Your own domain](docs/05-your-own-domain.md)

## Run it on your computer

Only [Node.js](https://nodejs.org) 20 or newer is needed. There is nothing to
install to build or edit a site.

```bash
node scripts/serve.mjs
```

Open <http://localhost:4173/studio/>.

## How it works

```
content/site.json + content/media/   your website (the only thing you own and edit)
engine/                              turns that into static HTML, CSS and a little JS
studio/                              the editor, which runs entirely in your browser
scripts/build.mjs                    the same engine, run by GitHub or Cloudflare
```

The editor's preview and your published site come from the same code. Publishing
from the browser uses GitHub's API with a token you create and limit to one
repository. There is no Lightpost server.

## Honest limits

- A static site cannot check payments, run a shopping cart, count stock or
  receive form messages without an outside service.
- Locked downloads and password pages are real encryption, but cannot stop a
  buyer or guest sharing what they unlocked. See
  [Selling](docs/07-selling.md) and [Private pages](docs/09-private-offline-advanced.md).
- Free GitHub Pages needs a public repository.
- Score numbers are Lightpost's own estimates, not Google Lighthouse. Automatic
  checks cannot prove a site is fully accessible.
- Several languages are supported, but you or a translator must write the
  translations. Machine drafts are marked until you review them, and anything
  left untranslated shows in your own language. Password pages exist in one
  language only. Sample website text and these guides are in English.
  Translations of the interface were produced by AI and have not been reviewed
  by native speakers; corrections are welcome.
- Site search runs in the visitor's browser over pages that are public. Hidden,
  private and locked pages are never searchable, and search matches words in
  the site's own language, not across translations.
- The weekly check-up and updates use GitHub. The check-up looks at your live
  site from outside, so it cannot see problems behind a password page.

## Documentation

[Start here](docs/01-start-here.md) ·
[Design, photos and video](docs/06-design-photos-video.md) ·
[Selling](docs/07-selling.md) ·
[Funnels and growth](docs/08-funnels-and-growth.md) ·
[Private, offline and advanced](docs/09-private-offline-advanced.md) ·
[Résumé and cards](docs/10-resume-and-cards.md) ·
[Troubleshooting](docs/11-troubleshooting.md) ·
[Developing](docs/DEVELOPING.md) ·
[Security](SECURITY.md) ·
[Changes](CHANGELOG.md)

## Licence

[AGPL-3.0-or-later](LICENSE), with an additional permission so that
**[the websites you build are yours](LICENSING.md)**. Bundled fonts are under the
SIL Open Font License.

## Code signing

The Windows Lightpost Helper is signed when released. Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See the [code signing policy](CODE_SIGNING.md).
