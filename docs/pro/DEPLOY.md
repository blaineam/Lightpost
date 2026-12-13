# Deploying Lightpost Hosted (checklist)

Nothing here has been done. The Worker is staged in `edge/wrangler.toml` with every account-specific value marked `REPLACE_`, so a deploy cannot happen by accident. This list is in the order to do things. Run staging first, with the licensing **test** service and Stripe's test mode, and only then production.

## 0. Decide first (only the owner can)

- [ ] **A dedicated zone for customers' traffic.** Customers' domains reach the Worker through Cloudflare for SaaS and a `*/*` route. Put that route on a zone that serves nothing else. Never on `wemiller.com`: it would capture the whole site. Name the zone, the platform host (the account API and report page), and the proxied CNAME target customers point at.
- [ ] **The Hosted service address the editor calls** (`HOSTED_API` in `studio/js/hosted.js`; today a placeholder). It must be the platform host.
- [x] **Storage:** IDrive e2 (not R2). Production bucket `lightpost-hosted-prod` (Los Angeles, `us-west-2`) exists with a key scoped to that bucket alone (read, write, object delete; no bucket delete); the endpoint, bucket and region are in `edge/wrangler.toml`. The staging bucket is not created.
- [ ] **A mail provider** for notices, with SPF and DKIM on the sending domain (optional: without it no email is sent).
- [ ] **Before any public sign-up, the non-technical gates:** the DMCA agent registered (then `DMCA_AGENT` in the config), who runs the service and a contact address (`OPERATOR_NAME`, `CONTACT_EMAIL`) so the terms page names them, a written procedure for child-safety reports and a repeat-infringer policy (see `MODERATION.md`), counsel's read of the terms page (`engine/terms.js`: liability limit, governing law, refunds, the non-refundable verification fee and the trial), native-speaker review of the translations if wanted.

## 1. Create the resources

- [ ] Cloudflare account on a plan that includes Durable Objects with SQLite (check current plan limits).
- [x] Production D1 `lightpost-control` exists (id in `edge/wrangler.toml`, region WNAM). Its migrations are **not applied yet**: `wrangler d1 migrations apply lightpost-control -c edge/wrangler.toml --remote` is still to run, at deploy time.
- [ ] `wrangler d1 create lightpost-control-staging`; put its id in `edge/wrangler.toml` under `[env.staging]` (not created yet).
- [ ] An rclone crypt remote over it (the Worker encrypts what it stores; see `hosted-storage-encryption-pattern`).
- [ ] Cloudflare for SaaS on the dedicated zone: a proxied fallback origin record, the proxied CNAME target, and the fallback origin set (see Cloudflare's "Getting started" for SaaS).
- [ ] An API token for that zone only: SSL and Certificates, edit.
- [ ] A Turnstile widget (free) for the report form, allowed on the platform host only: keep its site key and secret. Optional but recommended; without it the form relies on its token, hidden field and pacing.

## 2. Fill in the config

Still waiting on owner decisions: the dedicated SaaS zone and domain, the platform host, the CNAME target, and the staging bucket.

- [ ] Replace every `REPLACE_` in `edge/wrangler.toml` (platform host, CNAME target, SaaS zone id, staging D1 id, staging bucket). Uncomment the two `routes` once the zones exist.
- [ ] `RP_ID` is `wemiller.com` and `ACCOUNT_ORIGINS` is `https://wemiller.com` because the editor is served at `https://wemiller.com/tools/lightpost/`. Passkeys made against another RP ID will not work later, so do not change it casually.
- [ ] Check it parses and bundles without deploying: `wrangler deploy --dry-run --outdir /tmp/lp -c edge/wrangler.toml` (and `--env staging`).

## 3. Secrets (never in files or chat)

Each with `wrangler secret put NAME -c edge/wrangler.toml` (add `--env staging` for staging):

- [ ] `PLATFORM_KEY_HASH`: run `node scripts/platform-key.mjs`, keep the key somewhere safe, give the Worker only the hash.
- [ ] `LICENSING_KEY`: the owner's Lightpost service key for the licensing service (staging: the test service's key).
- [ ] `S3_KEY_ID`, `S3_SECRET`: the storage key pair.
- [ ] `CRYPT_KEY`: `LIGHTPOST_CRYPT_PASSWORD=… node scripts/crypt-key.mjs`.
- [ ] `CF_API_TOKEN`: the zone-scoped token.
- [ ] `TURNSTILE_SECRET` (only with `TURNSTILE_SITE_KEY` in the config).
- [ ] `NOTICE_MAIL_KEY` (only with mail) and the matching `NOTICE_MAIL_URL` and `NOTICE_MAIL_FROM` in the config.

## 4. Staging run (licensing TEST service, Stripe test mode)

- [ ] `wrangler d1 migrations apply lightpost-control-staging --remote -c edge/wrangler.toml --env staging`, then `wrangler deploy -c edge/wrangler.toml --env staging`.
- [ ] A real passkey sign-up and sign-in from the editor (on the staging origin), and the recovery code.
- [ ] Checkout with Stripe's test cards: the fee and trial note shown first, one fee charged, the trial starting. These are the four things not yet verified against real Stripe: the fee as a line item with a trial under Managed Payments, the fee's tax code, the coupon applied when the trial ends early, and the 3-D Secure case when the trial ends.
- [ ] A Stripe Identity test pass and fail; a cancelled trial; a lapsed plan.
- [ ] Create a site, publish, go live on a test host; claim a domain with the TXT record; see the hostname and certificate become active; remove it.
- [ ] The report form: with Turnstile's published test keys (a test secret accepts only the dummy token), a report goes through; a too-quick or token-less post, a filled hidden field, a failed check and the caps are each refused or absorbed as described in `MODERATION.md`. Then a report, a takedown, a restore, a counter-notice, and the audit verify call. A notice email, if mail is on.
- [ ] The backup job against staging (`scripts/hosted-backup.mjs`).
- [ ] Storage and traffic limits at small test values.

## 5. Production

- [ ] The same steps against the production resources, in this order: migrations, secrets, deploy, one test site, then the editor's `HOSTED_API` set and the editor published.
- [ ] Schedule the backup job on your own computer or NAS; confirm the daily job ran (Cloudflare's cron history).
- [ ] Watch the first sign-ups: sites without a verified identity cannot go live; that is by design.
- [ ] Rollback: `wrangler rollback` for the Worker; the control database and each site's database also have Cloudflare's own point-in-time restore (check current availability), and the backup job keeps encrypted copies elsewhere.

## Settings reference

The full list, with what each does, is the comments in `edge/wrangler.toml`; a test fails if the code starts reading a setting the config does not name. The control database's steps live in `edge/tenancy.js`; `node scripts/hosted-migrations.mjs` regenerates `edge/d1/*.sql` and a test fails if they differ.
