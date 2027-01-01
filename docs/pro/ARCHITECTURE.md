# Lightpost Hosted: design

The hosted edition is the same open-source repo (AGPL), run by us. Self-hosting stays supported and
free; nothing here changes `edge/worker.js` for single-owner users until the tenant mode is switched
on by a setting. Billing is not built yet.

## 1. Projects and sign-in
Today a project lives in the browser (IndexedDB) or in the owner's GitHub. Hosted adds a server copy:
`projects(site_id, rev, blob_key, updated)` with content in the bucket under `sites/<site_id>/`. Sign-in is
**passkeys only** (WebAuthn): `users`, `credentials(user_id, cred_id, public_key, counter)`, a
recovery code shown once. No passwords, no email-link phishing surface. The editor works offline and
syncs by revision (compare-and-swap on `rev`; a stale write returns 409 and the editor offers a merge).

## 2. Edge multi-tenancy (built: `edge/tenancy.js`)
`edge/worker.js` assumed one owner, one `SITE_ORIGINS`, one admin key. Rather than add a `site_id`
column to ~40 tables and trust every one of ~280 queries to filter on it, each site gets **its own
database** (a Durable Object's SQLite, reached through `env.TENANT_DB(siteId)`), so a missing `WHERE`
cannot leak another site's rows. In tenant mode (`env.CONTROL` present):
- A small control database (`CONTROL_MIGRATIONS`, `0100_sites`) holds `sites` (id, status, per-site
  salt, admin key hash, a short settings list) and `site_origins` (each origin belongs to one site).
  It holds no visitor data.
- A request is matched to one site by its `Origin`; with no Origin (a script, a webhook) by
  `x-lp-site` / `?site=` plus that site's own key or signature. No match, or a control database that
  cannot answer, is `403`, never a fallback. A suspended site is `403 suspended` and its data is kept.
- The Worker then runs with an environment **built from that site alone** (its database, salt, key,
  origins, retention); nothing from the platform's environment is copied in. Visitor hashes use the
  per-site salt, so they cannot be joined across sites.
- The daily job runs once per active site (`forEachSite`); one failing never stops the rest.
- Single-owner Workers (the Helper's deploy) are unchanged.

### Storage and backups (built: `edge/hosted.js`, `scripts/hosted-backup.mjs`)
Each site's database is a Durable Object's SQLite (`SiteDb`), migrated on first use and answered in
the shape D1 uses, so `worker.js` is unchanged. Backups are **pulled, not pushed**: the platform
exposes `/platform/sites` and `/platform/export/<site>` behind a platform key, and
`scripts/hosted-backup.mjs` (run on your own computer or NAS) writes each site's rows to a folder and
runs `rclone copy` to a remote you configured. Make that remote an **rclone `crypt` remote over IDrive
e2 or Backblaze B2**: names and contents are encrypted with a key only the operator holds, so the
storage company can read nothing. `copy --immutable` never deletes or overwrites an old backup.
What this does and does not protect: the storage provider cannot read customer data; the operator
can. Bad content is stopped before it is stored (checks at publish, see `HOSTED.md`), not by
inspecting encrypted backups. **Site files and media live in your own S3-compatible storage (IDrive e2 or
Backblaze B2), not R2** (`edge/s3.js`, `edge/serve.js`): the Worker signs its own requests (AWS
Signature V4, tested against AWS's published vector), so any S3-compatible service works. With
`CRYPT_KEY` set, the bucket holds **rclone-crypt files** (`edge/crypt.js`, a JavaScript port of rclone's
crypt: XSalsa20-Poly1305 contents in 64 KiB blocks, EME-encrypted names): the Worker decrypts on the fly, the
storage company sees only ciphertext, and the same bucket can be read, copied and restored with plain
rclone. Checked both ways against rclone 1.76 (fixtures in `tests/`). Derive the key on your own computer
with `scripts/crypt-key.mjs` and give the Worker only the derived key. Limits to know: a Worker cannot
run rclone's Go program, so only the S3 API (which covers e2 and B2) and the crypt format are ported,
not rclone's other backends; files are decrypted whole in memory, so keep single files modest (tens of
MB); the Worker can read plaintext, so this protects against the storage provider, not against us.
A customer who deletes a site has it removed from the bucket.

### Provisioning and publishing (built: `edge/provision.js`)

- Platform key: `POST /platform/sites` (id, name, origins) creates a site and returns its admin key once; `/platform/sites/<id>/status` (active, suspended, closed), `/hosts` (give the site a website address; one host belongs to one site) and `/key` (new key, old one stops working).
- Site key: `PUT /publish/<site>/<rev>/<path>` stores one file of a new copy; `POST /publish/<site>/<rev>/live` with `{host}` makes that copy live, only if it has an `index.html` and the host is the site's own. Only listed file types, up to 25 MB each; hidden and parent-folder paths are refused. Suspended sites cannot publish.
- Not yet: per-site storage quotas and rate limits (with billing), and content checks at upload (see the moderation item in the order of work).

### Accounts and projects (built: `edge/accounts.js`)

- Passkeys only: `/account/register/{options,verify}`, `/account/login/{options,verify}`, `/account/recover` (a recovery code works once, issues the next and ends every session), `/account/logout`, `/account/logout/everywhere`, `/account/me`, `DELETE /account/passkeys/<id>` (ends every other session; the last passkey cannot be removed, `last_passkey`). ES256 only, user verification required, attestation not requested. A counter that goes backwards is refused. Needs `RP_ID` (`wemiller.com`) and `ACCOUNT_ORIGINS` (`https://wemiller.com`), because the editor is served at `https://wemiller.com/tools/lightpost/`.
- A site's owner is set by the platform (`/platform/sites/<id>/owner`), which is how billing will connect an account to a site.
- Project: `GET|PUT /account/sites/<site>/project`. A save sends `If-Match: <rev>` (0 the first time); a stale one gets 409 with the current revision. Each save is a new file and the revision decides which is current, so a lost race leaves nothing wrong. Owner only; others get 404. Suspended sites can read but not save.
- Not yet: sign-up is open (nothing is billed or gated), so account creation must be tied to the card-and-identity step before launch.

## 3. Publish and domains
One-click publish writes the built site to the bucket under `pub/<site_id>/<rev>/`, then moves the `domains` row's `rev`
(`goLive`, only for a host the site owns). The serving Worker maps host to site and rev. **There is no default subdomain:**
a site is public only on the customer's own domain (a private `noindex` preview address exists while
building). Domains are Cloudflare for SaaS custom hostnames (a Lightpost-run Cloudflare account; we only call
its API); a domain is bound to exactly one `site_id`. Two ways in: bring your own (nameservers to a
zone we manage, or www CNAME, validated by TXT) or buy one, through a `Registrar` interface with a
Cloudflare Registrar API driver first and a Porkbun driver as fallback. Buying is a one-time Stripe
payment per domain-year (consumable, no subscription), checked against the registrar's live price
immediately before registering, with an idempotency key; the registrant contact is the customer.
Renewals are new purchases prompted by email; nothing auto-charges. No premium domains (the check
rejects them).

## 4. Billing, identity and quotas

Built (`edge/licensing.js`, routes in `edge/accounts.js`): billing goes through the shared Licensing service, which other apps share. That service holds the Stripe keys, takes the webhooks, and Stripe Managed Payments there makes Stripe the seller of record for tax. This Worker holds no payment key and no webhook (`LICENSING_URL`, `LICENSING_KEY`).

- `GET /account/billing`: what the account is entitled to (active, plan, until, renews). `POST /account/billing/checkout` (`plan`: monthly or yearly) returns the Licensing service's checkout page; `POST /account/billing/portal` its customer portal. Return pages must be the editor's own origins.
- A site exists only for an account that has paid: `POST /account/sites` asks the service fresh, then creates the site (up to 3 per account). Signing up with a passkey is free and creates nothing else.
- When the subscription lapses, the account's sites become read-only (`lapsed`, dated in `lapsed_at`): visitors still see them for 30 days, the project can still be opened and exported, and publishing, saving and form posts stop. After that they are offline, nothing deleted. A renewal brings back only the sites billing changed, never one a moderator suspended. This runs when the editor asks for billing and in the daily pass. If the service can't be reached nothing changes: an outage is never read as "not paid".
- The owner publishes while signed in with their passkey (no site key is handed out).

Identity: `POST /account/billing/identity` sends the owner to Stripe Identity through the Licensing service (no document or photo reaches us, only the outcome). A site with an owner can be saved to but cannot publish or go live until its owner is verified (`identity_required`); the answer is remembered once verified, and an outage never lets an unverified site through. `IDENTITY_REQUIRED=off` lifts the gate for testing.

Verification-fee trial (Lightpost's side built; the checkout and Stripe objects are the Licensing service's): the checkout takes a one-time verification fee and puts the card on file under a short trial; passing identity ends the trial and starts the plan with the fee credited against the first payment; failing, cancelling or running out of time ends the entitlement and keeps the fee. Lightpost never starts a second checkout for an account that is subscribed or inside its window (`already_subscribed`), so the fee cannot be charged twice by a retry. `GET /account/billing/terms` returns the plain-words disclosure, with the fee and days read from the Licensing service's catalog (`GET /v1/plans/lightpost`, so there is one source), beside the optional-support note; the same disclosure is sent to the service with checkout, but Stripe's page cannot carry it under Managed Payments, so Lightpost's own page must show it before the redirect: checkout answers `400 terms_required` (with the note) until the request says `accepted: true`; `GET /account/billing` shows the trial window and the fee.

### Moderation and takedowns (built: `edge/moderation.js`; policy in [MODERATION.md](MODERATION.md))

- **Terms:** `GET /terms` (and `/acceptable-use`, which jumps to its section) serves the terms of service and acceptable use in the visitor's language (`?lang=` or the browser's), English text binding with a nine-language summary. `OPERATOR_NAME`, `CONTACT_EMAIL` and `DMCA_AGENT` fill the contact lines. Checkout needs `accepted: true` (`terms_required` otherwise) and records the version in `terms_accepted`; `GET /account/billing/terms` returns `terms_url` and `terms_version`.
- **Reports:** `GET /report` is a plain form and `POST /report` files a report (copyright, child-safety, illegal, phishing, abuse, other). No account is needed; the reporter's contact is optional. Abuse protection is in `edge/report-guard.js`: size limit, pace per visitor (minute and day), hourly cap for the form, daily cap per reported site, repeats collapsed, hidden field, signed form token, optional Turnstile (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET`). Child-safety reports skip the token, hidden field, challenge and per-site cap. Counters are hashed and expire with their window (`limited()` takes minute, hour or day windows).
- **Operator actions** (platform key only): list reports (child-safety first), take down one file or a whole site, restore, dismiss. The answer to a file takedown lists the live files it covers (`files`, `published`), so a mistyped path shows at once. A person decides every one; nothing is automatic and nothing scans content.
- **Enforcement:** a file takedown is checked on every request, covers every address of the page (`login`, `login/`, `login.html` and `login/index.html` are one page; `/` is the home page; no path is the whole site) and stays in force if the path is published again (451 for copyright/illegal/child-safety, 410 otherwise). A whole-site takedown suspends the site whatever its plan is doing, and a renewal, a sync or setting its status never lifts it; restoring does, and gives back the status the plan calls for.
- **Owners:** `GET /account/sites/<id>/notices` lists what was taken down and why; a copyright claim shows the claim and the claimant's contact so a counter-notice can answer it. `POST .../notices/<id>/counter` records a counter-notice or appeal (one per takedown). It changes nothing by itself: the operator decides.
- **Audit trail:** every operator and owner action is appended to a hash-chained table; `GET /platform/audit` lists it and `GET /platform/audit/verify` shows whether any row was altered or removed.

### Email notices (built: `edge/notify.js`, `engine/notice-mail.js`)

- **Optional and confirmed:** accounts have no email by design. An owner may add one address for notices (`POST /account/email`); a link emailed to it must be opened (`GET /notice/confirm?t=…`) before anything else is sent, and asking needs an approved account, with daily limits for each account and each address. `GET` shows it masked, `DELETE` removes it and drops anything waiting. It is used for nothing else.
- **What is sent:** a takedown, a restore, a domain warning (first missed check) and a domain release (third), in the owner's language (nine). The text says what happened and points to the editor; it never carries a report's contents or who made it.
- **How:** any provider that takes one JSON request (`NOTICE_MAIL_URL`, `NOTICE_MAIL_KEY` bearer, `NOTICE_MAIL_FROM`; body `{from, to, subject, text}`). Without those nothing is sent and adding an address answers `mail_not_configured`. Notices are queued in an outbox, sent at once when possible, retried by the daily job and dropped after two weeks. A queued notice for an address that was removed is skipped. `EDITOR_URL` (default `https://wemiller.com/tools/lightpost/`) is the link in the text.
- **Editor:** the Hosted box has an "Email for notices (optional)" field with the same promise.

### Self-serve domains (built: `edge/domains.js`)

- An owner adds a host (`POST /account/sites/<id>/domains {host}`) and gets two DNS records to create: a TXT proof at `_lightpost-challenge.<host>` (`lightpost-site-verification=<random token>`) and a CNAME to the platform's target. Nothing is claimed until `POST .../domains/<host>/verify` sees the TXT over DNS-over-HTTPS (`DOH_URL`, default Cloudflare's resolver; a resolver failure is "try again", never a pass).
- Only real names are accepted: no IP addresses, reserved endings (`.local`, `.test`, ...), or the platform's own names (`PLATFORM_HOST`, `CNAME_TARGET`, `RESERVED_DOMAINS`). A site holds up to 5 (`MAX_DOMAINS`), changes are paced per account, and a site that is not active cannot add or verify.
- A host belongs to one site. A host another customer claimed this way moves only when the new claimant proves control and the old proof is gone from DNS as well; a host the platform assigned never moves this way.
- With `CF_API_TOKEN` and `CF_ZONE_ID`, a verified host also gets a Cloudflare for SaaS custom hostname (HTTP validation, DV certificate), created once and retried on the next verify if it failed; `GET .../domains` reports `ready` only when both the hostname and its certificate are active. Removing the domain removes the hostname.
- **Daily recheck** (`recheckDomains`, in the scheduled job): each verified host's TXT proof is looked up about daily. Missing once or twice only shows the owner a warning (`proof_missing`); missing three looks in a row releases the host (the site stops answering for it and its Cloudflare hostname is removed), so a sold or moved domain cannot keep serving. A resolver that cannot be asked changes nothing. At most 100 hosts are looked at per run, oldest first.
- Not covered yet: apex domains need CNAME flattening at the customer's DNS provider (the response says so); an owner without a confirmed notice address sees warnings only in the editor.

### Fair-use limits (built: `edge/quota.js`)

- **Storage:** 5 GB per site (published copies plus the saved project) and 10,000 files. An upload that would pass the limit is refused with `storage_quota` (413) and says how much is used; replacing a file counts only the difference.
- **Tidying:** when a copy goes live, the copies live on the site's hosts and the newest three are kept and older ones are removed from storage (a bounded number each time; files that fail to delete are retried).
- **Traffic:** 100 GB served per month per site, counted in bytes per month with nothing about who asked. A site over its allowance answers 503 ("paused until next month", `Retry-After`) until the month turns. Counting runs after the answer (`waitUntil`).
- **Pace:** publishing is limited per site (1,200 requests a minute), project saves per account (60 a minute), sign-in and recovery per caller as before.
- **Changing them:** `STORAGE_LIMIT_BYTES` and `TRAFFIC_LIMIT_BYTES` for the platform, or `storage_limit_bytes` and `traffic_limit_bytes` in one site's settings. `GET /account/sites/<id>/usage` shows an owner their numbers.
- Scale note: traffic counting is one small database write per page served; if sites get busy, move it to a per-site Durable Object that adds up and writes once a minute.

## 5. Security bar
- **Tenant isolation tests:** a fixture with two sites asserts every endpoint, for each admin and
  public call, never reads or writes the other's rows; `tests/unit/tenancy.test.js` posts as each site and reads as each, with cross-keys, cross-origins,
  suspended sites and a failing control database.
- **Rate limits:** per visitor-hash (existing) plus per site and per IP-hash on sign-in and publish.
- **No visitor logs:** unchanged: nothing logged, no addresses stored, no cookies.
- **Signed audit trail:** an append-only `audit(site_id, seq, at, actor, action, prev_hash, sig)`
  chain; each row's HMAC covers the previous hash, so edits or gaps are detectable; the owner can
  export and verify it. Contains actions only, never visitor data.
- Every paid surface shows the support note (`engine/support-note.js`, nine languages).

## 6. Order of work
1. Support note (done). 2. Tenancy: control migration, per-site environment, isolation tests (done).
3. Passkeys + project storage. 4. Publish pointer + serving Worker. 5. Stripe + quotas.
6. Domains and registrar drivers. 7. Audit chain. 8. Identity and takedown. Nothing is deployed and no accounts are opened by this repo's code.

## The editor's Hosted box (built: `studio/js/hosted.js`, `studio/js/panels/hosted.js`)

In the Publish tab, below the other ways to publish (hidden when the editor runs on the owner's own computer): create an account or sign in with a passkey, see the one-time recovery code, choose monthly or yearly, and read the notes. The prices are stated on the page. The fee-and-trial note, the domain sentence and the optional-support note come from `GET /account/billing/terms` in the editor's language. "Continue to payment" stays disabled until the owner ticks that they read the notes, and only then does the editor call checkout with `accepted: true` (the service refuses without it). A trial shows the trial end and a "Verify my identity" button; an active plan shows "Manage billing". Only the session token is kept, on the device, and "Sign out" removes it. The eight non-English translations of the box's wording are machine-written and want a native-speaker review.
