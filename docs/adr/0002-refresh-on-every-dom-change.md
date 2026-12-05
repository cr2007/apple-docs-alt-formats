---
status: accepted
date: 2026-12-04
---

# Refresh the button row on every DOM change

## Context and Problem Statement

Apple Developer pages use DocC, a single-page app. A click on a link in
the page changes `location` and the DOM, but does not load a new
document. The browser runs a content script `main()` one time for each
document load. The heading that the row mounts before also appears some
time after `main()` starts.

How does the row stay correct after an in-page navigation?

## Considered Options

1. Run one time when the page loads.
2. Watch the DOM with a `MutationObserver` on `document.body`, and
   refresh on each change.
3. Refresh on a URL change only, for example with WXT's
   `wxt:locationchange` event. This also needs a way to wait for the
   heading to render.

## Decision Outcome

Chosen option: 2, because one mechanism handles both a URL change and
a heading that renders late.

Five guards are necessary, because a refresh is asynchronous, writes
to the DOM that it watches, and runs many times for one page:

- **Generation counter.** Each refresh takes a number. After its two
  existence checks, a refresh writes to the DOM only if no newer
  refresh started. Without this, a slow check from the previous page
  can mount that page's links after the user navigates away.
- **Paused observer.** A refresh disconnects the observer before it
  mounts or removes the row, and connects it again after. Without
  this, the write causes a mutation, the mutation causes a refresh,
  and the loop does not stop.
- **One check for each path.** A refresh sends the two existence
  checks only when `location.pathname` is different from the path of
  the last check. Other refreshes reuse that result. Without this,
  each DOM change sent two requests again.
- **Clear on a new path.** When `location.pathname` changes, a refresh
  removes the row before it starts the new checks. Without this, the
  row of the previous page stays visible until the new checks resolve,
  when DocC keeps `#app-main`. A click in that time opens the wrong
  page's alternate. A property test found this.
- **Keep a row in place.** A refresh mounts the row only when no row
  is directly before the anchor. Without this, each DOM change builds
  a new row, and the row loses its state: an open menu closes, and the
  "Copied" status of ADR-0004 goes away. The status text is itself a
  DOM change.

The observer watches `document.body` and not `#app-main`, because DocC
replaces `#app-main` on each navigation. In swift-docc-render,
`#app-main` is inside the routed `Topic` component, and
`DocumentationTopic.vue` gives `Topic` a `:key` made from
`$route.path`. Vue creates a new component, and a new `#app-main`, for
each new path. An observer on the old element sees no more changes.

### Consequences

- Good, because the row is correct after in-page navigation.
- Good, because the network cost is two requests for each page.
  Measured on developer.apple.com (2026-12-04), from the first load and
  then three in-page navigations: 26, 10, 10 and 8 checks before this
  guard; 2, 2, 2 and 2 after.
- Neutral: each DOM change still runs a refresh. It writes the row
  only when the row is not in place. The same run measured 33 body mutation callbacks on the
  first load and 5 to 7 for each navigation.
- Bad, because a check that fails from a network error stays cached
  for that path. The buttons come back after the next navigation or a
  reload.

### Confirmation

`bun run verify` loads real pages and checks the row. It also clicks
through three in-page navigations and fails if the row does not match
the new page or if a page sends more than two existence checks. Before
the path guard, that check failed with 8 to 14 checks for each page.
`test/invariants.test.ts` covers the guards in happy-dom. It resolves
the existence checks in a random order, between and after random
in-page navigations, and checks after each step that there is at most
one row, that a row is never empty, and that each link belongs to the
current page.

## More Information

Applies to: `entrypoints/apple-devdocs.content.ts`, `main()` and
`refresh()`.

Source for `#app-main`: swiftlang/swift-docc-render at commit
2b63cab, `src/components/DocumentationTopic.vue` (lines 15-18) and
`src/views/DocumentationTopic.vue` (`topicKey`).
