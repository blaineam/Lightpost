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

- [ ] `PLATFORM_KEY_HASH` and `CRYPT_KEY`: one script makes both. `CLOUDFLARE_ACCOUNT_ID=<account id> node scripts/hosted-secrets.mjs --dry-run` shows names and sizes only; without `--dry-run` it makes `lightpost-platform-key`, `lightpost-crypt-password` and `lightpost-crypt-key` in `~/.licensing-live/` (mode 0600, never printed, never replaced if they exist: a new crypt password would make everything stored unreadable) and runs `wrangler secret put` for the two. Keep those files: the backup job needs the platform key, and the rclone crypt remote needs the password (`rclone obscure "$(cat ~/.licensing-live/lightpost-crypt-password)"`).
- [ ] `LICENSING_KEY`: the owner's Lightpost service key for the licensing service (staging: the test service's key).
- [ ] `S3_KEY_ID`, `S3_SECRET`: the storage key pair.
- [ ] `CF_API_TOKEN`: see "The Cloudflare token" below.
- [ ] `TURNSTILE_SECRET` (only with `TURNSTILE_SITE_KEY` in the config).
- [ ] `NOTICE_MAIL_KEY` (only with mail) and the matching `NOTICE_MAIL_URL` and `NOTICE_MAIL_FROM` in the config: see "Notice mail" below.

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

## Going live without a separate staging copy

A staging Worker would need its own zone for customers' hostnames, its own database and its own bucket, and still would not prove what matters (real Stripe and real certificates). The shorter path: deploy production with `LICENSING_URL` pointing at the licensing **test** service and its test service key, run section 4's checks against it with Stripe's test cards, delete the test accounts (`wrangler d1 execute lightpost-control --remote`, then remove their sites), put `LICENSING_URL` back to the live service, set the live `LICENSING_KEY`, and only then publish the editor with `HOSTED_API` set. Nothing is announced until the editor ships, so the editor release is the launch switch. Leave the staging entries in `wrangler.toml` unused, or delete them.

## The Cloudflare token

The Worker only calls the custom hostnames API on the SaaS zone. Make one token: Cloudflare dashboard, My Profile, API Tokens, Create Token, Custom token. Permission: Zone, **SSL and Certificates**, **Edit**. Zone Resources: Include, Specific zone, the SaaS zone only. No DNS permission is needed by the Worker (the fallback origin record and the route are made once, by hand). Optionally set a client IP filter and a TTL. Keep it in `~/.licensing-live/lightpost-cf-api-token`, then `tr -d '\r\n' < ~/.licensing-live/lightpost-cf-api-token | CLOUDFLARE_ACCOUNT_ID=<id> wrangler secret put CF_API_TOKEN -c edge/wrangler.toml --env=""`.

## The platform domain and Cloudflare for SaaS

One new domain is enough for both the platform and the SaaS zone (call it `example-sites.com` here). Pick something short and neutral, on a TLD Cloudflare Registrar sells at cost; it is never shown as a customer's address, only as the CNAME target and the platform host. Then, on that zone:

1. Add the zone to Cloudflare (Free plan) and turn on Cloudflare for SaaS (SSL/TLS, Custom Hostnames, Enable; it needs a payment method on the account).
2. DNS: `AAAA fallback 100::` (Proxied; an originless record, because the Worker is the origin) and `CNAME sites fallback` (Proxied). `sites.example-sites.com` is `CNAME_TARGET`.
3. SSL/TLS, Custom Hostnames: set the **Fallback Origin** to `fallback.example-sites.com` and wait for Active.
4. Workers Routes: `*/*` to `lightpost-hosted` (this zone only; the Worker serves its own platform host and everything else by hostname). The `routes` block in `wrangler.toml` states the same.
5. The platform host (`PLATFORM_HOST`) is a name on the same zone, such as `api.example-sites.com` (proxied, any record, it is caught by the route). Copy the zone id (zone Overview, right side) into `CF_ZONE_ID`.

## Notice mail

Amazon SES, signed by the Worker itself (SES v2 `outbound-emails`, no library). Settings: `SES_REGION` and `NOTICE_MAIL_FROM` in `wrangler.toml`; `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` as secrets. Make the key its own IAM user whose only permission is `ses:SendEmail` on the Lightpost sending identity (not account-wide, not shared with another app), so a leak can send as Lightpost only. Notices are sent from `notices@wemiller.com`, a domain SES already sends from, so no new domain verification is needed (otherwise: verify the sending domain in SES with Easy DKIM (three CNAME records at the DNS host), plus a custom MAIL FROM subdomain if you want SPF to align, and a DMARC TXT record; the account must be out of the SES sandbox to mail unverified addresses). What is still needed is a Lightpost-only IAM access key (SES SMTP credentials cannot be used for the API) and the region. `NOTICE_MAIL_FROM` looks like `Lightpost <notices@example-sites.com>` and must be on the verified identity.

Without SES settings the Worker falls back to any provider that takes one bearer-authenticated JSON POST (`NOTICE_MAIL_URL`, `NOTICE_MAIL_KEY`, `NOTICE_MAIL_FROM`; Cloudflare Email Service and Resend both fit). SES wins when both are set. Notices are rare (a report, a takedown, a counter-notice).
