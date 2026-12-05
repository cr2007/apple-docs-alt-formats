# Apple Docs Alt Formats

Give your AI agent the Markdown or JSON of any [Apple Developer
Documentation](https://developer.apple.com/documentation) page,
instead of the web page.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo.png">
  <img src="docs/images/demo.gif" width="830" alt="Promo: an Apple docs page costs 91,787 tokens after JavaScript runs, and its .md file costs 2,108. The extension adds Markdown and JSON buttons, so you can copy the .md link for your AI agent.">
</picture>

## Why

Apple's documentation site is a web app. When an AI agent fetches a
page URL, it gets an HTML shell with no article text. When a browser
renders the page, the HTML holds the article inside navigation and
markup. For
[Declaring a custom view](https://developer.apple.com/documentation/swiftui/declaring-a-custom-view)
(measured on 2026-12-05 with the o200k tokenizer):

| What the agent gets | Tokens | Article text |
|---|---|---|
| The page URL, raw HTML | 7,962 | none |
| The page after JavaScript runs | 91,787 | yes, inside the markup |
| The `.md` file | 2,108 | all of it |
| The `.json` file | 8,172 | all of it, structured |

Apple serves each page as Markdown and as DocC JSON, but the page has
no visible link to them, and the JSON URL is not the page URL plus
`.json`:

- Markdown: `developer.apple.com/documentation/swiftui/view.md`
- JSON: `developer.apple.com/tutorials/data/documentation/swiftui/view.json`

This extension adds a button for each, so you can open, copy, or
right-click and copy the link to give to an agent.

For tutorial articles and tutorial overviews, Apple publishes no
Markdown at all (swift-docc does not write it for them). On those
pages, the extension builds the Markdown in your browser from the
page's JSON. The first line of the text says that the extension
made it.

## Use it with an AI agent

Right-click **Markdown** and choose **Copy link address**. Paste the
`.md` link into your AI coding agent and ask your question. The agent
fetches clean Markdown instead of the web page.

## What it does

Open a page under `/documentation`, `/tutorials`, or `/design`. The
buttons appear above the heading, next to the breadcrumb, in the
page's own style, in light and dark mode:

- **Markdown** opens the page's `.md` file in a new tab. Its arrow
  opens a menu: **Open Markdown**, or **Copy as Markdown** to copy
  Apple's file.
- **Copy as Markdown** appears when Apple has JSON but no Markdown for
  the page. It copies Markdown that the extension builds from the
  JSON. The first line of the text says so.
- **JSON** opens the page's raw `.json` data in a new tab.

The buttons that open a page are real links, so right-click gives the
normal browser menu. A button appears only if its file exists.

Click the extension's own toolbar icon for a small popup showing its
name, version, build info, and a link to this repo.

<p align="center">
  <img src="docs/images/popup-light.png" alt="Extension popup showing name, version, build info, and links, light mode" width="280">
  <img src="docs/images/popup-dark.png" alt="Extension popup showing name, version, build info, and links, dark mode" width="280">
</p>

## Install

This extension is not on any browser store yet. Download a release
and load it manually.

### 1. Download

Go to the [Releases page](https://github.com/cr2007/apple-docs-alt-formats/releases)
and download the zip for your browser:

- `*-chrome.zip` for Chrome, Edge, Brave, or any other Chromium browser.
- `*-firefox.zip` for Firefox.
- `*-chrome.zip` also works for a quick test in Safari 18.4 or later.
- `*-safari-xcodeproj.zip` for Safari through Xcode: an Xcode project,
  not a ready app. See "Safari" below.

Extract the zip into its own folder.

### 2. Load it

**Chrome, Edge, Brave, or any other Chromium browser:**
1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select the extracted folder.

To update, download the new zip, extract it over the old folder, then
click the reload icon on the extension's card.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`. Not `about:addons`:
   that page only accepts a signed `.xpi`.
2. Select **This Firefox**.
3. Click **Load Temporary Add-on...**.
4. Select `manifest.json` inside the extracted folder.

Firefox removes temporary add-ons on restart. Reload from the same
page after each restart or update. See `AGENTS.md` for how to keep
it installed across restarts.

**Safari (macOS only):**

First, let Safari run an unsigned extension:
1. Choose Safari > Settings > Advanced, and turn on **Show features for
   web developers**.
2. In Safari > Settings > Developer, turn on **Allow unsigned
   extensions**. Safari turns this off each time it quits.

Then use one of these two ways:

- **Quick test, Safari 18.4 or later, no Xcode.** In Safari > Settings >
  Developer, click **Add Temporary Extension...**, then select the
  extracted `*-chrome.zip` folder. Safari removes it after 24 hours or
  when it quits.
- **Through Xcode.** Extract `*-safari-xcodeproj.zip` and open the
  `.xcodeproj` file in Xcode. Select the macOS scheme, then choose
  **Product > Run**. In Safari > Settings > Extensions, turn on **Apple
  Docs Alt Formats**. Without an Apple Developer Program team, the
  extension shows only while "Allow unsigned extensions" is on.

Neither way has been tested on a Mac by this project yet. Apple's
steps: [Running your Safari web extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).
A signed app that stays installed is tracked in
[issue #1](https://github.com/cr2007/apple-docs-alt-formats/issues/1),
open to contributors.

### Building from source

Contributors build from source instead of downloading a release. See
`AGENTS.md` for the full setup.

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
4. On a click on **Copy as Markdown**, gets the Markdown file, or
   builds Markdown from the JSON when there is no file
   (`src/docc-markdown.ts`), and writes it to the clipboard.
5. Re-runs all of this when the single-page app loads a new page. No
   full reload needed.

No options page, no background script, no stored settings, no data
collection. The popup is display-only.

## Releasing

Pushing a version tag (`vX.Y.Z`, matching `package.json`) runs the
full test suite. It then makes a GitHub release with the Chrome and
Firefox zips and a Safari Xcode project. A store job (Chrome Web Store,
Microsoft Edge Add-ons, Firefox Add-ons) runs only when its repository
variable is set. See `AGENTS.md` for the exact release process and the
secrets it needs.
