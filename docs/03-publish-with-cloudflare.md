# Publish with Cloudflare

Two ways. Pick one.

## A. Drag and drop (quickest)

1. In the editor open **Publish** and press **Download my website (.zip)**.
2. Sign in or sign up at <https://dash.cloudflare.com>.
3. Open **Workers & Pages** → **Create application** → **Get started** →
   **Drag and drop your files**. (If you only see Workers choices, look for the
   Pages link on that screen.)
4. Give the project a name. It becomes `name.pages.dev`.
5. Drop in the ZIP and press **Deploy site**.

To update later, download a new ZIP and upload it to the same project.

Limits at the time of writing: **1,000 files** per drag-and-drop upload and
**25 MiB** per file. A large photo gallery can pass 1,000 files (each photo is
saved in several sizes). The editor warns you; use option B then. A project made
by drag and drop cannot later be switched to the Git method; make a new one.

## B. Connect your GitHub repository (updates by itself)

First follow steps 1 and 2 of [Publish with GitHub](02-publish-with-github.md).
Then:

1. In Cloudflare: **Workers & Pages** → **Create application** → follow the link
   to **Pages** → **Import an existing Git repository** → pick your repository →
   **Begin setup**.
2. **Build command:** `node scripts/build.mjs`
3. **Build output directory:** `dist`
4. Press **Save and Deploy**.
5. Once you know your address, type it into the editor under **Settings** →
   **Website address**.

Now every **Publish** in the editor updates Cloudflare too. Connect the editor
with a token as in steps 4 and 5 of the GitHub guide.

Cloudflare reads the `_headers` file Porchlight includes, which adds extra
security and caching settings.

## Cloudflare now also offers "Workers"

Cloudflare's newer documentation steers new static sites to Workers. Pages still
works and is the simpler of the two for this, which is why the steps use it. If
Cloudflare changes this, drag-and-drop of the same ZIP, or any static host, will
still work.
