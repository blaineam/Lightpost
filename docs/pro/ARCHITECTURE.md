# Lightpost Hosted: design

The hosted edition is the same open-source repo (AGPL), run by us. Self-hosting stays supported and
free; nothing here changes `edge/worker.js` for single-owner users until the tenant mode is switched
on by a setting. Billing is not built until the owner confirms `PROPOSAL.md`.

## 1. Projects and sign-in
Today a project lives in the browser (IndexedDB) or in the owner's GitHub. Hosted adds a server copy:
`projects(site_id, rev, blob_key, updated)` with content in R2 under `sites/<site_id>/`. Sign-in is
**passkeys only** (WebAuthn): `users`, `credentials(user_id, cred_id, public_key, counter)`, a
recovery code shown once. No passwords, no email-link phishing surface. The editor works offline and
syncs by revision (compare-and-swap on `rev`; a stale write returns 409 and the editor offers a merge).

## 2. Edge multi-tenancy
`edge/worker.js` assumes one owner, one `SITE_ORIGINS`, one admin key. Tenant mode adds:
- `site_id TEXT NOT NULL` first in every table's key and index, and a migration `0100_tenancy` that
  adds it (default `'_self'` so single-owner databases keep working).
- A `sites` table: `site_id`, `origins`, `admin_key_hash`, `plan`, `quota_*`, `status`. The request's
  `Origin` (public) or bearer key (admin) selects the site; no match is `403`, never a fallback.
- Every query goes through one `scoped(site_id)` helper that binds `site_id`; raw `DB.prepare` outside
  it fails the lint test.
- Visitor hash salt is per site and per day, so hashes cannot be joined across tenants.

## 3. Publish and domains
One-click publish writes the built site to R2 `pub/<site_id>/<rev>/`, then atomically moves a KV
pointer `site:<host> -> rev`. A serving Worker maps host to pointer. Custom domains use Cloudflare for
SaaS custom hostnames (the owner opens that account; we only call its API). Domain verification is a
TXT/CNAME the user adds; a domain is bound to exactly one `site_id`.

## 4. Billing and quotas
Stripe Checkout + webhooks (signature verified, idempotent by event id) set `plan` and `status`.
Quotas are counters per site per day; exceeding one never deletes or unpublishes. Cancelling leaves the
site up read-only 30 days and exports a zip.

## 5. Security bar
- **Tenant isolation tests:** a fixture with two sites asserts every endpoint, for each admin and
  public call, never reads or writes the other's rows; a property test walks every table for a
  `site_id` column and every query for the scoped helper.
- **Rate limits:** per visitor-hash (existing) plus per site and per IP-hash on sign-in and publish.
- **No visitor logs:** unchanged: nothing logged, no addresses stored, no cookies.
- **Signed audit trail:** an append-only `audit(site_id, seq, at, actor, action, prev_hash, sig)`
  chain; each row's HMAC covers the previous hash, so edits or gaps are detectable; the owner can
  export and verify it. Contains actions only, never visitor data.
- Every paid surface shows the support note (`engine/support-note.js`, nine languages).

## 6. Order of work
1. Support note (done). 2. Tenancy migration + scoped helper + isolation tests (after owner yes).
3. Passkeys + project storage. 4. Publish pointer + serving Worker. 5. Stripe + quotas.
6. Domains. 7. Audit chain. Nothing is deployed and no accounts are opened by this repo's code.
