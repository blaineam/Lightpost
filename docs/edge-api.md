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
| `RETENTION_DAYS` | text, optional | form messages and *closed* help requests (with their messages) older than this many days are deleted once a day (cron `17 3 * * *`, set by the Helper). Sign-ups and open requests are never deleted this way. Unset keeps everything |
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
  admin 20 000, booking 4 000, RSVP 10 000, ticket order 2 000, gift 3 000. Per visitor hash, per hour:
  10 form posts, 5 sign-ups, 600 visit pings, 5 new help-desk tickets, 30 help-desk replies, 120 reads
  (including the availability, RSVP, ticket and registry pages), 5 bookings, 10 RSVPs, 5 ticket orders, 20 gift choices, 30 poll, quiz, survey or game answers, 300 poll result reads. Poll, quiz, survey and game answers: 10 000 characters.
- **Honeypot.** `POST /f`, `/n`, `/t`, `/b`, `/rsvp`, `/tix`, `/gift` and `/p` accept an extra `_hp` field. Put an input named `_hp` in the form,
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

## Polls, quizzes, surveys and games: `POST /p/<playId>`

`playId` is 1 to 40 letters, digits, `-` or `_` (the section's own id). One request per finished poll vote,
quiz, survey, "which one are you" or game:

```json
{ "kind": "poll", "voter": "9f3a…", "answers": { "c": ["0", "2"] }, "_hp": "" }
{ "kind": "quiz", "voter": "9f3a…", "answers": { "q1": "1", "q2": ["0", "2"], "q3": "paris" }, "score": 2, "max": 3, "result": "Well done" }
```

- `kind`: `poll`, `quiz`, `survey`, `picker`, `memory` or `wordgame`.
- `answers`: up to 60 entries; names of 1 to 20 letters, digits, `-` or `_` (`c` for a poll, `q1`, `q2`… for
  questions); each value a string up to 2 000 characters, a number (kept as a string) or a list of up to 30
  strings of up to 200 characters.
- A **poll** needs `answers.c`: 1 to 12 different choice numbers (`"0"` is the first choice).
- `score` and `max` (whole numbers 0 to 100 000) and `result` (100 characters) are optional.
- `voter` is a random note the visitor's browser keeps for itself (8 to 64 letters, digits, `-`, `_`). It is
  stored only as `sha256(SALT | play | playId | voter)`, so it cannot be read back or used to link two polls.
  Without it, the visitor hash of the day is used.
- A poll keeps **one vote for each voter** (a unique index). A second vote answers
  `200 { "ok": true, "duplicate": true }` and counts nothing. Everything else may be sent again and again.
- `201 { "ok": true }`. A survey also posts `{ "type": "survey", "playId", "answers", "at" }` to `WEBHOOK_URL`.
- One browser cannot be told from another that has cleared its storage, so "one vote" means one for each
  browser, not one for each person.

**`GET /p/<playId>/results`**: `200 { "total": 12, "counts": { "0": 7, "1": 5 } }`, the running totals of a poll,
kept in their own table so this is one small read. Anyone allowed to call the server can read them.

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
| `GET /admin/check` | `{ ok, version, database, sites, editors, webhook, newsletter, keepDays }`: what is set up, never a secret. The Helper's **Check my server** button uses it |
| `GET /admin/stats?days=30` | `{ days: [{ day, views, visitors }], topPages, topReferrers, topCountries }`, 1 to 90 days, oldest first, zero-filled; tops sum the days (visitors are summed per day, so not unique across days) |
| `GET /admin/forms?formId=&limit=50` | `{ items: [{ id, formId, fields, at, forwarded }] }` newest first, `limit` up to 200 |
| `GET /admin/export/forms?formId=` | a CSV file (up to 10 000 newest posts, one column per field name); text starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet never runs it |
| `GET /admin/export/subscribers` | a CSV file: email, name, agreed to, agreed on, page, status |
| `GET /admin/play` | `{ items: [{ playId, kind, total, last }] }`, most recent first |
| `GET /admin/play/<playId>?limit=500` | `{ playId, total, items: [{ id, kind, answers, score, max, result, at }] }`, newest first, `limit` up to 1000 |
| `GET /admin/export/play?playId=` | a CSV file (up to 10 000 newest answers, one column per answer name, lists joined with `; `), formula-safe |
| `DELETE /admin/play/<playId>/<entryId>` | removes one answer (a poll's totals go down with it); `404` if unknown |
| `DELETE /admin/play/<playId>` | removes every answer and the poll's totals |
| `DELETE /admin/forms/<id>` | `{ ok: true }` or `404` |
| `GET /admin/subscribers?limit=200` | `{ items: [{ email, name, consent, at, source, status }] }` |
| `DELETE /admin/subscribers/<url-encoded email>` | `{ ok: true }` or `404` (removes them here only, not at the provider) |
| `GET /admin/tickets?status=open\|closed\|all&limit=50` | `{ items: [{ id, email, name, subject, status, at, updated, messages, awaitingReply }] }`, most recently active first; `awaitingReply` is an open ticket whose last message is the visitor's |
| `GET /admin/tickets/<id>` | the ticket as above plus `messages: [{ from, body, at }]` |
| `POST /admin/tickets/<id>/reply` | body `{ "message" }`, `201 { ok: true }`; also reopens |
| `POST /admin/tickets/<id>/close`, `.../reopen` | `{ ok: true }` |

## Booking, events, tickets and a gift registry

Four kinds of thing can be counted by the Worker so that nobody books a full slot, takes the last ticket or
reserves a gift twice. The owner describes each one in the editor, which **sends the setup** to the Worker
(below); the website's section then shows what is left and takes the visitor's choice. Each is named by an `id`
of 1 to 40 letters, digits, `-` or `_` (the editor uses the section's address name). The Worker handles **no
payment**: a paid ticket only carries the owner's own payment link, and the owner marks it paid by hand.
Every listing the visitor can read shows counts only, never other people's names or addresses.

### Setup (admin): `POST /admin/cfg/<kind>/<id>`

`kind` is `booking`, `rsvp`, `tickets` or `registry`. The body replaces the earlier setup; anything not
listed is dropped and anything wrong is `400`. `GET /admin/cfg?kind=` lists them (`{ items: [{ kind, id, config, updated }] }`)
and `DELETE /admin/cfg/<kind>/<id>` removes one (the answers stay).

| Kind | Body |
|---|---|
| `booking` | `{ title, zone: "Europe/Paris", slot: 30, hours: { "1": [["09:00","12:00"],["13:00","17:00"]] }, closed: ["2026-12-25"], resources: ["Room A"], capacity: 1, lead: 2, ahead: 60 }`. `hours` is by weekday (0 Sunday to 6 Saturday, up to 3 ranges), `slot` minutes (5 to 480), `closed` days off, `resources` rooms or people (none for one calendar), `capacity` per slot per room, `lead` hours of notice, `ahead` days that can be booked. Times are the owner's wall clock in `zone` |
| `rsvp` | `{ title, capacity: 0, maxGuests: 1, meals: ["Beef","Fish"], deadline: "2026-12-20" }`: `capacity` counts people attending (0 is no limit), `maxGuests` is the most people in one answer including the person answering (more than 1 allows plus-ones) |
| `tickets` | `{ title, types: [{ key, name, price: "$20", free: false, limit: 100, perOrder: 10, payUrl: "https://…" }] }`: `limit` 0 is unlimited, `price` is words only, `payUrl` must be `https://` |
| `registry` | `{ title, items: [{ key, name, url, price, wanted: 1 }] }` |

### Appointments and rooms

- `GET /b/<id>?from=YYYY-MM-DD&days=14` (1 to 31) → `{ title, slot, zone, resources, days: [{ day, slots: [{ time, left, rooms?: [{ name, left }] }] }] }`. Past slots, days off, slots inside the notice time and days beyond `ahead` are not listed.
- `POST /b/<id>` with `{ day, time, resource?, name, email, phone?, note?, _hp? }` → `201 { ok, token, day, time, resource }`; `409 unavailable` when the slot is full, not offered, or the same address already holds it. One address may hold 5 upcoming bookings.
- `POST /b/<id>/cancel` with `{ token }` → `200 { ok }`; the token is the booking's secret (stored as a hash).

### RSVPs

- `GET /rsvp/<id>` → the setup plus `{ attending, full }`.
- `POST /rsvp/<id>` with `{ name, email, attending: "yes"|"no"|"maybe", meal?, party?: [{ name, meal? }], note?, _hp? }` → `201 { ok }`. `party` is the plus-ones; with the person answering they may not exceed `maxGuests`, and a meal must be one of `meals`. Answering again with the same address replaces the answer (nothing reveals who has answered). `409 full` when the people would pass `capacity`, `409 closed` after `deadline`.

### Tickets

- `GET /tix/<id>` → `{ title, types: [{ …setup, left }] }` (`left` is `null` when unlimited).
- `POST /tix/<id>` with `{ type, quantity, name, email, _hp? }` → `201 { ok, token, code, status, payUrl }`. `code` is an 8 character check-in code; `status` is `confirmed` (free) or `unpaid` (then show `payUrl` to the visitor); `409 sold_out` once the type's `limit` would be passed.
- `GET /tix/<id>/<token>` → `{ ticket, quantity, code, status, payUrl }` for the visitor's own ticket page.

### Gift registry

- `GET /gift/<id>` → `{ title, items: [{ key, name, url, price, wanted, reserved, purchased, left }] }`.
- `POST /gift/<id>/item/<key>` with `{ kind: "reserved"|"purchased", quantity?, name, email, note?, _hp? }` → `201 { ok, token }`; `409 taken` when fewer than `quantity` are left.
- `POST /gift/<id>/change` with `{ token, kind: "purchased"|"released" }` turns a reservation into a purchase or gives the gift back.

### Admin lists, check-in and spreadsheets

| Call | Answer |
|---|---|
| `GET /admin/bookings?id=&from=&limit=` | `{ items: [{ id, cfg, day, time, resource, name, email, phone, note, status, at }] }` from `from` on, soonest first |
| `POST /admin/bookings/<n>/cancel` | `{ ok }` |
| `GET /admin/rsvps?id=` | `{ items: [{ …, attending, guests, party: [{ name, meal }] }], attending }` by name |
| `DELETE /admin/rsvps/<n>` | `{ ok }` |
| `GET /admin/orders?id=` | `{ items: [{ id, cfg, type, quantity, name, email, code, status, checked_in, at }] }` |
| `POST /admin/orders/<n>/paid`, `/unpaid`, `/cancel` | `{ ok }`; cancelling gives the tickets back |
| `POST /admin/orders/<n>/checkin` | body `{ people? }` (default everyone) → `{ ok, checkedIn, quantity }`; `400` past the order or when cancelled |
| `POST /admin/checkin` | body `{ code, id?, people? }`, the door: finds the order by its code → the same plus `{ name, type, status, already }` |
| `GET /admin/claims?id=`, `DELETE /admin/claims/<n>` | who chose which gift (the owner only) |
| `GET /admin/export/bookings`, `/rsvps`, `/orders`, `/registry` (`?id=`) | a CSV file each, with the same spreadsheet-safe text as the forms export |

Notices to `WEBHOOK_URL`: `{ type: "booking" | "rsvp" | "order" | "gift", id, …, at }`.

## Deploying and updating (the Helper)

`scripts/helper-edge.mjs` (`deployEdge`) uses the owner's Cloudflare token (permissions: Workers Scripts
edit and D1 edit, on top of the domain ones; `tokenUrl({ edge: true })` opens the token page with them ticked) to:
create the D1 database `<name>-db`, run the migrations not yet recorded in its `_migrations` table,
upload the Worker with its settings and secrets in one request, and enable `<name>.<account>.workers.dev`
(and, when asked, also attach a hostname on one of the owner's own domains). It returns `{ url, adminUrl, adminKey, name, updated }`: `url` is the address visitors use (the own name when given), `adminUrl` is always the `workers.dev` address.
`adminKey` is shown once; only its hash is kept. Running it again updates the Worker and keeps the key
(`adminKey` is `null`) unless `rotateKey` is set. Settings the owner changes in the Helper (origins,
webhook, newsletter) are re-sent every time.

The Helper can attach the Worker to a name on one of your own Cloudflare websites (for example `edge.rosasbakery.com`; the website must be active at Cloudflare).

The Helper's second section reads the server with the admin key (`readInbox`) and checks it (`selfTest`): the two CSV exports, the ticket list, thread, reply, close and reopen calls above, and `GET /admin/check`. The Helper's window may only reach Cloudflare, GitHub and public DNS, so these calls go through two small commands of the program instead (`edge_allow` and `edge_request` in `helper-app/src-tauri/src/main.rs`, rules in `src/edge.rs`):

- `edge_allow` shows a window of the system's own that asks, in the owner's language, whether the Helper may send the admin key to that server. Only a secure address on a public name is accepted (no IP numbers, `localhost` or local-network names, no user name in the address). The answer lasts until the Helper is closed; nothing else can add a server.
- `edge_request` talks only to a server that was allowed: GET or POST, a plain path made of letters, digits and `/-_.?=&%`, an `authorization: Bearer` header and a small JSON body. It never follows a redirect, gives up after 20 seconds and reads at most 4 MB.

This works the same for a `workers.dev` address and for a name of your own.

**The editor** (Grow → Your inbox and visitors) is a web page with a fixed connection rule in `studio/index.html`, which allows `https://*.workers.dev` and cannot name a domain the owner picks later (a page cannot widen its own rule). So it reads the server at `site.edge.adminUrl` (a `workers.dev` address) when that is set, otherwise at `site.edge.url`, and says so plainly when neither is a `workers.dev` address. Published sites are different: their rule is built per site and allows exactly `site.edge.url`. The deploy form's optional "editor address" becomes `ADMIN_ORIGINS`.

## Changing the database

Add a new entry to `MIGRATIONS` in `edge/migrations.js`; never edit an old one. The Helper applies it on the
next deploy. Every statement the Worker runs is listed in `SQL` in `edge/worker.js`.
