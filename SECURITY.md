# Security

## Reporting a vulnerability

Please report a security vulnerability privately, so it can be fixed before it is public:
**[report a vulnerability](https://github.com/blaineam/lightpost/security/advisories/new)**
(GitHub: Security, then Report a vulnerability, on this repository). Do not include real tokens,
passwords or seller keys, and do not open a public issue for it.

What to expect:

- A first reply within 7 days, and a fix or a plan for one within 30 days for a confirmed problem.
- Coordinated disclosure: please keep the details private until a fixed version is published. We then
  publish an advisory on the repository's [security advisories](https://github.com/blaineam/lightpost/security/advisories)
  page and thank you there unless you would rather not be named.
- Only the latest release of Lightpost and of the Helper app gets security fixes.

## What protects you

- Published pages are static, carry a strict Content-Security-Policy, use no
  inline scripts and contain no user-supplied HTML.
- The editor escapes all content and never runs your site's JavaScript.
- Publishing uses a fine-grained GitHub token that you limit to one repository
  with *Contents: read and write* and *Actions: read*. It is kept in your
  browser's storage and sent only to `api.github.com`.
- The build and editor refuse content that looks like a secret key.
- Private pages: AES-256-GCM, key from PBKDF2-SHA-256 with 600,000 iterations.
  Words, links, and the photos, videos, audio and files used only on that page
  are encrypted, along with their names and descriptions.
- Locked downloads: AES-256-GCM with a per-product key derived (HKDF) from a
  random 256-bit seller key that is never published.
- The local save endpoint listens only on this computer and rejects other host
  names, other origins and requests without its custom header.

## Known limits

- **A published website does not include your site file.** Hidden sections and
  unlisted addresses stay out of it. They are still in `content/site.json` in
  your repository, so a public repository shows them.
- **Backups can carry code.** Restoring one that brings new JavaScript shows it
  to you and leaves it out unless you type that you trust it.
- On a copy of the editor shared with other people, leaving "Remember me" off
  only keeps the token out of storage. Another page on the same web address
  could still interfere with the editor, so publish from your own copy.
- Your seller key for locked downloads is kept in this browser's storage.

- **The editor and your website share a web address** when the editor is
  published with your site. Any script on that address can read the editor's
  stored token. Lightpost's own pages run no third-party code unless you turn on
  analytics (whose script then runs on that address), or add **custom
  JavaScript**. If you do either, consider not storing your token ("Remember me"
  off), or switch off "Keep the editor on my site" and edit from elsewhere.
- On `username.github.io`, **all your project sites share one web address**, so
  the same applies across them.
- Browser storage is not encrypted. Don't "remember" a token on a shared
  computer. Delete the token on GitHub if a device is lost.
- A public repository exposes everything that is not encrypted, including photos
  unlisted pages, anything also used on a public page, and history from before you locked a page.
- Password pages can be attacked offline; use long passphrases.
- Paid content cannot be protected from the people who are given the key.
- "Update Lightpost" runs code from the main repository inside your
  repository's workflow. Only use it if you trust that source.
- Lightpost has not had an independent security audit.
