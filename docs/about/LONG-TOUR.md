<p align="center">
  <img src="../img/poster.png" alt="Lightpost: a small light for your corner of the web. Sample websites for a shop, a photographer and a wedding, next to the editor's goal picker." width="100%">
</p>

# Lightpost, the long tour

The readme is for people in a hurry. This is for the ones who made tea first.

## What it feels like

You open the editor and it asks what your website should do: sell things, bring
in customers, show your work, get you hired, share an event. Each answer comes
with real sample sites, with real photos and real sentences, plus a "Make it
yours" checklist so you know which placeholder words to swap out first.

Not sure where to start? There's a short, skippable interview. You say what it's
for, who it's for, what it's called, what you offer, how people reach you. It
builds a starter site out of your own words and invents nothing.

Then you just edit the page. Click a headline and type. Select a word and a
toolbar appears. Undo goes back as far as you like, even after you close the
tab, and you can keep named drafts if you want to try something bold.

## Some things you can make

**A little shop.** A catalog with search and a page for each product. Paste in
Stripe or PayPal payment links, or import your products from a spreadsheet.
Sell a PDF or a song as an encrypted download.

**A site in more than one language.** Publish the same site in as many languages
as you like, each at its own address (`/es/`, `/fr/about/`), with a language
menu and the right tags for search engines. Translate in the editor, in a
spreadsheet, or take machine drafts and review them.

**A holiday glow-up.** Seasonal lights, drifting shapes and greetings, switched
on by a calendar or by hand. Visitors can turn it off.

**A page that stays between friends.** Password-protected pages, unlisted pages,
sites you edit offline, sites that never go public at all.

**A funnel.** Landing pages, campaign links, a sign-up that gives something
away, optional cookie-free analytics.

**The paper stuff.** Branded QR codes, business cards for print shops and Avery
sheets, and a résumé builder with a writing coach and a PDF export.

There's also a blog with a feed and posts scheduled for later, site search that
runs in the visitor's own browser, a front door of its own for any page that
deserves its own style, and 960 styles built from 120 layouts, with the fonts
and artwork bundled so nothing loads from anywhere else. The editor and the
site's built-in wording come in English, 简体中文, 日本語, Deutsch, Français,
Español, 한국어, Português (Brasil) and Italiano.

Colours are the part that can't go wrong on you: every
text and background pair is derived and checked against WCAG AA, and a logo that
would vanish into its background gets a backing. Lightpost also scores every
page for accessibility, SEO, speed and best practices, and offers a one-tap fix
for most of what it finds.

## Putting it on the internet

Domains and hosting are where most people get stuck, so there's help. The
**Lightpost Helper** is a small free program for your computer that buys your
domain, turns on free hosting and sets up the technical settings, one step at a
time. Find it on the editor's Publish tab: on Windows from the
[Microsoft Store](https://apps.microsoft.com/detail/9PMPBWLH4X17), on a Mac or
Linux from the [releases page](https://github.com/blaineam/lightpost/releases/latest),
which also has a plain Windows `.exe`. More in
[your own domain](../05-your-own-domain.md).

Prefer to do it by hand? It's four short steps on GitHub:

1. Press **Use this template**, then **Create a new repository** (Public).
2. In it: **Settings → Pages → Source: GitHub Actions**.
3. **Actions → Publish website → Run workflow**.
4. Add `edit/` to your site's address to open your editor.

You can also publish to Cloudflare, to Amazon S3, to a USB stick or to any
folder. The walkthroughs: [GitHub](../02-publish-with-github.md) ·
[Cloudflare](../03-publish-with-cloudflare.md) ·
[Amazon S3](../04-publish-with-s3.md) ·
[Your own domain](../05-your-own-domain.md)

Once you're live, a weekly check-up looks at your site from the outside (links,
pictures, certificate, domain renewal, sitemap, accessibility basics). It opens
one plain-words GitHub issue when something needs you and closes it when all is
well. Lightpost updates arrive as a pull request that explains what changed and
leaves your content alone.

## What's inside

```
content/site.json + content/media/   your website (the only thing you own and edit)
engine/                              turns that into static HTML, CSS and a little JS
studio/                              the editor, which runs entirely in your browser
scripts/build.mjs                    the same engine, run by GitHub or Cloudflare
```

The editor's preview and your published site come from the same code, so what
you see is what you get. Publishing from the browser uses GitHub's API with a
token you create and limit to one repository.

## Where it's honest about its limits

A static site is wonderfully simple, and simple has edges.

- It can't check payments, run a shopping cart, count stock or receive form
  messages without an outside service.
- Locked downloads and password pages use real encryption, but nothing can stop
  a buyer or a guest from sharing what they unlocked. See
  [Selling](../07-selling.md) and [Private pages](../09-private-offline-advanced.md).
- Free GitHub Pages needs a public repository.
- The scores are Lightpost's own estimates, not Google Lighthouse, and automatic
  checks can't prove a site is fully accessible.
- Other languages need someone to write them. Machine drafts are marked until you
  review them, and anything left untranslated shows in your own language.
  Password pages exist in one language only. The sample website text and these
  guides are in English. The interface translations were produced by AI and have
  not been reviewed by native speakers, so corrections are very welcome.
- Site search only covers public pages, in the visitor's browser, and matches
  words in the site's own language, not across translations.
- The weekly check-up and the updates run on GitHub. The check-up sees your site
  from outside, so it can't see behind a password page.

## More reading

[Developing](../DEVELOPING.md) ·
[Design, photos and video](../06-design-photos-video.md) ·
[Selling](../07-selling.md) ·
[Funnels and growth](../08-funnels-and-growth.md) ·
[Private, offline and advanced](../09-private-offline-advanced.md) ·
[Résumé and cards](../10-resume-and-cards.md) ·
[More than one language](../18-more-than-one-language.md) ·
[Visitor tools](../14-visitor-tools.md) ·
[Troubleshooting](../11-troubleshooting.md) ·
[Security](../../SECURITY.md) ·
[Changes](../../CHANGELOG.md)

The poster at the top of this page is made by `scripts/poster/build-poster.mjs`
from real screenshots of the editor and of sites built with it, so it can be
remade whenever the designs change.
