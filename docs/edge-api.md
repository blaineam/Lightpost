# The edge API

A static website cannot receive a form post, count who is visiting or run a help desk. Lightpost's
**edge** is one small Cloudflare Worker (`edge/worker.js`, one plain ES module, no dependencies) with a
D1 database that does these things. The Helper deploys it into the **owner's own Cloudflare account**
(`scripts/helper-edge.mjs`); no server of Lightpost's is involved. This page is the contract that the
site-side sections (contact form, sign-up, help desk, visit beacon) and the editor's dashboard are
built against.

Base URL: the address the Helper reports, such as `https://lightpost-edge.<name>.workers.dev` (below, `EDGE`).
All bodies are JSON. Every response has `cache-control: no-store`. Timestamps (`at`, `now`, `updated`)
are milliseconds since 1970 (UTC). Days are UTC `YYYY-MM-DD`.

## Settings (set by the Helper)

| Binding | Kind | Meaning |
|---|---|---|
| `DB` | D1 | the database (`edge/migrations.js`) |
| `SITE_ORIGINS` | text | comma separated website origins allowed to call (`https://rosasbakery.com`) |
| `ADMIN_ORIGINS` | text | more origins allowed for admin calls only, such as the editor on `http://localhost:4000` |
| `ADMIN_KEY_HASH` | secret | SHA-256 (hex) of the admin key; the key itself is shown once and never stored |
| `SALT` | secret | random salt for visitor hashes |
| `WEBHOOK_URL` | text, optional | `https://` address told about new form posts and tickets |
| `NEWSLETTER_PROVIDER`, `NEWSLETTER_TARGET`, `NEWSLETTER_KEY` | text, text, secret | where sign-ups go on to (below) |

## Rules for every request

- **CORS and origin.** Public endpoints answer only when the request's `Origin` is one of `SITE_ORIGINS`
  (otherwise `403 forbidden`, and a request with no `Origin` is refused too). Admin endpoints also accept
  `ADMIN_ORIGINS`, and a call with no `Origin` (curl) when the key is right. Allowed origins get
  `access-control-allow-origin` set to that origin (never `*`) and `OPTIONS` preflights answer `204`.
  `sendBeacon` and `fetch` both work; a body of `content-type: text/plain` is read as JSON.
- **Errors** are `{ "error": "<code>" }` with a status: `400 bad_request`, `400 consent_required`,
  `401 unauthorized`, `403 forbidden`, `404 not_found`, `413 too_large`, `429 rate_limited`
  (with `retry-after` seconds), `500 not_configured` or `500 server`.
- **Limits.** Bodies: forms 20 000 characters, sign-up 2 000, visit 2 000, ticket 20 000, reply 10 000,
  admin 20 000. Per visitor hash, per hour: 10 form posts, 5 sign-ups, 600 visit pings, 5 new tickets,
  30 ticket replies, 120 ticket reads.
- **Honeypot.** `POST /f`, `/n` and `/t` accept an extra `_hp` field. Put an input named `_hp` in the form,
  hidden from people (not `display:none`-only; use off-screen positioning and `tabindex="-1"`,
  `autocomplete="off"`). If it has a value the Worker answers `200 { "ok": true }` and keeps nothing.
- **Privacy.** Nothing is logged. No address or browser string is stored. A visitor is only
  `sha256(SALT | day | address | browser)` cut to 32 characters, which changes every day, so it cannot be
  followed across days or turned back into an address. No cookies are set or read.

## `GET /`

Health check, no origin needed. `200 { "ok": true, "name": "lightpost-edge", "version": 1 }`.

## Forms: `POST /f/<formId>`

`formId` is 1 to 40 letters, digits, `-` or `_`. Request:

```json
{ "fields": { "Name": "Rosa", "Message": "Hello" }, "_hp": "" }
```

`fields`: 1 to 30 entries; names are 1 to 40 of letters, digits, space, `_`, `-`; values are strings up to
5 000 characters (numbers and booleans become strings; anything else is refused). At least one value must
be non-empty. A plain HTML form post (`application/x-www-form-urlencoded`) is also accepted, with the
fields as the form's own and `_hp` taken out.

Response `201 { "ok": true }`. If `WEBHOOK_URL` is set the Worker also POSTs
`{ "type": "form", "formId", "fields", "at" }` to it; a failing webhook never fails the visitor.

## Newsletter: `POST /n`

```json
{ "email": "rosa@example.com", "name": "Rosa", "consent": true,
  "consentText": "Send me the monthly news", "source": "/blog/", "_hp": "" }
```

`email` required (lower-cased, 254 characters at most). **`consent` must be exactly `true`**, otherwise
`400 consent_required`. `consentText` (300) is the wording the person agreed to; it is stored with the time.
`name` (100) and `source` (100, the page it came from) are optional. Response `201 { "ok": true }`, the same
for a new and a repeat address (nothing reveals who is already subscribed). A sign-up is passed on to the
provider once; if that failed, the next sign-up with the same address tries again. The state is
`pending`, `stored` (no provider set), `sent` or `failed` in the admin list.

| `NEWSLETTER_PROVIDER` | `NEWSLETTER_TARGET` | `NEWSLETTER_KEY` | What is called |
|---|---|---|---|
| `mailchimp` | list id | API key (`…-us21`; the data centre comes from it) | `POST https://<dc>.api.mailchimp.com/3.0/lists/<id>/members` |
| `buttondown` | not used | API key | `POST https://api.buttondown.com/v1/subscribers` |
| `kit` | form id, optional | API key (v4) | `POST https://api.kit.com/v4/subscribers`, then `/v4/forms/<id>/subscribers` |
| `mailerlite` | group id, optional | API token | `POST https://connect.mailerlite.com/api/subscribers` |
| `webhook` | `https://` address | optional, sent as `Authorization: Bearer` | `POST { email, name, consent, source, at }` |
| `shoutfetti` | the owner's Shoutfetti sign-up address (`https://`) | its token, sent as `Authorization: Bearer` | same body as `webhook` |

## Visits: `POST /v`

The page's beacon, once per page view:

```json
{ "path": "/pricing/", "referrer": "https://www.example.com/search?q=x" }
```

`path` required, starts with `/` (query and fragment are dropped). `referrer` optional; only its host name is
kept, and the site's own host counts as direct. The country is Cloudflare's own (`request.cf.country`).
Known robots are ignored. Response `204`, no body. Use `navigator.sendBeacon(EDGE + '/v', JSON.stringify(...))`.

Counted per day: `all`, per page, per referrer host and per country, each as `views` and `visitors`
(a visitor hash counts once per key per day). `recent` visits (hash and path) are kept for an hour for the live count.

## Help desk tickets

**Create:** `POST /t` with `{ "email", "name"?, "subject", "message", "_hp"? }`
(`subject` up to 150, `message` up to 5 000, `name` up to 100). Response
`201 { "ok": true, "token": "<43 characters>" }`. **The token is the ticket's secret link**: build the
page address from it (for example `https://rosasbakery.com/help/#<token>`, and show or email it to the
visitor). It is stored only as a hash, so it cannot be recovered; the Worker sends no email itself
(use `WEBHOOK_URL` for new-ticket and reply notices to the owner).

**Read:** `GET /t/<token>` →
`{ "subject", "status": "open" | "closed", "at", "messages": [ { "from": "visitor" | "owner", "body", "at" } ] }`.
The visitor's email is never returned. Unknown tokens are `404`.

**Reply:** `POST /t/<token>/reply` with `{ "message" }` → `201 { "ok": true }`. A reply to a closed ticket reopens it.

Webhook notices: `{ "type": "ticket", "id", "email", "name", "subject", "message", "at" }` and
`{ "type": "ticket-reply", "id", "subject", "message", "at" }`.

## Admin endpoints

Send `Authorization: Bearer <admin key>` (the key looks like `lp_…`, 46 characters). Wrong or missing: `401`.
The key is compared by its SHA-256 hash in constant time. Admin pages must call from a browser origin listed
in `SITE_ORIGINS` or `ADMIN_ORIGINS`.

| Call | Answer |
|---|---|
| `GET /live` | `{ now, live, today: { views, visitors }, topPages: [{ path, views, visitors }], topReferrers: [{ referrer, views, visitors }], topCountries: [{ country, views, visitors }] }`; `live` is distinct visitors in the last 5 minutes; tops are today's, 10 each (`referrer: ""` is direct, `country: "XX"` unknown) |
| `GET /admin/stats?days=30` | `{ days: [{ day, views, visitors }], topPages, topReferrers, topCountries }`, 1 to 90 days, oldest first, zero-filled; tops sum the days (visitors are summed per day, so not unique across days) |
| `GET /admin/forms?formId=&limit=50` | `{ items: [{ id, formId, fields, at, forwarded }] }` newest first, `limit` up to 200 |
| `GET /admin/export/forms?formId=` | a CSV file (up to 10 000 newest posts, one column per field name); text starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet never runs it |
| `GET /admin/export/subscribers` | a CSV file: email, name, agreed to, agreed on, page, status |
| `DELETE /admin/forms/<id>` | `{ ok: true }` or `404` |
| `GET /admin/subscribers?limit=200` | `{ items: [{ email, name, consent, at, source, status }] }` |
| `DELETE /admin/subscribers/<url-encoded email>` | `{ ok: true }` or `404` (removes them here only, not at the provider) |
| `GET /admin/tickets?status=open\|closed\|all&limit=50` | `{ items: [{ id, email, name, subject, status, at, updated, messages, awaitingReply }] }`, most recently active first; `awaitingReply` is an open ticket whose last message is the visitor's |
| `GET /admin/tickets/<id>` | the ticket as above plus `messages: [{ from, body, at }]` |
| `POST /admin/tickets/<id>/reply` | body `{ "message" }`, `201 { ok: true }`; also reopens |
| `POST /admin/tickets/<id>/close`, `.../reopen` | `{ ok: true }` |

## Deploying and updating (the Helper)

`scripts/helper-edge.mjs` (`deployEdge`) uses the owner's Cloudflare token (permissions: Workers Scripts
edit and D1 edit, on top of the domain ones; `tokenUrl({ edge: true })` opens the token page with them ticked) to:
create the D1 database `<name>-db`, run the migrations not yet recorded in its `_migrations` table,
upload the Worker with its settings and secrets in one request, and enable `<name>.<account>.workers.dev`
(or attach a hostname on one of the owner's own domains). It returns `{ url, adminKey, name, updated }`.
`adminKey` is shown once; only its hash is kept. Running it again updates the Worker and keeps the key
(`adminKey` is `null`) unless `rotateKey` is set. Settings the owner changes in the Helper (origins,
webhook, newsletter) are re-sent every time.

## Changing the database

Add a new entry to `MIGRATIONS` in `edge/migrations.js`; never edit an old one. The Helper applies it on the
next deploy. Every statement the Worker runs is listed in `SQL` in `edge/worker.js`.
