# Funnels, email lists, forms and getting found

## A simple funnel

1. **Landing page:** one promise, one button. Switch on **Landing page** in Page
   settings to hide the menu.
2. **Sign-up form:** offer something useful in return for an email address.
3. **Thank-you page:** mark it **Unlisted**. Say what happens next.
4. **Follow up** with your email service.

Start from the **Free-download funnel** or **Sales page** starters, or in the
**Grow** tab choose **Add a funnel page**.

Also available: a countdown to a **real** date (it says so when the date passes;
it never restarts), pricing packages, a comparison table, customer quotes,
questions and answers, an announcement bar and a button that follows visitors.
Porchlight deliberately has no pop-ups or fake urgency.

## Forms and email lists

A static website cannot receive messages by itself. Use a service:

1. Create a form with a mailing or form service (for example Buttondown,
   MailerLite, Kit, Mailchimp or a form-to-email service).
2. In its "embed" or "HTML form" code, find the address after `action="` and
   paste it into the section's **form service address**.
3. Find the name of the email box (`name="…"`) and put it in **Email field name**
   if it is not `email`.
4. Send yourself a test.

Services that require their own script or a hidden security token in the form
may not work this way; check their documentation.

A free download offered on an unlisted thank-you page is **not protected**:
anyone with the address can get it. Use a [locked download](07-selling.md) if
that matters.

**Email law:** ask clearly for permission, say what you will send, include an
unsubscribe link, and publish a privacy notice. Rules differ by country. The
permission tick box helps, but it is not legal advice.

## Visitor counts (optional)

**Grow** tab → **Visitor counts**: GoatCounter or Cloudflare Web Analytics, both
cookie-free. With GoatCounter, button clicks are counted too, so you can see
which step of a funnel loses people. Off by default. If you switch it on, mention
it in your privacy notice.

**Campaign links** (Grow tab) and **campaign tags** on QR codes show where
visitors came from. Sign-up forms pass those tags to your service.

## Getting found

1. **Scores** tab → fill in missing titles and descriptions, then edit them in
   your own words.
2. Publish.
3. **Grow** tab: add your site to Google Search Console and Bing Webmaster Tools.
   Paste their verification codes into Porchlight, publish, press Verify there,
   then submit your `sitemap.xml`.
4. A local business should also claim Google Business Profile, Apple Business
   Connect and Bing Places.
5. Optionally switch on **IndexNow** to notify participating search engines on
   each publish (GitHub publishing only).

No tool can promise a search ranking. Useful, honest pages matter most.

## Scores

The four scores are Porchlight's own estimates. After publishing, use **Grow** →
**Google PageSpeed Insights** for Google's real Lighthouse test. Automatic checks
cannot find every accessibility problem: also try your site with a keyboard only.
