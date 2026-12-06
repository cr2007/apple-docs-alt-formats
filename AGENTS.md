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
to reach them. The Markdown button has a menu that can also copy the
file. A page with JSON but no Markdown gets **Copy as Markdown**
instead, which builds Markdown from the JSON (ADR-0004).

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

The Bun version is pinned in `package.json` (`packageManager`), and CI
reads it from there. No dependency may run an install script
(`trustedDependencies: []`), and `bunfig.toml` blocks a newly resolved
version that is younger than 7 days. See
`docs/adr/0003-dependency-and-release-supply-chain.md` for the reasons
and for how to take an urgent fix.

## Common commands

```bash
bun run dev            # WXT dev server, hot-reloading, opens Chrome
bun run dev:firefox    # same, targeting Firefox

bun run build           # production build -> .output/chrome-mv3
bun run build:firefox   # production build -> .output/firefox-mv2

bun test          # unit tests (test/*.test.ts)
bun run compile   # tsc --noEmit, strict type check
bun run lint:comments   # comment ratchet, see docs/adr/0001
                        # (--list: each comment with file:line)
                        # It reads `git ls-files`: run `git add -N`
                        # on a new file first, or CI finds what it missed.
bun run audit:deps      # bun audit, with the ignored advisories from
                        # docs/adr/0003

bun run golden:markdown   # generated Markdown against Apple's .md
                         # on 25 pages

bun run verify   # build, then load the real extension in real
                 # Chromium and check it against live Apple pages

bun run check:ui   # after a build: icon alignment, contrast, focus
                   # ring and row width in Chromium, Firefox and WebKit
```

`bun run check:ui` runs the built content script on live Apple pages
and opens the built popup. It measures the vertical offset between
each icon and the cap height of its label from screenshots (limit
0.5 CSS px, ADR-0005), and the WCAG contrast of each link state. The
screenshots go to `.output/ui-check/`; the `*-measure.png` files mark
each icon center in pink and each cap center in blue. Give an engine
name (`chromium`, `firefox`, `webkit`) to run only that engine. It
needs the Playwright Firefox and WebKit builds
(`bunx --bun playwright install firefox webkit`). Run it after a change
to `src/styles.css`, the popup, or the button markup.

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

**Safari** (macOS)
- Safari 18.4 or later, quick test: Safari > Settings > Developer, turn
  on **Allow unsigned extensions**, click **Add Temporary Extension...**,
  select `.output/chrome-mv3`. Safari removes it after 24 hours or on quit.
- Through Xcode: each release attaches a Safari Xcode project
  (`*-safari-xcodeproj.zip`). To make one locally, run
  `xcrun safari-web-extension-packager .output/chrome-mv3 --copy-resources`,
  then build and run it from Xcode.

**Scripted checks in a real browser**
- Brave (Playwright `launchPersistentContext` with the Brave binary):
  set `ignoreDefaultArgs: ["--disable-extensions"]`. If you do not,
  Playwright turns the extension off and no button appears.
- Firefox: Playwright cannot load an extension. Start real Firefox
  with `--remote-debugging-port`, then use WebDriver BiDi
  `webExtension.install` with the `.output/firefox-mv2` path.

## Project structure

```
entrypoints/
  apple-devdocs.content.ts   Content script entry. Wires the modules
                              below together and refreshes the row
                              after each in-page navigation (ADR-0002).
  popup/                      Toolbar popup: name, version, build info,
                               author, link to source. No shared logic
                               with the content script.
src/
  url-transform.ts   Pure functions: page path -> Markdown/JSON
                      alternate path. No DOM, no network.
  existence-check.ts  urlExists(url): HEAD request with a ranged-GET
                       fallback, so a button never links to a 404.
  inject.ts            DOM helpers: find where to mount, build the
                        button row, mount it, remove it, copy.
  docc-markdown.ts     Pure function: DocC render node (JSON) ->
                        Markdown. No DOM, no network (ADR-0004).
  styles.css            Button row styling, measured against the live
                         page, light and dark.
test/
  *.test.ts            Unit and property tests. Run with `bun test`.
  past-bugs.test.ts    One regression test for each past fix commit.
  invariants.test.ts   Property tests for the URL and DOM invariants.
  content-harness.ts   happy-dom setup that runs the real content
                        script in a test.
assets/
  icon.svg   Source of truth for the extension icon. Edit this, then
             run `bun run generate-icons` to regenerate public/icon/.
scripts/
  comment-ratchet.ts   Counts comments that ADR-0001 does not allow
                        and compares them to comment-baseline.json.
  verify.mjs           Live-site verification (see `bun run verify` above).
  golden-markdown.ts   Compares Markdown built from JSON with
                        Apple's own .md (`bun run golden:markdown`).
  ui-check.ts          Measures icon alignment and contrast in three
                        engines (`bun run check:ui`).
  generate-icons.mjs   Renders assets/icon.svg to every PNG size the
                        manifest needs.
docs/adr/
  NNNN-*.md   Architecture decision records (MADR 4). The reasons
              behind the code live here, not in comments.
```

Each `src/` module has one responsibility. Only `inject.ts` imports
another module, `docc-markdown.ts`, for the copy button.
`entrypoints/apple-devdocs.content.ts` is the integration point. `test/invariants.test.ts` runs it in happy-dom, and
`scripts/verify.mjs` runs it end to end on live pages.

## The URL rules, briefly

- `/documentation/*` and `/design/*` pages: Markdown lives at the same
  path with `.md` appended. JSON is rewritten under `/tutorials/data`.
  (`/tutorials/data/design/*.md` only redirects to the direct path.)
- `/tutorials/*` pages: both Markdown and JSON are rewritten under
  `/tutorials/data`. A tutorial of DocC kind `article` or `overview`
  has no Markdown, so it shows **Copy as Markdown** and **JSON**.
- A path already under `/tutorials/data`, or a direct `.md` file (i.e.
  already an alternate), has no further alternate of its own.
- A trailing slash on the page path is stripped before building the
  alternate URL; Apple serves both `/design/foo` and `/design/foo/` as
  the same page.
- Before a button is shown, its computed URL is checked with `urlExists`
  (a live network request). A button never renders as a broken link.

See `src/url-transform.ts` for the implementation and
`test/url-transform.test.ts` for each rule as a test.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request:
`bun test`, `bun run compile`, `bun run lint:comments`,
`bun run audit:deps`, and a build for each browser target. No secrets
needed, nothing is published. It does not run `bun run verify`: that
check needs network access to a third-party site and is slower. Only
the release workflow runs it.

Both workflows pin each action to a commit SHA, give the token only
`contents: read` by default, and do not keep the token in `.git/config`.
`.github/dependabot.yml` proposes weekly updates for Bun packages and
actions. Run `uvx zizmor --offline .github/` after a change to a
workflow; it must report no findings.

## Releasing a new version

1. After a change to `src/styles.css`, the popup or the button markup,
   run `bun run build` and `bun run check:ui`.
2. Bump `"version"` in `package.json`.
3. Commit that change.
4. Tag the commit `vX.Y.Z`, matching `package.json` exactly, and push
   the tag: `git push origin vX.Y.Z`.

Pushing a version tag runs `.github/workflows/release.yml`. Its jobs:

1. **verify**: confirms the tag matches `package.json`'s version, then
   runs the full suite: dependency audit, unit tests, type check, both
   browser builds, and a live check of the Chromium build against real
   Apple Developer pages (`bun run verify`). No other job runs unless it
   passes.
2. **release-assets**: builds the zips (`bun run zip`, `bun run
   zip:firefox`) and creates the GitHub Release for the tag with `gh
   release create`, the only step with the write token. The release
   notes start with `.github/release-notes.md` (install steps for each
   browser), then the generated changelog. Keep that file in step with
   the README's install section. This is the plain-download path: get
   the zip for your browser from the Release page, unzip it, load it
   unpacked.
3. **release-safari-project**: on a macOS runner, packages the build
   as a Safari Xcode project (`xcrun safari-web-extension-packager`,
   or `safari-web-extension-converter` on an older Xcode) with the
   extension files copied in, and attaches it to the same release.
   This is a project, not a signed app: a Safari extension must ship
   inside a signed app, which needs an Apple Developer Program
   account. Someone with Xcode opens the project, sets their own
   signing team, and builds it. Apple documents the tool and its flags
   in "Packaging a web extension for Safari"
   (developer.apple.com/documentation/safariservices).
4. **publish-chrome**, **publish-edge**, **publish-firefox**: after
   the release exists, each submits the same build to its store with
   `wxt submit`. Each job runs only when its repository variable is
   `true`; otherwise GitHub shows it as skipped.

To turn a store on:

1. Create a developer account and API credentials for that store.
2. Add its secrets (table below) in repo Settings -> Secrets and
   variables -> Actions -> Secrets.
3. Create the `release` Environment (Settings -> Environments) with
   required reviewers, so a person approves each store submission.
4. Set its variable (table below) to `true` in Settings -> Secrets and
   variables -> Actions -> Variables.

See [wxt.dev/guide/essentials/publishing](https://wxt.dev/guide/essentials/publishing.html)
for how to get each credential.

| Store | Variable | Secrets |
|---|---|---|
| Chrome Web Store | `PUBLISH_CHROME` | `CHROME_EXTENSION_ID`, `CHROME_PUBLISHER_ID`, `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL`, `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` |
| Microsoft Edge Add-ons | `PUBLISH_EDGE` | `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY` |
| Firefox Add-ons (AMO) | `PUBLISH_FIREFOX` | `FIREFOX_EXTENSION_ID`, `FIREFOX_JWT_ISSUER`, `FIREFOX_JWT_SECRET` |

A plain git hook (`.githooks/pre-push`, no framework, wired up
automatically by `bun install` via the `postinstall` script) refuses to
push a version tag that does not match `package.json`, as an earlier,
local version of the same check that `verify` runs. It reads
`package.json` from the tagged commit, not from the working tree.

**Known limitation:** the live check in `verify` uses real Chromium,
which covers Chrome and, since Edge is Chromium-based and reuses the
same build, gives strong (not literal) confidence for Edge too. Firefox
only gets a build check, not a live browser check: Playwright cannot
load an unpacked Firefox extension the way it loads a Chromium one.
`bun run check:ui` runs the built content script in Firefox and WebKit, but only for layout, alignment and contrast.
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
- Images under `docs/images/` (`*.gif`, `*.png`) are stored in Git LFS
  (`.gitattributes`). Do not put icons under `public/` in LFS: CI checks
  out without LFS and would package pointer files. `core.hooksPath` is
  `.githooks`, so it replaces the hook that `git lfs install` writes.
  `.githooks/pre-push` must keep its `git lfs pre-push` call.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `test:`,
  `chore:`, `docs:`, and `bump:` for a commit that only sets the release
  version), with a subject line and a short body explaining
  why, wrapped at 72 characters. No co-author trailer.
- Each button that opens a URL is a real `<a href>`, never a JS click
  handler, so the browser's native context menu (open in new tab, copy
  link) works. A copy action is a `<button>`, because its result has no
  URL (ADR-0004).
- No options page, no background script, no stored settings, no data
  collection. The popup is display-only (the extension's own
  metadata); it holds no state and makes no network requests. Don't
  turn it into a settings surface without updating the spec first.
- Commit only a working state: tests green, `bun run compile` clean.
