# Private pages, offline use and advanced options

## Unlisted pages

Left out of menus, your sitemap and search engines. **Not secret:** anyone with
the address can open it, and the text is readable in a public repository.

## Password-protected pages

Page settings → **Protect with a password** (at least 10 characters; several
unrelated words work well).

- The page's words and links are encrypted **before anything is saved or
  published**, including in your repository, drafts and backups.
- To edit it later you type the password. **There is no reset.** Forgotten means
  lost.
- Undo history is not saved to disk while your site has private pages.

Limits, please read:

- **Photos, videos and files used only on that page are encrypted too**, with
  their names and descriptions. They appear after the password is typed.
  Anything you **also use on a public page** (or as your logo) stays public:
  upload a separate copy for the private page if that matters.
- The computer you edit on still has your original files.
- Pages locked with an earlier version keep readable photos until you unlock
  them and publish again; the check-up warns you.
- Big videos take longer to open, because the whole file is decrypted first.
- The page's name and address stay readable.
- Anything published **before** you added the password may remain in your
  repository's history.
- Someone can download the encrypted page and guess passwords for as long as
  they like, so a weak password is not safe.
- Custom HTML embeds are left off private pages.

This suits family details or a client preview. It is not suitable for medical,
financial or legally protected information.

## Drafts and undo

Undo has no limit and survives closing the browser. **Drafts** (Publish tab) are
named copies. Only what is on screen gets published.

## Using Porchlight without the internet

**In your browser:** after you have opened the editor once from your website, it
works offline in that browser, and you can install it like an app if your browser
offers that. Publishing needs a connection.

**On your own computer:** install [Node.js](https://nodejs.org), download your
repository, and run:

```bash
node scripts/serve.mjs
```

Open <http://localhost:4173/studio/>. The **Publish** tab shows **Save to this
folder**, which writes straight into the `content` folder. No packages need to be
installed, and the preview server only answers your own computer.

## A website that is never public

**Publish** → **Download for offline viewing**. Unzip and open `index.html`.
Share it on a USB stick or a shared drive, or put the files on a private web
server at home or at work. Password pages and locked downloads need to be served
from a web address (`localhost` or `https`).

## Editing the file by hand

Your whole site is `content/site.json` plus `content/media/`. It is safe to edit;
Porchlight cleans up anything it does not recognise.

## Custom HTML embeds

For booking or other widgets. The code runs only on the published site, inside a
**sandbox** that cannot read your page or your saved sign-in. The editor shows a
placeholder and never runs it. Some widgets refuse to work in a sandbox; link to
the service instead. Only paste code from services you trust.

## Custom CSS and JavaScript

**Settings** → **Advanced**. You must type a confirmation.

> **This can break your website.** It can undo the layout, contrast, motion and
> security protections. Custom JavaScript runs on the same web address as your
> editor, so a malicious script could read your saved GitHub token and take over
> your site. Never paste code you do not fully trust. Consider switching off
> "Keep the editor on my site" and editing from a separate copy.

The editor never runs your JavaScript, so you can always remove a broken script.
You can also restore an earlier version. Outside web addresses must be listed
before your code may load them. Custom JavaScript is never added to password or
unlock pages.
