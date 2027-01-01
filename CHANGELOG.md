# Changes

## Unreleased: Hosted accounts and takedowns
- **Mail and sign-up:** a notice address needs an approved account and has daily limits; asking for an account answers the same for every address; both checkout return pages must be the editor\'s own.
- **Accounts:** you can remove a passkey, and signing in with the recovery code signs your other devices out. A new account request is confirmed with a click in an email first.
- **Plans that end:** the site stays online, read-only, for 30 days.
- **Takedowns** cover every address of a page and stay in place when a plan changes.
- **Terms (2026-12-31):** "What we keep" lists everything.

## Unreleased: Hosted pages, Lighthouse pass
- The platform host answers `/robots.txt` (crawlers welcome on the public pages, kept out of `/platform/`, `/approve/` and `/report`) and `/sitemap.xml`, so crawlers and Lighthouse no longer hit a 404. The pricing plans are no longer `h3` headings straight after the page's `h1` (heading order). The page entrance animation now only slides, so text is never partly transparent while contrast is measured.

## Unreleased: code-scanning cleanup
- `scripts/hosted-backup.mjs` refuses a site id from the platform that is not a plain site id (lowercase letters, digits, dashes) before using it as a folder name, so a hostile or broken platform reply cannot make the backup write outside its folder. Test added.
- The Hosted database's read-statement check is two plain patterns instead of one mixed-anchor pattern (same behaviour). Unused imports and variables and a few test patterns tidied.

## Unreleased: Lightpost Hosted site redesign
- The "Request an account" button now opens the editor at its Lightpost Hosted account box (`#hosted`): first on the start screen, or in Publish for a site that is already open. Before, it dropped visitors on the plain start screen.
- Editor account screens (sign-in, request, plan, trial, identity) carry the same card, beam and pill look; German is in the informal "du" everywhere.
- The public Hosted pages (home, features, pricing, compare, FAQ, terms, report form) are redesigned: a hero with real editor and phone captures, a how-it-works strip, a gallery of real starter sites, an editor-and-result pair, a "what you keep" grid, pricing and a closing call to action. Light and dark follow the device; no scripts, no third-party requests, strict policy kept (images and the display font are now served from the platform host itself under `/assets/`, cached for good).
- Approval-only sign-up shows as a slim pill and one line beside the button, not a boxed notice.
- New text in all nine languages. The captures are produced by `scripts/funnel-capture.mjs` and packed by `scripts/funnel-assets.mjs`; `scripts/funnel-guest.sh` runs browser scripts in a throwaway container off this computer.
## Paid options: proposal, hosted design, and the optional-support note

- Cloudflare for SaaS runs on the `wemiller.com` zone itself: `docs/pro/DEPLOY.md` lists the DNS records and the five Worker routes in order (two exclusion routes first, so the `*/*` route reaches only customers' own domains), and the Worker passes any other name in `OWN_ZONE` straight to its normal origin, so a mistaken route cannot take the main website down. `PLATFORM_HOST`, `CNAME_TARGET` and `CF_ZONE_ID` are filled in.
- Lightpost Hosted has public sales pages on its own host (`edge/funnel.js`, `engine/funnel.js`): a short landing page, features, pricing, an honest comparison that names other services and where they are stronger, and the full FAQ, in nine languages, with the optional-support note, no scripts and a strict content policy. Prices and limits are filled in from settings, the trial and verification fee from the licensing catalog, so the page cannot disagree with checkout. `tests/unit/funnel.test.js` covers every page in every language; `tests/e2e/funnel.spec.js` (accessibility, phone width, language links) is part of the `hosted` Soren suite and has not been run yet.
- Applying for a Hosted account is free and never triggers identity verification; verification belongs to publishing. Publishing a site now needs the account to be approved AND its owner verified (`IDENTITY_REQUIRED=off` lifts only the verification, never the approval); starting a verification needs an approved account. The editor itself, and drafts kept in it, need neither. The terms (version 2026-12-13), the public pages and the FAQ say so in nine languages.
- Lightpost Hosted sign-up is now by owner approval (`SIGNUP = "approval"`, the default; "invite" asks for an invite code, "open" lets anyone in): anyone can ask for an account with an email address, the account exists at once but cannot pay or make a site until the owner approves it, the person gets a "we received your request" email and the owner gets an email at `OWNER_EMAIL` (or `CONTACT_EMAIL`) with a private link to approve or reject. Approving emails the person; rejecting is silent and blocks that address from asking again. The platform key lists, approves, rejects and revokes at `/platform/signups`. Requests are paced per caller (5 an hour) and per email (3 a day) with a ceiling of 200 waiting. The editor asks for the email and shows a waiting page; the public pages say "Approval-only beta" with a "Request an account" button, no waiting list and no promised timing, in nine languages. Migration `0112_approvals` (existing accounts keep working).
- Invite codes: sign-up can be by invitation (friends and family) unless `SIGNUP` is set to `open`: a new account needs an invite code the owner made, and only an account that came in with an invite (or existed before invites) can pay or create a site. The owner makes, lists and revokes invites with the platform key at `/platform/invites` (codes are shown once and only a hash is kept; revoking a used invite stops that account from paying or making new sites, and what it already has keeps running). The editor asks for the code, the public pages say "Invite-only beta" with an "I have an invite code" button and no waiting list, in all nine languages. Migration `0111_invites` lets every account that already exists keep working.
- The terms page and the report form now name who runs the service and where notices go (`OPERATOR_NAME`, `CONTACT_EMAIL`, `DMCA_AGENT` are set in `edge/wrangler.toml`); the report form shows the contact address for copyright notices and other legal questions; an optional `DMCA_ADDRESS` adds the agent's postal address to the terms page once there is one to publish.
- The mail test now says where a failure happened (`phase`: connect, tls, auth, and so on) and, for an exception that is not the relay's reply, a short `detail` (error name and message with the login blanked out), and the SMTP client closes the upgraded socket and records its phase on every failure.
- `POST /platform/mail-test` (platform key only) sends one test message with the Worker's own mail settings and reports ok or the relay's reply code, so a refused sender address shows up at setup, not at the first takedown.
- Notice mail goes out over SMTP (`edge/smtp.js`, a small client on `cloudflare:sockets`: STARTTLS or TLS, AUTH PLAIN, UTF-8 safe headers and body), so the same SES SMTP login another app uses works with no IAM setup; the bearer-key JSON provider remains the fallback. `tests/unit/smtp.test.js` runs the whole conversation against a scripted fake server.
- `scripts/hosted-secrets.mjs` makes the platform key and the storage-encryption key as 0600 files and sets `PLATFORM_KEY_HASH` and `CRYPT_KEY` on the Worker without printing them (`--dry-run` shows names and sizes only; existing files are never replaced). `docs/pro/DEPLOY.md` now spells out the Cloudflare token, the platform domain and Cloudflare for SaaS records, notice mail options, and the go-live path without a separate staging copy.
- The production control database `lightpost-control` now exists in the account and its id is in `edge/wrangler.toml`; its migrations are not applied and nothing is deployed. `docs/pro/DEPLOY.md` lists what is still open.
- `docs/pro/HOSTED.md` settles that the only paid offering is Lightpost Hosted (the whole Helper stays free), with domains sold separately by the year, sign-up and identity verification, allowed content and takedown; nothing is billed yet. `docs/pro/ARCHITECTURE.md` designs the hosted edition (tenants, passkeys, multi-tenant edge, publish, domains, quotas, isolation tests, signed audit trail).
- Hosted tenancy (`edge/tenancy.js` control database steps, tenant mode in `edge/worker.js`): each site has its own database, salt, key and origins; a request is matched to exactly one site and an unmatched or failing lookup is refused. Single-owner Workers are unchanged. `tests/unit/tenancy.test.js` proves two sites cannot read, write or call as each other.
- Hosted storage: `edge/hosted.js` puts each site in its own Durable Object (SQLite, migrated on first use) behind the same database interface the Worker already uses, with platform-key export routes; `scripts/hosted-backup.mjs` pulls every site and sends it through rclone (use a crypt remote on IDrive e2 or Backblaze B2) without ever deleting an old backup. Tested against real SQLite standing in for the Durable Object.
- Hosted sites are served from S3-compatible storage (IDrive e2, Backblaze B2), not R2: `edge/s3.js` (Signature V4, no dependencies), `edge/serve.js` (host to site to live revision, safe paths, offline for suspended sites), a `domains` table where a host belongs to one site. `edge/crypt.js` is a JavaScript port of rclone's crypt format, so the bucket can hold encrypted files that the Worker reads and rclone can restore; verified both ways against rclone 1.76. `scripts/crypt-key.mjs` derives the Worker's key from your rclone password.
- Site provisioning and publish upload (`edge/provision.js`): the platform creates, suspends, closes and re-keys sites and gives them hosts (a site's admin key is shown once, only its hash is kept); a customer uploads the files of a new copy with their own site's key and makes it live on one of their hosts. A key opens its own site only, only listed file types up to 25 MB are accepted, and going live needs a home page. `tests/unit/provision.test.js` covers cross-site attempts, suspended sites, unsafe paths and an encrypted bucket.
- Hosted accounts (`edge/accounts.js`): passkey-only sign-in (WebAuthn ES256, user verification required, no passwords or emails), a recovery code shown once, extra passkeys, 30-day sessions kept as hashes, single-use challenges, per-caller rate limits (a salted hash, no address kept), and the server copy of each site's project: owner only, saved with compare-and-swap revisions (`If-Match`), stored in the bucket (encrypted when the crypt key is set). Tested with a software authenticator: forged, replayed, expired, wrong-origin and copied-passkey sign-ins are refused.
- Hosted billing through the shared Licensing service (`edge/licensing.js`): checkout and portal are the service's pages, a site can be created only by an account that has paid, a lapsed subscription takes the account's sites offline (kept, not deleted) and a renewal brings them back, and an outage of the service never counts as unpaid. No payment key or webhook in this Worker. Owners publish while signed in with their passkey.
- Identity before going live: owners verify through Stripe Identity (via the Licensing service); a paid site can be saved to but not published until its owner is verified.
- Verification-fee trial, Lightpost's side: the fee disclosure in nine languages with the amount and days read from the Licensing catalog (`engine/verification-note.js`), sent with checkout; because Stripe's page cannot carry it under Managed Payments, checkout now waits until Lightpost's own page has shown it (`terms_required` until `accepted: true`), `GET /account/billing/terms`, the trial window and fee in `GET /account/billing`, and a refusal to start a second checkout for an account that is subscribed or in its window so the fee is never charged twice. Stripe objects and checkout stay in the Licensing service.
- Self-serve domains (`edge/domains.js`): owners add their own domain, prove control with a DNS TXT record read over DNS-over-HTTPS, and the host starts serving their site; one site per host, moves only with proof, platform names reserved, optional Cloudflare for SaaS hostname and certificate, readiness reported, removal cleans up.
- Daily recheck of self-serve domains: a host whose DNS proof is missing for three looks in a row is released (with its Cloudflare hostname); the owner sees a warning first; an unreachable resolver never drops anything.
- Moderation and takedown tooling (`edge/moderation.js`, `docs/pro/MODERATION.md`): a public report form and endpoint, operator takedown/restore/dismiss with files staying down when re-published, owner notices and counter-notices, and a hash-chained audit trail with a verify call.
- Hosted pricing set to $5.99 a month or $49.99 a year (owner-approved); every price surface says the plan does not include a domain (`engine/domain-note.js`, nine languages, served by `GET /account/billing/terms`) and that Hosted is in no bundle, beside the optional-support note. Checkout waits until Lightpost's own page has shown the fee and trial note (`terms_required` until `accepted: true`), because Stripe's page cannot carry it under Managed Payments.
- Editor: a Lightpost Hosted box in the Publish tab (passkey sign-in, one-time recovery code, plans with prices, the fee-and-trial note and a read-it checkbox before payment, identity check, billing portal, sign out), with translations in eight languages (machine-written, review wanted). Docs and defaults now use the editor's real address, `https://wemiller.com/tools/lightpost/` (`ACCOUNT_ORIGINS=https://wemiller.com`, `RP_ID=wemiller.com`).
- Email notices (`edge/notify.js`, `engine/notice-mail.js`): an optional, confirmed address in the Hosted box; takedown, restore, domain warning and domain release emails in nine languages through any one-request mail provider, queued and retried daily, never carrying a report's contents or who reported.
- Browser QA for the Hosted box (`tests/e2e/hosted.spec.js`, `tests/e2e/hosted-stand-in.mjs`, Soren suite `hosted`, required for release): virtual passkey sign-up and sign-in, fee note, read-it tick, payment, trial, identity, billing portal, service down, accessibility audit. Fixed what it was built to catch: the editor's content security policy did not allow calls to the Hosted service, so every Hosted call would have been blocked in a real browser (a unit test now keeps the policy and `HOSTED_API` in step). Also fixed: the editor asked for the plan notes without its session, but the service answers them only to a signed-in owner, so the payment step would have shown a 401.
- Terms of service and acceptable use page for Lightpost Hosted (`engine/terms.js`, `edge/legal.js`): served at `/terms` on the platform host (`/acceptable-use` goes to its section), binding English text with a short summary in nine languages, who runs the service / contact / copyright agent filled from `OPERATOR_NAME`, `CONTACT_EMAIL`, `DMCA_AGENT` (lines left out when empty), no prices written into the text. Paying now always needs the terms accepted (`terms_required` with or without a fee), the version accepted is recorded (`0110_terms`), `GET /account/billing/terms` returns `terms_url` and `terms_version`, and the editor shows a link beside a checkbox that now says it agrees to the terms.
- Report form abuse protection (`edge/report-guard.js`): body size limit read in pieces, per-minute and per-day pace per visitor (child-safety reports get three times the daily allowance), hourly cap for the whole form, daily cap per reported site that absorbs the rest, exact repeats collapsed, hidden field (bots are told it worked, nothing stored), signed form token (3 seconds to 2 hours), optional Cloudflare Turnstile (`TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET`; an outage lets the report through), email address checked, the form is served fresh with frame and referrer protections. Child-safety reports skip token, hidden field, challenge and per-site cap. `limited()` now supports hour and day windows.
- Deploy staging (nothing deployed): `edge/wrangler.toml` (production and staging, every account value marked `REPLACE_`, dry-run bundles), the control database as numbered files in `edge/d1/` generated from `edge/tenancy.js` (`scripts/hosted-migrations.mjs`, with a drift test), `scripts/platform-key.mjs`, drift tests tying every setting the code reads to the config, and the owner's checklist in `docs/pro/DEPLOY.md`. Notice mail settings are now `NOTICE_MAIL_URL`, `NOTICE_MAIL_KEY`, `NOTICE_MAIL_FROM`.
- Fair-use limits for hosted sites (`edge/quota.js`): 5 GB stored and 10,000 files per site, 100 GB served a month (a site over its allowance pauses until the month turns), old published copies tidied when a new one goes live, publishing and project saves paced, and `GET /account/sites/<id>/usage` for owners. Configurable per platform or per site; only byte counts are kept.
- `engine/support-note.js`: the "paid features are optional" note in nine languages for every paid surface, with tests.

## A link inside the content folder can no longer pull in a file from elsewhere

- A cloned template could hold a picture that is really a link to a private file on the computer. The build and the Helper now only read files that really are inside the content folder, so such a file is never copied into the public website or the repository.

## The browser tests no longer fill the disk

- Each browser-test run built a full copy of the example sites (about 150 MB) in the temp folder and never removed it, so repeated runs left tens of gigabytes behind. The test server now deletes its folder when it stops, including when it is stopped by a signal.

## A Store update can be run again on a draft it already touched

- A second try failed with "Existing Package … should contain Id": the draft still held the package (and pictures) our first try had put there. The update now treats an entry that
  is waiting to upload, or has no Id, as ours and drops it instead of carrying it; only packages the Store really has (each with an Id) are marked for deletion. Sending a package
  whose name the Store already has stops with a plain sentence asking for a new version. The draft is never deleted by the script, so a submission in certification is never touched.

## The weekly check no longer waves a certificate through

- The check-up of a live site now checks its security certificate the way a browser does, instead of accepting any certificate to read its end date. A certificate that has run out is still reported as run out; any other certificate trouble is left to the other checks, which cannot open the site either.

## The Store update keeps the packages and pictures the draft copied

- The Store refused the update ("keep all file entries for existing packages"): a new draft copies the last published submission, and we had replaced its package list with only the
  new one. The update now sends every package and picture the draft already has marked `PendingDelete` (a rerun's own package is replaced, never doubled) plus the new ones to upload,
  and keeps the draft's other listing fields. Languages only the draft has are left alone. Tested offline with a fake draft (`helper-msix/store/payload.mjs`).

## A failed Store call shows everything msstore said

- When a call to `msstore` fails, `ms-submit.mjs` now shows what it printed on both streams, and again with `-v`, with the signed upload address and every Partner Center secret blanked
  out (`helper-msix/store/scrub.mjs`). It also says how big the draft's text is before it sends it. The last run stopped at `submission update` with exit 255 and nothing printed,
  so the real cause is still to be read from the next log.

## The Store steps can turn the screenshots into PNGs

- The Store sign-in now works; the next step stopped because the runner had no image tool. The shared Store steps install ImageMagick and convert one screenshot first as a check, so a
  missing tool or blocked policy is reported before anything is sent. The sign-in report also now prints only fixed text (a length from a fixed table, yes or no), so no
  value made from a secret can reach a log, which also answers a code-scanning alert (clear-text logging).

## Check-in and sign-in codes are chosen evenly

- Ticket check-in codes were drawn with a plain remainder over 31 letters, which made a few letters slightly likelier than the rest. They now use one shared draw that redraws bytes from the uneven tail, so every letter is equally likely (member sign-in and gift codes use it too, with no change in what they look like). Release notes shown in the Helper have stray tags removed until none is left. A duplicated block in the edge's statement list and several unused test variables were tidied. The certificate check still reads an expired certificate's end date on purpose, and says so in the code.

## The Store job can run on Linux, and can be tried again without a release

- The Store job failed because `msstore` could not load the Linux keyring libraries. The Store steps now install `libsecret`, `gnome-keyring` and `dbus` and run
  `msstore` in a D-Bus session with an unlocked keyring (the fix the tool's own issue tracker describes; not yet proven on GitHub's runner). The sign-in report names a missing library and
  says that this is the computer, not the credentials.
- A new workflow, **Send the Helper to the Store**, sends the package of any earlier "Build Helper" run (draft or commit) from `main`, so a try needs no new tag. The release workflow
  uses the same shared steps (`.github/actions/store-submit`).

## The Store job says why its sign-in failed

- The release workflow's Store sign-in now runs `helper-msix/store/prepare.mjs`. It prints only safe facts about the four Partner Center values (lengths, and whether
  the tenant and client IDs are GUIDs, the seller ID is digits, and the secret looks like a Secret ID instead of its Value), runs `msstore` verbosely, shows the
  service's reason with every secret blanked out, and tells "Microsoft refused the sign-in" apart from "the settings are not valid". Tested offline with a stand-in for `msstore`.

## One command to release the Helper

- `npm run release:helper -- <patch|minor|major|X.Y.Z> [--dry-run] [--yes]` checks that main is clean, level with origin and green, works out the next
  version, writes the release notes from this changelog, shows them, and only after a yes creates and pushes the annotated tag `helper-vX.Y.Z`. The Helper
  release workflow now uses the tag's text as the release notes. Documented in `docs/DEVELOPING.md`; tested with stand-ins for git and gh.

## On Windows, the Helper comes from the Microsoft Store

- The Helper card in the editor now sends Windows owners to the Lightpost Helper in the Microsoft Store ("Get it from the Microsoft Store"),
  and the "Windows may warn you" hint is gone for it. Mac and Linux are as before. The plain Windows `.exe` stays on the releases page, and
  the docs and README name it as another way (with the "More info, Run anyway" hint for that file). Translated into all nine languages.

## Mark a gift as bought, and a keyboard check of the ticket page

- In the gift list, a reserved gift has **Mark as bought**, so the owner can tell guests it is taken for good (a chip-in on a group
  gift stays a pledge). Edge: `POST /admin/claims/<n>/bought`. Documented and translated into all nine languages.
- A new browser test drives a guest's ticket page and the give-it-to-someone-else form by keyboard alone (Tab to the button, Enter,
  type, Enter, answer takes focus) and audits both with axe in light and dark; it found nothing to fix.
- Checked and left as is: waitlist promotion with its email, the spreadsheet and print list, and door check-in already exist.

## Comments appear as soon as a member signs in on the same page

- When a page has both the account section and member comments, signing in (or out, or deleting the account) there now opens or closes the comments at once; before, the visitor had to reload the page. A new browser test builds one demo site with this week's features (RSVP, free tickets handed on, poll, survey that remembers answers, sign-in with comments, a table), uses it end to end against the real edge Worker, and checks it with axe, for console errors and for broken links, in Chrome and Safari's engine.

## Member comments in the first-run questions

- The "anything more than read?" question now also offers **Comment, once signed in (member comments)**. It adds a Member comments section and, because
  comments are for signed-in members, the sign-in section too (once, even if members is ticked as well). The last screen says what it needs.
  Translated into all nine languages.

## A fuller account page, and honest limits on data download and deletion

- The account page lists **Your comments** (when the site has comments), with a way to delete each and a note for those the owner is still
  holding back.
- Under **Download my data** and **Delete my account** the page now says plainly that they cover what this site's own server holds, not the
  payment provider, the email service or backups. The downloaded file says the same. The members guide describes the whole account page
  and what erasure does and does not reach. Translated into all nine languages, with tests.

## Surveys remember answers until they are sent

- A visitor who leaves a survey half done finds their answers still there when they come back, and the page says so. They are kept only on that device and are forgotten once the answers are sent or the survey is started again. Wording in all nine languages.

## Handing on a ticket and comments, tightened

- A ticket can be handed on 3 times an hour, and one address can receive 3 hand-overs an hour, so it cannot be used to write to strangers.
- Finding or erasing one person now includes the comments their member account made (they go with the account).
- Moderating a comment that no longer exists says so instead of answering "ok".
- **Check my server** also says how many emails the daily limit held back for the next round. Translated into all eight languages.

## The Helper shows how the build is going, and the first questions offer RSVP

- After **Publish this folder** the Helper follows GitHub's build and says "still building", "Your website is live." or that the build failed, with a link
  to it. New route `/api/folder/status` (the commit must be hex). Tested against a faked GitHub, not a real account.
- The first-run "anything more than read?" question now offers **Say yes to an invitation (an RSVP)**, with a note that seats and tables come later.
  Translated into all nine languages.

## Give a ticket to someone else

- A guest can hand their ticket on from their own ticket page: they type the new person's name and email, and the ticket gets a new
  code and a new link. The old QR code and link stop working at once, and the new person is emailed the ticket in the language it
  was handed over in. It works for free, unpaid and paid tickets (no money moves) but not once the ticket was checked in at the door.
  Edge: `POST /tix/<id>/transfer`, webhook `order-transferred` (new holder's name only). Documented and translated into all nine languages.
- Already in place and checked this round: the waiting list opens a place and emails the next person when a booking, RSVP or ticket
  is given back, and each list has a spreadsheet download and a print view in the editor.


## A last day for a survey

- A survey can have a **Last day to answer** (year-month-day), as a poll already could. After it the page says "This survey is closed." instead of showing the questions. As for polls, the day is checked in the visitor's browser, so it is a courtesy, not a lock. Wording in all nine languages.
## Members-only comments

- A new **Member comments** section for any page, and a switch on News sections to let signed-in members comment on each post. Only
  signed-in members see or write comments, by name and never by email address, and the words live on your own server, not in the
  published page. Members can delete their own; 20 an hour each.
- You moderate from the members panel: see who wrote what and where, hide, show or remove any, and optionally **hold new comments
  until I approve them**. Blocked members stop being heard. Comments are in a member's data download and go with their account.
  Migration `0029_member_comments`. Translated into all nine languages, with edge, page and panel tests.

## Reminders no longer get lost when many go out at once

- A server may only make so many outside calls in one run, and each email is one. A daily round now sends at most 40 emails (more with
  `DAILY_MAIL_MAX`), counts the rest as held, and sends them the next day: guests of an event on the day itself, bookings that morning.
  Nobody is written to twice.
- One broken booking or event set-up no longer stops everyone else's reminders.
- A member's list of orders is now limited like the other member calls, and a test makes sure none is left out.

## Seats and tables for RSVPs

- Each guest in the RSVP list has a **Seat or table** box with **Save seat**. It prints, is in the spreadsheet, and the guest sees it
  on their personal link ("Your seat or table: Table 4"). Edge: migration `0028_rsvp_seats`, `POST /admin/rsvps/<n>/seat`.
  Documented and translated into all nine languages.

## Reminder before access ends

- Your server's daily job now emails people whose fixed-term access (given by you until a date, a gift code or an import) ends within
  three days, once per end date, in your site's language, linking to their account page. Subscription access is left alone because it renews
  by itself. It follows the same on/off switch as the other member notices. Migration `0027_member_access_reminded`.
## Take one name off a quiz's top scores board

- In Results and answers, a response that gave a name has **Remove name from the board**: the name goes, the answer and score stay. Edge: `DELETE /admin/play/<id>/<entry>/name`. Wording in all nine languages.

## You can see that the daily round ran

- The server's daily jobs (tidying up, booking reminders, and any a feature adds) now each run on their own, so one that fails never stops
  the others. After each round the server notes when it ran and which jobs finished, never any text from an error. **Check my server**
  in the Helper says when it last ran and which part did not finish. Translated into all eight languages.

## New Store screenshots of the Helper

- The Microsoft Store pictures of the Helper are retaken from the new app's own page, in all nine languages, now five per language: finding
  a domain, buying it, the DNS steps, publishing from a folder, and **Check my server**. They use a made-up bakery and stand-ins for the
  outside services, so nothing real is shown. **Check my server** also names the mail service properly ("Resend", not "resend").
- The nine Store listings now name **Check my server** too (in the description and the feature list), in the same words as its screenshot's caption.

## Guests can give a ticket back

- On their ticket page a guest can **cancel a free or not yet paid ticket** (the button asks twice). The tickets go back, the next person on
  the waiting list is told, and a paid ticket stays yours to cancel and refund, since Lightpost never handles the money. Edge:
  `POST /tix/<id>/cancel`. Documented and translated into all nine languages.

## The Pride occasion is removed from the holiday cheer

- The **Pride** occasion (its decorations, greeting, June dates, and its place in the list) is gone from Lightpost's holiday cheer, from
  the editor and from every translation. Nothing replaces it: the **Custom** occasion lets an owner set up their own dates, greeting and
  decorations. A website that was saved with Pride still opens normally. In a calendar the Pride entry is simply left out, and if it was
  the occasion switched on by hand the decorations are turned off (not swapped for a different one). A test covers both.

## Check-up items link to where the fix is done

- The weekly check-up's items now end with a **Fix it** link to the right page on your own repository: Pages settings for a website that
  does not open or a certificate problem, the publish page for broken pages, pictures or a missing sitemap, and the update page for the
  older update button. Items with no single place to fix them (a domain that must be renewed where you bought it) have no link.
## A sign-in link that does not work says what to do next

- When a sign-in link or code has expired or was already used, the page now says so in plain words, puts the cursor in the email
  box so the visitor can ask for a new one at once, and says nothing that would show whether the address is a member.
  Translated into all nine languages, with a test.

## The server's request limits, checked by tests

- A test fails if the server counts a kind of request under a name that has no limit (it would then never be limited), or if a limit is
  never used. Another floods every public lookup route from one address and checks that each one is stopped with "too many requests".

## A reward for passing a quiz

- A quiz can show a **reward message** (a code, a link or a kind word) to everyone who finishes or only to people who reach a pass mark of 50 to 100 percent. It is part of the page, so it is a treat and not a secret. Wording in all nine languages.

## Emails for answers and tickets, and a calendar button

- A guest's first RSVP answer is now emailed back with the personal link to it, and a ticket order is emailed with its check-in code and the
  link back to the ticket (needs the email service and the section's page address, as for booking confirmations). In the guest's language.
- **Open in my calendar app** beside your booking calendar address subscribes your phone or computer in one press.
- Translated into all nine languages.

## The first-run questions are easier on a phone

- On a phone the interview's buttons stay at the bottom of the screen (Next on its own line, Skip and Not now side by side), so a long
  question, such as the extras with their checkboxes, never hides them. Long choices wrap inside the box and the list of what the
  extras need stays inside it too. Checked at 375 px wide: no sideways scrolling.

## Check-up items say why they matter

- Every kind of finding in the weekly check-up's issue now starts with one plain sentence under **Why it matters** (visitors see an
  error page, browsers warn them, messages are lost), followed by what to do. The note is written in English, as the rest of the issue is.

## The Store step says why it could not sign in

- The Helper release's Microsoft Store step now strips stray spaces and line breaks from the four Partner Center secrets before signing
  in, and when Microsoft still refuses it says so in plain words (usually an expired or mis-copied client secret) and that nothing was
  submitted. The release itself and every build were never affected. Documented in `docs/DEVELOPING.md`.
## Invite people when you import them

- Importing a spreadsheet of members can now **email an invitation to the new people** in it (not to those already here or blocked), up to
  50 per file so your mail service is not flooded; the panel says how many were invited and how many were left for you to invite from
  the list. Translated into all nine languages, with tests.

## The Helper can find and erase one person

- In the Helper, **Find or erase one person**: type an email address to see what your server holds under it (form messages, sign-ups,
  help requests, bookings, replies, orders, gift claims, member accounts), or erase it all. Erasing asks once more first, and the member
  account is removed only if you tick its box. If a subscription still bills them, nothing is erased and you are told why.
  Translated into all eight languages; the address is sent in the request body, never in a web address.

## The photo helper shows its progress

- Applying a watermark or a new size to many photos now says which one it is on ("Working on photo 3 of 40…"), so a long gallery no longer looks stuck. Translated into all nine languages.
- The command line (`scripts/photo.mjs`) still only removes hidden details and reads sizes. Watermarks need to redraw the picture, which takes the editor's canvas; the command line has none, and Lightpost adds no tools to fake one. Use the Photo helper in the editor for watermarks.

## A picture of a quiz or picker result

- With **Offer a button to share** on, a quiz or "which one are you" result also offers **Save a picture of my result**: a plain card (a dark background and white words, as an SVG picture) saved to the visitor's downloads, ready to keep or post. It is made in the browser and nothing is sent anywhere. Wording in all nine languages.

## Recipes: closer to what Google asks for

- A recipe with no author now names the site as its author in the search-engine data, which Google recommends. The check-up also warns
  about a date that is not year-month-day and suggests adding a preparation or cooking time and the calories when you list nutrition.
  Documented and translated into all nine languages.

## History fits a phone

- The phone-width test also covers comparing two versions and the Check a backup file dialog (both fit).

- On a phone, opening a version's outline, comparison or page list in History pushed the dialog wider than the screen. They now open
  under the version's buttons across the whole card. The phone-width test opens all three, in every editor language.

## The weekly check-up finds dead links to other websites

- The check-up now follows up to 60 links from your pages to other websites and lists the ones the other website says are gone
  (not found, or gone for good). A site that is busy, blocks robots or cannot be reached is never reported, so it only says what it
  knows. Pictures and files on your own site were already checked, including pictures over 1.5 MB. Documented.

## The update notice says what changed, in plain words

- When a newer Lightpost is ready, the notice in Publish and Settings now lists the first few lines of the release's description under
  **What changed**, with the Markdown marks and links taken off, so it reads as plain sentences. It is shown as plain text only. If the
  release has no description, the notice looks as it did before. Documented and translated into all nine languages.

## Check my server: signing records for Brevo, and what to do next

- **Check my server** now checks the DKIM signing records for **Brevo** too (`brevo1` and `brevo2`, both must be there), as well as Resend.
  Postmark gives every account its own record name, so the Helper says it cannot check that one and tells you where to confirm it.
  When a record is missing it now walks you through adding it: open the mail service, go to its domains page, copy each record into your
  domain's DNS, and press the button again. Documented and translated into all nine languages.

## A thank-you list for the gift registry

- **Download thank-you list** and **Print the thank-you list** under the registry: one line for each guest with every gift they chose, how
  many, and whether it was only reserved or was a chipped-in amount, with a tick box on the printed page. Edge: `GET /admin/export/thanks`.
  Documented and translated into all nine languages.

## The member account page, checked on a phone

- A browser test now signs a member in at phone width (375 px) and checks the whole account page: no sideways scrolling, buttons big
  enough to tap, and no axe accessibility problems, in Chrome and Safari.

## Accessibility check on every interactive section

- An automated check (axe, WCAG 2.0 and 2.1 A and AA) now runs on all nine interactive sections at the start, after a visitor has finished a poll, quiz, survey or picker, and after a few moves in flashcards, memory and the word game. It finds no problems today and will fail the build if one is introduced. Colour contrast and screen-reader wording still need a person with a real browser.

## The server's docs and updates, checked by tests

- A test now fails if the server answers a route that `docs/edge-api.md` does not describe, or if one route could hide another. The page
  gained the two it was missing (revoking an access and the payment messages' one address list).
- A test replays every database update from an empty database, in order, and then again on the finished one, the way each deploy does,
  and checks that only "already exists" and "duplicate column" are ever let through and nothing changes.

## Check a backup before you need it

- **Check a backup file** (Publish tab) reads a backup and shows what it holds, whether any picture files are missing, and how it differs from your site now, without changing anything.
- The small "(hidden)" and "(not on your site now)" tags in History are now translated.

## Writing to guests: safer

- Messages to guests are for the event only, and the editor says so. Each email has your site's name in the subject, replies go to an
  address you give, and a plain line at the foot (in the guest's language) says why they are getting it: they replied, hold a ticket or booked.
- Only the people on that section's own list can be written to; a request cannot name anyone else.
- Limits: 500 people a send, 10 sends an hour and 1000 people a day for the site (`NOTIFY_DAILY_MAX` changes the day's number).
  Documented in the edge API page and the booking guide; translated into all nine languages.

## Write to your guests

- **Message your guests:** under each RSVP, ticket and booking list, write one email and send it to the people who said yes, who hold a
  ticket, or who have an upcoming booking (or to everyone on the list). It goes from your own server, one email each, so guests never see
  each other; a second press confirms before it is sent, and you see how many it reached.
- Edge: `POST /admin/notify`. Documented in the edge API page and the booking guide; translated into all nine languages.

## Reset a quiz's top scores board

- **Reset the top scores board** in Results and answers empties the board for a new round and keeps every answer and score. Edge: `DELETE /admin/play/<id>/board`. Wording in all nine languages.
## Course progress

- Each lesson (locked post) a member opens has a **Mark as done** button, with a state that screen readers hear (`aria-pressed`). Their account
  page lists **Your progress**. Kept on your own server (migration `0026_member_progress`), checked against what the member may
  open, erased with the account and included in **Download my data**. Translated into all nine languages, with tests.

## Recipes: a week planner

- The **Shopping list** section can show a **week planner**: each day takes one of the recipes on the visitor's list. Day names come from the site's language, choices are kept on the device and print with the list. The *Recipe blog* starter has it on.
## Check my server shows the DMARC record to add

- **Fix:** the Helper page's script had a line break written wrongly while reading the progress of "Set up forms and sign-ups", which made the whole page's script invalid. It is fixed, and a test now checks that the page's script is valid in every language.
- When DMARC is missing for your member-mail domain, **Check my server** now shows the exact record to create. SPF and DKIM still point you to your mail service, which knows the right values. Translated into all eight languages.

## Right-to-left pages are checked in a browser

A page with every section, and three starters, are now opened in Arabic and in Hebrew by an automatic test: the page reads from the right (the site's name on the right, the menu to its left, no text fixed to the left), nothing is pushed past the edge at phone, tablet or desktop width, and the accessibility audit passes. It found nothing to fix.

## What the extras need, and a mail-records check

- The last screen of the first-run questions now says what each extra you ticked needs (your small server, and a mail service for members) before you build.
- **Check my server** in the Helper also looks up the public mail records for the domain your member mail is sent from, through the Helper's existing public DNS access: SPF and DMARC, and DKIM for Resend. It says which are missing, and that a doubled SPF record can get mail rejected. `/admin/check` reports only the domain (`mailDomain`), never the address. Translated into all eight languages.

## Starter links, page weight and the door check-in

- **The Launch starter's "Choose" buttons went nowhere.** They pointed to a `#contact` section that the starter does not have. The sign-up form now has that anchor, so the buttons take a visitor to it.
- **At the door, after checking a ticket in, the code field was replaced and lost focus**, so the next ticket meant tapping the field again. Focus now returns to the field.
- New automatic checks: every link, picture, script, style and `#section` link on every page of every starter must lead somewhere; each starter must stay within a weight budget (page, styles, scripts, fonts and pictures, on a phone and a big screen) and every picture needs a width and height; and the dark version of every section type is audited for text and control contrast.

## Answers by day

- **Results and answers** in the editor now shows how many answers came in on each of the latest 14 days, in words and bars, once there are answers from more than one day. Wording in all nine languages.
## Check-up reads your structured data

- The weekly check-up now looks at each page's structured data (the hidden facts for recipes, events, products, questions and posts) and says in plain words when it is damaged or missing something search engines need, such as a recipe with no steps or an event with no start date.
## Members can download their own data

- The account page has **Download my data**: a file with their details, access, orders, subscriptions and recent activity,
  with nothing secret and nothing about anyone else (`GET /m/export`). Translated into all nine languages, with tests.

## Phone layout of booking, RSVP, tickets and gifts, made sturdier

- Every field and menu in these sections is now as wide as its box and no wider (a long menu choice no longer pushes a form sideways in
  Safari), long words wrap, and the buttons on the booking and ticket pages have no stray margins. The browser test now runs at 375 and
  360 px, and again with very wide letters, in Chromium and WebKit.

## Recipes: oven temperatures follow the unit switch

- "350°F" in a step becomes "180°C" when a visitor chooses metric, and back for US, rounded to the nearest 5. A temperature written both ways ("220°C (425°F)") is left as written.

## Keyboard and screen-reader fixes after a visitor acts

Pages are now audited after a visitor presses something (an open menu, a quiz result, poll results, an empty form, a booking or RSVP confirmation, tickets and their QR code, a gift registry with a group gift, signing in and the account page, subscriber posts behind a paywall (and the whole post for a member with the right plan, or the reason for one without it), a timed quiz running out of time, cook mode, a shopping list, a table with no matches, the sign-in code step), with axe and the keyboard. It found five real problems, now fixed:

- **Opening a gift's "Reserve" or "Chip in" form left keyboard focus nowhere**, because the button was replaced by the form. Focus now starts in the form, and goes to the gift's new status once it is saved or given back.
- **Signing in with an emailed code left focus nowhere**, because the sign-in form was hidden. Focus now goes to "Signed in as …".

- **After voting in a poll, keyboard focus was lost.** The Vote button disappears, so focus fell to the top of the page. It now moves to the results (or the thank-you line when results are hidden), and a page that opens already voted does not take focus.
- **After sending an RSVP, or any form that switches its button off while sending, focus was lost.** It is given back to the button.
- **The "keep this link" box on a booking confirmation, an RSVP answer and a help desk ticket had no name for a screen reader.** The sentence above it now names it.

Also: the browser tests now pick their port from the checkout's folder (4200 to 4899, or 4188 on CI), so two checkouts can run them at once. Earlier section audits skipped booking, polls, sign-in and the help desk, which draw nothing without an edge Worker; they are now audited against the real Worker.

## Door check-in without a camera, and a phone check of the new sections

- **Check-in works on any phone.** Browsers that cannot read QR codes (Safari on iPhone) are told so in the check-in box and typing or pasting
  the short code under the QR code is the way; spaces, dashes and small letters are fine, and Enter checks in.
- A browser test at 375 px, in Chromium and WebKit, covers booking, the RSVP link, the ticket with its QR code, the registry with group gifts
  and the editor lists. It found and fixed a meal choice that widened the RSVP form and an 8 px overflow on gift buttons.

## Booking and events: personal RSVP links, repeating events, group gifts, QR tickets

- **RSVP guests get a personal link** with their first answer: it opens the form with their answer filled in, to change it.
- **Repeating events:** weekly, every two weeks or monthly, with an end day; the page lists the next dates, each with its own calendar file.
- **Group gifts** in the registry: people chip in together with no limit, say what they will give, the page shows only how many; you see each.
- **QR codes on tickets** (a small code maker of our own, no library) and a **camera scan at the door** where the browser can read QR codes;
  typing the code still works everywhere.
- **Replace the calendar address:** **Make a new address** stops the old one at once. The server keeps no log of it.
- Edge: migration `0025_rsvp_links`, `GET /rsvp/<id>/<token>`, `POST /rsvp/<id>/change`, `POST /admin/calendar/rotate`, a `pledged` kind of
  gift claim. Documented in the edge API page and the booking guide; translated into all nine languages.

## The Helper can send a test member email

- **Check my server** in the Helper now has **Send myself a test member email**: it uses the server's test-mail call to send one message to an address you type (your own), and says whether the mail service accepted it. No link or code is sent, and no member is emailed. Translated into all eight languages.

## Your bookings in your own calendar

- A Booking section now has a **Calendar address** in the editor: subscribe to it from Apple Calendar, Google Calendar or Outlook and
  upcoming bookings (names, rooms, contact details) appear there, cancelled ones drop out. It is a private address made on your own
  server, readable by anyone who has it.
- Edge: `GET /admin/calendar`, `GET /cal/<id>/<secret>.ics`. Documented in the edge API page and the booking guide; translated into all nine languages.

## Quiz question banks

- A quiz can **mix up the order** of its questions and choices on every try, and **ask only some** (5, 10, 15 or 20) of a longer list, so each visitor gets a different set. Answers and the editor's results stay tied to the question as written. The check-up warns when the list is not longer than the number asked. Wording in all nine languages.
## Notices to members, and a test email

- **Members are emailed when it matters:** a welcome when a plan first opens something for them, a note when a payment fails, and a
  note when their membership ends or is refunded. Once each (a repeated message from Stripe or Gumroad stays silent), in your
  site's language, with a link to the account page only. Turn them off in the members panel; blocked people are never mailed.
- **Send a test email** from the members panel to check that your mail service accepts a message
  (`POST /admin/members/test-mail`, so the Helper can check too).
- All new wording translated into the nine languages, with edge and panel tests.

## Recipes: import from a pasted web page, browser tests, a cleaner list print

- **Paste a recipe** now also reads the source of a web page: the schema.org recipe data most recipe sites publish becomes the fields (nothing is fetched, pictures are never copied).
- The servings box is labelled once (it was announced twice by screen readers). A printed shopping list leaves out the "from these recipes" buttons.
- Browser tests for scaling, units, cook mode, the shopping list across pages, the index and the print view, run on Chromium and WebKit, with an accessibility check and a phone-width check.
## Interview: pick more than one extra

- The first-run question about booking, polls and members areas now uses tick boxes, so you can start with any combination. Skipping it adds nothing.

## Accessibility audit of every section, and a large-photo warning

- Every section type is now audited (WCAG 2.1 AA, light and dark, phone and desktop), and so is the editor's form for each one. The audit found and fixed four real problems:
  - A checklist's "Print this list" button broke the script that makes the other buttons on the page work (a console error that could stop later features starting). It no longer clashes.
  - A flashcard was announced as "Show the answer" instead of its own words, and voice control could not say the words on it. The card is now named by its words, with the instruction as a hint.
  - The date badge in the events list was hard to read in dark mode.
  - A recipe's "Ingredients" and "Steps" headings skipped a level when the recipe opens the page.
- **Large-photo warning:** in Photos & files, a photo whose web copy is over 1 MB says so, and says how to make it smaller. Translated into the eight editor languages.

## A recipe blog: recipes, an index, cook mode and a shopping list

- **Recipe section** with photo, description, times, servings, ingredients in groups ("# For the sauce"), numbered steps with optional photos, notes, tips and nutrition. Everything reads and prints without JavaScript.
- **Visitor tools** (JavaScript, each can be turned off): change the servings and the amounts follow, switch between US and metric, **cook mode** (large text, tick things off, screen kept awake), **shopping list** built from one or several recipes (added up, ticked, copied, printed, kept on the device), favourites, and a **Print recipe** button.
- **Print card**: no menu, header, footer, story or comments, with ingredients and steps side by side so a recipe fits one page.
- **Recipe index** with search, course, cuisine, diet and tag filters, a favourites filter, optional grouping and sorting, and a **Shopping list** section for a page of its own.
- **Search engines and sharing**: schema.org `Recipe` data written from the same fields (times, yield, ingredients, steps with photos, diets, nutrition), the recipe photo for Open Graph, `article` type, and check-up advice for a missing photo, ingredients or steps. No ratings are ever invented.
- **Editor**: **Paste a recipe** reads plain text (headings, "Serves 4", "Prep time: 1 hr 10 min", numbered steps, "For the sauce:" groups) into the fields, with one step to undo and a view of how each ingredient was read. **+ New recipe** adds a page with an empty recipe.
- **Starting point**: *Recipe blog* (home, index, three sample recipes, shopping list page).
- Optional ratings and comments use the existing edge forms (`/f/recipe-<id>`) and arrive in the Inbox. Guide: `docs/23-recipe-blog.md`. Wording is translated into all nine languages.

## Booking, events and tickets: waiting lists, changes and email

- **Guests can change a booking.** The private link now opens a page with the booking, an **Add to calendar** file, **Change the time**
  (the old time is freed) and **Cancel**. Old cancel links keep working.
- **Waiting lists** for a full time, a full event and a sold-out ticket. When a place frees up (cancelled, moved, a yes turned into
  a no, an order cancelled, or you deleting a row) the first person in line is told once, only if there really is room for them.
  You see the list under each section, can remove people and download it.
- **Emails in the guest's language** (needs the email service members already use): booking confirmation with the link, **one reminder
  the day before** (bookings by your time zone; RSVP and tickets by a new **Day of the event** field), and "a place opened up".
- Clearer pages: errors read out as alerts, focus moves to what just changed, a **Try again** button when a list does not load,
  a kind message when someone tries too often, labelled gift buttons, 44px touch targets and a day strip that scrolls on phones.
- Edge: migration `0024_booking_followups`, `GET /b/<id>/<token>`, `POST /b/<id>/move`, `POST /wait/<kind>/<id>`,
  `/admin/waitlist`, `/admin/export/waitlist`, the scheduled run now also sends reminders. Documented in the edge API page and the
  booking guide; translated into all nine languages.

## Interview extras, and members and payments in "Check my server"

- The first-run questions can now add one booking, poll or members sign-in section when you want visitors to do more than read. The editor's check-up already explains that these need your server.
- `GET /admin/check` also reports `mail`, `stripe` and `gumroad` (names or yes/no, never secrets), and the Helper's **Check my server** says in plain words whether member emails and payments are connected, and when you can ignore that. Translated into all eight languages.

## Check-up looks at the edge server

- If your site uses the edge server, the weekly check-up now asks it whether it is up (`GET /`, the same health check the Helper uses). A server that does not answer is a "please fix" item, because forms, sign-ups, bookings and the help desk stop working for visitors without it. An address that answers but is not a Lightpost edge server is a "worth doing soon" item.

## Timed quizzes, top scores and shared polls

- **Time limit** for a quiz (30 seconds to 10 minutes). The clock starts on the first answer, is in words, is announced at 30 and 10 seconds, ends the quiz when it runs out, and has an **I need more time** box that turns it off.
- **Top scores board** for a quiz: visitors may give a name, and the ten best scores show under their result. New `GET /p/<id>/top` on the edge; names are cleaned on the server and a score above its maximum is refused.
- **Same name on several pages**: copies of a poll, quiz, survey or picker with the same name share answers, totals and the one vote.
- Editor results mark the right answer in a quiz's bars, show the name given for the board and add a name column to the spreadsheet. The check-up warns when a top scores board has no server. Wording in all nine languages.
## Gift codes, and a security pass over members

- **Gift codes.** Make up to 100 single-use codes that open a level, group or product for a number of days (or for good), set how long
  a code can be used, and email one to a person with a line of your own in their language. People enter it under **Redeem a gift
  code** on their account page. The days run on from a membership they already have. Only a scrambled form of each code is kept, so a
  code is shown once; used codes show who used them, and an unused one can be withdrawn. Wrong guesses are limited per person and per
  visitor, and every refusal looks the same.
- **Deleting an account no longer leaves a subscription charging.** A running Stripe subscription is set to end with the paid
  period first; if one cannot be stopped from the server, the account stays and the person is asked to cancel it first.
- **Sign-in code check takes the same time for every address**, known or not.
- **Account page layout**: the account, gate and paywall blocks now have their own spacing, wrapping and touch-sized buttons for
  small screens.
- All new wording is translated into the nine languages, with new unit and page tests. Migration `0023_member_gifts`.

## Subscriber publications and courses

- Two new starting points, **Newsletter or publication** and **Course or lessons**, built on the members area: a free and a paid
  level, posts and lessons listed for everyone with their summary, and the full words for subscribers only.
- **A break in each post.** Write `[paywall]` on a line: before it is the free teaser, after it is kept on your own server for
  subscribers, and the page shows a **Subscribe** button (your own payment link for that level) and a sign-in link. The words after
  the break are taken out before anything is saved, published or committed, and are left out of the search, the sitemap and
  the public feed.
- **Free or locked, post by post.** The News section sets the default for its posts; each post can be free, members, a level, a group or a
  product. **Posts older than this many days are for subscribers** makes an archive when you publish.
- **Scheduled release and drip.** A post can open on a day, or a number of days after each person joins (lesson 2 a week after sign-up).
  The server enforces it and tells a visitor who is too early when it opens.
- **A private feed for each subscriber** (RSS with the full text of the posts they may read), made from the account page behind a
  secret address that is stored only as a hash, replaceable and stoppable.
- Edge: migration `0022_member_feed`, `POST/DELETE /m/feed`, `GET /m/feed/<secret>`, locked content of kind `post`, rules with
  `from` and `drip`. Documented in the edge API page and the members guide; translated into all nine languages.

## Members areas and customer accounts

- Visitors can **sign up and sign in** to your site. No password to remember: they type their email and get a link and
  a short code (links work once and last 15 minutes). A password is optional, and the same link recovers a forgotten one.
  Sign out, sign out everywhere, change email (confirmed first) and delete the account are all there.
- **Locked pages, sections and files.** Set **Who can see this** on a page or any section to signed-in members, a level
  or higher, a group, or people who bought a product. The locked words, photos and files are **not published**:
  the website carries a stand-in, the real content stays on your computer and on your own Lightpost server, and the
  server hands it out only to a member who may open it. Publishing a locked piece that has not been moved is refused.
  Locked pages are kept out of search, the sitemap and search engines. A **Downloads** section lists files for members.
- A **Member account** section: profile and extra details, access, **orders and downloads**, and **subscriptions**
  with the renewal date and cancel, resume and update-payment-details buttons.
- **Payments are never taken here.** Your own provider tells your server (signed Stripe events, Gumroad pings or a signed plain
  message) who paid, renewed, cancelled or was refunded, and access follows, ending by itself with the paid period.
- A **Members and customer accounts** panel in the Grow tab: levels with your own payment links, plans, people with search,
  give and take away access (optionally until a date), invite, block, delete, import and export as a spreadsheet, send the
  locked content to your server and bring it back, and **who opened what** with a spreadsheet download.
- On the server: new migration `0020_members`, endpoints under `/m` and `/admin/members`, emailed links through your own
  mail service (Resend, Postmark, Brevo or a webhook), hashed secrets, constant-time checks, rate limits per visitor and per
  address, CSRF tokens for the cookie form, no addresses in URLs or logs. See the security note in the edge API page and the
  new guide *Members and customer accounts*. The Helper has fields for the mail service and payment secrets.
  Translated into all nine languages.

## Bookings, events, RSVPs, tickets and a gift registry

- Five new sections. **Events** lists dates, times and places, each with an Add to calendar (`.ics`) file.
  **Booking** shows free appointment times or rooms from your opening hours, days off, notice and how far
  ahead people may book. **RSVP** takes yes, no or maybe with the number coming, plus-ones and meal choices.
  **Event tickets** has ticket types with limits, a code for each order, an optional link to your own payment
  page (Lightpost takes no payment) and a check-in list. **Gift registry** lets guests reserve or mark a gift
  as bought so nothing is bought twice, without showing who chose what.
- The edge Worker counts them, so a full slot, the last ticket or a reserved gift cannot be taken twice,
  even by two visitors at once. New migration `0002_booking_events`, new endpoints (`/b`, `/rsvp`, `/tix`,
  `/gift`, `POST /admin/cfg/<kind>/<id>` and admin lists, check-in and CSV downloads), honeypots, size limits
  and per-visitor rate limits as for the forms. Documented in the edge API page.
- A new editor panel in the Grow tab sends each section's setup to your server and lists bookings, answers,
  orders and gift choices with spreadsheet downloads and print-friendly guest and check-in lists.
- The check-up flags unreadable hours, days off, time zones, dates and payment links. Translated into all
  nine languages.

## Buttons for updates and check-ups

- Settings now has **Open the update page** and **Open the check-up page**, which open your own website's workflow pages on GitHub so you can press Run workflow without hunting for them. They appear when the editor is connected to GitHub.

## Polls, quizzes, surveys, calculators and small games

- Nine new sections, all built from plain words with no code: **Poll** (single or multiple choice, live
  results, one vote for each browser, optional closing day), **Quiz** (choice, multiple-choice and typed
  answers, answer shown straight away or at the end, result tiers, a review, a share button),
  **Survey** (text, longer text, choice, list, multiple choice, yes or no, 1 to 5 rating, 0 to 10 scale,
  number and date questions, required answers, jumps on an answer, a thank-you step, and an email
  fallback without a server), **Which one are you?**, **Calculator** (owner-written formulas read by a
  small safe calculator, no code is run), **Checklist** (remembered on the device), **Flashcards**,
  **Memory match** and **Word guess**.
- Everything is real, readable and printable HTML first; the script only makes it work. Quizzes,
  pickers, calculators, checklists, flashcards and games need no server. Keyboard, screen readers
  (progress, right and wrong and clues are said in words, never colour alone) and reduced motion are
  covered, and the page prints as plain paper.
- The edge Worker keeps the answers: `POST /p/<id>` with a honeypot, size limits and a rate limit,
  `GET /p/<id>/results` for live poll totals, and admin calls to list, export (CSV), delete one answer
  and clear. A poll's one-vote rule is a unique index on a hashed note. New migration `0002_play`.
- **Results and answers** in the editor for each section that keeps answers: totals, a bar for every
  choice, averages and scores, the latest typed answers, one response at a time, a spreadsheet with a
  column for each question in words and one for the whole database.
- The check-up warns about polls and surveys with no server, missing right answers, formulas that
  cannot be worked out and empty lists. Wording in all nine languages.

## Check-up notices an old update button

- The weekly check-up now says so, in plain words, when your copy still has the older "Update Lightpost" workflow that changes your site without showing you first, and how to get the newer one.

## The edge: forms, sign-ups, visit counts and a help desk

- A small Cloudflare Worker (`edge/`, one plain file, no dependencies) with a D1 database that gives a
  static site what it cannot do alone: contact form posts, newsletter sign-ups with recorded consent
  (sent on to Mailchimp, Buttondown, Kit, MailerLite, a webhook or Shoutfetti), cookie-free visit counts
  with a live view, and help-desk tickets with a secret link per ticket. It runs in the owner's own
  Cloudflare account; no server of Lightpost's is involved. Spam traps, size limits and per-visitor rate
  limits, CORS limited to the owner's sites, an admin key stored only as a hash, and nothing logged.
- The Helper has a new section that creates the database, uploads the Worker, sets its secrets and
  returns its address and a one-time admin key. The Cloudflare token button for it asks for the extra
  Workers and D1 permissions; the domain button is unchanged.
- **Site sections that use it:** Contact and Email sign-up can send to your own server (sign-ups keep
  the agreement sentence and time), a new **Help desk** section lets visitors open a request and return
  with a private link to read replies, and an optional cookie-free visit count (off for Do Not Track,
  never on private pages). Set the address once in **Grow**; the check-up warns when it is missing.
- **Your inbox and visitors** in the editor's Grow tab: live visitors, 30-day counts, top pages and
  sources, help requests you can answer, form messages and sign-ups, with spreadsheet downloads.
- The Helper can also read your server: show form messages and sign-ups (to copy into a spreadsheet),
  and read, answer, close and reopen help requests. It can let the editor at another address (for
  example one running on your own computer) read the inbox.
- The Helper form has a field for your own web address for the server (a website you keep at
  Cloudflare), and a **Check my server** button: it says whether the server answers, the admin key
  works, the database is ready and what is switched on (allowed websites, sign-up service, webhook,
  how long things are kept). The check shows no secrets.
- The Helper's inbox buttons and **Check my server** now also work for a server on your own domain
  name. The Helper asks you in a window of the system's own before it sends your admin key to a
  server, and only to that one; the Helper's window itself still may only reach Cloudflare, GitHub
  and public DNS (the broad `workers.dev` allowance is gone again).
- **Cloudflare's errors in plain words.** Where the Helper used to show "Cloudflare said: …", it now says
  what is wrong in the owner's language (a short break is asked for, Cloudflare is having trouble, the
  account has reached a limit, nothing was found, it took too long) and keeps Cloudflare's own words in
  brackets after it. Every call to Cloudflare now has a one-minute time limit.
- **An update asks first and refuses to guess.** Before changing anything it shows what it will keep,
  change, add and clear, and waits for you to go ahead. If it cannot read the server's current settings
  exactly as expected, it stops with a clear message before touching anything, never deploying with
  empty settings.
- **Booking reminders now actually run.** The daily round was only switched on when a retention time was
  chosen; it is now always on and does only what is set up. It also removes expired member sign-ins.
- **Retention covers the newer features:** quiz and survey answers and the members' activity log are
  tidied by the same "keep for N days" choice. Poll votes, bookings, orders and accounts are never
  deleted this way.
- **Updating a running server no longer loses its settings.** Before, running the setup again dropped
  every plain setting the form left empty (webhook, how long to keep things, sign-up and mail services,
  members links) and **Make a new admin key** also replaced the salt and dropped the other secrets,
  which would have broken calendar links, sign-ins, polls' one vote each and gift codes. Now an update
  keeps what is there unless you tick **Forget the settings I leave empty**, and a new key replaces only
  the key.
- The Helper uploads the Worker with Cloudflare's own request logging switched off.
- **Everything about one person:** in the editor's inbox you can type an email address and see, or erase
  after confirming, everything the server holds under it across forms, sign-ups, help requests,
  bookings, replies to invitations, orders and gifts, for people who ask what you know about them or ask
  you to forget them. The address travels in the request body, never in a web address. A member account is kept unless you
  tick the box to remove it too; a subscription that still bills stops the whole erase.
- Review of the whole edge Worker: a test now walks every route (allowed websites, the owner's key, size
  limits), uploads are cut off as soon as they are too long instead of being read to the end, a database
  update that stopped half way can be repeated safely, and **Check my server** names any database update
  the server is missing (also for the booking, play and members features).
- A server with a name of your own can be read in the editor too: the Helper now always switches on the
  server's `workers.dev` address as well, shows it, and the Grow tab has a field for it. The Helper's
  Rust code now has its own unit tests (`cargo test`).
- The editor's connection rule now allows `*.workers.dev`, so the inbox can reach your server.
- Optional tidy-up: the Helper can set how many days form messages and closed help requests are kept;
  older ones are deleted once a day. Sign-ups and open requests are never deleted this way.
- Forms and subscribers can be downloaded as spreadsheets (CSV); a visitor's text that would run as a
  formula is made plain.
- The contract is in `docs/edge-api.md` for the site sections and the dashboard that use it.

## Publish with confidence: what will change, history and backups

- **What will change.** Pressing **Publish my website** first compares your draft with the site that is
  online and lists it in plain words: pages, sections, text, pictures, menu, design and settings, with
  names and counts and a **Show me** button that opens the section. Publishing still waits for **Publish now**.
- **History.** **See earlier versions and drafts** lists published versions (from GitHub's history of your
  site) and saved drafts, each with a date, a one-line summary of what changed, a read-only outline and a
  **Restore** button. Restoring loads the version as your draft after asking, never changes what is online,
  and can be undone.
- **Back up my whole site / Restore from a backup.** One ZIP with the site, pictures, drafts and the list
  of published versions. Restoring checks the whole file first and refuses unknown formats, damaged files
  and files containing secret keys; nothing is replaced until it passes.
- **Compare before restoring.** Every version and draft in History has **Compare with my site**, which
  lists what restoring it would change, so you know before you load it.
- **Restore one page.** Bring back a single page from any version or draft without replacing the whole
  site. A deleted page is added again; Undo undoes it.
- **Pictures come back with a restored page.** Pictures only found in the earlier published version are
  fetched for you; any that cannot be found are listed so you can add them again.
- **Before you go live.** The publish review also lists what is worth fixing (empty pages, starter text,
  a missing description), with **Show me** buttons, so you see it at the moment you publish.
- **Layout.** The review and History dialogs now have their own styles: change cards with a colour edge,
  tidy version rows, and buttons that fill the width on a phone.
- **Compare any two.** Tick two versions or drafts in History and see what changed between them.
- **Backup reminders.** The Publish tab shows when you last backed up and can remind you weekly or monthly,
  with a **Back up now** button in the reminder.
- The comparison lives in `engine/diff.js` and the backup format in `engine/backup.js`, both pure, so the
  Helper and CI can reuse them.

## Photo helper: watermarks and selling the original

- A **Photo helper** on the Photos tab: choose how large web photos are, and put a
  watermark (your words or your logo) on the copy visitors see. Pick font, size,
  place, strength and colour, with a live preview. **Automatic** colour stays
  readable on any photo.
- A mark repeated across the photo can be tilted or straight.
- Apply it to one photo, a gallery or the whole site, or to every photo you add
  from now on, and take it off again without re-adding photos. The untouched
  original stays on your device and is never published.
- **Sell the full version:** make the unwatermarked original a paid, encrypted
  download with the existing locked-download system (same seller key, unlock links
  and codes). The editor says plainly that this protects the original file, not
  screenshots of the watermarked copy.
- The photo helper's preview now fits a phone screen. Browser tests check the photo helper, the publish review and the history dialog at phone width, in every editor language.
- Your site logo and free Pexels photos are never watermarked automatically.
- Everything runs in your browser; no photo is uploaded. The command line does
  not draw watermarks.
## Weekly check-up, gentler updates, and a first-run interview

- **Weekly check-up.** A new workflow checks your live website every Monday (and on demand): broken
  links and pictures, the sitemap, the security certificate, the domain's renewal date, small
  accessibility and size problems, and the editor's own check-up. It keeps one issue in plain words
  and closes it when all is well. Turn it off with a `HEALTHCHECK` variable set to `off`.
- **Updates open a pull request.** "Update Lightpost" no longer pushes straight to your site. It opens
  a pull request that lists what is new from this changelog, says whether your website still builds,
  never touches `content/`, and explains how to revert. Existing copies keep their old workflow file.
- **Update note in the editor.** Publish and Settings quietly say when a newer Lightpost exists.
- **Old sites keep working.** `content/site.json` is upgraded in memory by a tested migration layer;
  sites from a newer version are refused rather than guessed at.
- **A few questions to start.** An optional, skippable, resumable interview before the goal picker
  builds a starter site from your own words, inventing nothing.
- README corrected: sites can be published in several languages, and site search exists.
- Translated into the eight editor languages.

## Tables and printing

- A new **Table** section for rows and columns of words or numbers. Paste straight from Excel,
  Numbers, Google Sheets or a CSV file (or type one row per line with `|` between the cells). The
  first row is the header; you can make the first column name each row, shade every other row and
  choose each column's alignment. Columns of numbers line up on the right by themselves.
- Accessible by construction: a real caption, column and row headings, and a focusable scroll
  region. On a phone it scrolls sideways inside its own box or, if you choose, stacks each row.
  It is found by the site search, can be translated, and the check-up flags an empty or ragged table.
- **Import a CSV file** and **Export table (CSV)** buttons in the editor, so a table can round-trip
  through any spreadsheet app.
- A browser test now prints the page holding every section type and fails if anything runs off
  the paper, floats, or is invisible, so a new section cannot ship with a broken print.
- **Printing events and registries:** the live booking and ticket boxes and the answer form stay
  off paper (they cannot be used there); event and gift lists print as plain rows that do not split
  across pages.
- **Pinned first column:** a new switch keeps a wide table's first column in view while visitors
  scroll sideways on a phone. It is off for the stacked layout and never applies on paper.
- Sortable tables now sort dates by the day they name (2026-03-05, 5 March 2026 and Mar 5, 2026
  all sort together), as well as numbers and prices.
- **Table totals:** switch on "Last row is a total" and the last row becomes a bold footer that
  stays at the bottom when visitors sort or search, and prints as part of the table.
- **Searchable tables:** switch on "Let visitors search the table" and a search box hides the
  rows that do not match, with a "No rows match" note and a spoken count. Printing is unaffected.
- **Sortable columns:** switch on "Let visitors sort by a column" and the column names become
  buttons that sort ascending, descending and back to your order. Numbers sort as numbers, and
  screen readers are told the sort order.
- Every published page now prints cleanly: menus, banners, floating buttons, search, forms,
  videos and decorations are left out; colour is flattened to dark ink on white; the address of
  each outside link is printed after it; cards, rows and table rows are kept whole, and a table's
  header repeats on every page. A résumé keeps its own stricter sheet.

## News and blog

- A new **News and blog** section: posts with a page of their own each, newest first, with a date,
  author, tags, picture and summary. A page can show every post or only the newest few and link to
  **All posts** (`/blog/`).
- A feed (RSS) at `/feed.xml` that readers find on every page, posts in the sitemap and the site
  search, structured data for search engines, and older/newer links between posts.
- Drafts, and posts dated for later that appear the first time you publish on or after their day.
  Posts exist in every language at the same address; the check-up warns about a date it cannot read.
- Translated into the eight editor languages (and Arabic and Hebrew for the small visitor words).

## The Helper is now a real desktop app

- The Lightpost Helper no longer runs in a terminal and opens a web page. It is a desktop app
  with its own window, Dock or taskbar icon, menus and Quit, made with Tauri: about 10 MB
  instead of 70 to 100 MB. Mac gets a signed, notarized disk image (Apple silicon and Intel)
  with Lightpost's own artwork behind the icons and an arrow to Applications, Windows a program,
  Linux an AppImage.
- **Choose a folder…** opens the system folder chooser for building and publishing a folder. The
  editor and the preview of a folder open in windows of their own.
- Safer than before: there is no local web server and no per-run key any more. The Helper's
  window is the only one that may use the app's commands, it may reach only Cloudflare, GitHub
  and public DNS, and it can read only the `content` folder of the folder you chose. The editor
  and the website preview run in separate windows with no access to anything.
- The setup, folder and publish steps are the same tested JavaScript as before
  (`scripts/helper-routes.mjs`), so nothing about how a domain is set up changed.
- Linux on ARM is not built for now.

## Browser tests on three engines

- CI now runs every browser test (accessibility, layout, security, offline, the editor) on
  Chromium (Chrome), WebKit (Safari) and Firefox, as three parallel jobs. All 192 tests pass on
  each; only the editor's full accessibility audit stays Chromium-only.
- Three tests were tightened for engines that differ from Chromium (see `docs/DEVELOPING.md`).

## Store submission script hardening

- `ms-submit.mjs` reads the package and the upload zip through one open file (no check-then-read gap)
  and only uploads to an https Azure blob address. No change for the Helper itself.

## The editor points newcomers to the Helper

- The **Publish** tab now leads, until you connect GitHub, with **The easy way: Lightpost
  Helper**: what it does in plain words, a download button for your own system (Windows, Mac or
  Linux, found automatically), the other systems, and a link to how it works. On a phone it says
  to open the page on a computer.
- When you reach "Your own domain" after turning on hosting, a short "Want it easier?" nudge
  offers the Helper again. The do-it-yourself steps stay below.
- The guides and README start with the Helper too. All of it is translated into the eight
  editor languages.

## The Mac Helper is notarized

- The two Mac programs (Apple silicon and Intel) are signed with a Developer ID certificate
  and notarized by Apple, so they open without a warning. `scripts/notarize-helper.sh` does it
  for a release; the checksums are regenerated to match.

## The Helper also edits and builds your site

- **Open the editor** from the Helper: the full Lightpost editor runs on your computer with a
  live preview, tied to your own GitHub repository. It keeps its own address, so it can
  remember your settings like your website's own editor does.
- **Build and publish from a folder**: point the Helper at a folder that holds `content/`
  (for example one written by an assistant). It builds the site to look at, lists anything worth
  fixing, and publishes it to your repository as one commit; GitHub then builds the website.
  Publishing replaces what is online, so it asks you to confirm first.
- The editor and the folder preview are separate websites on separate addresses, so nothing
  they run can reach the Helper page or its key. The new words are translated like the rest.

## The Helper speaks your language

- The Lightpost Helper's page, its progress messages, its errors and the DNS steps it shows
  now appear in the language of your browser: Chinese (Simplified), Japanese, German, French,
  Spanish, Korean, Brazilian Portuguese and Italian. Anything else stays in English.
- The same translation check that covers the editor now covers the Helper, so no new Helper
  words can ship untranslated.

## Mega menus and a menu you arrange

- **Settings, Main menu** replaces the automatic list of pages in the header with entries you
  arrange. Each entry is a plain link, a simple dropdown, or a **mega menu**: a wide panel of
  columns (each with a heading, and links with a few words under them) and an optional featured
  picture with a button.
- Links go to pages of your site or to any other website. Move entries, columns and links with
  the arrows; choose whether a mega menu is as wide as its columns or the whole width, and
  whether it lines up left, centred or right.
- Works without scripts (tap or keyboard), closes with Escape or a tap outside, opens one at a
  time, and becomes an accordion in the phone menu. The footer lists the same links without
  the panels. Leave it empty to keep the automatic page list. A page's own menu still wins.
- Words in the menu are translated with the rest of the site; the checker flags broken menu
  links and empty panels. The editor's new labels are translated into all eight languages.

## Put my website online (guided, no server of ours)

- The Publish tab now has **Put my website online**. After connecting, one press turns on
  free GitHub Pages hosting (switching an older setup over) and starts the first build.
- Your own domain: type it, and the editor tells GitHub, shows the exact records to add where
  you bought it, checks them against public DNS (and spots a hidden "orange cloud" proxy),
  then switches on the secure address once GitHub's certificate is ready.
- Everything runs from your browser with your own token. Lightpost never hosts, stores or
  sees a site, and never holds a domain. The access-token link now also asks for Pages and
  Actions write.
- **Lightpost Helper**: a small program per system (Windows, Mac, Linux; built by the
  `Build Helper` workflow) run once on the owner's own computer. It opens a page, takes the
  owner's GitHub token (and a Cloudflare token only if their domain is there). For any other
  company it finds who runs the domain's DNS from the name servers, shows that company's sign-in
  link and the records with Copy buttons, and keeps checking until they are right. With Cloudflare it
  adds the domain and writes the DNS records (never silently replacing records that clash), turns on hosting, and switches
  on the secure address when GitHub's certificate is ready. Listens on 127.0.0.1 only, checks
  the host name and a per-run secret, saves nothing. A domain bought elsewhere gets its name servers.
- New domains: the Helper searches Cloudflare Registrar (a name plus .net, .org, .co, .io), shows the
  price for a year with nothing added, and on one explicit button buys it in the owner's own name
  with auto-renew on, charged by Cloudflare to the card on their own account. The price must still
  match what was shown, the details are checked before anything is bought, and GitHub is checked first.
- Every site now has `/edit/`, a tiny page that opens the one copy of the editor, so editing from
  anywhere is `your-domain/edit/` plus the owner's token.
- The hosted-subscription program (`pro/`) is removed from the main line. It was never run
  against live accounts and is kept in history at commit `e3452c4` if it is ever wanted.

## Right to left

- Sites can be written in, or add, Arabic, Hebrew, Persian and Urdu. Pages get
  `dir="rtl"` and a small mirrored stylesheet (only on those pages); arrows,
  corners, spacing and positions flip, letters stay joined, and sliders keep
  working. Built-in wording is available in Arabic and Hebrew.

## More than one language

- Publish a site in several languages: **Settings → Languages**. Each language
  has its own folder (`/es/`), a menu in the header, `hreflang` links, its own
  sitemap entries and its own search.
- A **Translate** view lists every text beside your original. Missing texts show
  in your own words. `check` reports languages that are empty or partly done.
- Picture descriptions (alt text) and product names are translated too. Every
  product page now exists in every language, at one address.
- A visitor whose device uses another language you offer sees a small notice in
  that language, or is switched automatically on a first visit (your choice).
  Their own choice is remembered on their device and always wins.
- **Draft the empty ones** uses the browser's own on-device translator and marks
  every draft until it is read. `ai.mjs translate` does the same for an AI
  assistant.
- **Download spreadsheet** and **Import spreadsheet** in the Translate view: send
  a sheet to a translator and read it back, without erasing earlier work.
- Locked pages and product pages stay in one language, and every language links
  to them.

## Forms, maps, social profiles and simple pages

- A contact form that opens the visitor's own email app, with no service needed.
- Map links for Google Maps, Apple Maps and OpenStreetMap, and an optional
  OpenStreetMap map that loads only when a visitor asks.
- Many more social networks are recognised, with a **Social profiles** section
  and a **Social icons** style (round, filled or plain).
- New layouts: link pages as buttons, tiles or a quiet list; contact as beside,
  centred or big buttons; pricing as cards or rows; a **One-page site** starter.
- Repository upkeep: Dependabot, CodeQL, dependency review, Scorecard and
  automatic merging of safe dependency updates.

## Documentation site

- A full documentation site, built from the guides in `docs/` and from the program
  itself: every section and setting, every style and layout, the command line,
  holiday occasions and languages. It has search, light and dark themes, a page
  menu and copy buttons.
- For AI assistants: `llms.txt`, `llms-full.txt` and a Markdown copy of every page.
- New guides: how Lightpost works, visitor tools, holiday cheer, questions and
  answers, and a glossary. Fixed a broken link in `AGENTS.md`.
- Build it with `node scripts/docs.mjs`.

## Better site search

- Results are ranked (a title beats a mention), show a line from the page with the
  words in bold, and can be walked with the arrow keys; Enter opens the best one.
- Product pages are searchable too; hidden and private pages never are.

## Closer still

- Colour any section by hand; text and buttons adjust so it always reads.
- Soft second buttons, compact buttons, a one-group category filter, a compact
  FAQ, a soft floating button, a search pill with a “/” shortcut, a line under
  the copy box's title, and the option to leave social icons out of the footer.
- Fixed: hills in the dusk background now match the page; the search pill and the
  brand name behave on narrow screens.

## Visitor tools

- A header switch for light and dark, remembered on the visitor's device and
  applied before the page is drawn, and a header search box that reads a small
  index built from your public pages.
- A background of twinkling stars.

## Build it with your AI

- `AGENTS.md` tells an AI assistant how to interview you and build your site.
- `node scripts/ai.mjs` starts a site, adds photos (removing the location and
  camera details hidden in them), searches styles and checks for mistakes,
  including settings that would otherwise be ignored without a word.
- `docs/ai/reference.md` lists every section and setting, generated from the code.

## Closer to a hand-built site

- Headline size, the small line above headings, heading colour, flat
  backgrounds, a serif that needs no download, and a see-through header.
- An opening can hold a handwritten hello, links in its text, quick links and
  key numbers, set low over a full photo.
- New: showcase cards, quiet link tiles, a line of facts, a history with the
  year beside a grid, galleries that start short and offer the rest, a quiet
  verse, a one-line footer, a dusk-and-hills background, social links and a
  copy box in the closing section, and a floating button for one page.

## A style and a front door for each page

- Any page can have its own style, colours, menu, button and footer. Use it to
  give a product, project or event its own front door, with a way back home.
- The timeline grouped by year can show a small picture beside each entry, in a
  compact grid.
- A new footer layout keeps the page’s own colour.
- Fixed: entries in the grouped timeline sat flush against the edges; “plain”
  cards were boxed in some styles; the “One big statement” quote layout kept a
  box; choosing a second style for one page dropped that page’s colours.

## Holiday cheer

- Lights, bunting or lanterns, drifting shapes and a short greeting for 19
  occasions, or one of your own. Switch it on by hand, or tick what you
  celebrate and it comes and goes by each visitor’s calendar.
- Visitors can turn it off. Nothing moves for people who prefer less motion,
  the greeting folds away after a few seconds, and any page can opt out.

## Real photos in every sample

- The sample designs now open with real photographs: 39 CC0 pictures, resized
  small (about 3 MB in all) and listed with their sources in
  `studio/samples/CREDITS.md`.
- A design you choose copies its photos into your site, so you can replace or
  delete them like your own and visitors never contact another server. Your
  first “Add several at once” takes the place of the sample photos.

## A friendlier editor

- Galleries can offer sorting and a slideshow, and the full-screen viewer now
  skips photos you have filtered out. New Tabs section, and a year-by-year
  timeline that opens on tap.
- Password pages now encrypt their own photos, videos and files, not just words.
- A style library of 960 styles built from 120 layouts, with search, filters,
  “Surprise me” and mix-your-own parts.
- Video, gradient, pattern and repeating-icon section backgrounds, more parallax
  movements, and floating pictures and cards.
- Format text right on the page, with a floating toolbar. Headlines show
  highlighted words as they will look.
- Search free Pexels photos from inside the editor, with your own free key.
  Photos are copied into your site and photographers are credited.
- A redesigned editor: grouped navigation with icons, calmer panels, a framed
  preview and a checklist that shows your next step.
- Optional lines stay hidden in the preview until you choose their section.

## Security and reliability fixes

- The published website no longer includes `studio/project.json`, a copy of the
  whole site that exposed hidden sections and unlisted page addresses. If you
  published before this change, publish again to remove it.
- Restoring a backup asks before keeping any JavaScript or allowed domains.
- Locked pages can no longer hold readable text or search wording, and Undo
  cannot unlock a page.
- The editor remembers a GitHub token only when it can tell it is your own copy.
- Backups that unpack to more than they claim are rejected.
- Typing on the page now works on the first click in Safari.
- Hosts that cache scripts for a long time now get updates immediately.

## 1.0.0 — 2026-11-30

First release.

- Goal-based start with complete sample sites and a "Make it yours" checklist.
- Visual editor with on-page editing, formatting toolbar, unlimited undo, drafts,
  and realistic theme previews of your own pages.
- 11 themes with bundled fonts, generated artwork, parallax and motion that
  respects reduced-motion settings; contrast checked for every colour pairing.
- Sections including slideshows, before/after, catalogs with product pages,
  pricing, comparison tables, timelines, countdowns, sign-ups and résumés.
- Publishing to GitHub Pages, Cloudflare, S3, ZIP, a local folder or an offline
  copy.
- Stripe/PayPal links, encrypted downloads, password and unlisted pages.
- Scores, SEO helpers, marketing links, QR codes and business cards.
- Nine interface languages.
