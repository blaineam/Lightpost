# Lightpost Pro: architecture plan

Status: phase 1 and the server half of phase 2 are built in [`pro/`](../../pro/README.md)
(serving, publish and rollback, sign-in, Stripe subscriptions, pause and resume).
The hosted editor, metering, custom domains, forms and email setup are still plan. Pro is a paid, hosted service around the open-source
editor and engine: design a site, pay a subscription, and it is live, with a
domain, email records and a contact form already working. Stop paying and the
site is paused until you pay again.

## Goals

1. **No setup.** Sign up, design, press Publish. No GitHub, no DNS homework.
2. **Pass costs through.** Domains and heavy traffic are billed to the customer at
   cost plus a margin. The subscription never loses money to one busy site.
3. **Cheap to run.** Edge functions, object storage and a CDN. No server per
   customer, no build per request.
4. **Honest and safe.** The customer owns their domain and their content and can
   always leave. Nothing is held hostage.

## Shape of the system

```
 Editor (studio/)  ──►  Control API (Worker) ──► D1: tenants, sites, domains, usage
                              │                    KV: host → site, paused flags
                              ├─► Build job (Worker or Lambda) ─► R2: sites/<tenant>/<version>/…
                              ├─► Stripe: subscription, metered usage, invoices
                              ├─► Registrar reseller API: search, buy, renew, transfer-out
                              ├─► Cloudflare API: custom hostnames, DNS, analytics
                              └─► Mail relay (SES or Postmark): form delivery

 Visitor ──► Cloudflare CDN ──► Serving Worker ──► KV host lookup ──► R2 object
                                      └─► paused? 402 page      └─► /_forms/* → Forms Worker
```

### Serving: one Worker for every site

- The build writes each published version to R2 under `sites/<tenant>/<version>/`.
  Publishing is a copy plus one KV write that points the host at the new version.
  Rolling back is pointing it at the old one.
- The serving Worker reads the `Host` header, looks the site up in KV, and streams
  the file from R2 with long cache headers (filenames are already content-hashed).
- Customer domains use **Cloudflare for SaaS (custom hostnames)**: certificates
  are issued and renewed for us. Every site also gets `name.<ourdomain>` for free.
- R2 has no egress fee, so cost follows requests, not bytes.

### Building

The engine and `scripts/build.mjs` are plain ES modules with no dependencies, so
the same build that runs on a laptop runs in the cloud. Run it in a Worker for
small sites, and in a Lambda (or container) when image and video work needs more
memory or time. A build reads the site JSON and media from R2, writes the output
to a new version prefix, and only then flips the KV pointer, so a failed build
never changes a live site.

### Suspending and resuming

`sites.status` is one of `active`, `paused`, `suspended` (abuse) or `deleted`.
The serving Worker checks a KV flag first: `paused` returns a plain 402 page that
says the site is paused and links to the owner's billing page. Nothing is deleted.
Content is kept for a grace period (proposal: 90 days after a lapse), then
removed after two warning emails. Paying again clears the flag within seconds.

## Billing

| Charge | How |
|---|---|
| Subscription | Stripe Billing, monthly or yearly, a few plans (below). |
| Domains | One-off at purchase and at each renewal, at registrar cost plus margin, charged to the card on file. A renewal is only charged while subscribed. |
| Traffic | Each plan includes a request and bandwidth allowance. Overage is a Stripe metered price, reported hourly from Cloudflare analytics (GraphQL). |
| Forms | Included submissions per month, then metered. |
| Tax | Stripe Tax, or Paddle as merchant of record if we would rather not register for VAT and sales tax ourselves. |

Guard rails: a per-site monthly spend cap the owner sets (default on, with email
warnings at 50%, 80% and 100%), per-IP rate limits at the edge, and bot rules
against scraping and hotlinking. Without a cap, one viral post or one attack is
the customer's surprise bill and our support problem.

Plans (draft): **Starter** (one site on a domain we buy for you, 1 form), **Plus** (email records, forms, more allowance), **Studio** (several sites, team
members, priority support). Prices are decided later; the metering above is the
part that has to be built in from day one.

## Domains

Every site has its own domain; there are no shared subdomains. Built around Cloudflare
(see [pro/README.md](../../pro/README.md) for how it works and what is still open):

- **Cloudflare Registrar API** (public beta) searches, prices and registers at cost. We add a
  margin and charge the customer's card first. The **customer is the registrant**.
- The registered domain is a **zone in our Cloudflare account**. The serving Worker is attached to
  the apex and `www` as **Workers Custom Domains**, which also create the DNS records and certificates.
  Cloudflare for SaaS is not needed because we own the zones.
- Renewal rides on auto-renew (there is no renew call), charged to the owner about 30 days ahead; a
  lapsed owner's auto-renew is switched off and the domain stays theirs until it expires.
- Transfer-out is a manual step until Cloudflare adds an API for the code.
- A reseller registrar (Gandi, with Cloudflare for SaaS) fits behind the same adapter if Cloudflare's
  terms or beta limits get in the way. Bring-your-own-domain is a later addition.
- Always keep a verified owner email on the registration. ICANN sends notices there.

## Email

We do **not** host or resell mailboxes. The customer buys mail from the provider
they choose and pays that provider. Lightpost's job is the DNS.

| Provider | What Lightpost sets up |
|---|---|
| Google Workspace | MX, SPF, DKIM (customer copies the key from the Admin console), DMARC, domain verification TXT |
| Microsoft 365 | MX, SPF, autodiscover CNAMEs, DKIM CNAMEs, verification TXT |
| iCloud+ custom domain | MX, SPF, DKIM CNAME, Apple verification TXT |
| Other | A form for their own records, checked for common mistakes |

Where we run the DNS zone the records are added automatically, and a **checker**
reads them back and reports anything missing, duplicated or conflicting (two SPF
records, a leftover old MX). Resale of Google or Microsoft seats needs partner
programs and is out of scope for the first version.

## Contact forms

A new `form` section (and the existing `contact` section can embed one).

- The built site posts to `/_forms/<site-form-id>`. The Forms Worker checks a
  Cloudflare Turnstile token, a honeypot field and a per-IP and per-site rate
  limit, validates against the fields the owner defined, and stores the entry in D1.
- The owner gets an email through SES or Postmark, sent from our domain with the
  visitor's address as `Reply-To` (never spoofing the visitor). Entries are also
  listed in the editor, exportable as CSV, and deleted on a schedule the owner
  picks.
- Privacy: form entries are personal data. Keep them only as long as the plan
  says, encrypt at rest, publish a data-processing note, and never log message
  bodies. Spam goes to a quiet folder, not silently dropped.
- The open-source editor keeps working without a backend: the section can fall back
  to a `mailto:` link or a third-party form address the owner pastes in.

## Accounts and the editor

- Sign in with email link, passkey or Apple/Google. No passwords stored.
- The hosted editor is the existing `studio/`, with a Pro storage adapter next to
  the browser and GitHub ones: it saves the site JSON and media to the control API.
  Drafts autosave; **Publish** queues a build and shows its result.
- Multiple members per account (Studio plan), with roles: owner, editor, billing.
- Password-protected pages stay encrypted in the browser exactly as today. The
  server never sees those passwords or the text.

## Data model (first cut)

```
tenant(id, email, stripe_customer, status, created)
member(tenant, user, role)
site(id, tenant, name, domain, status, current_version, plan, spend_cap)
version(id, site, r2_prefix, built_at, size, source_commit?)
domain(id, site, name, registrar_id, expires, auto_renew, dns_mode)
form(id, site, fields_json, notify_to)
submission(id, form, received, body_encrypted, spam)
usage(site, hour, requests, bytes)
event(tenant, kind, at, detail)        // audit trail: billing, domain, takedown
```

## Security and abuse

- Every tenant's files live under their own R2 prefix. The Worker only resolves
  hosts to prefixes it was given, so a path can never cross tenants.
- Sites are static. Custom HTML and scripts are off on Starter and Plus, since
  they are the main way to abuse a free-to-start host.
- Abuse reports (phishing, malware, impersonation) have a one-click suspend for
  staff, with a record and a notice to the owner. New accounts with a fresh card and
  a brand-name look-alike domain are held for review.
- Secrets live only in Worker secrets. The control API is rate limited and every
  change is written to `event`.

## Legal and licence

- Lightpost is **AGPL-3.0**. The copyright holder may run a hosted service. The
  Pro control plane (billing, tenants, registrar, forms backend) is a separate
  program and need not be AGPL. Anything in `engine/` and `studio/` that Pro
  changes stays open source; the plan is to keep Pro-only code out of those folders.
- If outside people contribute to the open-source code, get a contributor licence
  agreement first, or the right to relicense is lost.
- Terms of service, privacy policy, acceptable-use policy, a data-processing
  agreement, and a clear refund and cancellation policy are needed before launch.
- Domains: follow the registrar's and ICANN's rules on registrant data and
  transfers. Not legal advice; have it reviewed.

## Phases

1. **Hosting core.** Serving Worker, R2 layout, KV pointers, build job, publish and
   rollback, paused page. A hand-made test tenant.
2. **Accounts and billing.** Sign-in, Stripe subscription, plan limits, pause and
   resume from webhooks, usage metering and spend caps.
3. **Hosted editor.** The Pro storage adapter and a publish button with live
   status.
4. **Custom domains.** Bring your own first (custom hostnames), then buy-a-domain
   with the reseller, renewals and transfer-out.
5. **Forms.** The `form` section, the Forms Worker, Turnstile, the inbox and CSV.
6. **Email setup.** Provider picker, record generation, automatic DNS, the checker.
7. **Hardening and launch.** Abuse tooling, status page, support inbox, legal
   pages, load test, a private beta with real customers.

## Decisions for the owner

- **Registrar:** Cloudflare is built in; confirm with Cloudflare that a platform may register customers' domains, or switch to a reseller.
- **Merchant of record:** Stripe plus our own tax setup, or Paddle.
- **Allowances and prices:** requests, bandwidth, form submissions per plan.
- **Grace period** before content is deleted after a lapse.
- **Name:** keep Lightpost for the open-source project and call the service
  Lightpost Pro, or choose a new brand (check trademarks first).
- **Support:** who answers email, and the hours promised.

## Risks

| Risk | Mitigation |
|---|---|
| A traffic spike or attack makes a huge bill | Spend caps, edge rate limits, cache everything, R2 with no egress fee |
| Phishing sites hosted on our domain | Review of new accounts, reports inbox, instant suspend, no custom HTML |
| Domain disputes when someone stops paying | Customer is registrant, transfer-out always possible, clear terms |
| Form spam burning mail reputation | Turnstile, honeypot, rate limits, a separate sending domain |
| Support load from DNS and email | The record checker, plain-language errors, good defaults |
| Registrar or Stripe outage | Queue and retry, never delete on a failed payment webhook, manual override |
