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

The Worker only calls the custom hostnames API on the SaaS zone. Make one token: Cloudflare dashboard, My Profile, API Tokens, Create Token, Custom token. Permission: Zone, **SSL and Certificates**, **Edit**. Zone Resources: Include, Specific zone, `wemiller.com` only. No DNS permission is needed by the Worker (the fallback origin record and the route are made once, by hand). Optionally set a client IP filter and a TTL. Keep it in `~/.licensing-live/lightpost-cf-api-token`, then `tr -d '\r\n' < ~/.licensing-live/lightpost-cf-api-token | CLOUDFLARE_ACCOUNT_ID=<id> wrangler secret put CF_API_TOKEN -c edge/wrangler.toml --env=""`.

## The platform domain and Cloudflare for SaaS

Cloudflare for SaaS is enabled on the `wemiller.com` zone itself. That is safe only with the exclusion routes below, and the Worker also passes any other `wemiller.com` name straight to its normal origin (`OWN_ZONE`), so a mistaken route cannot take the main website down.

**DNS records** (zone `wemiller.com`, all Proxied):
1. `AAAA  fallback  100::` (an originless record: the Worker is the origin)
2. `CNAME sites  fallback.wemiller.com`
3. `AAAA  lightpost  100::` (the platform host and the public pages)

**SSL/TLS, Custom Hostnames:** Fallback Origin = `fallback.wemiller.com`, wait for Active. Customers point their domain at `sites.wemiller.com` (`CNAME_TARGET`). `PLATFORM_HOST` is `lightpost.wemiller.com`. Copy the zone id (zone Overview) into `CF_ZONE_ID`.

**Workers Routes** (zone `wemiller.com`; create them in the dashboard in this order and check the main website still loads after each one; the most specific route wins):

| Order | Route | Worker |
|---|---|---|
| 1 | `wemiller.com/*` | None |
| 2 | `*.wemiller.com/*` | None |
| 3 | `lightpost.wemiller.com/*` | `lightpost-hosted` |
| 4 | `sites.wemiller.com/*` | `lightpost-hosted` |
| 5 | `*/*` | `lightpost-hosted` |

Rows 1 and 2 cover every name in the zone, so the `*/*` route reaches only customers' own domains. Row 4 is for customers whose own domain is on Cloudflare with the orange cloud, where Cloudflare matches the target name instead of theirs. A `*/*` route is what Cloudflare documents for a Worker as the fallback origin; a route per customer domain would also work for customers on other DNS hosts but not for orange-cloud ones, and needs a route created for each domain, so it is not used.

Do not set a custom origin per hostname: Cloudflare ignores it when a Worker route matches. Do not make a custom hostname equal to `wemiller.com`.

## Notice mail

An SMTP relay, spoken by the Worker itself (`edge/smtp.js`, over `cloudflare:sockets`; STARTTLS on 587 or implicit TLS on 465, AUTH PLAIN). It uses an ordinary SMTP login. With Amazon SES that is the regular SMTP endpoint of the region (`email-smtp.us-west-2.amazonaws.com`, port 587) and SMTP credentials made for Lightpost alone (SES console, SMTP settings, Create SMTP credentials: it makes a dedicated IAM user and shows the login once), so rotating another app's login never touches Lightpost. Settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` (only for implicit TLS: `tls`) and `NOTICE_MAIL_FROM` in `wrangler.toml`; `SMTP_USER` and `SMTP_PASSWORD` as secrets. Notices are sent from `notices@wemiller.com`, a domain SES already sends from. Outbound port 25 is blocked on Workers; 587 and 465 work.

After the secrets are set and the Worker is deployed, check the sender with one message: `curl -sS -X POST https://<PLATFORM_HOST>/platform/mail-test -H "authorization: Bearer $(cat ~/.licensing-live/lightpost-platform-key)" -d '{"to":"you@example.com"}'`. It answers `ok`, or `failed` with the server's reply code (for example `smtp_554` when the relay refuses that sender address); it never returns a credential.

Without SMTP settings the Worker falls back to any provider that takes one bearer-authenticated JSON POST (`NOTICE_MAIL_URL`, `NOTICE_MAIL_KEY`, `NOTICE_MAIL_FROM`). SMTP wins when both are set. Notices are rare (a report, a takedown, a counter-notice).

## The public pages

The platform host (`lightpost.wemiller.com`) serves the sales pages itself: `/` (a short landing page), `/features`, `/pricing`, `/compare` and `/faq`, in nine languages (`?lang=` or the browser's language), next to `/terms` and `/report`. No scripts, a strict content policy. The text lives in `engine/funnel-text/<lang>.json` (English is the source; a test fails if a language is missing a text or changes a placeholder). Prices come from `PRICE_MONTHLY` and `PRICE_YEARLY` in `wrangler.toml` (a test fails if they differ from the editor's); the trial length and verification fee are read from the licensing catalog, with `TRIAL_DAYS` and `VERIFY_FEE` only as the fallback; the storage and traffic limits come from the quota settings. The Start links go to `EDITOR_URL`, where sign-up and sign-in stay. The comparison names other kinds of service in general terms and says where they are stronger; check it again before launch, since other companies change their plans.

## Who is named on the terms page and the report form

`OPERATOR_NAME`, `CONTACT_EMAIL` and `DMCA_AGENT` are in `edge/wrangler.toml`. The report form repeats the contact address for copyright notices and other legal questions. A US copyright agent must be registered with the US Copyright Office, and the agent's address becomes public record, so use a mailbox or PO box rather than a home address. When there is one, set `DMCA_ADDRESS` (shown on the terms page only together with an agent).

## Approval-only sign-up (the default)

`SIGNUP = "approval"`: anyone can ask for an account with an email address; the account cannot pay or make a site until you approve it. Apply migrations `0112_approvals` and `0115_signup_confirm` before deploying (existing accounts and requests keep working). The person first confirms the address with a link sent to it (`/confirm/<token>`, 7 days); until then it is not a request, you are not told and it is not on the list. With no mail set up nobody can confirm, so requests go straight to the list with `confirmed: false`; look twice at who is asking. Set `OWNER_EMAIL` (or rely on `CONTACT_EMAIL`) and the SMTP secrets so you get a mail with a private approve/reject link for each request. With the platform key:

```bash
curl -s "https://lightpost.wemiller.com/platform/signups?status=pending" -H "authorization: Bearer $PLATFORM_KEY"      # pending, approved, rejected, revoked or all
curl -s -X POST https://lightpost.wemiller.com/platform/signups/<user_id>/approve -H "authorization: Bearer $PLATFORM_KEY"   # also reject, revoke
```

Approve emails the person. Reject is silent and blocks that address (approving later lifts the block). A rejected request's email address is deleted after 30 days and only its hash stays, for the block; a request nobody answered is deleted after 90 days, and that person may ask again. Revoke stops new plans and sites and any further publishing for that account; what is already live keeps being served. Applying never asks for identity verification: that happens at publish, and a site goes live only for an approved account whose owner is verified. Identity verification still comes before a site goes live.

## Invite codes (optional)

With `SIGNUP = "invite"` a new account needs an invite code. Apply migration `0111_invites` before deploying (accounts that already exist are allowed automatically). With the platform key:

```bash
# make two codes (shown once; only a hash is kept)
curl -s -X POST https://lightpost.wemiller.com/platform/invites -H "authorization: Bearer $PLATFORM_KEY" -d '{"label":"Aunt Rosa","count":2}'
# list them (open, used or revoked; never the codes)
curl -s https://lightpost.wemiller.com/platform/invites -H "authorization: Bearer $PLATFORM_KEY"
# revoke one (a used one also stops that account paying or making new sites)
curl -s -X DELETE https://lightpost.wemiller.com/platform/invites/<invite_id> -H "authorization: Bearer $PLATFORM_KEY"
```

Set `SIGNUP = "open"` to open sign-up to everyone (do the copyright-agent registration and counsel items first). The public pages switch back to the plain start button.
