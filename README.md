<p align="center">
  <a href="https://wemiller.com/tools/lightpost/"><img src="docs/readme/icon.png" width="128" height="128" alt="Lightpost's icon, a small street lamp"></a>
</p>

<h1 align="center">Lightpost</h1>

<p align="center"><b>A small light for your corner of the web.</b></p>

<p align="center">
  <a href="https://wemiller.com/tools/lightpost/studio/"><img src="docs/readme/open.png" height="44" alt="Open Lightpost in your browser"></a>&nbsp;
  <a href="https://wemiller.com/tools/lightpost/docs/start/quick-start/"><img src="docs/readme/guide.png" height="44" alt="Read the beginner's guide"></a>&nbsp;
  <a href="https://wemiller.com/tools/lightpost/"><img src="docs/readme/website.png" height="44" alt="See more on the website"></a>
</p>

<p align="center">
  <img src="docs/readme/hero.webp" width="100%" alt="The Lightpost editor with a café website open, next to a candle shop, a band's page and a photographer's site on a phone">
</p>

Somebody you know needs a website. A bakery, a band, a wedding. They don't want to learn what a build pipeline is, and they definitely don't want another monthly bill for a page that says when the shop opens.

Lightpost is for them. Say what the site is for, pick a finished design, then click the words and type. That's the editing. What comes out is a fast, plain website that belongs to you.

## What it's like

- **You start with something good.** There are 24 finished sample sites with real photos and sensible words, and 960 styles to dress them in.
- **It's hard to make ugly.** Pick any colors you like. Lightpost works out the text shades and checks that people can read them.
- **It does the serious jobs too.** A product catalog with Stripe or PayPal links, a blog, password pages, a résumé that saves as a PDF, business cards, QR codes.
- **It speaks nine languages.** So can your site.
- **It knows when it's Christmas.** Lights, falling snow and a greeting can come and go with the seasons. Visitors can turn them off.
- **It tells you what it can't do.** There's no shopping cart and no stock counting, for example. [The long tour](docs/about/LONG-TOUR.md) has the honest list, and everything else.

## Free, and yours

The editor is free, and you don't need an account to build. Your site is a folder of plain files that you can host for free on GitHub Pages or Cloudflare, or take anywhere else. If you'd rather not think about hosting, [Lightpost Hosted](https://lightpost.wemiller.com/) is an optional paid service. Accounts there are approved by hand for now.

## Getting online

The **Lightpost Helper** is a small free program that sets up your address and hosting, one plain question at a time. Get it for Windows from the [Microsoft Store](https://apps.microsoft.com/detail/9PMPBWLH4X17), or for Mac and Linux from the [releases page](https://github.com/blaineam/lightpost/releases/latest).

Prefer to do it by hand? Follow the steps for [GitHub](docs/02-publish-with-github.md), [Cloudflare](docs/03-publish-with-cloudflare.md) or [Amazon S3](docs/04-publish-with-s3.md).

## Or hand it to your AI

If your AI assistant can read files and run commands, paste this:

```text
Clone https://github.com/blaineam/lightpost and follow AGENTS.md to build my website. Ask me your questions first.
```

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer, and nothing else.

```sh
git clone https://github.com/blaineam/lightpost.git
cd lightpost
node scripts/serve.mjs
```

Then open http://localhost:4173/studio/. [Developing Lightpost](docs/DEVELOPING.md) shows the way around the code.

## Lend a light

Bugs, ideas and pull requests are all welcome, and so are better translations. [Open an issue](https://github.com/blaineam/lightpost/issues), or read [how to contribute](CONTRIBUTING.md) first. We keep things friendly here, and the [code of conduct](CODE_OF_CONDUCT.md) says how. For a security problem, please use **Report a vulnerability** on the Security tab.

## License

Lightpost's code is free software under the [GNU AGPL, version 3 or later](LICENSE), with an extra permission so that [the websites you build are yours](LICENSING.md). Read it, learn from it, change it and share it, as long as you pass the same freedoms on.

The name, icon and artwork stay with Lightpost, and [TRADEMARKS.md](TRADEMARKS.md) explains what that means for a fork. The bundled fonts are under the SIL Open Font License.

## Code signing

The Windows Lightpost Helper is signed when released. Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See the [code signing policy](CODE_SIGNING.md).

<p align="center"><sub>Made by <a href="https://wemiller.com">Blaine Miller</a>, along with <a href="https://wemiller.com/apps/">a whole family of apps</a>.</sub></p>
