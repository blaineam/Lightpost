# Contact forms, maps and social profiles

Everything here works on a static site, with nothing to host.

## A form that opens the visitor's email app

In a **Contact** section, turn on **Add a form that opens the visitor's email app** and give your email address. Visitors fill in their name, email and message; their own email app opens with the message ready to send to you.

- Nothing is sent by Porchlight, and no server sees the message.
- It needs the visitor to have an email app set up. On a phone or a computer with a browser-only mail account it may do nothing, so also show your email address in the section (the default).
- It is hidden when the layout is **Big buttons, no form**.

```json
{ "type": "contact", "email": "hello@example.com", "mailForm": true }
```

## A form that sends the message for you

A static site cannot receive a message itself. Use a form service (for example Formspree, Web3Forms or Basin), copy the address it gives you, and paste it into **Form service address**. The address must start with `https://`. The form includes a hidden field that most services use to catch spam robots.

The page allows posting only to that address, and only that one.

> **Note:** a form service receives what visitors type. Say so in your privacy note.

## Layouts

**Words beside the form**, **Centred**, and **Big buttons, no form** (tappable email, phone and directions, good for a one-page site or a link page).

## Directions and maps

Add a street address and visitors get links that open it in **Google Maps**, **Apple Maps** and **OpenStreetMap**. These are plain links, so nothing is loaded until someone taps one. Paste your own **Map link** to replace them with one button.

To show a map on the page, enter **Map position** as two numbers (latitude, longitude), such as `51.5007, -0.1246`. Right-click your place in any map and copy them. The page shows a "Show the map" button; the OpenStreetMap map loads only when a visitor asks for it, so nobody is contacted until then.

## Social profiles

Paste profile addresses in **Settings → Social links**, in a **Social profiles** section, in the footer, or on a link page. The icon is chosen from the address: Instagram, Facebook, YouTube, TikTok, X, Threads, Bluesky, Mastodon, LinkedIn, GitHub, Pinterest, Reddit, Twitch, Discord, WhatsApp, Telegram, Snapchat, Spotify, SoundCloud, Vimeo, Medium, Substack, Patreon, Ko-fi, Dribbble, Tumblr, RSS and email, phone and text links.

Under **Design → Fine-tune → Social icons**, choose **Round**, **Filled** or **Plain**; the icons take your style's colours and corners, and stay readable.

The **Social profiles** section shows them big, as a row of icons or as cards with names.
