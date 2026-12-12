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

- Passkeys only: `/account/register/{options,verify}`, `/account/login/{options,verify}`, `/account/recover` (a recovery code works once and issues the next), `/account/logout`, `/account/me`. ES256 only, user verification required, attestation not requested. A counter that goes backwards is refused. Needs `RP_ID` and `ACCOUNT_ORIGINS`.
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
Stripe Checkout + webhooks (signature verified, idempotent by event id) set `plan` and `status`.
Hosted has no lifetime. Domain-years are separate one-time payments. Quotas are counters per site per
day; exceeding one never deletes or unpublishes. Cancelling leaves the site up read-only 30 days with
a zip export. Identity: Stripe Identity runs once before the first public publish; we store only
`identity_verified`, its date and the Stripe session id, never documents. Abuse and takedown follow
`HOSTED.md`: unpublish removes the KV pointer and keeps the data; every action is an audit row.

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
