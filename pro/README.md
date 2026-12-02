# Lightpost Pro

The hosted service around Lightpost: people subscribe, design a site and press
Publish. The site is live at `name.<your domain>`. If they stop paying, the site is
paused (a plain "this site is paused" page) and comes back the moment they renew.
Nothing is deleted. The design is in [docs/pro/ARCHITECTURE.md](../docs/pro/ARCHITECTURE.md).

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
| `src/stripe.js` | Webhook signature check and the Checkout and billing-portal calls. |
| `src/plans.js` | Plan limits (sites, custom domain, custom HTML) and Stripe status to site status. |
| `src/worker.js` | Cloudflare entry: app host goes to the API, every other host is a customer site. |

Not built yet: the hosted editor (a Pro storage adapter in `studio/`), custom
domains, buying domains, the forms backend and email-record setup (phases 3 to 6).

## Try it with no accounts

```bash
npm run test:pro
```

The tests use pretend KV, R2 and Stripe, and walk the whole path: sign in, subscribe,
create a site, publish, visit it, lapse, resume, roll back.

## Going live (things only you can do)

1. **Cloudflare.** Put a domain for the sites (a separate one such as `example.site`,
   so customer pages never share cookies with your own site) on Cloudflare. Create the
   bucket and namespace, and fill in `wrangler.toml`:
   ```bash
   npx wrangler r2 bucket create lightpost-sites
   npx wrangler kv namespace create META
   ```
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
   npx wrangler deploy
   ```
6. **DNS.** A wildcard record `*` for the sites domain, proxied, plus the app host.

Prices, the plan limits in `src/plans.js`, and the grace period are decisions listed
in the architecture plan.

## Known limits of this first version

- Accounts and sites live in Workers KV, which is eventually consistent. That is fine for
  a private beta; move accounts to D1 before real volume (the data model is in the plan).
- A claimed subdomain is checked then written, so two people racing for the same name in
  the same second could collide. D1 with a unique index fixes this.
- Paused sites keep their files forever for now. The 90-day deletion with two warning
  emails is not scheduled yet.
- No traffic metering or spend caps yet (phase 2 in the plan).
- Sign-in is by email link only. Passkeys and Apple or Google sign-in come later.
