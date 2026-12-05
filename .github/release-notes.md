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
