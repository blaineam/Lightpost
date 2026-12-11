# Lightpost Hosted

Status: **planned, not yet available.** What is free, what is paid, and the rules for hosted sites.

## The rule that does not change

Everything you can do yourself is free forever and stays open source (AGPL): the editor in the
browser, the engine, building a site, publishing to your own GitHub, Cloudflare or S3 account, **and the
whole Helper desktop app** (including one-click edge Worker deploy, domain set-up help, scheduled
publishing and the dashboard). There is no Helper Plus. The Helper may keep helping people set up
self-hosting, for free. Open source does not mean unpaid: people pay us only to *run it for them*.

## The one paid offering: Lightpost Hosted

We host the site and remove all the technical work: sign in with a passkey, we keep the project, one
click publishes, certificates, the edge Worker (forms, sign-ups, visits, help desk) and updates are ours.
Every paid surface shows the optional-support note in nine languages (`engine/support-note.js`).

| | Free (self-host) | Hosted |
|---|---|---|
| Editor, engine, layouts, styles, AI helper, backups | yes | yes |
| Helper desktop app, edge deploy, scheduled publishing, dashboard | yes | yes |
| Publish to your own GitHub / Cloudflare / S3 | yes | n/a |
| We store the project, passkey sign-in | no | yes |
| One-click publish, we serve it, certificates | no | yes |
| Managed edge Worker, no Cloudflare account | no | yes |
| Your own domain | yours | **sold separately (below)** |

No free subdomain is supplied: a hosted site needs the customer's own domain. (A private preview
address works while you build, `noindex`, and is not a public site.)

## Price (planned)

- **Hosted: $6 a month or $60 a year. No lifetime** (real, ongoing hosting cost). Includes 5 GB of
  storage and 100 GB a month of traffic. Past quotas the site keeps serving and we ask politely; no
  surprise charges, nothing is deleted. Cancelling leaves the site up read-only 30 days with a zip export.
- **Domain: billed yearly whatever the plan, one-time (consumable) purchase per domain-year.** Price is
  the registrar's cost plus a flat fee, shown before paying; no premium domains. For example
  `.com`: **$14 a year** (about $10.5 registry cost + $3.5), other TLDs at cost + the same flat $3.5.
  Renewal is a new purchase each year (we email 30 and 7 days ahead; nothing auto-charges).
  A domain lapses only after the owner has ignored the reminders; the site shows a plain notice.

## Domains

Bring your own domain (point its nameservers at us, or add a `www` record; a guide walks through it) or
buy one through Lightpost at the registry's price plus a small flat fee, paid one year at a time with
reminders before renewal. When we register a domain for you it is registered in your name, and you can
take it elsewhere at any time.

## Sign-up and identity (owner's round-two direction)

People **build in the browser for free and need a card only to save and publish.** The editor works
before any account exists (projects stay in the browser as today). The card step comes at the first
"Save to Lightpost" or "Publish":

1. Passkey and email; card entered in Stripe Checkout (3-D Secure, Radar).
2. **The subscription charge is only *authorised*, not captured** (a hold). Nothing is taken yet.
3. **Stripe Identity** (document + selfie, about $1.50 in the US) runs right then. We keep only an
   `identity_verified` flag, date and Stripe's session id, never documents.
4. **Cleared:** capture the charge; the site goes live on their domain and they can edit any time.
5. **Not cleared:** the hold is released in full except a small disclosed **verification fee** (proposed
   $2.00). No subscription starts and the site is not published.
6. **They fix the problem and clear a retry:** the $2.00 is credited off their first subscription
   payment, so the check is included in the price and costs us nothing when it produces a customer.

Authorisation holds last about 7 days on most cards, so identity must finish inside that window; if it
lapses the person simply starts again. Where Stripe Identity is unavailable or the person declines
the face match, a manual review path stays open. The fee is shown before the card step.

## Allowed content, abuse handling and takedown

**Never allowed, immediately removed, account closed:** pornography and sexual content; hateful or
abusive content and harassment; terrorism and violent extremism; gambling; illegal goods and services,
including illegal drugs; phishing, malware, fraud. Child sexual abuse material is reported to NCMEC and
law enforcement without notice; other illegal content is reported to authorities where the law or
common sense requires. The terms say all this plainly and the sign-up shows it.

- **At publish:** automatic checks block pages that ask for passwords or card numbers, copy a known
  brand's login, or sit on known-bad lists; the edge form refuses password and card-number fields.
  Images and video run through a moderation check before they go live (no visitor data is involved).
- **Reports:** an abuse page and `abuse@` on the Lightpost domain, and a report link at
  `/.well-known/lightpost-abuse` on every hosted site (not injected into pages).
- **Handling:** the categories above and clear phishing: **unpublish at once** (the pointer is removed,
  the data kept for law enforcement and appeals), the owner is emailed, and fraud is not refunded. Other
  cases (for example a copyright complaint): notice and 48 hours to fix; two upheld strikes close the
  account. A domain we registered for them is released to their control (transfer code), not held.
- **Copyright and the DMCA agent:** yes, register one. The US safe harbour for hosting other people's
  content (17 U.S.C. 512(c)) depends on a designated agent filed with the Copyright Office, renewed every
  three years. Without it,
  a takedown request you handle yourself still works, but you lose the legal protection if a customer
  posts infringing media. Notices go to `abuse@`, are answered by the owner, and counter-notices follow
  the statutory steps. Repeat infringers are closed (required for safe harbour too).
- **Record:** every takedown, restore and appeal is a row in the signed audit trail. No visitor logs.

## Where it lives

Planned: **`lightpost.wemiller.com`** for the app, sign-in, abuse page and the fallback origin
(`edge.lightpost.wemiller.com`). Customers' sites are only ever on their own domains. Passkeys are tied
to that host.

