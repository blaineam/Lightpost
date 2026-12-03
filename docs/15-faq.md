# Frequently asked questions

## Is Lightpost really free?

Yes. It is open source under the AGPL-3.0 licence. Hosting on GitHub Pages or Cloudflare Pages is free. A custom domain name costs what your registrar charges, usually about ten to twenty dollars a year.

## Do I need to know how to code?

No. You click on words and type, and add sections from a menu. The command line and the site file are for people who want them.

## Where is my website stored?

In **your** GitHub repository, in your Cloudflare project or Amazon account, or on your own computer. Lightpost has no server holding your data.

## Can I edit from my phone?

Yes, if you [publish with GitHub](publish/github-pages.md). The editor is published with your site (open `/edit/`), so any device you sign in on can edit it.

## Will it work without internet?

Yes. The editor works offline once loaded, and you can build a site that is [meant to be used offline](build/private-and-offline.md).

## Does it track my visitors?

No. A site has no analytics or third-party scripts unless you add them. Search, the light/dark switch and holiday cheer all run in the visitor's own browser.

## Can I sell things?

Yes. Add a shop section with products and link each to a checkout from your own Stripe, PayPal or similar account. See [selling](build/selling.md). Lightpost never touches the money.

## Can I protect a page with a password?

Yes. The page is encrypted before it is published, so the words are not in the files. Set it up in the editor; editing the JSON cannot protect a page. See [private and offline](build/private-and-offline.md).

## Is the site accessible?

Lightpost is tested against accessibility rules on every change: contrast, keyboard use, screen readers and reduced motion. You still need to describe your pictures and write clear words; `check` and the **Scores** tab remind you.

## Which languages are supported?

The editor and the small words on your site are available in [nine languages](reference/languages.md). You write your own content in any language.

## Can an AI build my site?

Yes. Give your assistant the repository and ask it to follow [Build with AI](ai/build-with-ai.md). It asks you questions, writes the site file, and runs `check` before anything is published. You approve every word.

## How do I get the latest version?

Open your repository's **Actions** tab, choose **Update Lightpost**, and press **Run workflow**. It opens a pull request that lists what is new, tells you whether your website still builds, and leaves your `content/` folder untouched. Press **Merge** to accept it or **Close** to skip it. If something looks wrong afterwards, press **Revert** on the merged pull request. The editor also shows a quiet note in Publish and Settings when a newer version exists. See [Check-ups and updates](20-check-ups-and-updates.md).

## Where do I report a problem?

On the [issue tracker](https://github.com/blaineam/lightpost/issues). For something that is not working yet, see [troubleshooting](help/troubleshooting.md) first.
