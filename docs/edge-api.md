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
| `RETENTION_DAYS` | text, optional | older than this many days, deleted once a day: form messages, *closed* help requests (with their messages), quiz and survey answers, and the members' activity log. Sign-ups, open requests, poll votes (they stop a second vote), bookings, orders and member accounts are never deleted this way. Unset keeps everything |
| `NEWSLETTER_PROVIDER`, `NEWSLETTER_TARGET`, `NEWSLETTER_KEY` | text, text, secret | where sign-ups go on to (below) |
| `MAIL_*`, `STRIPE_*`, `GUMROAD_SECRET`, `HOOK_SECRET`, `MANAGE_URL_*` | text, secret | members (see *Members and customer accounts*) |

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

**`GET /p/<playId>/top`**: `200 { "items": [{ "nick": "Rosa", "score": 5, "max": 5 }] }`, a quiz's ten best scores
from visitors who gave a name (`answers.nick`, plain text, up to 20 characters; anything else is dropped). A `score`
above `max` is refused with `400`. Scores come from the visitor's browser and are not verified.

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
| `GET /admin/check` | `{ ok, version, database, migrations, sites, editors, webhook, newsletter, keepDays, mail, mailDomain, stripe, gumroad, cron }`: what is set up, never a secret (`mail` is the member-mail provider's name or `''`; `mailDomain` is only the domain of `MAIL_FROM`, never the full address; `stripe` and `gumroad` say whether the payment hook's secret is set). `migrations` lists the database updates applied (from `_migrations`); the Helper compares it with the updates this version needs and names any that are missing. The Helper's **Check my server** button uses it |
| `POST /admin/person/export` | body `{ "email": "…" }`. Everything held under one address, for someone who asks what you know about them: `{ email, forms, subscribers, tickets (with their messages), bookings, rsvps, orders, claims, members, comments }`. Form messages are found by their text (case does not matter, `_` and `%` are plain letters). Nothing secret (tokens, codes, password data) is included |
| `POST /admin/person/erase` | body `{ "email": "…", "members": false }`. Erases the same: form messages, the sign-up, help requests and their messages, bookings, replies to invitations, orders and gift claims. With `"members": true` the member account goes too, with its access, purchases and sign-ins, through the same removal a member's own "delete my account" uses: what this Worker can stop it stops (a Stripe subscription is set to end), and if anything else still bills it answers `409 subscription_active` **before erasing anything**. Answers `{ ok, deleted: { members, comments, forms, subscribers, messages, tickets, bookings, rsvps, orders, claims }, membersKept }`. It does not reach the services a sign-up was passed on to (Mailchimp and the rest), nor backups |
| `GET /admin/stats?days=30` | `{ days: [{ day, views, visitors }], topPages, topReferrers, topCountries }`, 1 to 90 days, oldest first, zero-filled; tops sum the days (visitors are summed per day, so not unique across days) |
| `GET /admin/forms?formId=&limit=50` | `{ items: [{ id, formId, fields, at, forwarded }] }` newest first, `limit` up to 200 |
| `GET /admin/export/forms?formId=` | a CSV file (up to 10 000 newest posts, one column per field name); text starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet never runs it |
| `GET /admin/export/subscribers` | a CSV file: email, name, agreed to, agreed on, page, status |
| `GET /admin/play` | `{ items: [{ playId, kind, total, last }] }`, most recent first |
| `GET /admin/play/<playId>?limit=500` | `{ playId, total, items: [{ id, kind, answers, score, max, result, at }] }`, newest first, `limit` up to 1000 |
| `GET /admin/export/play?playId=` | a CSV file (up to 10 000 newest answers, one column per answer name, lists joined with `; `), formula-safe |
| `DELETE /admin/play/<playId>/<entryId>` | removes one answer (a poll's totals go down with it); `404` if unknown |
| `DELETE /admin/play/<playId>/<entryId>/name` | takes one name off a quiz's top scores board; the answer and score are kept; `404` if unknown |
| `DELETE /admin/play/<playId>/board` | empties a quiz's top scores board; every answer and score is kept |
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
| `booking` | `{ title, page, zone: "Europe/Paris", slot: 30, hours: { "1": [["09:00","12:00"],["13:00","17:00"]] }, closed: ["2026-12-25"], resources: ["Room A"], capacity: 1, lead: 2, ahead: 60 }`. `hours` is by weekday (0 Sunday to 6 Saturday, up to 3 ranges), `slot` minutes (5 to 480), `closed` days off, `resources` rooms or people (none for one calendar), `capacity` per slot per room, `lead` hours of notice, `ahead` days that can be booked. Times are the owner's wall clock in `zone`. `page` is where guests find the section (an `https://` address; the editor fills it in from the site's address): it is what lets the Worker email a link back, and nothing is emailed without it |
| `rsvp` | `{ title, page, date: "2026-12-20", capacity: 0, maxGuests: 1, meals: ["Beef","Fish"], deadline: "2026-12-20" }`: `capacity` counts people attending (0 is no limit), `maxGuests` is the most people in one answer including the person answering (more than 1 allows plus-ones); `date` is the day of the event, used for the reminder |
| `tickets` | `{ title, page, date, types: [{ key, name, price: "$20", free: false, limit: 100, perOrder: 10, payUrl: "https://…" }] }`: `limit` 0 is unlimited, `price` is words only, `payUrl` must be `https://`; `page` and `date` are as for `rsvp` |
| `registry` | `{ title, items: [{ key, name, url, price, wanted: 1, group: false }] }`; `group` makes it a group gift |

### Appointments and rooms

- `GET /b/<id>?from=YYYY-MM-DD&days=14` (1 to 31) → `{ title, slot, zone, resources, days: [{ day, slots: [{ time, left, rooms?: [{ name, left }] }] }] }`. Past slots, days off, slots inside the notice time and days beyond `ahead` are not listed.
- `POST /b/<id>` with `{ day, time, resource?, name, email, phone?, note?, _hp? }` → `201 { ok, token, day, time, resource }`; `409 unavailable` when the slot is full, not offered, or the same address already holds it. One address may hold 5 upcoming bookings.
- `GET /b/<id>/<token>` → `{ title, slot, zone, resources, day, time, resource, name }`: the guest's own booking, for their manage page. `404` once it is cancelled.
- `POST /b/<id>/cancel` with `{ token }` → `200 { ok }`; the token is the booking's secret (stored as a hash).
- `POST /b/<id>/move` with `{ token, day, time, resource? }` → `200 { ok, day, time, resource }`. The same rules as booking apply (`409 unavailable` for a taken, past or unoffered time); the old time is freed and the next person on its waiting list is told. The owner's webhook gets `booking-moved`.

### Waiting lists

`POST /wait/<kind>/<id>` with `{ item, quantity?, name, email, lang?, _hp? }` where `kind` is `booking` (`item` is `"YYYY-MM-DD|HH:MM"`, any room), `rsvp` (`item` is empty) or `tickets` (`item` is the ticket type key) → `201 { ok }`, or `200` when that address is already waiting for it (the place in line is kept). `400` for a time or type that does not exist. Up to 200 people wait for one thing. When a place is freed (a booking cancelled or moved, a yes turned into a no or fewer guests, a ticket order cancelled, or the owner deleting an answer), the first person in line who has not been told is emailed once, if there is truly room for them (for tickets, enough tickets for the number they asked for). Nothing is held for them: whoever takes it first gets it. The owner's webhook gets `waitlist` when someone joins and `waitlist-open` when one is told.

### Email to guests

Needs the same email service as members (`MAIL_PROVIDER` and its settings) and a `page` in the section's setup; with either missing nothing is sent and everything else works. The words come in the guest's language (`lang`, one of the nine; English otherwise): a confirmation with a link to see, move or cancel the booking (`<page>#manage=<token>`), **one reminder** the day before (a booking's day by the owner's `zone`, an event's `date` by UTC, for people who said yes, and tickets that are free or paid), "a place opened up", the first RSVP answer from an address (with `<page>#rsvp=<token>`), and a ticket order (with its check-in code and `<page>#ticket=<token>`). Reminders are sent by the scheduled run (the same daily schedule as the tidy-up) and each guest gets one. The Worker's `remind(env, now, fetch)` is exported for testing.

### RSVPs

- `GET /rsvp/<id>` → the setup plus `{ attending, full }`.
- `POST /rsvp/<id>` with `{ name, email, attending: "yes"|"no"|"maybe", meal?, party?: [{ name, meal? }], note?, _hp? }` → `201 { ok, token? }`. The first answer from an address returns `token`, the secret of that guest's personal link (kept only as a hash; answering again does not return another). `party` is the plus-ones; with the person answering they may not exceed `maxGuests`, and a meal must be one of `meals`. Answering again with the same address replaces the answer (nothing reveals who has answered). `409 full` when the people would pass `capacity`, `409 closed` after `deadline`.
- `GET /rsvp/<id>/<token>` → `{ name, email, attending, party, note, maxGuests, meals }`: the guest's own answer, for their personal link. `404` for an unknown secret.
- `POST /rsvp/<id>/change` with `{ token, attending, meal?, party?, note? }` → `201 { ok }`: the same rules as answering, and the name and address stay as they were. The next person on the waiting list is told when this frees a place.

### Tickets

- `GET /tix/<id>` → `{ title, types: [{ …setup, left }] }` (`left` is `null` when unlimited).
- `POST /tix/<id>` with `{ type, quantity, name, email, _hp? }` → `201 { ok, token, code, status, payUrl }`. `code` is an 8 character check-in code; `status` is `confirmed` (free) or `unpaid` (then show `payUrl` to the visitor); `409 sold_out` once the type's `limit` would be passed.
- `POST /tix/<id>/cancel` with `{ token }` → `200 { ok }`: the guest gives back a free or not yet paid order from their own link. The tickets go back, the first person on the waiting list is told, and the owner's webhook gets `order-cancelled`. `409 paid` for a paid order (the owner took the money and must cancel and refund it themselves), `404` for an unknown or already cancelled one.
- `POST /tix/<id>/transfer` with `{ token, name, email, lang? }` → `200 { ok }`: the guest hands the ticket to someone else from their own link. The order gets the new holder, a new check-in code and a new link, so the old QR code and link stop working at once, and the new holder is emailed the ticket. Works for free, unpaid and paid tickets (no money moves). `409 used` once checked in, `404` for an unknown or cancelled one. The owner's webhook gets `order-transferred` (new holder's name only). A ticket can be handed on 3 times an hour and one address can receive 3 hand-overs an hour (`429 rate_limited`), so it is no way to write to strangers.
- `GET /tix/<id>/<token>` → `{ ticket, quantity, code, status, payUrl }` for the visitor's own ticket page.

### Gift registry

- `GET /gift/<id>` → `{ title, items: [{ key, name, url, price, wanted, reserved, purchased, left }] }`.
- `POST /gift/<id>/item/<key>` with `{ kind: "reserved"|"purchased"|"pledged", quantity?, name, email, note?, _hp? }` → `201 { ok, token }`; `409 taken` when fewer than `quantity` are left. An item set up with `group: true` takes only `pledged` (people chipping in together, no limit; `note` is what they will give) and an ordinary item never does (`400`). The listing adds `pledged` (how many) and `group`, and `left` is always 1 for a group gift.
- `POST /gift/<id>/change` with `{ token, kind: "purchased"|"released" }` turns a reservation into a purchase or gives the gift back (a pledge can only be given back).

### Admin lists, check-in and spreadsheets

| Call | Answer |
|---|---|
| `GET /admin/bookings?id=&from=&limit=` | `{ items: [{ id, cfg, day, time, resource, name, email, phone, note, status, at }] }` from `from` on, soonest first |
| `POST /admin/bookings/<n>/cancel` | `{ ok }` |
| `GET /admin/rsvps?id=` | `{ items: [{ …, attending, guests, party: [{ name, meal }] }], attending }` by name |
| `DELETE /admin/rsvps/<n>` | `{ ok }` |
| `POST /admin/rsvps/<n>/seat` | body `{ seat }` (up to 60 characters; empty clears it) → `{ ok, seat }`. A seat or table in the owner's words; it shows in the list and the spreadsheet (`seat or table`) and on the guest's personal link (`seat` in `GET /rsvp/<id>/<token>`), and survives the guest changing their answer |
| `GET /admin/orders?id=` | `{ items: [{ id, cfg, type, quantity, name, email, code, status, checked_in, at }] }` |
| `POST /admin/orders/<n>/paid`, `/unpaid`, `/cancel` | `{ ok }`; cancelling gives the tickets back |
| `POST /admin/orders/<n>/checkin` | body `{ people? }` (default everyone) → `{ ok, checkedIn, quantity }`; `400` past the order or when cancelled |
| `POST /admin/checkin` | body `{ code, id?, people? }`, the door: finds the order by its code → the same plus `{ name, type, status, already }` |
| `GET /admin/calendar?id=` | `{ path: "/cal/<id>/<secret>.ics" }` for a booking section: add it to the Worker's address to get the owner's private calendar address |
| `POST /admin/calendar/rotate?id=` | makes a new secret (the old address stops working at once) and returns the new `{ path }`. Only a counter is stored, never a secret. The Worker writes no logs, but Cloudflare's own request logs, if you turn them on, would show the address, as for any URL |
| `GET /cal/<id>/<secret>.ics` | no key (a calendar app cannot send one; the secret is in the address): the section's upcoming, uncancelled bookings as a calendar file, names and contact details in the description. The secret is made from the Worker's `SALT`, so changing `SALT` changes every address |
| `POST /admin/notify` | body `{ id, kind: "rsvp"|"tickets"|"booking", audience?: "all", replyTo, subject, message }` → `{ ok, sent, total }`. For messages about the event only, not marketing. The people come only from that section's own list (the addresses guests gave for it): nothing in the request can name a recipient. Every email has the site's name in the subject (`[site] …`), the owner's `replyTo` address as its reply address, and a plain line at the foot, in the guest's language, saying why they got it (they replied, hold a ticket, or booked) and that it is only about that event. Limits: 500 people a send, 10 sends an hour for the site (`429 rate_limited`) and 1000 people a day (`429 daily_limit`, raise or lower with `NOTIFY_DAILY_MAX`; a refused send uses none of the day). One email from the owner's own email service to each person on that list, one by one so nobody sees anyone else (500 at most): for `rsvp` those who said yes (`audience: "all"`: everyone who answered); for `tickets` those with a free or paid ticket (`all`: everyone with an order that is not cancelled); for `booking` those with an upcoming booking. The same address gets one email however many bookings it has. `409 mail_not_ready` when the server has no email service, `404` when the section has no setup. `sent` is lower than `total` when the email service refused some |
| `GET /admin/export/thanks?id=` | a CSV for writing thank-you notes: `name, email, gifts`, one line for each guest with every gift they chose (with how many; a reservation or a chipped-in amount is marked). Gift names come from the setup |
| `GET /admin/waitlist?id=` | `{ items: [{ id, cfg, kind, item, quantity, name, email, at, notified }] }`; `notified` is when the person was told, or 0 |
| `DELETE /admin/waitlist/<n>` | `{ ok }` |
| `GET /admin/claims?id=`, `POST /admin/claims/<n>/bought`, `DELETE /admin/claims/<n>` | who chose which gift (the owner only); `bought` marks a reserved gift as bought (`409 pledged` for a group-gift chip-in) |
| `GET /admin/export/bookings`, `/rsvps`, `/orders`, `/waitlist`, `/registry` (`?id=`) | a CSV file each, with the same spreadsheet-safe text as the forms export |

Notices to `WEBHOOK_URL`: `{ type: "booking" | "booking-moved" | "rsvp" | "order" | "waitlist" | "waitlist-open" | "gift", id, …, at }`.

## Members and customer accounts

Visitors sign up to the owner's site, sign in without a password (or with one), open locked content and see
their orders and subscriptions. Migrations `0020_members`, `0022_member_feed` and `0023_member_gifts`. Settings (all optional):

| Binding | Kind | Meaning |
|---|---|---|
| `MAIL_PROVIDER` | text | `resend`, `postmark`, `brevo` or `webhook`: how sign-in emails are sent |
| `MAIL_KEY`, `MAIL_FROM`, `MAIL_TARGET` | secret, text, text | the service's key and the sending address; for `webhook`, the `https://` address that sends it (`MAIL_KEY` then goes as `Authorization: Bearer`) and the body is `{ type: "member-mail", to, subject, text }` |
| `STRIPE_WEBHOOK_SECRET` | secret | signing secret of the Stripe webhook at `/m/hook/stripe` |
| `GUMROAD_SECRET` | secret | 16 or more of `A-Za-z0-9_-`; the last part of the Gumroad ping address |
| `HOOK_SECRET` | secret | signs the plain events at `/m/hook/hook` |
| `STRIPE_KEY` | secret | optional; lets a member cancel or resume a Stripe subscription and open the billing portal |
| `MANAGE_URL_STRIPE`, `MANAGE_URL_GUMROAD` | text | optional `https://` billing pages used when the Worker cannot act itself |

Levels, plans and the account page address are kept in the database (`POST /admin/members/settings`), not in the
Worker's settings. Extra limits per hour: 10 sign-in requests per visitor hash, 5 emails per address, 20 verifications,
10 password or code tries per address, 240 content reads, 60 account changes, 600 webhooks. Bodies: member 5 000
characters, webhook 200 000, import 400 000, content 800 000.

### Sign-in

All of these answer only to the website's origins. A **session** is returned as `session` (`s1.<43>.<22>`, send it as
`Authorization: Bearer`), or, when the request said `"cookie": true` and the website and the Worker belong to one site
(`example.com` and `edge.example.com`), set as the `__Host-lp_session` cookie instead.

| Call | Meaning |
|---|---|
| `POST /m/login` `{ email, name?, next?, lang?, _hp? }` | **Always** `202 { ok: true }` and the same for a member, a stranger, a blocked person, closed sign-up and no mail service. After answering, a known member (or, if sign-up is open, a new one) is emailed a link `<site><next or the account page>#lp=<43>` and a code `ABCD-EFGH`. `lang` is one of `en de es fr it ja ko pt-BR zh-Hans`. `next` must be a plain path on the site |
| `POST /m/login` `{ email, password, cookie? }` | password sign-in: `200` like verify, or `401 invalid_login` (the same for no such member, no password and a wrong one) |
| `POST /m/verify` `{ token }` or `{ email, code }`, `cookie?` | `200 { ok, session?, csrf, expires, member }`. Links last 15 minutes (invitations 7 days) and work once; a code allows 5 wrong tries. Everything that fails is `401 invalid_token` |
| `POST /m/logout`, `POST /m/logout-all` | end this session, or every session |
| `GET /m/me` | `{ member: { email, name, status, joined, hasPassword, profile }, access: [{ kind, name, label, until }], csrf }` |
| `POST /m/me` `{ name?, profile? }` | profile: up to 10 keys (letters, digits, space, `_`, `-`) with values up to 200 characters |
| `POST /m/password` `{ password, current? }` | 10 to 200 characters; `current` is required when there already is a password; other sessions end |
| `POST /m/email` `{ email, next?, lang? }` | `202` always; a confirmation link goes to the **new** address (nothing changes until it is opened) |
| `DELETE /m/me` `{ confirm: true }` | erases the member, sessions, orders, subscriptions and log entries. Any subscription still billing is first set to end at the period's close (Stripe with `STRIPE_KEY`); if one cannot be stopped from here the answer is `409 subscription_active` and nothing is deleted, so a deleted account is never left being charged. A gift code the member used stays used, with no id on it |
| `GET /m/export` | everything held about the member, as a JSON file (with an `about` line saying it does not include the payment provider's or email service's records, or backups): account, access, orders, subscriptions (plan, status, dates) and the last 200 activity entries. No hashes, keys, provider ids or anything about others; `no-store` |
| `GET /m/comments?thread=<path>`, `POST /m/comments` `{ thread, body }`, `DELETE /m/comments/<id>` | members-only comments on a page or post (`thread` is its path, e.g. `/blog/post/x/`). The list is `{ moderated, items: [{ id, name, body, at, mine }] }`: names only, only visible comments, none from blocked members. A comment is up to 2 000 characters, 20 an hour per member (`429`); with moderation on it is stored `pending` and the answer says so. `DELETE` removes only the caller's own. Migration `0029_member_comments`; erased with the account and in the data export |
| `GET /m/comments/mine` | the caller's own comments with their status: `{ items: [{ id, thread, text, at, status }] }` |
| `GET /m/progress`, `POST /m/progress` `{ id, done }` | the lessons (locked posts) a member has marked done: `{ items: [{ id, title, at }] }`; marking needs a lesson the member may open right now, anything else is `404 not_found` so ids cannot be probed. Migration `0026_member_progress`; erased with the account and included in the data export |
| `POST /m/redeem` `{ code }` | `{ ok, access }`. Opens the code's level, group or product for its days (added to the end of a membership still open; a permanent one stays permanent). Unknown, mistyped, used, withdrawn and expired codes all answer `404 invalid_code`; 20 tries an hour per visitor and 10 wrong tries an hour per member |
| `GET /m/orders` | `{ items: [{ id, title, amount, currency, status: "paid" \| "refunded", at, downloads: [{ id, title }] }] }`; `amount` is in the currency's smallest unit |
| `GET /m/subscriptions` | `{ items: [{ id, provider, plan, status: "active" \| "past_due" \| "cancelled", renews, cancelAtEnd, direct, manage }] }` |
| `POST /m/subscriptions/<id>/cancel`, `/resume` | `{ ok, mode: "done" }` (Stripe, with `STRIPE_KEY`: cancel at period end, or resume) or `{ ok, mode: "link", url }`; `404 no_portal`, `502 provider_error` |
| `POST /m/subscriptions/<id>/portal` | `{ ok, url }`: Stripe's billing portal, or the configured billing page |
| `POST /m/feed`, `DELETE /m/feed` | make this member's private feed address (`{ ok, url }`, shown once, any earlier one stops) or stop it |
| `GET /m/feed/<43 characters>` | the private feed (RSS 2.0, full text in `content:encoded`) of the posts this member may read and that have opened. No `Origin` and no header, because a feed reader sends none; the secret is the address. `404` for anything else, a blocked member or a stopped feed. `no-store`, `noindex`, `no-referrer`, 60 reads an hour per visitor hash |
| `GET /m/c/<contentId>` | locked content: `{ kind, title, html }` for a page or section, or the file's bytes. `401 signin_required` or `403 upgrade_required`, both with `need: { mode, name, label }` |

### Who may open what

A rule is `{ mode, name }`. `members`: any active member. `tier`: a level at or above the named one (levels are an ordered list,
lowest first); `group` and `product`: exactly one of the names (comma separated means any of them). Names are `a-z`, digits and `-`,
up to 30 characters. A rule may also say when it opens: `from` (milliseconds since 1970; not before) and `drip` (days after the member joined, up to 3650); the later of the two applies, and a too-early request is `403 not_yet` with `available`. Grants can end on a date, and an expired one is ignored. Locked pages and sections are stored as finished
markup; their photos and files are stored as files with the same rule and referenced by `lpk-<id>-end`, which the
visitor's browser swaps for the file once fetched with the session. Content is **never** in a public endpoint, in the
published site or in a URL; the page carries only a stand-in. Files are served with `content-disposition: attachment`,
`nosniff`, `content-security-policy: sandbox`, and a type of `application/octet-stream` unless it is an image, PDF, audio or video.

### Payment provider messages

`POST /m/hook/<provider>` is `stripe`, `hook` or (with the secret in the address) `gumroad/<GUMROAD_SECRET>`. `POST /m/hook/stripe` (Stripe's own `Stripe-Signature`), `POST /m/hook/gumroad/<GUMROAD_SECRET>` (Gumroad's ping, a form post) and
`POST /m/hook/hook` (`X-Lightpost-Signature: t=<seconds>,v1=<hex hmac-sha256 of "t.body" with HOOK_SECRET>`, within 5 minutes) need no
`Origin`. A good message always answers `200 { ok, received }`, a bad signature `401`, an unset provider `404`. The plain event is
`{ type: "paid" | "failed" | "update" | "end" | "refund", email?, ref?, sub?, plan?, title?, amount?, currency?, renews?, cancelAtEnd?, status? }`.
Replaying a message changes nothing (an order is stored once per provider and `ref`). A paid event gives the levels, groups and
products the plan is set to give, until `renews` plus three days (35 days from now when a subscription says nothing); `end` and
`refund` take them away. An unknown email address becomes an active member.

### Admin calls

| Call | Answer |
|---|---|
| `GET /admin/members?q=&limit=50&offset=0` | `{ items: [{ id, email, name, status, joined, seen, source, access: [{ kind, name, until, source }] }], total }` |
| `GET /admin/members/<id>` | the member with `orders`, `subscriptions` and the last 50 `log` entries |
| `POST /admin/members` `{ email, name?, tier?, group?, product?, invite?, lang? }` | `201 { ok, id }` |
| `POST /admin/members/<id>` `{ name?, email?, status?: "active" \| "pending" \| "blocked" }` | blocking ends every session; `409 exists` |
| `DELETE /admin/members/<id>` | erase |
| `POST /admin/members/<id>/grant` `{ kind, name, until? }` | |
| `POST /admin/members/<id>/revoke` `{ kind, name }` | |
| `POST /admin/members/<id>/invite`, `POST /admin/members/invite` `{ ids: [up to 25] }` | `{ ok, sent, mail }` |
| `POST /admin/members/import` `{ csv }` | columns `email name tier group product until` (commas or semicolons, several names separated by `;` or `|`), up to 2 000 rows; `{ added, updated, skipped, errors: [{ row }], invited, notInvited }`; nobody is emailed unless `invite: true` (with `lang`, `next`), which invites only the people who are new in this import (not blocked ones), 50 at most per import, the rest are counted in `notInvited` |
| `GET /admin/export/members`, `GET /admin/export/access-log` | CSV files (cells that start with `=`, `+`, `-` or `@` are prefixed with `'`) |
| `POST /admin/members/gifts` `{ kind: "tier" \| "group" \| "product", name, days?, validDays?, count?, to?, note?, lang? }`, `GET /admin/members/gifts`, `DELETE /admin/members/gifts/<id>` | make 1 to 100 gift codes (`days` of access, 0 for good; `validDays` for how long a code can be redeemed, 0 for always); the codes (12 letters, shown as `XXXX-XXXX-XXXX`) are returned once, `201 { ok, codes }`, and kept only as `SHA-256(SALT \| "gift" \| code)`. With `to` (one code only) the code is emailed in `lang`, with `note`. The list never shows a code: `{ items: [{ id, kind, name, days, note, created, expires, redeemed, by }] }`; an unused code can be withdrawn. Migration `0023_member_gifts` |
| `POST /admin/members/test-mail` `{ to }` | sends one message through the owner's mail service: `{ ok, configured, sent }`. Never a link or a code |
| `GET /admin/members/comments?status=&limit=`, `POST /admin/members/comments/<id>` `{ status: "visible" \| "hidden" }`, `DELETE /admin/members/comments/<id>` | moderation: the list carries the author's email, the page and the status (`visible`, `pending`, `hidden`). Setting `moderate` (in `POST /admin/members/settings`) holds new comments as `pending` |
| `GET /admin/members/log?member=&target=&limit=100` | `{ items: [{ id, at, memberId, email, what: "login" \| "logout" \| "view" \| "download" \| "denied", target }] }` |
| `GET /admin/members/settings`, `POST /admin/members/settings` | `{ signup, accountPath, siteName, tiers: [{ id, label }], plans: [{ plan, kind, name }] }` plus what is configured (`mail`, `mailer`, `stripe`, `gumroad`, `hook`) |
| `GET /admin/members/content`, `PUT/GET/DELETE /admin/members/content/<id>` | the locked pieces: `PUT { kind: "page" \| "section", title, rule, html, source }`, a post `{ kind: "post", title, rule, html, meta: { url, date?, summary?, author? } }` (`url` starts with `/`; used by the private feed), or for a file `{ kind: "file", title, rule, type, total, n, data }` in pieces of base64 (up to 8; piece 0 starts it afresh); `GET` returns `source` for bringing the words back to the editor |

### Security note

- **Secrets are hashed.** Sign-in links are 256 random bits and stored only as SHA-256; codes are stored as a SHA-256 of
  `SALT | email | code` (8 letters from a 32-letter alphabet, 5 tries, 15 minutes). A session is 256 random bits plus a short HMAC
  of them (`SALT`), stored only as a hash; a damaged or forged token is refused before the database is asked. Passwords are
  PBKDF2-SHA-256 with a random salt (100 000 rounds, the most a Worker allows) and are never returned.
- **Constant-time comparison** is used for the admin key, signatures, session signatures, CSRF tokens and password hashes.
- **No enumeration.** Sign-in requests, address changes and password sign-ins give the same answer, and nearly the same work, whoever
  asks about whom; the work that differs (looking up, creating, mailing) happens after the answer.
- **Expiry.** Links 15 minutes (invitations 7 days), single use, and only the latest is valid. Sessions 30 days, not extended.
  Blocking, logging out everywhere and a password change end sessions.
- **CSRF and cookies.** The default transport is a bearer token, which has no ambient authority to forge. The cookie is
  `__Host-lp_session`; `HttpOnly; Secure; Path=/; SameSite=Lax`, with no `Domain`, and used only when the website and the Worker
  are one site. Every state-changing call from a cookie also needs the `x-lp-csrf` token that sign-in returned, on top of the
  `Origin` check every call already has. CORS allows only the owner's origins, never `*`.
- **Rate limits and spam.** Per visitor hash, per address (so nobody can be flooded with email, and a password or code cannot be
  guessed from many addresses), per hour; a honeypot field on sign-in; sign-up can be closed.
- **Privacy.** No personal data in any URL: sign-in secrets travel after `#` (never sent to a server) and are removed from the
  address bar, emails are in bodies, members have numeric ids. Nothing is logged by the Worker. The access log holds the member,
  what and which piece, with no address or browser, and ages out after 180 days. A member can erase themselves.
- **Notices.** A payment event emails the member only when it changes something (a plan opens something new, a first failure, an end, a first refund), so replays and retries are silent. The message holds the account page address and nothing secret; blocked members and owners who turned notices off get nothing. The settings also hold `notices` (default on) and `language`.
- **Expiry reminders.** The daily scheduled run (`expiring`) mails people whose manual, gift or import access ends within three days, once per end date (`member_access.reminded`, migration `0027_member_access_reminded`), at most 50 a day; subscription access is skipped because it moves on with each renewal. A message that the mail service refused is tried again the next day. Same `notices` switch; the link goes to the account page only.
- **Gift codes.** 60 random bits from a 32-letter alphabet, stored as a salted hash and shown once. A redemption is one atomic update (`redeemed_by = 0` and not expired), so two people cannot both use a code, and wrong guesses are limited per member as well as per visitor. Every refusal looks alike.
- **Deleting an account** never leaves a subscription charging (see `DELETE /m/me`). The sign-in code check hashes the guess for every address, known or not, so its time tells nothing.
- **Private feeds.** The feed address holds 256 random bits and is stored only as a SHA-256 hash, so it cannot be shown again; a new address ends the old one. Because it is a bearer secret in a URL it is sent with `no-referrer`, `noindex` and `no-store`, and a blocked member's feed answers `404`. Anyone holding the address can read what that member may read, so it is as private as a password.
- **Webhooks.** Signatures are checked over the raw body with a five-minute tolerance; Gumroad's ping has no signature, so its
  secret is in the address and compared in constant time. Events are applied idempotently.
- **What this cannot do.** It cannot stop a member sharing what they downloaded, or the email that holds their link. Content
  kept for members is as safe as the owner's Cloudflare account and admin key.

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

The Helper's second section reads the server with the admin key (`readInbox`) and checks it (`selfTest`): the two CSV exports, the ticket list, thread, reply, close and reopen calls above, `GET /admin/check`, and the person export and erase calls (the **Find or erase one person** box: it shows what is held under an address, and erasing asks once more before it acts; the member account goes too only when its box is ticked, and a subscription that still bills stops it with a plain message). The Helper's window may only reach Cloudflare, GitHub and public DNS, so these calls go through two small commands of the program instead (`edge_allow` and `edge_request` in `helper-app/src-tauri/src/main.rs`, rules in `src/edge.rs`):

- `edge_allow` shows a window of the system's own that asks, in the owner's language, whether the Helper may send the admin key to that server. Only a secure address on a public name is accepted (no IP numbers, `localhost` or local-network names, no user name in the address). The answer lasts until the Helper is closed; nothing else can add a server.
- `edge_request` talks only to a server that was allowed: GET or POST, a plain path made of letters, digits and `/-_.?=&%`, an `authorization: Bearer` header and a small JSON body. It never follows a redirect, gives up after 20 seconds and reads at most 4 MB.

This works the same for a `workers.dev` address and for a name of your own.

**The editor** (Grow → Your inbox and visitors) is a web page with a fixed connection rule in `studio/index.html`, which allows `https://*.workers.dev` and cannot name a domain the owner picks later (a page cannot widen its own rule). So it reads the server at `site.edge.adminUrl` (a `workers.dev` address) when that is set, otherwise at `site.edge.url`, and says so plainly when neither is a `workers.dev` address. Published sites are different: their rule is built per site and allows exactly `site.edge.url`. The deploy form's optional "editor address" becomes `ADMIN_ORIGINS`.

## What is and is not kept in logs

Nothing is logged: the Worker has no logging calls, and the Helper uploads the Worker with Cloudflare's request logging switched off (`observability: { enabled: false }`). A person's email address is never in a web address: the two `/admin/person` calls take it in the body of a `POST` (an old `GET` or `DELETE` with `?email=` answers 404), and a visitor's address, name and messages travel in bodies too. (Hashes of the visitor's network address are kept for one day to count visits and limit abuse; they cannot be turned back.)

## Rules every route follows

A test walks the whole route table (`ROUTES`, exported from `edge/worker.js`) and checks each one, so a new feature cannot skip them:

- A visitor's call from another website, or with no `Origin`, is refused (`403`). The owner's `/admin/*` calls and `/live` need the admin key (`401`), and are refused from another website. (Payment-provider webhooks, marked `hook`, prove themselves by signature instead.)
- Every body a visitor can send has a size limit (`MAX`). The body is read as it arrives and cut off with `413` as soon as it is too long, so a long or endless upload is never held in memory. Calls that need a signed-in member answer `401` first.
- Visitors are rate limited per hash and per hour (`LIMITS`), after the body has been checked: a request that is plainly wrong costs no database work.

## When Cloudflare says no

The Helper puts Cloudflare's answers in plain words, in the owner's language: the token was not accepted or lacks a permission, Cloudflare asks for a short break (429), Cloudflare is having trouble (5xx), the account has reached a limit (plan limits on Workers or databases), the thing was not found (404), a call took longer than 60 seconds, or there is no connection. After the plain sentence the Helper adds what Cloudflare itself said, in its own words, in brackets, so a person (or someone helping them) can search for it. The client's errors carry `code` (`auth`, `permission`, `busy`, `down`, `limit`, `missing`, `timeout`, `offline`), `status` and `detail`.

## The daily round

The Helper always sets a daily schedule (cron `17 3 * * *`); the Worker does only what is set up: tidying by `RETENTION_DAYS`, booking reminders, and removing expired member sign-ins and links (always, whatever `RETENTION_DAYS` says). Before this, the schedule existed only when a retention time was chosen, so booking reminders never ran for anyone who had not.

Each job in the round (`DAILY` in `edge/worker.js`: `cleanup`, `remind`, and any a feature adds there) runs on its own, so one that fails never stops the others. To add a job, add it to `DAILY`; it gets `(env, now, fetch)`, and may answer a number, which is noted as its count. After every round the Worker notes `{ at, jobs: { name: { ok, count?, error? } } }`: a failure is noted by its kind only (for example `TypeError`), never by its text, so no address can end up in it, and nothing is logged. **Outside calls.** A Worker may make only so many in one run (50 on Cloudflare's free plan), and every email is one. A round sends at most 40 emails (`DAILY_MAIL_MAX` changes the number on a paid plan); the rest are refused at once, counted as `held` in the note, and still unmarked, so the next round sends them. For that, reminders are not only for the day before: a guest of an event (RSVP, tickets) whose reminder was held is written to on the day of the event, and a booking for later the same day is reminded that morning. Nobody is written to twice. A set-up that cannot be read, or whose time zone does not exist, is skipped and never stops the others. `GET /admin/check` shows it as `cron` (`null` before the first round), and the Helper's **Check my server** says when the round last ran, how many emails the cap held back (`held`), and which job did not finish.

## Updating a server that is already running

An update is a two-step: the Helper first reads the Worker's current settings and shows **what it will keep, change, add and clear** (by plain names, never the values, which may be private), changes nothing, and waits for **Go ahead and update**. If the current settings cannot be read exactly as expected (no answer within 20 seconds, an error, no list, an entry without a name or type, a plain setting without its value, or a Worker with no database), the update **stops before changing anything, not even the database**, with "…could not be read, so nothing was changed". It never falls back to deploying with empty settings. Forgetting still reads first, so what would be cleared is known and shown.

Run the Helper's setup again to put new code on a deployed server. An update keeps everything that is there: every plain setting the form leaves empty (read back from the Worker's current settings: website addresses, webhook, how long to keep things, the sign-up and mail services, members links), every secret (kept by Cloudflare), the admin key and the salt. What the form does fill in replaces the old value. The website address may be left empty on an update. Tick **Forget the settings I leave empty** to clear them instead (the secrets still stay, so the key and the salt never change by accident).

**Make a new admin key** replaces only the admin key. The salt is never replaced on an update, because calendar links, member sign-ins, one-vote-each in polls and gift codes all depend on it, and the other secrets (newsletter key, mail key, members secrets) stay too. The daily tidy-up schedule follows the final setting, so an update that keeps "keep things 60 days" keeps the schedule.

## Changing the database

Every step is run once and then recorded. If a step stops half way (a lost connection, say), the Helper runs it again from its start and ignores "already exists" and "duplicate column" answers, so a step can be repeated safely; any other error stops the deploy and the step is not marked done.


Add a new entry to `MIGRATIONS` in `edge/migrations.js`; never edit an old one. The Helper applies it on the
next deploy. Every statement the Worker runs is listed in `SQL` in `edge/worker.js`.
