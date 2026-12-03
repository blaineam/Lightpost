# Lightpost Helper (desktop app)

A small [Tauri](https://tauri.app) app: Rust for the windows and the few things a web page cannot do,
and the same tested JavaScript as the rest of Lightpost for everything else.

- `src-tauri/src/main.rs`: the windows (Helper, editor, preview), reading the chosen folder's `content/`
  and nothing else, and opening links. `capabilities/default.json` says what the Helper's window may call
  and which hosts it may reach.
- `web-src/`: `app.js` answers the page's requests (`/api/search` and so on) inside the window with
  `scripts/helper-routes.mjs`; `boot.js` opens the page in the person's language.
- `prepare.mjs`: gathers the page in every language, the engine and the editor into `web/` and
  `web-editor/` (both generated, not committed). Run it before every build.
- `version.mjs`: sets the version from a release tag (used by CI).

```bash
node helper-app/prepare.mjs
cd helper-app/src-tauri
npx @tauri-apps/cli@2.11.4 build --debug --bundles app      # target/debug/bundle/macos
```

## Driving a debug build from a script

A debug build (never a release) can run a script in each window and print what it finds:

- `LIGHTPOST_HELPER_SCRIPT=/path/to/file.js` runs in the Helper's window three seconds after start.
  `window.__TAURI__.core.invoke('debug_log', { message })` prints a line to the terminal.
- `LIGHTPOST_HELPER_EDITOR_SCRIPT=/path/to/file.js` runs in another window after 12 seconds
  (`LIGHTPOST_HELPER_WINDOW=preview` picks the preview instead of the editor). That window has no
  access to the app, so it reports by loading `lightpost-preview://localhost/__debug/<text>`.
