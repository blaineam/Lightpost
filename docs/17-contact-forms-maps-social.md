# Contact forms, maps and social profiles

Everything here works on a static site, with nothing to host.

## A form that opens the visitor's email app

In a **Contact** section, turn on **Add a form that opens the visitor's email app** and give your email address. Visitors fill in their name, email and message; their own email app opens with the message ready to send to you.

- Nothing is sent by Lightpost, and no server sees the message.
- It needs the visitor to have an email app set up. On a phone or a computer with a browser-only mail account it may do nothing, so also show your email address in the section (the default).
- It is hidden when the layout is **Big buttons, no form**.

```json
{ "type": "contact", "email": "hello@example.com", "mailForm": true }
```

## A form that sends the message for you

A static site cannot receive a message itself. Use a form service (for example Formspree, Web3Forms or Basin), copy the address it gives you, and paste it into **Form service address**. The address must start with `https://`. The form includes a hidden field that most services use to catch spam robots.

The page allows posting only to that address, and only that one.

> **Note:** a form service receives what visitors type. Say so in your privacy note.

## Your own Lightpost server: forms, sign-ups, visit counts and a help desk

A static site cannot receive anything. The Lightpost Helper can put one small program in **your own Cloudflare account** that does: see the Helper's section **Forms, sign-ups, visitor counts and a help desk**. It gives you an address like `https://lightpost-edge.you.workers.dev` and an admin key (shown once; keep it safe). Nobody else sees what visitors send.

Then, in **Grow → Forms, sign-ups and visit counts on your own server**, paste the address. After that:

- **Contact:** turn on **Receive messages on my own Lightpost server**. The page shows the form; the message is kept in your account. (The email-app form is used only until the server is set up.)
- **Email sign-up:** turn on **Collect sign-ups on my own Lightpost server**. The form always asks for permission and the server keeps the exact sentence the person agreed to, with the time. Sign-ups can be passed on to Mailchimp, Buttondown, Kit, MailerLite, a webhook or Shoutfetti (chosen in the Helper), so you do not need a service address.
- **Help desk:** add a **Help desk** section. A visitor opens a request and gets a private link (it is also saved in the page address, `#ticket=…`); with it they come back to read your reply and write again. Replies from you are sent with the admin key (see the edge API page).
- **Visit counts:** turn on **Count visits on my own server**. Each page view sends the page and where the visitor came from, without cookies, without any address or browser detail, and not at all for people who send "Do Not Track" or Global Privacy Control. Private (password) pages are never counted. Mention it in your privacy note.

The page allows talking to that one address only. If the server is not set up, visitors see none of these forms and the check-up tells you.

**Reading it all:** in **Grow → Your inbox and visitors**, type the admin key and press **Show my inbox**. You see who is on the site now, today and the last 30 days, the top pages and where people came from, help requests (answer, close or reopen them), form messages and sign-ups (delete one, or download a spreadsheet). **Everything about one person** at the bottom shows, or erases after you confirm, what the server holds under one email address (form messages that mention it, sign-up, help requests, bookings, replies to invitations, orders and gifts). It does not remove the person from your mailing service or from backups, and a member account stays unless you tick **Also remove their member account** (then it is removed the way a member's own "delete my account" does it; if a subscription of theirs is still running nothing is erased until you cancel it). The address is sent in the request itself, never in a web address. The key stays in this browser only if you tick **Remember the key on this computer**. The editor can read only a server at a `*.workers.dev` address (its connection rules are fixed in the page and cannot name your own domain). The Helper always switches on a `workers.dev` address too, even when you give the server a name of your own. If you did, paste the `workers.dev` address into **Address for reading your inbox in the editor**; visitors keep using the address above. For this to work from the editor, the editor's own address must be one of the addresses the Helper allowed when it set up the server.

> **Note:** all of this needs JavaScript on the visitor's side.

## Layouts

**Words beside the form**, **Centred**, and **Big buttons, no form** (tappable email, phone and directions, good for a one-page site or a link page).

## Directions and maps

Add a street address and visitors get links that open it in **Google Maps**, **Apple Maps** and **OpenStreetMap**. These are plain links, so nothing is loaded until someone taps one. Paste your own **Map link** to replace them with one button.

To show a map on the page, enter **Map position** as two numbers (latitude, longitude), such as `51.5007, -0.1246`. Right-click your place in any map and copy them. The page shows a "Show the map" button; the OpenStreetMap map loads only when a visitor asks for it, so nobody is contacted until then.

## Social profiles

Paste profile addresses in **Settings → Social links**, in a **Social profiles** section, in the footer, or on a link page. The icon is chosen from the address: Instagram, Facebook, YouTube, TikTok, X, Threads, Bluesky, Mastodon, LinkedIn, GitHub, Pinterest, Reddit, Twitch, Discord, WhatsApp, Telegram, Snapchat, Spotify, SoundCloud, Vimeo, Medium, Substack, Patreon, Ko-fi, Dribbble, Tumblr, RSS and email, phone and text links.

Under **Design → Fine-tune → Social icons**, choose **Round**, **Filled** or **Plain**; the icons take your style's colours and corners, and stay readable.

The **Social profiles** section shows them big, as a row of icons or as cards with names.
