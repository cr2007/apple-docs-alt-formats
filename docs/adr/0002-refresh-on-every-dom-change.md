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

Two guards are necessary, because a refresh is asynchronous and writes
to the DOM that it watches:

- **Generation counter.** Each refresh takes a number. After its two
  existence checks, a refresh writes to the DOM only if no newer
  refresh started. Without this, a slow check from the previous page
  can mount that page's links after the user navigates away.
- **Paused observer.** A refresh disconnects the observer before it
  mounts or removes the row, and connects it again after. Without
  this, the write causes a mutation, the mutation causes a refresh,
  and the loop does not stop.

The observer watches `document.body` and not `#app-main`, because DocC
replaces `#app-main` on each navigation. In swift-docc-render,
`#app-main` is inside the routed `Topic` component, and
`DocumentationTopic.vue` gives `Topic` a `:key` made from
`$route.path`. Vue creates a new component, and a new `#app-main`, for
each new path. An observer on the old element sees no more changes.

### Consequences

- Good, because the row is correct after in-page navigation.
- Bad, because each DOM change anywhere in the body starts a refresh,
  and each refresh sends up to two network requests. The cost is not
  measured yet.

### Confirmation

`bun run verify` loads real pages and checks the row. No unit test
covers the two guards yet.

## More Information

Applies to: `entrypoints/apple-devdocs.content.ts`, `main()` and
`refresh()`.

Source for `#app-main`: swiftlang/swift-docc-render at commit
2b63cab, `src/components/DocumentationTopic.vue` (lines 15-18) and
`src/views/DocumentationTopic.vue` (`topicKey`).
