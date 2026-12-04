# Microsoft Store assets for the Lightpost Helper

- `listings/<language>.json`: the Store listing text (title, short description, description, features, search terms) in the nine listing languages.
- `shots/<language>/*.jpg`: five 1920×1080 screenshots per language (find a domain, buy it, DNS steps, publish from a folder, check my server). The Store takes PNG, so `ms-submit.mjs` converts them (`sips`, so run it on a Mac).
- `headlines.json`: the caption of each screenshot.
- `shots.mjs`: remakes the screenshots. It drives the Helper's own page in each language with Playwright (set `LIGHTPOST_CHROME` to an installed Chrome to skip Playwright's own download), with stand-ins for GitHub, Cloudflare and DNS and a made-up bakery, so nothing real is shown: `node helper-app/prepare.mjs && node helper-msix/store/shots.mjs`. `tests/unit/store-shots.test.js` checks the languages, captions and picture sizes.
- `ms-submit.mjs`: builds the Store draft through the `msstore` command-line tool (listings, screenshots, package) and never commits.

Submitting (the same flow as Blip and Glint):

1. Run the `Build Helper` workflow on a release tag and download the `Helper-msix` artifact.
2. `msstore publish <LightpostHelper-x.y.z-x64.msix> -id 9PMPBWLH4X17 --noCommit` makes an API draft (it stops at a prompt it cannot show; that is fine).
3. `node helper-msix/store/ms-submit.mjs <the .msix>` fills the draft.
4. In Partner Center: Properties (privacy URL `https://wemiller.com/privacy/`), Pricing ($0, picked explicitly), Age ratings (the IARC questions and terms are the owner's to answer), then **Submit for certification**.
