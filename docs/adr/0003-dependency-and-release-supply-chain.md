---
status: accepted
date: 2026-12-04
---

# Protect the release pipeline first; triage advisories by reachability

## Context and Problem Statement

On 2026-12-04, `bun audit` reported 48 advisories (2 critical, 18 high,
18 moderate, 10 low) in 10 packages. All of them are in development
tools. Which ones matter, and what must this project protect first?

### What ships to users

An inspection of `.output/` shows three parts:

- The code of this repository.
- The WXT content script runtime: the context object, the location
  watcher, and the `browser`/`chrome` shim (about 2 KB).
- The Vite `modulepreload` polyfill in the popup.

The extension has no runtime dependencies. The manifest asks for no
permissions. The content script runs only on three
`developer.apple.com` paths.

### Where third-party code meets credentials

- `release.yml` installs about 450 packages and runs WXT, Vite and
  their plugins in jobs that can write to the repository.
- Before this ADR, `actions/checkout` wrote the job token into
  `.git/config`, so every later step could read it.
- The store jobs build the extension and then run `wxt submit` with
  the store secrets in the same job.
- Actions were pinned by tags that can move, and Bun was `latest`.

If an attacker controls one of these, a malicious update can reach
every user through store auto-update, and it runs on Apple Developer
pages.

## Decision Outcome

Protect the release pipeline first. Fix each advisory that this
repository can reach. Upgrade all dependencies anyway. Record each
advisory that is left, with its reason.

### Reachability rule

An advisory is reachable if an attacker can give input to the
vulnerable code in the way this repository uses it: CI on Linux and
macOS, development on Linux, and only inputs from this repository.

| Package | Advisories | Path | Reachable | Result |
|---|---|---|---|---|
| vite | 6 (1 high) | direct, wxt | Yes: `bun run dev` runs the dev server | Fixed (8.4.1) |
| cross-spawn | 2 (1 critical) | wxt, web-ext through eslint | No: Windows only | Fixed (7.1.2) |
| shell-quote | 1 critical | web-ext through fx-runner | No: `quote()` gets no attacker input | Fixed (1.11.0) |
| node-forge | 23 (7 high) | web-ext through adbkit | No: Android debugging, not used | Fixed (1.4.4) |
| undici | 8 (4 high) | web-ext through cheerio | No: linter does no network calls with it | Fixed (7.30.5) |
| happy-dom | 3 (2 high) | direct | No: tests parse only repository HTML | Fixed (21.0.4) |
| ws | 1 high | happy-dom | No: tests open no WebSocket | Fixed (8.23.1) |
| source-map-js | 1 high | postcss, css-tree | No: only repository source maps | Fixed (1.3.0) |
| fast-uri | 4 | web-ext through ajv | No: only repository schemas | Fixed (3.1.9) |
| minimatch 10.2.6 | 2 moderate | web-ext through multimatch | No: only repository glob patterns | Ignored: no fix in range |

The two ignored advisories are GHSA-g3hv-75wg-m249 (glob DoS) and
GHSA-c859-jr93-m5j4 (`escape()` output). `web-ext` pins `multimatch`
8.0.0, which needs `minimatch` ^10, and both fixes are in 11.x.
Remove the `--ignore` flags in `package.json` (`audit:deps`) when
`web-ext` moves to a fixed `minimatch`.

### Pipeline controls

1. Every action is pinned to a full commit SHA, resolved from the tag
   of its own repository.
2. Bun is pinned with `packageManager` in `package.json`, and
   `setup-bun` reads it.
3. Each workflow has `permissions: contents: read`. Only the two jobs
   that write to the GitHub Release have `contents: write`.
4. Every checkout uses `persist-credentials: false`. Only the two
   `gh release` steps get the token, through `GH_TOKEN`.
5. The release workflow turns off the Bun download cache, so a cache
   from another workflow run cannot change the Bun binary.
6. `softprops/action-gh-release` is replaced with the `gh` CLI that is
   already on the runner. No third-party action has a write token.
7. Store secrets are only in the `env` of each submit step, and each
   store job needs approval in the `release` Environment.
8. One release run at a time (`concurrency`).

### Install controls

1. CI installs with `--frozen-lockfile`, so each package must match its
   integrity hash in `bun.lock`.
2. `trustedDependencies` is `[]`: no dependency runs an install script.
   No dependency needs one today.
3. `bunfig.toml` sets `minimumReleaseAge` to 7 days. A new resolution
   cannot select a version younger than 7 days. This does not change
   versions that are already in `bun.lock`.
4. Dependabot opens weekly updates for Bun packages and actions, with a
   7-day cooldown. Minor and patch updates come in one group. Each major
   update comes alone. Security updates have no cooldown.
5. CI and the release `verify` job run `bun run audit:deps`, so a new
   advisory stops a release.

### Upgrade rule

Each major upgrade is one commit, after a read of its changelog. Before
and after each upgrade: unit tests, type check, comment ratchet, both
builds, and a byte comparison of `.output/` (build time and chunk hash
removed). Each difference in the shipped files needs an explanation.

### Consequences

- Good, because a release needs a moved SHA, a changed lockfile or a
  compromised Bun release to run new third-party code, and each of
  those shows in a diff.
- Good, because the shipped files did not change: each upgrade gave
  byte-identical output.
- Bad, because a compromised package that is already in `bun.lock` can
  still read the store secrets in the submit step. The Environment
  approval gates the time of a release, not the code. This is
  accepted. The lockfile, the cooldown and the audit reduce the chance.
- Bad, because a new version needs 7 days before a new resolution can
  select it. To take an urgent fix, add the package to
  `minimumReleaseAgeExcludes` in `bunfig.toml` for that update.
- Neutral: zizmor asks for a comment that explains each `permissions`
  block. ADR-0001 bans comments, so this section is the explanation.

### Confirmation

- `uvx zizmor --offline .github/` reports no findings.
- `bun run audit:deps` reports no vulnerabilities.
- `bunx --bun web-ext lint --source-dir .output/firefox-mv2` reports 0
  errors.
- CI runs the audit, the tests, the type check and the ratchet.

## More Information

Applies to: `package.json`, `bun.lock`, `bunfig.toml`,
`.github/workflows/`, `.github/dependabot.yml`.

TypeScript is on 6.0.3, the last release with the classic compiler
API. TypeScript 7.0.2 removes that API from the main entry point (it
is only under `typescript/unstable/*`), and `scripts/comment-ratchet.ts`
needs it. Move to TypeScript 7 when it has a stable API, and port the
ratchet then.
