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

## 3. Tell Lightpost

In the editor: **Settings** → **Publishing** → **Your own domain**, type it (for
example `www.rosasbakery.com`), and **Publish**. This makes link previews, your
sitemap and QR codes use the new address. Make a new QR code before printing.

## Email at your domain

A website host does not give you an email inbox. Cloudflare's Email Routing can
forward `hello@yourname.com` to an inbox you already have.
