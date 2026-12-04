# Check-ups and updates

Two things happen on GitHub so you do not have to remember them: a weekly check of your live website, and updates to Lightpost itself. Both are written in plain words and neither changes your words or photos.

## The weekly check-up

Every Monday, and whenever you choose **Actions, Check my website, Run workflow**, Lightpost visits your published website the way a visitor would and looks at:

- every page, picture and file your site links to, for ones that do not open;
- up to 60 links to other websites, flagged only when that website says the page is gone (“not found” or “gone”). A site that is busy, blocks robots or cannot be reached that day is left alone, so a link is never reported on a guess;
- your sitemap, and whether every address in it works;
- the security certificate (**HTTPS**) and, for your own domain, the date it must be renewed;
- the hidden facts search engines read about your recipes, events, products, questions and posts: whether they are readable, and whether each has what it needs (a recipe needs ingredients and steps, an event needs a start date, a product needs a price, and so on). A post with no date is mentioned here, because search engines like a date;
- small accessibility and speed basics: pages with no title or language, pictures with no description, links with no words, very large pictures;
- if your site uses the edge server (forms, sign-ups, bookings, the help desk), whether it answers. When it does not, the issue says visitors' forms will not work until it is back;
- whether your copy still has the older kind of update button, with how to get the newer one;
- the same check-up the editor shows under **Publish**, run on `content/site.json`.

Each item in it starts with one plain sentence under **Why it matters** (for example, that browsers warn visitors when a certificate has run out), then says what to do, with a **Fix it** link to the GitHub page where the fix is done (your Pages settings, the publish page or the update page) when there is one. It then opens **one** issue in your repository called "Your website check-up", with what to fix, most urgent first. The next week it updates that same issue, and when everything is fine it adds a note and closes it. You are never sent a new issue each week.

It does nothing until your site is published, and it does not run in copies that are not websites. To turn it off, add a repository variable named `HEALTHCHECK` with the value `off` (Settings, Secrets and variables, Actions, Variables). If it cannot find your address, add a variable named `SITE_URL`.

The weekly check-up cannot see inside your server, because that needs your admin key and the key must never be stored on GitHub. For that, open the Helper and press **Check my server** with your admin key. Besides the database and settings, it now says whether member sign-in emails are set up (and through which service) and whether Stripe or Gumroad payments are connected. Below it, **Send myself a test member email** sends one test message, to the address you type (use your own, never a member's), through your mail service, and tells you whether it was accepted. It sends no sign-in link or code. If your server reports the domain your member mail is sent from, the same check also looks up that domain's public mail records through a public DNS service: SPF and DMARC, and DKIM for Resend and Brevo (Postmark gives every account its own record name, so for Postmark it explains where to confirm it instead). When a DKIM record is missing it walks you through adding it. When DMARC is missing it also shows the exact record to add (a TXT record named `_dmarc.` plus your domain, with the value `v=DMARC1; p=none`, which asks receivers to report but never to reject). Your mail service shows the SPF and DKIM records, because they differ by service. Missing or doubled records are the usual reason member mail lands in spam. Those lines matter only if you use a members area or paid memberships, and say so.

## A few questions to start

The first-run questions include one optional step, "Should visitors be able to do anything more than read?". Tick any of booking a time, saying yes to an invitation (an RSVP, which can later give each guest a seat and a table), answering a poll, signing in to a members area or commenting once signed in (or none). Member comments bring the sign-in section with them, once. Each one you tick adds one real section to your home page. They need your own small server, and the last screen before building lists what each one you ticked needs (the server, and a mail service for members). The editor's check-up and the checklist say so until you set it up.

## Updating Lightpost

When a newer Lightpost exists, the editor shows a note in **Publish** and **Settings**. It only looks; it never gets in the way, and shows nothing if you are offline.

When a newer version is ready, the notice also lists what changed in a few plain lines taken from the release description (as plain text, never as links or formatting). The full notes are one click away under **What is new**.

To update: in the editor, open **Settings** and press **Open the update page** (or go to **Actions, Update Lightpost** on GitHub), then press **Run workflow**. **Open the check-up page** does the same for the weekly check.

The buttons appear once you have connected your website to GitHub. Older steps still work: **Actions, Update Lightpost, Run workflow**. This opens a **pull request**, a page on GitHub that shows the update before it happens. It says what is new in plain words and whether your website still builds with it. Press **Merge pull request** to accept (your website publishes again by itself) or **Close pull request** to skip. Nothing changes until you merge.

Updates replace the program (`engine`, `studio`, `scripts`, `translations`, `docs`, `tests` and a few top-level files) and **never** `content/`, where your words, pictures and settings live.

If GitHub says the workflow may not open pull requests, go to **Settings, Actions, General** and tick **Allow GitHub Actions to create and approve pull requests**, then run it again.

### If something looks wrong afterwards

Open **Pull requests, Closed**, open the update, and press **Revert**. GitHub makes a new pull request that puts the old version back; merge it. Because updates never touch `content/`, nothing you wrote is lost either way.

The workflow files in `.github/workflows` are not changed by an update (GitHub does not allow that). Copies made before these features existed keep their old update workflow; to get the new ones, copy `update.yml` and `healthcheck.yml` from the Lightpost repository into yours.

## Old websites keep working

Your `content/site.json` records which format it is in (`version`). When Lightpost's format changes, the editor and the builder upgrade an older file in memory the next time they open it, and your file on disk only changes when you save. A file saved by a newer Lightpost than yours is refused with a clear message instead of being guessed at; update Lightpost, then open it again.

For developers: see "Changing the site format" in [DEVELOPING.md](DEVELOPING.md).

## Watching the build after "Publish this folder"

After the Helper publishes a folder it keeps asking GitHub how the build is going (about every six seconds, for six minutes at most) and says
so on the page: still building, **Your website is live.**, or that GitHub could not finish with a link to the build to see why. It only reads the
build's state from your own repository with the token you typed, and sends nothing else anywhere. The Helper's own tests use a faked GitHub that follows GitHub's documented
"list workflow runs" answer; it has not been run against a real account.
