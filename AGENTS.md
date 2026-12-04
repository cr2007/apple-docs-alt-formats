# AGENTS.md

This file is the primary reference for working in this repository, for
both human contributors and coding agents. `CLAUDE.md` and `README.md`
point back to this file rather than duplicating it.

## What this project is

A browser extension for Apple Developer Documentation
(`developer.apple.com/documentation`, `/tutorials`, `/design`). It adds
two small buttons above the page heading, **Markdown** and **JSON**,
that link to that page's machine-readable alternate formats. Apple
already serves these alternates; the extension only adds a visible way
to reach them.

See `docs/superpowers/specs/2026-09-22-apple-devdocs-md-json-buttons-design.md`
for the full design rationale (URL rules, DOM injection point, color
tokens) and `docs/superpowers/plans/2026-09-22-apple-devdocs-md-json-buttons.md`
for how it was built, task by task.

## Toolchain

Bun only. Never `npm`, `npx`, `yarn`, or `pnpm`, including inside a
`package.json` script.

```bash
bun install          # install dependencies
bunx --bun <tool>     # run a tool through bun's runtime
```

## Common commands

```bash
bun run dev            # WXT dev server, hot-reloading, opens Chrome
bun run dev:firefox    # same, targeting Firefox

bun run build           # production build -> .output/chrome-mv3
bun run build:firefox   # production build -> .output/firefox-mv2

bun test          # unit tests (test/*.test.ts)
bun run compile   # tsc --noEmit, strict type check

bun run verify   # build, then load the real extension in real
                 # Chromium and check it against live Apple pages
```

`bun run verify` is the closest thing this project has to an
integration test: it launches headless Chromium with the built
extension loaded (`--load-extension`), visits several real
developer.apple.com pages in both light and dark color scheme, and
asserts the right number of buttons appear with the right hrefs. It
needs network access and takes longer than `bun test`; run it before
calling any change to the content script or DOM logic done.

**Gotcha:** Playwright's `page.goto(url, { waitUntil: "load" })` has
been observed to hang indefinitely against developer.apple.com pages,
even though the page itself renders and is fully usable — most likely
a slow or blocked sub-resource that never fires the `load` event.
`scripts/verify.mjs` uses `waitUntil: "domcontentloaded"` instead,
which is reliable here. If you write another Playwright script against
this site, use `domcontentloaded` (plus an explicit `waitForSelector`
for whatever you actually need), not `load`.

## Manual testing in a real browser

WXT dev mode (`bun run dev`) is the fastest loop: it opens a Chrome
instance with the extension loaded and hot-reloads on save.

To load a production build by hand:

**Chrome / Edge**
1. `bun run build`
2. Open `chrome://extensions`, turn on **Developer mode**
3. **Load unpacked** -> select `.output/chrome-mv3`
4. After a later rebuild, click the reload icon on the extension's
   card, then reload any already-open tab. Extensions loaded this way
   do not auto-reload when files on disk change.

**Firefox**
1. `bun run build:firefox`
2. Open `about:debugging#/runtime/this-firefox` (not `about:addons` -
   that page's "Install Add-on from File" only takes a signed `.xpi`
   and will reject this build)
3. Click **This Firefox** in the sidebar if it isn't already selected
4. Click **Load Temporary Add-on...**, then select
   `.output/firefox-mv2/manifest.json` directly in the file picker
5. Firefox removes temporary add-ons on restart; reload each session
   from the same page (there's a reload icon next to the loaded
   extension for picking up a rebuild), or use `bun run dev:firefox`
   for a persistent hot-reloading loop.

To keep it installed across restarts without going through AMO, use
Firefox Developer Edition or Nightly, set
`xpinstall.signatures.required` to `false` in `about:config`, then
install a packed `.xpi` (`bun run zip:firefox`) via `about:addons` ->
"Install Add-on From File". Not available on regular release Firefox.

**Safari**
Not buildable from this repo directly. On macOS, run
`xcrun safari-web-extension-converter .output/chrome-mv3` to generate
an Xcode project, then build and run that from Xcode.

## Project structure

```
entrypoints/
  apple-devdocs.content.ts   Content script entry. Wires the modules
                              below together; no logic of its own.
  popup/                      Toolbar popup: name, version, build info,
                               author, link to source. No shared logic
                               with the content script.
src/
  url-transform.ts   Pure functions: page path -> Markdown/JSON
                      alternate path. No DOM, no network.
  existence-check.ts  urlExists(url): HEAD request with a ranged-GET
                       fallback, so a button never links to a 404.
  inject.ts            DOM helpers: find where to mount, build the
                        button row, mount it, remove it.
  styles.css            Button row styling, measured against the live
                         page, light and dark.
test/
  *.test.ts   One file per src/ module. Run with `bun test`.
assets/
  icon.svg   Source of truth for the extension icon. Edit this, then
             run `bun run generate-icons` to regenerate public/icon/.
scripts/
  verify.mjs           Live-site verification (see `bun run verify` above).
  generate-icons.mjs   Renders assets/icon.svg to every PNG size the
                        manifest needs.
docs/adr/
  NNNN-*.md   Architecture decision records (MADR 4). The reasons
              behind the code live here, not in comments.
```

Each `src/` module has one responsibility and no dependency on the
others. `entrypoints/apple-devdocs.content.ts` is the only file that
imports across all three; that is deliberate, it is the integration
point and is verified end to end by `scripts/verify.mjs` rather than a
unit test.

## The URL rules, briefly

- `/documentation/*` pages: Markdown lives at the same path with `.md`
  appended. JSON is rewritten under `/tutorials/data`.
- `/tutorials/*` and `/design/*` pages: both Markdown and JSON are
  rewritten under `/tutorials/data`.
- A path already under `/tutorials/data` (i.e. already an alternate) has
  no further alternate of its own.
- A trailing slash on the page path is stripped before building the
  alternate URL; Apple serves both `/design/foo` and `/design/foo/` as
  the same page.
- Before a button is shown, its computed URL is checked with `urlExists`
  (a live network request). A button never renders as a broken link.

See `src/url-transform.ts` for the implementation and
`test/url-transform.test.ts` for each rule as a test.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request:
`bun test`, `bun run compile`, and a build for each browser target. No
secrets needed, nothing is published. It does not run `bun run verify`:
that check needs network access to a third-party site and is slower.
Only the release workflows run it.

## Releasing a new version

1. Bump `"version"` in `package.json`.
2. Commit that change.
3. Tag the commit `vX.Y.Z`, matching `package.json` exactly, and push
   the tag: `git push origin vX.Y.Z`.

Pushing a version tag runs two independent workflows. Neither blocks
the other.

### `.github/workflows/release-assets.yml` — always active

1. **verify**: confirms the tag matches `package.json`'s version, then
   runs the full suite: unit tests, type check, both browser builds, and
   a live check of the Chromium build against real Apple Developer
   pages (`bun run verify`). Nothing below this runs unless it passes.
2. **release-assets**: builds the real zips (`bun run zip`, `bun run
   zip:firefox`) and creates a GitHub Release with them attached, plus
   an auto-generated changelog. This is the plain-download path: grab
   the zip for your browser from the Release page, unzip it, load it
   unpacked (see the README).
3. **release-safari-project**: on a macOS runner, converts the build
   into a Safari Xcode project (`xcrun safari-web-extension-converter`)
   and attaches it to the same release as a zip. This is the project
   only, not a signed runnable app — Safari extensions must ship
   inside a signed (and, for public distribution, notarized) app,
   which needs an Apple Developer Program account this project does
   not have. Someone with Xcode still opens the project, sets their
   own signing team, and builds it. Apple documents the tool and its
   flags in "Packaging a web extension for Safari"
   (developer.apple.com/documentation/safariservices).

### `.github/workflows/release-stores.yml` — scaffolded, not active yet

Publishes to the Chrome Web Store, Microsoft Edge Add-ons, and Firefox
Add-ons in parallel, each gated behind the `release` GitHub
Environment (repo Settings -> Environments -> `release` -> Required
reviewers), so a human approves before anything reaches a real store.

This workflow is not live yet: each publish job only builds its zip.
The "Submit to ..." steps and the `environment: release` lines are not
in the file yet. To turn a store on:
1. Create a developer account and API credentials for that store.
2. Add its secrets (table below) in repo Settings -> Secrets and
   variables -> Actions.
3. Add that job's `environment: release` line and its "Submit to ..."
   step (`wxt submit`, see the link below).
4. Create the `release` Environment with required reviewers, if not
   already done.

**Secrets each store needs** (`wxt submit` underneath; see
[wxt.dev/guide/essentials/publishing](https://wxt.dev/guide/essentials/publishing.html)):

| Store | Secrets |
|---|---|
| Chrome Web Store | `CHROME_EXTENSION_ID`, `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL`, `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` |
| Microsoft Edge Add-ons | `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY` |
| Firefox Add-ons (AMO) | `FIREFOX_EXTENSION_ID`, `FIREFOX_JWT_ISSUER`, `FIREFOX_JWT_SECRET` |

A plain git hook (`.githooks/pre-push`, no framework, wired up
automatically by `bun install` via the `postinstall` script) refuses to
push a version tag that does not match `package.json`, as an earlier,
local version of the same check both workflows run.

**Known limitation:** the live check in `verify` uses real Chromium,
which covers Chrome and, since Edge is Chromium-based and reuses the
same build, gives strong (not literal) confidence for Edge too. Firefox
only gets a build check, not a live browser check: Playwright cannot
load an unpacked Firefox extension the way it loads a Chromium one.
The Safari Xcode project is generated but never built or run in CI;
see [issue #1](https://github.com/cr2007/apple-docs-alt-formats/issues/1)
for turning that into a real signed app.

## Conventions for changes in this repo

- Bun only, everywhere (see Toolchain above). This includes
  `package.json` scripts that invoke a devDependency's own binary
  (`wxt`, `tsc`, and so on): route them through `bunx --bun <tool>`
  rather than calling the binary bare, even though Bun's own `node`
  shim usually makes a bare call behave the same way. The explicit form
  is the guarantee; don't depend on environment setup for it.
- No emoji, no em dash, anywhere in shipped code, UI copy, or commit
  messages. (Planning docs under `docs/superpowers/` predate this rule
  and are left as a historical record, not touched retroactively.)
- Write commit messages, ADRs and docs in Simplified Technical English
  (ASD-STE100): short sentences, one idea per sentence, plain words,
  active voice.
- No code comments, except a one-sentence TSDoc summary (plus TSDoc
  tags such as `@param`, `@returns`, `@see`) on functions and types. A
  reason goes in an ADR under `docs/adr/`, a rule goes in a test name,
  a known weakness goes in a GitHub issue. See
  `docs/adr/0001-comment-policy.md` for the scope, the exceptions, and
  how to remove an existing comment.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `test:`,
  `chore:`, `docs:`), with a subject line and a short body explaining
  why, wrapped at 72 characters. No co-author trailer.
- Buttons are real `<a href>` elements, never a JS click handler, so the
  browser's native context menu (open in new tab, copy link) works.
- No options page, no background script, no stored settings, no data
  collection. The popup is display-only (the extension's own
  metadata); it holds no state and makes no network requests. Don't
  turn it into a settings surface without updating the spec first.
- Commit only a working state: tests green, `bun run compile` clean.
