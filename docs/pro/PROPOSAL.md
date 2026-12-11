# Lightpost paid options: proposal (needs the owner's yes)

Status: **proposal, 2026-12-10. No billing is built until this split is confirmed.**

## The rule that does not change

Core editing and do-it-yourself publishing are free forever and stay open source (AGPL): the editor in
the browser (`studio/`), the engine, building a site, and publishing to your own GitHub, Cloudflare or
S3 account. Anything paid is optional, fairly priced, and says so (the support note, in nine languages,
`engine/support-note.js`). Open source does not mean unpaid: people pay for convenience and for us to
run things, never for the code.

## What is paid

| | Free | Lightpost Helper Plus | Lightpost Hosted |
|---|---|---|---|
| Editor, engine, all layouts/styles, AI helper, backups | yes | yes | yes |
| Publish to your own GitHub / Cloudflare / S3 | yes | yes | yes |
| Run the edge Worker yourself (documented, `scripts/helper-edge.mjs`, `docs/edge-api.md`) | yes | yes | n/a |
| Helper desktop app: open a folder, preview, build, publish | yes | yes | yes |
| Helper one-click edge Worker deploy and updates into your Cloudflare account | no | yes | n/a |
| Helper domain set-up and renewal reminders, scheduled publishing, edge dashboard | no | yes | yes |
| We store your project and sign you in with a passkey | no | no | yes |
| One-click publish to our storage on `yourname.lightpost.site` | no | no | yes |
| Your own domain (Cloudflare for SaaS), certificates handled | no | no | 1 domain included |
| Managed edge Worker (forms, sign-ups, visits, help desk) with no Cloudflare account | no | no | yes |

Why this split: the owner's direction is that the desktop apps carry the subscription. The Helper's
safe, free core (open, preview, build, publish by yourself) stays free so the app is never a trial.
Plus is the convenience layer for people who already have a Cloudflare account but do not want to
touch Wrangler. Hosted is the only thing that costs us money to run (storage, bandwidth, certificates,
the shared Worker), so it is the only recurring-cost product. The Helper source stays AGPL; anyone may
build it themselves, and the pricing says so plainly.

## Price (US dollars; store local prices follow the usual tiers)

- **Helper Plus**: $2.99 a month or $24.99 a year, or **$59.99 lifetime**. Lifetime exists because
  the rule says every subscription gets one and Plus has no running cost to us.
- **Hosted**: $6 a month or $60 a year (includes Plus). **No lifetime**: it carries real, ongoing
  hosting cost, so a one-time price would be unfair to us or to the next customer. Needs the owner's
  explicit OK because of the lifetime rule (the Miller Suite is also subscription-only).
- Hosted includes 5 GB of site storage, 100 GB a month of traffic, 1 custom domain; extra domains
  $2 a month each. Beyond quotas: sites keep serving, we ask politely, no surprise charges.
- Free trial: 14 days of Hosted, no card, then the site stays up read-only for 30 days.

Where it is sold: Helper Plus through the Mac App Store and Microsoft Store in-app purchase (store
rules require it there), and on the web through Stripe for the direct download. Hosted through Stripe.

## Decisions for the owner

1. Is Helper's free core (open, preview, build, publish) right, or should the whole Helper be paid?
2. Plus lifetime $59.99 and Hosted without lifetime: confirm or change.
3. Hosted on `lightpost.site` (needs a domain bought) or a subdomain of wemiller.com.
4. Which Stripe account, and who opens the Cloudflare for SaaS account (we open none).

## What gets built now, and what waits

Now (no accounts, nothing deployed): the support note in nine languages; the hosted-edition design
(`docs/pro/ARCHITECTURE.md`): tenants, sign-in, storage, edge multi-tenancy, domains, billing,
quotas, tenant-isolation tests, signed audit trail. Waits for your yes: entitlement and billing code,
the paywall screens, store products.
