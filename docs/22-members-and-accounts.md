# Members and customer accounts

Give visitors a place to sign in, keep some pages, sections and files for members only, and let customers see what they bought. Everything runs on **your own Lightpost server** (the small program in your own Cloudflare account that the Helper sets up, see [the edge API](edge-api.md)). Nobody else holds your members' details, and Lightpost takes no payments: your own payment provider (Stripe, Gumroad or another) tells your server who paid, and access follows.

## What you need

1. Your Lightpost server, set up with the Helper (Grow tab, "Forms, sign-ups and visit counts").
2. A mail service of your own, so sign-in links can be emailed: Resend, Postmark, Brevo, or any automation (Zapier, Make, n8n) through a webhook. Add it in the Helper under **Members and customer accounts**.
3. A page with a **Member account** section. That is where people sign up, sign in, and see their details, orders and subscriptions.

## How people sign in

There is no password to remember. A visitor types their email address and your site emails them a link and a short code. They open the link, or type the code, and they are in. The link works once and stops working after 15 minutes. A new person is signed up the first time they do this (you can switch that off with **Anyone can sign up**, and invite people yourself instead).

People who prefer one can also set a password on their account page. Forgot it? They ask for a sign-in link, which also works as account recovery. If someone has lost their email address, change it for them in **Members and customer accounts**.

On the account page a member can change their name and details, change their email address (the new address has to confirm it first), sign out everywhere, and delete their account, which deletes everything your server holds about them.

## Keeping things for members

Open **Who can see this** on any section, or **Page settings** for a whole page, and choose:

- **Signed-in members**: anyone who has signed in.
- **Members on a level or higher**: you make a list of levels, lowest first (Free, Plus, Pro). Someone on Pro can open everything for Plus.
- **Members in a group**: exact groups you name (for example `club`), several separated by commas.
- **People who bought something**: a product name.

Locked words, photos and files are **not published with your website**. When you save, they are replaced by a "Members only" stand-in; the real content stays on your computer and is sent to your own server with **Send members-only content to my server** (Grow tab, **Members and customer accounts**). The server hands it out only to someone signed in who may open it. A visitor who may not sees a sign-in prompt, or, for a level they do not have, a button to your own payment link for it. Search engines are told not to list these pages, and they are left out of the sitemap and the site search.

Send the content again whenever you change it. On another computer, **Bring it back from my server** returns the words to the editor. Files can be PDFs, zips and similar, up to about 4 MB each, and are added with the **Downloads** section.

## A newsletter, publication or course for subscribers

Pick **Newsletter or publication** or **Course or lessons** when you start a site (or add a **News and blog** section to any site). Posts and lessons are listed for everyone with their title, picture and summary, and the full words are for subscribers only.

- **Free and paid levels.** The starters come with a *Free* and a *Paid* level. On the News section, **Who can see this** says who reads the full posts (for example *Members on a level or higher: paid*); each post can override it with **Who can read the whole post** (*Free for everyone*, signed-in members, a level, a group or a product). Give each level your own payment link in **Members and customer accounts**, and the post shows a **Subscribe** button.
- **Teasers and the break.** In a post, write a line with just `[paywall]`. What is before it is the free teaser that anyone can read and search engines can find; what is after it is kept on your server and shown only to someone who may read it. A post with no break is locked whole, and shows its summary. The break line never appears on the page. The title, picture and summary are always public.
- **Subscriber-only archive.** On the News section, **Posts older than this many days are for subscribers** keeps older posts that have no setting of their own for signed-in members. It is applied when you publish, from the post's date.
- **Scheduled release and drip.** **Opens for subscribers on** closes a post, even to subscribers, until a day. **Opens this many days after someone joins** is for lessons: lesson 2 opens a week after each person signed up. Your server enforces both, so waiting for the date in the page's address does nothing. A visitor who is too early is told when it opens.
- **A private feed for each subscriber.** Switch on **Offer a private feed of the posts they may read** in the Member account section. A subscriber presses **Make my private feed link** and copies the address into their feed reader; it lists the full text of every post they may read that has come out, and nothing else. The address is secret and shown only once: making a new one stops the old, and **Stop my private feed** ends it. Your public feed (`/feed.xml`) lists only titles and teasers.

The posts' teasers stay in your website, but the words after the break are taken out before anything is saved, published or committed to GitHub, exactly like other members-only content. Send them to your server with **Send members-only content to my server** after every change.

## Levels, plans and payments

In **Members and customer accounts**, list your levels, with your own payment link for each. Then list your **plans**: the plan or price id your payment provider uses (for Stripe, a `price_...` id or the `plan` you put in the checkout's metadata) and the level, group or product it gives.

Tell your payment provider where to report. The Helper's **Members** settings hold the secrets, and the Worker answers at:

| Provider | Address to give them | Secret |
|---|---|---|
| Stripe | `https://<your server>/m/hook/stripe` (events: `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`) | the webhook signing secret (`whsec_...`) |
| Gumroad | `https://<your server>/m/hook/gumroad/<your secret>` as the ping address | the 16-letter-or-longer secret you made up |
| Anything else | `https://<your server>/m/hook/hook`, signed as described in the edge API | a secret you make up |

When someone pays, they get access by themselves. A subscription keeps access until its paid period ends (plus three days' grace) and each renewal moves that date on, so access ends by itself even if a message is lost. A refund takes the access away. The account page shows their orders, their status and downloads, and their subscription with the renewal date.

**Cancel, resume and update payment details** on the account page work like this: with your Stripe secret key in the Helper, your server cancels or resumes at the end of the period itself and opens Stripe's customer portal. Without it, the buttons open your own billing page (Stripe portal link or Gumroad membership page) that you give the Helper. Your server then learns the result from the provider's next message.

## Comments

Add a **Member comments** section to any page, or switch on **Let signed-in members comment on each post** in a News section, and signed-in members can read and write comments there. Visitors who are not signed in see only a prompt to sign in; the comments are kept on your own server and are never in the published page. Members see each other's **name** (never an email address), can delete their own comments, and are limited to 20 an hour. You see them all in the members panel under **Comments**, with who wrote them and where, and can hide, show or remove any. **Hold new comments until I approve them** (Levels and payments) keeps new ones back until you show them. A blocked member's comments stop showing. They are included in the member's data download and deleted with their account.

Comments need an account page on the same site, so people have somewhere to sign in. Anyone signed in can read the comments on a page, even one whose words are locked to a level, so keep comments off posts where that matters.

## What a member sees on their account page

Their details, what they can open and when each membership ends, their orders and downloads, their subscriptions (with cancel, resume and update details), their gift-code box, **Your progress** in a course, **Your comments** (with a way to delete each), a private feed link, and security: change password or email, **Sign out everywhere**, **Download my data** and **Delete my account**.

**Downloading and deleting reach only what your own server holds.** The download is a file with their account, access, orders, subscriptions, lessons done, comments and activity; deleting removes all of that from your server (a gift code they used stays used, with no name). Neither one can reach your payment provider's records, your email service, or backups, which keep their own records on their own schedule, and the account page and the downloaded file both say so. If someone asks you to erase those too, that is done in those services. A deletion is refused while a subscription is still billing, so nobody is charged after they leave.

## Course progress

In a course or publication, each locked post (lesson) a member opens ends with a **Mark as done** button, which they can undo. Their account page lists what they have done under **Your progress**. Only lessons they can open can be marked, and the list goes with their account if they delete it.

## Notices to members

When your payment provider reports it, your server emails the member: a **welcome** the first time a plan opens something for them, a note when a **payment fails** (access stays open a few days; the note points to their account to update payment details), and a note when their **membership ends** or is refunded. Each is sent once: a repeated message from the provider says nothing new. They are written in your site's language and link only to the account page, never with a sign-in secret. Turn them off with **Email people when…** in the members panel. In the same panel, **Send a test email** shows whether your mail service accepts a message.

### Access that is about to end

Once a day your server also emails people whose **fixed-term access** ends within three days: access you gave them until a date, a gift code, or an import with an end date. They are told once for each end date, in your site's language, with a link to their account page. Access that comes from a subscription is left alone because it renews by itself. It uses the same **Email people when…** switch, runs in the daily job your server already has, and needs your mail service.

## Gift codes

A **gift code** opens a level, group or product for a number of days, once. In the **Gift codes** part of the members panel choose what it opens and for how long (0 days is for good), how many to make (up to 100), and, if you like, for how many days the code itself can be used. To send one to a person, type their email address and a line of your own: your server emails the code in the language your editor is set to. Otherwise copy the codes and sell or hand them out yourself.

The codes are shown **once**, when you make them: your server keeps only a scrambled form of each, so nobody (including you) can read them back. The list shows each code's level, length, whether it was used and by whom, and lets you withdraw one that is not used yet.

People type the code under **Redeem a gift code** on their account page (turn it off in the account section if you do not want it). The days are added to the end of a membership they already have; a membership that is for good stays for good. A wrong, used or expired code all say the same thing, and too many wrong tries wait an hour.

## Managing people

**Members and customer accounts** lists everyone, with a search. For each person you can give or take away access (a level, a group or a product, optionally until a date), send an invitation, block them (which ends their sessions at once), or delete them. A person can also **download their own data** (a file with their details, access, orders, subscriptions and activity) and delete their own account from their account page. If they still have a subscription running, your server stops it at the end of the period when it can (Stripe with your key), and otherwise asks them to cancel it first, so nobody is charged after they leave. **Add someone** invites them by email. **Import** takes a spreadsheet (tick **Email an invitation to the new people** to invite those who are new, up to 50 per file; invite the rest from the list) (columns `email`, `name`, `tier`, `group`, `product`, `until`); **Download people** exports one. **Who opened what** lists the latest sign-ins and page views, and downloads as a spreadsheet. It holds no addresses or browser details, and entries older than six months are removed.

## Privacy and safety

A link or code that has expired or been used says so and leaves the visitor in the email box to ask for a new one. Sign-in links are never put in an address a server could log: the secret comes after the `#`, which a browser never sends, and is removed from the address bar at once. Your server never tells anyone whether an email address is a member. Sign-in codes lock after five wrong tries. See the security note in [the edge API](edge-api.md).
