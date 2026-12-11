# Lightpost paid option: proposal (revised 2026-12-10, needs the owner's yes)

Status: **revised after the owner's decisions. No billing code is built until this is confirmed.**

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

## Price (placeholder pending the owner's confirmation)

- **Hosted: $6 a month or $60 a year. No lifetime** (real, ongoing hosting cost). Includes 5 GB of
  storage and 100 GB a month of traffic. Past quotas the site keeps serving and we ask politely; no
  surprise charges, nothing is deleted. Cancelling leaves the site up read-only 30 days with a zip export.
- **Domain: billed yearly whatever the plan, one-time (consumable) purchase per domain-year.** Price is
  the registrar's cost plus a flat fee, shown before paying; no premium domains. Proposed
  `.com`: **$14 a year** (about $10.5 registry cost + $3.5), other TLDs at cost + the same flat $3.5.
  Renewal is a new purchase each year (we email 30 and 7 days ahead; nothing auto-charges).
  A domain lapses only after the owner has ignored the reminders; the site shows a plain notice.

### Margin (US, Stripe 2.9% + $0.30; infrastructure figures are estimates to be measured)

| Line | Yearly plan | Monthly plan (12 months) | Domain-year (.com) |
|---|---|---|---|
| Price | $60.00 | $72.00 | $14.00 |
| Stripe fee | −$2.04 | −$5.64 (12 charges) | −$0.71 |
| Registrar cost | | | −$10.50 |
| Identity check, once (below) | −$1.50 | −$1.50 | |
| Infrastructure (R2, Workers, D1, certificates) est. | −$4 to −$8 | −$4 to −$8 | |
| **Left over** | **about $48 to $52** | **about $57 to $61** | **about $2.80** |

Monthly costs more to run than it looks only through Stripe's fixed 30 cents; yearly is the
better-value price. The shared Cloudflare Workers plan (about $5 a month) is fixed and spread over all
customers. Custom hostnames through Cloudflare for SaaS: 100 included on any plan, then $0.10 each a month.
Domain margin is thin on purpose (small fee, honest price); a customer who brings their own domain pays nothing extra.

## Domains: options researched

Customers either **buy through us** or **bring their own**.

- **Bring your own:** easiest and cheapest for us. Preferred: point the domain's nameservers to a
  Cloudflare DNS zone we manage on their behalf, or (www only) add a CNAME to our fallback origin; we add
  it as a Cloudflare for SaaS custom hostname (TXT/CNAME validation, certificate automatic). A bare apex
  domain needs nameserver change or CNAME flattening at their DNS host; the guide says so plainly. A
  customer may also transfer a domain in (unlock + EPP code) to us at the registrar's transfer price.
- **Cloudflare Registrar API** (beta): search, authoritative availability check, register; at-cost
  pricing, no premium domains, sandbox endpoints to test, some TLDs only through the dashboard. Registration bills the
  account's default payment profile, defaults to no auto-renew, which matches the yearly-consumable
  model. Cloudflare itself warns agents to get a human's approval before each purchase, so our checkout
  is the approval. **Recommended primary.** Open questions: the registrant contact must be the customer
  (not us) so they own the domain; transfer-out terms; whether reselling through the API is permitted
  by Cloudflare's terms. The owner or counsel should check these before launch.
- **Porkbun API v3:** `domain/create` with price check first, idempotency keys, an official MCP server,
  near-cost prices. Good **fallback** for TLDs Cloudflare lacks. No formal reseller program found.
- **Namecheap API:** works, but needs account activation thresholds, an allow-listed IP and is more
  work; **not recommended** unless the other two fail.

Sources: [Cloudflare Registrar API](https://developers.cloudflare.com/registrar/registrar-api/),
[Cloudflare for SaaS plans](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/),
[Porkbun API](https://porkbun.com/llms/guides/register-a-domain),
[Namecheap API FAQ](https://www.namecheap.com/support/knowledgebase/article.aspx/9739/63/api-faq/),
[Stripe Identity billing](https://support.stripe.com/questions/billing-for-stripe-identity).
Prices were read from search summaries on 2026-12-10 and must be re-checked on the live pages.

## Identity verification (abuse and phishing prevention)

Because we host content, every Hosted account is verified before its first public publish.

| Option | Cost | Stops | Privacy |
|---|---|---|---|
| Card + email only (Stripe Checkout, 3-D Secure, Radar) | no extra cost | stolen-card bulk abuse, throwaways | no documents |
| **Stripe Identity** (ID document + selfie) | about $1.50 per verification in the US (UK £1.25); about 2,000 a month before custom pricing; first 50 reportedly free | fake and repeat accounts, bans that stick | Stripe holds the images; we hold none |
| Manual review of a flagged account | owner's time | targeted cases | none |

**Recommendation: card + email for everyone, then Stripe Identity once, before the first public publish
(or before a domain is attached), not at sign-up.** People can sign in, build and preview without
paying for either; only going live is gated, so we never charge $1.50 for someone who never publishes.
We store **only** `identity_verified` (bool), the verified date and Stripe's session id, never
documents, selfies or the document number. A clear consent screen precedes it (it uses a face match, a
regulated biometric in some places); where Stripe Identity is unavailable in a country or the person
declines, a manual review path (video call or business registration lookup) stays open. Flow:
**passkey → email verified → plan + card (Checkout) → build and private preview → Identity → domain → publish.**

## Abuse handling and takedown

- **At publish:** automatic checks block pages that ask for passwords or card numbers (our edge form
  refuses password and card-number fields), pages copying a known brand's login, and URLs on known-bad
  lists (a safe-browsing lookup); blocked publishes say why and can be appealed.
- **Reports:** a public abuse page and `abuse@` address on the Lightpost domain, and a one-field "report
  this site" link at `/.well-known/lightpost-abuse` on every hosted site (not injected into pages).
  A DMCA agent is registered by the owner (US Copyright Office, small fee).
- **Handling:** clear phishing, malware or illegal content: **unpublish at once** (the pointer is
  removed, the data kept), owner emailed, 7 days to appeal. Other cases: notice and 48 hours to fix.
  Two upheld strikes close the account; domains we registered are released to the customer's control
  (transfer code) rather than held. Refund of the unused period unless fraud.
- **Record:** every takedown, restore and appeal is a row in the signed audit trail. No visitor logs.

## Decisions for the owner

1. Hosted price and quotas ($6 / $60, no lifetime) and the support-note wording on the paywall.
2. Domain flat fee ($3.5 over registrar cost, $14 for .com) and whether lapsing domains are released to the customer.
3. Domain name for Lightpost (abuse@ and the app) and which Stripe account.
4. Registrar: Cloudflare Registrar API primary, Porkbun fallback; counsel's check on resale and registrant terms.
5. Identity before first publish with Stripe Identity (recommended) or card + email only.
6. Who registers the DMCA agent.

## Built now, and what waits

Now: the support note; this proposal; `ARCHITECTURE.md`. Waits for your yes: tenancy migration and
isolation tests, entitlements, Stripe, domain purchase, identity, takedown tooling, paywall screens.
