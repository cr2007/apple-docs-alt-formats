# Apple Docs Alt Formats

A small browser extension for [Apple Developer
Documentation](https://developer.apple.com/documentation). It adds two
buttons above the page heading, **Markdown** and **JSON**, that link
directly to that page's machine-readable alternate format.

Apple already publishes these alternates for every documentation,
tutorial, and design page. There is no link to them on the page. This
extension adds one.

## What it looks like

Open any page under `/documentation`, `/tutorials`, or `/design`. Above
the heading, next to the breadcrumb, you get two small buttons that
match Apple's own page styling, in both light and dark mode:

- **Markdown** opens the page's `.md` alternate in a new tab.
- **JSON** opens the page's raw `.json` data in a new tab.

Both are real links. Right-click either one for the normal browser
context menu: copy link, open in new tab, and more. A button appears
only if that alternate exists for the page.

<p align="center">
  <img src="docs/images/buttons-light.png" alt="Markdown and JSON buttons above a documentation page heading, light mode" width="46%">
  <img src="docs/images/buttons-dark.png" alt="Markdown and JSON buttons above a documentation page heading, dark mode" width="46%">
</p>

Click the extension's own toolbar icon for a small popup showing its
name, version, build info, and a link to this repo.

<p align="center">
  <img src="docs/images/popup-light.png" alt="Extension popup showing name, version, build info, and links, light mode" width="280">
  <img src="docs/images/popup-dark.png" alt="Extension popup showing name, version, build info, and links, dark mode" width="280">
</p>

## Install

This extension is not on any browser store yet. Build it yourself.

### 0. Install Bun

This project uses [Bun](https://bun.sh), not Node, npm, yarn, or pnpm.

```bash
curl -fsSL https://bun.sh/install | bash   # macOS / Linux
```

Windows: see [bun.sh/docs/installation](https://bun.sh/docs/installation).

Restart your terminal. Confirm the install:

```bash
bun --version
```

### 1. Build

```bash
git clone https://github.com/cr2007/apple-docs-alt-formats.git
cd apple-docs-alt-formats
bun install
bun run build            # Chrome, Edge, Brave -> .output/chrome-mv3
bun run build:firefox    # Firefox -> .output/firefox-mv2
```

Build only the browser you need.

### 2. Load it

**Chrome, Edge, Brave, or any other Chromium browser:**
1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select `.output/chrome-mv3`.

After a rebuild, click the reload icon on the extension's card. A
rebuild alone does not update an installed extension.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`. Not `about:addons`:
   that page only accepts a signed `.xpi`.
2. Select **This Firefox**.
3. Click **Load Temporary Add-on...**.
4. Select `.output/firefox-mv2/manifest.json`.

Firefox removes temporary add-ons on restart. Reload from the same
page after each restart or rebuild. See `AGENTS.md` for how to keep
it installed across restarts.

**Safari (macOS only):**
```bash
xcrun safari-web-extension-converter .output/chrome-mv3
```
Open the generated project in Xcode and run it from there.

### Updating

```bash
git pull
bun install
bun run build   # or build:firefox
```
Then reload the extension as above.

## Development

See `AGENTS.md` for the full command reference, project structure, and
the exact URL rules the extension follows. Short version:

```bash
bun run dev      # hot-reloading dev build, opens Chrome automatically
bun test         # unit tests
bun run verify   # loads the real built extension in real Chromium and
                  # checks it against live Apple Developer pages
```

## How it works

Apple's documentation pages are a single-page app. This extension is a
content script that:

1. Computes the current page's Markdown and JSON alternate paths from
   its URL.
2. Checks each one exists before showing its button. A button never
   links to a broken page.
3. Inserts the button row into the page, above the heading.
4. Re-runs all of this when the single-page app loads a new page. No
   full reload needed.

No options page, no background script, no stored settings, no data
collection. The popup is display-only.

## Releasing

Pushing a version tag (`vX.Y.Z`, matching `package.json`) runs the
full test suite for every browser target. It then publishes to the
Chrome Web Store, Microsoft Edge Add-ons, and Firefox Add-ons in
parallel. A manual approval step gates the publish. See `AGENTS.md`
for the exact release process and the secrets it needs.
