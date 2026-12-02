# Lightpost Pro

The hosted service around Lightpost: people subscribe, pick a domain name, design a
site and press Publish. We buy the domain for them (in their name, at Cloudflare's price
plus a margin), connect it and secure it, and the site is live on it. If they stop paying,
the site is paused (a plain "this site is paused" page) and comes back the moment they
renew. Nothing is deleted. There are no shared subdomains: every site has its own domain. The design is in [docs/pro/ARCHITECTURE.md](../docs/pro/ARCHITECTURE.md).

This folder is its own small program. It has no packages to install, runs on
Cloudflare Workers, and imports the same `engine/` that builds a site on a laptop.
It is the only code here that is about money and accounts. Keep it out of `engine/`
and `studio/` so those stay purely the open-source tool.

## What is built

| File | Job |
|---|---|
| `src/serve.js` | One Worker answers for every customer site. Looks the host up, checks the subscription, streams the file from R2. |
| `src/publish.js` | Builds the saved draft into a new version, then moves the live pointer. A failed build never changes a live site. Keeps 10 versions; rollback is a pointer change. |
| `src/api.js` | The control API: email sign-in, subscribe, create a site, save, upload, publish, roll back, Stripe webhook. |
| `src/domains.js` | Search, buy, connect, check, renew and transfer. Charges the card first and refunds if the registry says no. |
| `src/cloudflare.js` | Cloudflare as registrar (Registrar API) and edge (zone, Workers Custom Domains for apex and www, certificates). |
| `src/stripe.js` | Webhook check, Checkout and billing portal, and the off-session charge and refund for domains. |
| `src/plans.js` | Plan limits (sites, forms, requests) and Stripe status to site status. |
| `src/worker.js` | Cloudflare entry: app host goes to the API, every other host is a customer site. |

Not built yet: the hosted editor (a Pro storage adapter in `studio/`), bringing a
domain bought elsewhere, the forms backend and email-record setup (phases 3, 5, 6).

## Try it with no accounts

```bash
npm run test:pro
```

The tests use pretend KV, R2 and Stripe, and walk the whole path: sign in, subscribe,
create a site, publish, visit it, lapse, resume, roll back.

## Going live (things only you can do)

1. **Cloudflare.** One account does the domains, the zones and the serving. Put your
   billing profile and a default payment method on it (Registrar charges that card, at cost),
   accept the Domain Registration Agreement and set a default registrant contact in the
   dashboard. Create the bucket and namespace, and fill in `wrangler.toml`:
   ```bash
   npx wrangler r2 bucket create lightpost-sites
   npx wrangler kv namespace create META
   ```
   Make an API token with Registrar write, Zone edit and Workers write, and keep it for
   `CF_TOKEN`. The Registrar API is a **public beta**; check that your account can use it.
2. **Fonts.** The build needs the bundled typefaces. Upload them once, and again if
   `engine/fonts/` changes:
   ```bash
   for f in engine/fonts/*.woff2; do npx wrangler r2 object put "lightpost-sites/_engine/fonts/$(basename "$f")" --file "$f"; done
   ```
3. **Stripe.** Create three products with monthly (and optionally yearly) prices, put the
   price ids in `PRICES`, turn on the customer portal, and add a webhook endpoint
   `https://<APP_HOST>/webhooks/stripe` for `checkout.session.completed` and
   `customer.subscription.created`, `.updated` and `.deleted`. Turn on Stripe Tax.
4. **Mail.** Create a Resend account, verify the sending domain, and set `MAIL_KEY`
   and `MAIL_FROM`.
5. **Secrets and deploy.**
   ```bash
   cd pro
   npx wrangler secret put SECRET
   npx wrangler secret put STRIPE_SECRET
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   npx wrangler secret put MAIL_KEY
   npx wrangler secret put CF_TOKEN
   npx wrangler deploy
   ```
6. **App address.** Only the app host needs a DNS name of yours. Customer domains need none:
   Cloudflare makes their zones and records itself.

Prices, the plan limits in `src/plans.js`, and the grace period are decisions listed
in the architecture plan.

## How a domain is bought and kept

1. The customer types a name; we show what is free and the yearly price
   (Cloudflare's cost + `DOMAIN_MARGIN_PERCENT` + `DOMAIN_MIN_FEE_CENTS`).
2. We charge their saved subscription card once. If the card is declined nothing happens.
   If Cloudflare then refuses the registration, the charge is refunded.
3. We register it with the customer as registrant and auto-renew on, make the zone, and attach
   the Worker to the apex and `www` (Cloudflare adds the DNS records and certificate).
   `www` redirects to the plain name.
4. The editor polls `GET /api/sites/:id/domain` until it says `live`. If connecting hangs, the
   owner keeps the domain and `POST .../domain/retry` (or the next poll) finishes it.
5. About 30 days before expiry the owner is charged for the renewal, once; Cloudflare renews at
   its own cost on its own. If their subscription has lapsed, auto-renew is switched off so we
   never pay for a domain they stopped paying for. The domain stays theirs until it expires.

## Things to settle before real customers

These are real gaps or open questions, not polish:

- **Cloudflare's Registrar API is a beta.** It has no renew call, no transfer-code call, and no
  sandbox. Only a subset of endings (.com, .dev, .app and others; not .uk) can be bought through
  it, and premium names cannot. Renewal therefore rides on auto-renew.
- **Transfer-out is manual.** The code can only be created in Cloudflare's dashboard. The API route
  records the request in `transfer:<domain>` for you to handle, and tells the owner a code is
  coming. Cloudflare blocks transfers for 60 days after registration, and after a registrant change.
- **Reselling.** Cloudflare's agreement does not forbid registering for someone else, but it makes
  the account holder liable as holder of record and has no reseller programme. Ask Cloudflare in
  writing and have the terms reviewed before taking money. The customer is registrant on the record
  but cannot log in to manage it. If this turns out to be unworkable, the registrar adapter is the
  only part to replace (a reseller registrar such as Gandi fits behind the same calls).
- **Zones.** Each customer domain is a zone in your account. Cloudflare documents no per-account
  limit, but ask what to expect at hundreds or thousands.
- **Written from docs, not yet run.** These calls come from Cloudflare's and Stripe's published
  documentation and have never run against live accounts: the Workers Custom Domain attach call,
  the Registrar update call used for auto-renew, and which field Checkout fills with the saved
  card (the code tries the subscription, then the customer, then any card). Try one domain end to
  end with a real card before launch.

## Known limits of this first version

- Accounts and sites live in Workers KV, which is eventually consistent. That is fine for
  a private beta; move accounts to D1 before real volume (the data model is in the plan).
- Two people buying the same name in the same second could both reach the charge step; the
  registry refuses the second and that charge is refunded. D1 with a unique index tidies this.
- Paused sites keep their files forever for now. The 90-day deletion with two warning
  emails is not scheduled yet.
- No traffic metering or spend caps yet (phase 2 in the plan).
- Bringing a domain bought elsewhere is not built.
- Sign-in is by email link only. Passkeys and Apple or Google sign-in come later.
