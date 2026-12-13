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

## Price

- **Hosted: $5.99 a month or $49.99 a year (approved by the owner). No lifetime** (real, ongoing hosting cost). Includes 5 GB of
  storage and 100 GB a month of traffic (fair use, shown to you as you go in the editor). Nothing is
  ever charged for going over and nothing is deleted: if you reach the storage limit, new uploads are
  refused until you remove something; if a site serves its whole month's allowance, it pauses until the
  month turns, and you can ask us for more. Only byte counts are kept, never who visited. Cancelling leaves the site up read-only 30 days with a zip export.
- **Not included, and not in any bundle:** the plan price does not include a domain (a domain is a separate yearly purchase, shown before you pay), and Lightpost Hosted is not part of any app bundle or suite. Every price surface says both, and carries the optional-support note (paid features are optional, they fund new features and the fixes each new device and software update needs, the free editor stays free). The sentence about domains is `engine/domain-note.js` (nine languages), served with the support note by `GET /account/billing/terms`.
- **Domain: billed yearly whatever the plan, one-time (consumable) purchase per domain-year.** Price is
  the registrar's cost plus a flat fee, shown before paying; no premium domains. For example
  `.com`: **$14 a year** (about $10.5 registry cost + $3.5), other TLDs at cost + the same flat $3.5.
  Renewal is a new purchase each year (we email 30 and 7 days ahead; nothing auto-charges).
  A domain lapses only after the reminders have gone unanswered; the site shows a plain notice.

## Domains

Bring your own domain (point its nameservers at us, or add a `www` record; a guide walks through it) or
buy one through Lightpost at the registry's price plus a small flat fee, paid one year at a time with
reminders before renewal. When we register a domain for you it is registered in your name, and you can
take it elsewhere at any time.

## Sign-up and identity

People **build in the browser for free and need a card only to save and publish.** The editor works
before any account exists (projects stay in the browser as today). The card step comes at the first
"Save to Lightpost" or "Publish":

1. A passkey (no password). The editor and your project are free until this point.
2. **Card step (Stripe Checkout).** You pay a one-time **verification fee** (planned: $2.00; the amount is
   shown on the checkout page and here, and comes from one setting, never typed into copy) and your card is kept on file. The
   plan itself does not start yet and nothing else is charged.
3. **Identity check (Stripe Identity).** Within the verification window (planned: 7 days) you verify your
   identity. We keep only that you passed, the date and Stripe's session id, never documents.
4. **Passed:** the plan starts straight away, the verification fee is taken off your first payment, and your
   site can go live on your domain. You can edit any time.
5. **Not passed, or you cancel, or the window runs out:** the plan never starts, nothing more is charged, and
   the verification fee is not refunded (it covers the check itself). You can retry the check within the window.
6. You can cancel any time. Stripe sends the usual reminder before the window ends and shows how to cancel
   on your receipt.

The fee is stated in plain words on the checkout page, the sign-up screen and the pricing and terms pages
(`engine/verification-note.js`, nine languages), next to the note that paid features are optional and the free
editor stays free.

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
  the data kept for law enforcement and appeals), the site's owner is emailed, and fraud is not refunded. Other
  cases (for example a copyright complaint): notice and 48 hours to fix; two upheld strikes close the
  account. A domain we registered for them is released to their control (transfer code), not held.
- **Copyright and the DMCA agent:** yes, register one. The US safe harbour for hosting other people's
  content (17 U.S.C. 512(c)) depends on a designated agent filed with the Copyright Office, renewed every
  three years. Without it,
  a takedown request you handle yourself still works, but you lose the legal protection if a customer
  posts infringing media. Notices go to `abuse@`, are answered by a person, and counter-notices follow
  the statutory steps. Repeat infringers are closed (required for safe harbour too).
- **Record:** every takedown, restore and appeal is a row in the signed audit trail. No visitor logs.

## Where it lives

The editor lives at **`https://wemiller.com/tools/lightpost/studio/`** (the page at `/tools/lightpost/` is the marketing page), so the page origin is `https://wemiller.com`:
sign-in and the account API accept that origin (`ACCOUNT_ORIGINS=https://wemiller.com`), passkeys belong to
`wemiller.com` (`RP_ID=wemiller.com`), and payment, identity-check and billing-portal return addresses are
paths under `/tools/lightpost/`. The Hosted service itself (the Worker: account API, report page, fallback
origin for customers' domains) answers on its own host, set in one place in the editor
(`HOSTED_API` in `studio/js/hosted.js`, still to be confirmed by the owner). Customers' sites are only ever on
their own domains.

