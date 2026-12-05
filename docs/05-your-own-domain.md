# Use your own domain

A domain is your own address, such as `rosasbakery.com`. It is optional. You pay
a yearly fee to a registrar. These steps use Cloudflare Registrar, which says it
sells at cost with no markup.

## 1. Buy the domain

1. Sign in at <https://dash.cloudflare.com> and open the **Register domains**
   page (under domain registration).
2. Search for the name, press **Purchase**, choose how to pay, and
   **Complete purchase**.
3. Use a real email address and answer any confirmation email, or the domain can
   be suspended. Keep auto-renew on so you do not lose your name.

Domains bought there use Cloudflare's name servers.

## 2A. If your website is on Cloudflare Pages

Open your project → **Custom domains** → **Set up a custom domain** → type your
domain → follow the prompts. Cloudflare adds the records and the security
certificate for you. Add both `yourname.com` and `www.yourname.com` if you want
both to work.

## 2B. If your website is on GitHub Pages

The quick way: in the editor open **Publish**, find **Put my website online**,
type your domain, and press **Use this domain**. It tells GitHub for you, lists
the records to add where you bought the domain, checks them, and switches on the
secure address when GitHub is ready. The manual steps below are the same thing
by hand.

**Tell GitHub first** (this prevents someone else claiming your domain):

1. Verify it: your GitHub picture → **Settings** → **Pages** → **Add a domain**.
   GitHub shows a TXT record. Add it in Cloudflare (**DNS** → **Records** →
   **Add record**), then press **Verify**. Keep the record.
2. In your repository: **Settings** → **Pages** → **Custom domain**, type your
   domain, **Save**.

**Then add these records in Cloudflare DNS.** For the plain address
(`@` means the domain itself):

| Type | Name | Content |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `yourname.github.io` (your username only, no repository name) |

Our advice: click each record's orange cloud so it turns grey (**DNS only**).
This lets GitHub create your security certificate without Cloudflare in the
middle. (GitHub's documentation does not cover Cloudflare's proxy.)

3. Wait. It is usually minutes but can take a day. Then tick **Enforce HTTPS** on
   the repository's Pages settings.

Compare these numbers with GitHub's current "custom domain" documentation before
you rely on them.

## The hands-off way: Lightpost Helper

Works with a domain from any company (GoDaddy, Namecheap, Squarespace, Porkbun,
Cloudflare and so on). It is a small desktop app for your own computer, with its own
window. It only talks to GitHub, Cloudflare and public DNS, with a key you paste for
that one run, and saves nothing. It shows itself in your computer's language (Chinese,
Japanese, German, French, Spanish, Korean, Portuguese or Italian) and in English
for any other.

The Helper is useful after setup too. **Open the editor** opens the full editor in a window of its own, and **Build and publish from a folder**
(choose the folder with a button) builds a folder of files (for example one an
assistant wrote for you), shows it to you in a preview window, and publishes it to your repository once you confirm.

1. Get the Helper for your system. On Windows, install it from the
   [Microsoft Store](https://apps.microsoft.com/detail/9PMPBWLH4X17) (the Store
   checks it and keeps it up to date). On a Mac or Linux, download the file from the Lightpost
   [releases page](https://github.com/blaineam/lightpost/releases) (names start
   with `lightpost-helper`): on a Mac, open the disk image and drag Lightpost Helper
   into Applications; on Linux, make the AppImage executable and open it.
   The Helper opens in its own window.
   *Another way on Windows:* the same program is on the releases page as
   `lightpost-helper-windows-x64.exe`, for anyone who prefers a plain file. Open it,
   and if Windows warns you the first time, choose **More info** then **Run anyway**.
2. Make your copy of Lightpost and a GitHub token with the two links, then paste
   them with your repository.
3. **Need a new domain?** Make a free Cloudflare account, add a card under
   Billing, make the Cloudflare token with the button, type the name you want
   and press **Find it**. It shows what is free and the price for a year (Cloudflare
   sells at cost, nothing added). Pick one, fill in who owns it, and press the
   button, which says exactly what you will be charged. The Helper buys it in
   your own name with auto-renew on, adds the DNS records, turns on hosting and
   the secure address, and gives you the address. Nothing to copy or paste.
4. **Already have a domain?** Choose that, type it, and press **Set it up**. It
   finds who runs your domain's settings and shows a short list of records to
   add there, with a **Copy** button for each and a link straight to that
   company's sign-in. You paste them in and leave the window open: it checks every
   few seconds and switches on the secure address by itself when they are right.

If your existing domain is at Cloudflare you can paste a Cloudflare token as well.
Then the records are added for you and there is nothing to copy.

Cloudflare's domain buying is still in beta and sells only some endings
(.com, .org, .dev and others; not every country ending). If a name is not offered,
buy it anywhere and use the second choice.

The Mac apps are signed and notarized by Apple, so they open without a warning, and the
Microsoft Store version needs no warning either. The plain Windows `.exe` on the releases page
and the Linux AppImage are not signed by a company your computer already knows, so you may be
warned the first time: choose **More info** then **Run anyway** on Windows.
The checksum file on the releases page lets you confirm the download.

After that, edit your website from anywhere at `https://your-domain/edit/`.
Paste your GitHub token there; nothing can be changed without it.

## 3. Tell Lightpost

In the editor: **Settings** → **Publishing** → **Your own domain**, type it (for
example `www.rosasbakery.com`), and **Publish**. This makes link previews, your
sitemap and QR codes use the new address. Make a new QR code before printing.

## Email at your domain

A website host does not give you an email inbox. Cloudflare's Email Routing can
forward `hello@yourname.com` to an inbox you already have.
