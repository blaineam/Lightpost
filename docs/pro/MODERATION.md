# Moderation and takedowns (Lightpost Hosted)

Lightpost Hosted serves websites for other people, so it has rules and a way to act on them. This page says what is not allowed, how a report is handled and what a site owner can do. Free, self-published Lightpost sites never pass through here.

## What is not allowed

Pornography, hateful or abusive content, terrorism, gambling, illegal goods and services (including drugs), phishing and malware, and anything that sexually exploits children. Child sexual abuse material is reported to the authorities as the law requires.

The full rules, written for customers, are the terms of service and acceptable use at `/terms` on the platform host (`engine/terms.js` is the text).

## How a report is handled

1. Anyone can report a page at `/report` on the platform host, with no account. They say what is wrong and, if they like, leave an email address (needed for a copyright report so the owner can answer it).
2. A person reads every report. Reports about children's safety are read first. Nothing is removed automatically and no content is scanned.
3. If the report is right, one file or the whole site is taken down. A file taken down stays down even if the same path is uploaded again; the visitor sees "This page was removed after a report." (status 451 for copyright, illegal and child-safety reports, 410 for others). A whole-site takedown switches the site off.
4. Every decision is written to a tamper-evident record: each entry includes a fingerprint of the one before it, so an edited or deleted entry can be detected.


## Keeping the report form usable

Anyone can report, so the form defends itself and nobody has to wade through junk to reach a real report:

- A page-sized limit on what can be sent, and a pace per visitor per minute.
- A hidden field that people never see. A script that fills it is told its report worked and nothing is kept.
- A signed token the page carries: a report sent within three seconds of loading the form, or from a page more than two hours old, is asked to try again.
- An optional Cloudflare Turnstile check, when it is set up. If Cloudflare cannot be reached, the report is let through rather than lost.
- A daily limit per visitor, an hourly limit for the whole form, and a daily limit per reported site (extra reports about a site already full of them are acknowledged but not added). The same report sent twice in a day is the one already on the list.

Reports about children's safety are never held up by the token, the hidden field, the check or the per-site limit, so a real reporter always gets through; they keep the pace and a larger daily limit per visitor. A visitor's address is used only as a hashed counter that expires within a day; it is never stored with a report.

## What an owner sees and can do

- The editor lists notices about the site: what was taken down, when and why. For a copyright claim it shows the claim and how to reach the claimant.
- The owner can send a counter-notice or appeal once per takedown, with a statement, their name, how to reach them, and a confirmation that the statement is true. Sending one does not restore anything by itself: a person reviews it and decides.
- Repeated or serious violations can end an account. The optional-support note and the free editor are unaffected by any of this: paid features are optional, and the free version stays free.

## For the operator

See `ARCHITECTURE.md` for the routes. Day to day: list reports, act on each (take down, dismiss), restore on a successful counter-notice, and check the audit trail now and then with the verify call.
