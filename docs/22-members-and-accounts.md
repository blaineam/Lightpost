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

## Managing people

**Members and customer accounts** lists everyone, with a search. For each person you can give or take away access (a level, a group or a product, optionally until a date), send an invitation, block them (which ends their sessions at once), or delete them. **Add someone** invites them by email. **Import** takes a spreadsheet (columns `email`, `name`, `tier`, `group`, `product`, `until`); **Download people** exports one. **Who opened what** lists the latest sign-ins and page views, and downloads as a spreadsheet. It holds no addresses or browser details, and entries older than six months are removed.

## Privacy and safety

Sign-in links are never put in an address a server could log: the secret comes after the `#`, which a browser never sends, and is removed from the address bar at once. Your server never tells anyone whether an email address is a member. Sign-in codes lock after five wrong tries. See the security note in [the edge API](edge-api.md).
