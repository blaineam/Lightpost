# Developing Lightpost

No framework and no runtime dependencies: plain ES modules that run unchanged in
the browser and in Node.

## Commands

```bash
npm ci                              # test tools only
npm start                           # build, serve and watch
npm run coverage                    # unit + editor tests; fails under 100% lines/functions, 95% branches
npm run test:e2e                    # real browsers (Chromium, WebKit, Firefox): accessibility, layout, security, offline
npx playwright test --project=firefox   # one engine only (chromium, webkit or firefox)
node scripts/build-locales.mjs      # rebuild language files after editing translations/
node scripts/extract-strings.mjs    # list every translatable string
node scripts/docs.mjs --check       # build the documentation site into docs-site/ and fail on a broken link
```

## Releasing the Helper

One command does the whole release:

```bash
npm run release:helper -- patch --dry-run   # patch, minor, major, or a version like 0.4.0
npm run release:helper -- patch             # shows the same, then asks before it tags and pushes
```

It refuses unless you are on `main` with nothing uncommitted, level with `origin/main`, and the `Tests` run on that exact commit has passed (one `gh` call). It works out the next version from the newest `helper-v*` tag, writes the release notes from `CHANGELOG.md` (the sections added since the last release that mention the Helper, or only the `## Unreleased` section when there is one) and shows both. `--dry-run` stops there. Otherwise it asks, then creates the annotated tag `helper-vX.Y.Z`, whose text is the notes, and pushes only that tag; `--yes` skips the question. No file needs a version bump, because the workflow takes the version from the tag. The release workflow reads the tag's text and uses it as the release notes (a tag made by hand has none, and the release then carries only the standard paragraph). Its tests stand in for `git` and `gh` and never touch the network.

By hand it is the same: push a tag like `helper-v0.3.0`. The `Build Helper` workflow builds the desktop app on a Mac (Apple silicon and Intel disk images with Lightpost's own artwork, from `helper-app/dmg/`, signed and notarized), on Windows (one program) and on Linux (an AppImage), takes the version from the tag, and creates the release. Signing needs these repository secrets (Settings, Secrets and variables, Actions); without them the Mac programs are released unsigned and the run says so:

- `MACOS_CERTIFICATE`: your "Developer ID Application" certificate with its private key, exported from Keychain Access as a `.p12`, then base64 encoded.
- `MACOS_CERTIFICATE_PASSWORD`: the password you gave that export.
- `ASC_API_KEY_P8`: the contents of an App Store Connect API key file (`AuthKey_XXXX.p8`).
- `ASC_API_KEY_ID` and `ASC_API_ISSUER_ID`: that key's id and your issuer id.

```bash
base64 -i DeveloperID.p12 | gh secret set MACOS_CERTIFICATE --repo OWNER/REPO
gh secret set MACOS_CERTIFICATE_PASSWORD --repo OWNER/REPO
gh secret set ASC_API_KEY_P8 --repo OWNER/REPO < AuthKey_XXXX.p8
gh secret set ASC_API_KEY_ID --repo OWNER/REPO
gh secret set ASC_API_ISSUER_ID --repo OWNER/REPO
```

The Windows program is signed by [SignPath](https://signpath.org) (free for open source) once the project is approved. To turn it on: apply with the answers in `.signpath/APPLICATION.md`; in SignPath create the project `lightpost-helper`, paste `.signpath/artifact-configuration.xml` as its artifact configuration (slug `default`), create the signing policy `release-signing` with the pipeline policy in `.signpath/policy.yml`, and link the GitHub repository as the trusted build system. Then add the repository secret `SIGNPATH_API_TOKEN` and the repository variable `SIGNPATH_ORGANIZATION_ID`. Until both exist the workflow releases the Windows program unsigned and says so.

The Windows program is also packed as a Microsoft Store package (`helper-msix/`, artifact `Helper-msix` of each run). It is unsigned, since the Store signs what it publishes, and it takes its identity from the repository variables `LIGHTPOST_MSIX_NAME`, `LIGHTPOST_MSIX_PUBLISHER`, `LIGHTPOST_MSIX_PUBLISHER_DISPLAY` and `LIGHTPOST_MSIX_DISPLAY_NAME` (Partner Center, Product identity). Reserve the app name there first, set the variables, run the workflow on the release tag, and upload the artifact in a new submission.

The release workflow can also send the Store package to Microsoft. Set the repository variable `STORE_SUBMIT` to `draft` (prepare the submission, then press Submit in Partner Center) or `commit` (send it to certification), and add the Partner Center API secrets `STORE_TENANT_ID`, `STORE_SELLER_ID`, `STORE_CLIENT_ID` and `STORE_CLIENT_SECRET` (the Microsoft Entra app you use with the `msstore` tool; `msstore info` shows the ids on a configured Mac). Leave the variable unset to do nothing. On Linux `msstore` keeps its sign-in in the system keyring, so the Store steps (the shared action `.github/actions/store-submit`) first install `libsecret-1-0`, `gnome-keyring`, `dbus` and `imagemagick` (the Store takes PNG screenshots; the repository keeps JPEGs, and a check converts one before anything is sent), and run it inside a D-Bus session with an unlocked keyring. A run that stops with "System.DllNotFoundException: Unable to load shared library" is this, not your credentials; the log names the library and says so. To try the Store step again **without making a new release**, open Actions, **Send the Helper to the Store**, Run workflow from `main`, give the number of a "Build Helper" run (the number in its address) and choose `draft` or `commit`; it uses that run's `Helper-msix` package, which GitHub keeps for 90 days. The release workflow runs the very same steps. The sign-in is done by `helper-msix/store/prepare.mjs`: before calling `msstore` it prints, for each of the four values, only its length and a true/false (are the tenant and client IDs GUIDs, is the seller ID digits only, does the secret look like a GUID, which would mean the Secret ID was saved instead of its Value), then runs `msstore reconfigure -v` and prints the service's reason with every secret value blanked out. It says whether Microsoft refused the sign-in or the settings are not valid. If the job stops with “Really failed to auth”, Microsoft refused the sign-in and nothing was submitted: the client secret has most likely expired (Entra app secrets last at most 24 months) or was copied wrong. Make a new secret for the app, save it as `STORE_CLIENT_SECRET`, and re-run the job; the workflow already strips stray spaces and line breaks from the four values. The very first submission of an app needs its Partner Center pages (Properties, Pricing, Age ratings) filled by hand once; later submissions copy them from the last published one. Run it by hand with `node helper-msix/store/ms-submit.mjs <package.msix> [--commit]`.

## Working on the Helper app

The Helper (`helper-app/`) is a [Tauri](https://tauri.app) app. Rust (`helper-app/src-tauri/src/main.rs`) only does what a web page cannot: it shows the windows, reads the chosen folder's `content/` and nothing else, and opens links. The steps themselves (Cloudflare, GitHub, DNS, building a site) are the JavaScript in `scripts/helper-routes.mjs`, `helper-setup.mjs` and `helper-folder.mjs`, run inside the Helper's window and covered by the unit tests. Three windows, each on its own address so one cannot reach another: the Helper's page (the only one allowed to call the Rust commands, and to reach only api.cloudflare.com, api.github.com and cloudflare-dns.com), the editor, and the preview of a built website.

```bash
node helper-app/prepare.mjs                              # gather the page, the engine and the editor into the app
cd helper-app/src-tauri && npx @tauri-apps/cli@2.11.4 build --debug --bundles app
```

A debug build can be driven by a script: `LIGHTPOST_HELPER_SCRIPT=file.js` runs that file in the Helper's window three seconds after it opens, and `window.__TAURI__.core.invoke('debug_log', { message })` prints a line to the terminal (see `helper-app/README.md`). Release builds contain none of this.

## Layout

| Path | Contents |
|---|---|
| `engine/` | Content model and schema, themes and contrast, renderer, styles, visitor script, build, SEO, audit, QR, PDF, ZIP, encryption |
| `studio/js/` | Editor: store and history, project/persistence, GitHub client, preview, forms, panels |
| `edge/` | The edge Worker (forms, sign-ups, visits, help desk) and its D1 migrations; contract in `edge-api.md` |
| `helper-app/` | The Helper desktop app: Rust shell (`src-tauri/`), page glue (`web-src/`), `prepare.mjs` |
| `translations/` | Source translations keyed by English text |
| `tests/unit`, `tests/dom` | `node:test` (jsdom for the editor) |
| `tests/e2e` | Playwright with axe-core |

## Rules that must not regress

1. **No unreadable text.** Foreground colours come from `engine/theme.js`. Add any
   new pairing to `paletteReport` so the fuzz test covers it.
2. **No raw HTML from content.** Everything goes through `esc`, `cleanUrl` or the
   Markdown subset. Custom HTML runs only in a sandboxed frame without
   `allow-same-origin`.
3. **No third-party requests** before a visitor asks, except analytics the owner
   switched on. Never on password or unlock pages.
4. **Secrets never reach files.** Private pages are sealed before any save;
   the build refuses a private page that is not sealed; seller keys stay local.
5. **The editor never runs site JavaScript.**
6. Add a section type in `schema.js` (form and defaults come with it), a renderer
   in `render.js`, styles in `styles.js`, and tests.

## Adding interface text

Write it in English in the code. Use `raw()` for the owner's own words. Don't
build sentences from fragments (no `'s'` plurals). Add the translation to every
file in `translations/`, then run `build-locales.mjs`. A test fails if any
language is incomplete.

## Test notes

- CI runs the whole browser suite on Chromium (Chrome), WebKit (Safari) and Firefox, one job per
  engine (`browsers (chromium)` and so on in `ci.yml`), so a change that only works in one engine
  fails. Make those three checks required in the repository's branch protection if you want them
  to block merging. Firefox needs `HOME=/root` in Microsoft's container.
- Three checks look different on engines that cannot do what Chromium does: Playwright's WebKit
  and Firefox cannot make a PDF from a page (the résumé's one-page check is Chromium-only; the
  print layout is checked everywhere), and Playwright's WebKit cannot reload while offline (it
  checks the saved editor's contents instead). The editor's full accessibility audit runs on
  Chromium only; the page-level audits run on all three.

- `tests/e2e/features.a11y.spec.js` audits every section type (WCAG 2.1 AA, light and dark,
  desktop and phone width) on a page of its own, and the editor's form for each type. A new
  section type is covered automatically: `server.mjs` builds a `feature-<type>-<mode>` site for
  every entry in `SECTIONS`, using its `sample`. Firefox does not launch on every machine, so
  that spec skips it. Sections that draw nothing without an edge Worker (booking, polls, sign-in,
  the help desk) are built with a stand-in address, and `tests/e2e/edge-stand-in.mjs` answers for
  it with the real Worker over an in-memory SQLite database.
- `tests/e2e/states.a11y.spec.js` audits what a visitor sees after acting (an open menu, a quiz
  result, poll results, a form error, a booking or RSVP confirmation, cook mode, a shopping list,
  a table with no matches, tickets and their QR code, the gift registry, signing in, subscriber
  posts behind a paywall and the whole post for a signed-in member, a timed quiz that runs out
  of time) with axe and the keyboard: focus
  must land on what replaced the control that was pressed, never on the page. The timed quiz uses
  Playwright's fake clock (`page.clock.runFor`, which fires every tick; `fastForward` fires an
  interval only once).
- `tests/e2e/hosted.spec.js` uses the Lightpost Hosted box on the Publish tab in Chromium: sign-up and sign-in with a virtual passkey, the fee note and the read-it tick, payment, the trial and the identity check, the service being down, and an accessibility audit of the box. `tests/e2e/hosted-stand-in.mjs` answers for the Hosted address with the real Worker over an in-memory database and a pretend Licensing service. Run it only in the Hank guest or CI: `soren run Lightpost hosted`.
- `tests/e2e/links.spec.js` builds every starter and follows every link on every page of it: a
  page, picture, script, style or `#section` that leads nowhere fails (outside addresses are not
  fetched, but must be https). `tests/e2e/weight.spec.js` holds each starter to a budget for the
  page, styles, scripts, fonts and pictures at phone and desktop width, and checks that every
  picture has a width and height and none is sent far bigger than it is shown. Raise a budget
  only on purpose, in the same change that explains why.
- `tests/e2e/rtl.spec.js` opens a page with every section, and three starters, in Arabic and in
  Hebrew: the page reads from the right (the site's name on the right, the menu to its left, no
  text fixed to the left), no box is pushed past the left edge at phone, tablet or desktop width,
  and the accessibility audit passes.
- `tests/e2e/door.a11y.spec.js` audits the door check-in in the editor's guests and orders list.
- The "dark" feature pages (`feature-<type>-dark`) are checked to really be dark before their
  contrast is audited, so the dark colours of every section type are covered by axe's
  `color-contrast` rule.
- The test server's port comes from the checkout's folder (4200 to 4899; 4188 on CI), so two
  checkouts can run the browser tests at once. `E2E_PORT` overrides it.
- Playwright's WebKit build can stall loading many ES modules (a bare page of 40
  empty modules does too). The WebKit project therefore fetches through
  Playwright.
- The QR test pins version 23-L, which the jsQR decoder cannot read; the output
  was verified with Apple's Vision framework.

## Changing the site format

`content/site.json` carries `version`, and `engine/model.js` exports `SCHEMA_VERSION`. Adding an optional field needs no migration, because `normalizeSite` fills in defaults and ignores what it does not know. For a change that moves or renames things:

1. Raise `SCHEMA_VERSION`.
2. Add a step `{ from, to, run }` to `MIGRATIONS` in `engine/migrations.js`. It receives a copy, never the original, and returns the upgraded site.
3. Add an example of the old format to `tests/fixtures/old-sites/` and a test that opens it.

Sites from a newer version than the code are refused, never downgraded. `VERSION` in `engine/version.js` must equal `package.json`'s version (a test checks); the editor compares it to the newest GitHub release to show the update note. `scripts/healthcheck.mjs` (the weekly check) and `scripts/update.mjs` (the update pull request) take an injectable `fetch`, so their tests never touch the network.
