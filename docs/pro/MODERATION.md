# Moderation and takedowns (Lightpost Hosted)

Lightpost Hosted serves websites for other people, so it has rules and a way to act on them. This page says what is not allowed, how a report is handled and what a site owner can do. Free, self-published Lightpost sites never pass through here.

## What is not allowed

Pornography, hateful or abusive content, terrorism, gambling, illegal goods and services (including drugs), phishing and malware, and anything that sexually exploits children. Child sexual abuse material is reported to the authorities as the law requires.

## How a report is handled

1. Anyone can report a page at `/report` on the platform host, with no account. They say what is wrong and, if they like, leave an email address (needed for a copyright report so the owner can answer it).
2. A person reads every report. Reports about children's safety are read first. Nothing is removed automatically and no content is scanned.
3. If the report is right, one file or the whole site is taken down. A file taken down stays down even if the same path is uploaded again; the visitor sees "This page was removed after a report." (status 451 for copyright, illegal and child-safety reports, 410 for others). A whole-site takedown switches the site off.
4. Every decision is written to a tamper-evident record: each entry includes a fingerprint of the one before it, so an edited or deleted entry can be detected.

## What an owner sees and can do

- The editor lists notices about the site: what was taken down, when and why. For a copyright claim it shows the claim and how to reach the claimant.
- The owner can send a counter-notice or appeal once per takedown, with a statement, their name, how to reach them, and a confirmation that the statement is true. Sending one does not restore anything by itself: a person reviews it and decides.
- Repeated or serious violations can end an account. The optional-support note and the free editor are unaffected by any of this: paid features are optional, and the free version stays free.

## For the operator

See `ARCHITECTURE.md` for the routes. Day to day: list reports, act on each (take down, dismiss), restore on a successful counter-notice, and check the audit trail now and then with the verify call.
