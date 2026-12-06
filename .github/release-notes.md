## What it is

A browser extension for [Apple Developer Documentation](https://developer.apple.com/documentation).
On each page under `/documentation`, `/tutorials` and `/design`, it adds
buttons that open or copy the page as Markdown or as DocC JSON.

Give the `.md` link to your AI agent instead of the page URL. For
[Declaring a custom view](https://developer.apple.com/documentation/swiftui/declaring-a-custom-view),
the rendered page is 91,787 tokens and the `.md` file is 2,108 (43
times fewer).

- **Markdown:** opens the `.md` file. Its menu can also copy it.
  Right-click it to copy the link for your agent.
- **Copy as Markdown:** on tutorial pages that have no Apple Markdown,
  it builds Markdown from the page JSON.
- **JSON:** opens the raw DocC JSON.

The extension reads only developer.apple.com. It collects no data.
It is not affiliated with Apple.

## Changes in 0.2.0

- Each icon is now centered on the capital letters of its label, in
  Chrome, Firefox and Safari.
- In dark mode, button text stays light on hover, so it is easier to
  read.
- The popup has a link icon, a clear focus ring, and a hover color that
  meets WCAG contrast in dark mode.
- On narrow screens, the button row wraps and the tooltip stays on the
  screen.
- The buttons now also show after you open a page from the
  documentation home page.

## Install

This release is not on a browser store. Download the zip for your
browser below, extract it into its own folder, and load that folder by
hand. The [README](https://github.com/cr2007/apple-docs-alt-formats#install)
has every step.

| Browser | File | Load it |
|---|---|---|
| Chrome, Edge, Brave, other Chromium browsers | `*-chrome.zip` | `chrome://extensions` (or `edge://extensions`, `brave://extensions`): turn on **Developer mode**, click **Load unpacked**, select the folder. |
| Firefox | `*-firefox.zip` | `about:debugging#/runtime/this-firefox`: click **Load Temporary Add-on...**, select `manifest.json` in the folder. Firefox removes it on restart. |
| Safari 18.4 or later (macOS), quick test | `*-chrome.zip` | Safari > Settings > Developer: turn on **Allow unsigned extensions**, click **Add Temporary Extension...**, select the folder. Safari removes it after 24 hours or on quit. |
| Safari (macOS), through Xcode | `*-safari-xcodeproj.zip` | Open the `.xcodeproj` in Xcode, select the macOS scheme, choose **Product > Run**, then turn the extension on in Safari > Settings > Extensions. |

To update, load the new folder the same way.
