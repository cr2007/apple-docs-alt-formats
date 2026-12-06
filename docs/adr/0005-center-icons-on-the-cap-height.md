---
status: accepted
date: 2026-12-06
---

# Center each icon on the cap height of its label

## Context and Problem Statement

Each button, menu item and popup link puts an icon before or after a
text label in a flex row with `align-items: center`. That centers the
icon on the line box of the label. The line box includes the space for
ascenders and descenders, so its center is not the center of the
capital letters. The difference depends on the font metrics.

Measured with `bun run check:ui` before this change (2026-12-06,
Chromium, Apple's SF Pro Text web font on developer.apple.com, system-ui
in the popup on Linux):

| Element | Icon center minus cap center |
|---|---|
| Markdown button | +0.50 px |
| Markdown chevron | +0.77 px |
| JSON button | +0.75 px |
| Copy as Markdown button | +1.00 px |
| Menu: Copy as Markdown | +1.00 px |
| Popup: View source on GitHub | -0.91 px |

Firefox and WebKit give other values for the same font. For example,
the JSON braces are -0.23 px in Chromium and +0.75 px in Firefox and
WebKit, because each engine reads a different ascent and descent from
the font.

## Considered Options

1. Move each icon by a fixed offset.
2. Align the icon to the text baseline, then move it by half the
   difference between its height and `1cap`.
3. Trim the label box to the cap height with
   `text-box: trim-both cap alphabetic`, and set the button height with
   `min-block-size`.

## Decision Outcome

Chosen option: 3. The label box then starts at the cap height and ends
at the baseline, so `align-items: center` puts the icon center on the
cap center for every font and engine. Option 1 is correct for one
font and one engine only, and each operating system gives the popup a
different font. Option 2 does not work for the chevron, which is in a
separate button.

The label is a `<span class="adde-label">` (in the popup,
`action-link__label`), because `text-box-trim` does not apply to the
anonymous flex item of a bare text node.

`min-block-size` sets the height: 29 px for a button and a menu item,
and 32 px for a popup link. With SF Pro's cap height at 13 px, 29 px
puts the baseline less than 0.1 px from a whole pixel. At 28 px or 30 px
it falls on a half pixel, and the label rounds 0.5 px up or down on a
1x screen. A browser without `text-box-trim` centers the line box, as
before.

Button labels do not wrap (`white-space: nowrap`). A label trimmed to
the cap height of one line overflows the button when it wraps onto two
lines.

The JSON braces are a text glyph, so `.adde-icon-json` is trimmed in
the same way. SF Pro draws `{` lower than the capital letters, so
`.adde-icon-json` moves up by `0.065em`. The chevron is drawn with CSS
borders, so its offset (`-2.25px`) is also fixed.

### Consequences

- Good, because every icon is within 0.5 px of the cap center in
  Chromium, Firefox and WebKit at 1x, 2x and 4x (see `bun run check:ui`).
  Before this change, the largest offset was 1.28 px.
- Bad, because the braces and the chevron offsets are fixed numbers.
  `bun run check:ui` fails if a font change moves them.
