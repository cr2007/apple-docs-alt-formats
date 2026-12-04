---
status: proposed
date: 2026-12-04
---

# No code comments; decisions go to ADRs, rules go to tests

## Context and Problem Statement

`AGENTS.md` requires a TSDoc comment on every exported function and a
`Step N` comment for each stage of a function body. The result on
2026-12-04:

- 114 of 254 lines in `src/` (45%) are comment lines.
- Most of these comments repeat the name, the type signature, or the
  next line of code.
- Two comments are already false. `.github/workflows/ci.yml` and
  `.githooks/pre-push` refer to `release.yml`. That file was split into
  `release-assets.yml` and `release-stores.yml`, and no check found
  the old references. (Later, commit cc6dce5 merged the two back into
  `release.yml`; see ADR-0003.)
- Some comments explain why a weak implementation is acceptable, for
  example the "hedge" on the Safari converter flags in
  `release-assets.yml`. The comment hides the problem instead of
  tracking it.

No tool can tell a useful comment from a useless one. The rule must be
one that a tool can check.

## Decision Drivers

- A tool, not a reviewer, must enforce the rule.
- Each "why" must have a home that is either kept current (an ADR with
  a status) or executed (a test).
- The rule must allow the existing comments to go away over several
  pull requests, not in one.

## Considered Options

1. Keep the current rule: TSDoc on every export, `Step N` comments.
2. Allow only "why" comments, and let review decide.
3. Ban comments, with a closed list of exceptions. Decisions go to
   ADRs, rules go to tests, and a ratchet in CI removes the old
   comments over time.

## Decision Outcome

Chosen option: 3, because it is the only option that a tool can
check.

### Scope

The rule applies to every file that this project writes and ships or
runs:

- `entrypoints/`, `src/`, `test/` and `scripts/`
- `wxt.config.ts` and `types.d.ts`
- `.github/workflows/*.yml` and `.githooks/*`
- CSS, HTML, and `assets/icon.svg`

The rule does not apply to Markdown, JSON, `bun.lock`, generated
output (`.wxt/`, `.output/`, `public/icon/`) or `docs/`.

Commented-out code is a comment.

A JSDoc type annotation in a `.mjs` file is a comment. `tsc` does not
check `.mjs` files in this repository, because `allowJs` is off.

### Exceptions

These comments are allowed:

1. A shebang line (`#!`).
2. A TypeScript directive: `// @ts-expect-error <reason>` or
   `/// <reference ... />`.
3. A notice that a third-party license requires, at the place that
   the license requires it. Check the license text first: an
   attribution that no license requires is a comment.
4. A TSDoc comment (`/** ... */`) directly above a function, method,
   class, interface, type alias, exported value or `declare`d global
   in a `.ts` file.
   It must conform to the TSDoc specification (tsdoc.org):
   - It starts with a summary of one sentence that says what the
     declaration does or is. The summary does not say why.
   - It can add TSDoc block tags and inline tags, for example
     `@param name - text`, `@returns`, `@throws`, `@see`, `@example`
     and `{@link ...}`.
   - It does not use `@remarks` or `@privateRemarks`. Their text is a
     reason or a weakness, and those have a different home (see
     below). Use `@see` to link to the ADR that has the reason.
5. The version after an action that is pinned to a commit SHA in a
   workflow: `uses: owner/repo@<40-character SHA> # vX.Y.Z`. Reviewers
   and update bots read the version from it (see ADR-0003).

No other comment is allowed.

### How to classify an existing comment

Do these checks in this order. Stop at the first one that matches.

1. **Stale.** The comment says something that is false today. Check
   the claim against the code, the file tree or the live behavior.
2. **Excuse.** The code is weaker than it should be, and the comment
   says why that is acceptable. Typical words: hedge, workaround, for
   now, not set up yet, never run.
3. **Decision Record.** The code is correct, and the comment says why
   an obvious alternative is wrong. A competent contributor could
   change the code back and cause a defect or a cost.
4. **Tautology.** All other comments. The code, its names or its types
   already say it.

If a comment has sentences of different kinds, classify each sentence.
The full comment is removed in all cases.

### What to do with each kind

| Kind | Action |
|---|---|
| Tautology | Delete the comment. |
| Stale | Delete the comment. |
| Excuse | Delete the comment. File a GitHub issue that gives the evidence and the better implementation. |
| Decision Record | Delete the comment. Write an ADR in `docs/adr/`, unless `AGENTS.md`, `README.md` or an existing ADR already records the same decision. If the decision is a rule the code must keep, add a test whose name states the rule. |

### Where the information goes instead

| Information | Home |
|---|---|
| Why the code has this design | An ADR in `docs/adr/` |
| A rule the code must keep | A test whose name states the rule |
| Why a line changed | The commit message |
| A known weakness or shortcut | A GitHub issue |
| How to build, test or release | `AGENTS.md` or `README.md` |

### Consequences

- Good, because a script checks the rule. Review does not need to
  judge each comment.
- Good, because each reason has a home that has a status (an ADR) or
  that runs (a test). An issue tracks each known weakness, so a
  comment cannot hide it.
- Good, because IDE hover still shows a one-sentence summary and the
  tags for each function.
- Bad, because a reason is farther from the line that it explains. To
  reduce this, each ADR names the files and symbols that it applies to
  in "More Information", and the TSDoc of that symbol links to the ADR
  with `@see`.
- Neutral: this ADR replaces the "TSDoc on every export" and `Step N`
  rules in `AGENTS.md`. Simplified Technical English still applies to
  TSDoc text, ADRs, docs and commit messages.

### Confirmation

A check in CI counts the comment lines in each file in scope. Lines
that match an exception are not counted. A TSDoc comment is an
exception only if its summary is one sentence and it has no tag that
this ADR forbids. The check compares each
count to a committed baseline file and fails when:

- a count is higher than the baseline, or a file that is not in the
  baseline has comments, or
- a count is lower than the baseline. The message tells the author to
  lower the baseline in the same commit.

Thus the baseline can only go down, and it always shows the real
count.

The check is `bun run lint:comments` (`scripts/comment-ratchet.ts`),
and `ci.yml` runs it. The baseline is `comment-baseline.json`. A file
with no comments is not in it, and no file means an empty baseline.
`bun run lint:comments --update` lowers the baseline; it never raises
it. The TSDoc tag list in the script comes from `StandardTags.ts` in
microsoft/tsdoc, without `@remarks` and `@privateRemarks`.

## Pros and Cons of the Options

### 1. Keep the current rule

- Good, because IDE hover shows prose for each export.
- Bad, because 45% of `src/` is comments, and most of them repeat the
  code.
- Bad, because nothing checks a comment against the code. Two stale
  references show this.

### 2. Allow only "why" comments

- Good, because the reason stays next to the code.
- Bad, because no tool can tell a "why" from a "what". Each review
  must judge each comment.
- Bad, because a "why" comment is the usual place to excuse a weak
  implementation.

### 3. Ban comments, with exceptions and a ratchet

- Good, because a tool checks it.
- Good, because the old comments can go away over several pull
  requests.
- Bad, because a reader must look in `docs/adr/` for the reasons.

## More Information

Applies to: all files in the scope above.

Replaces: the "TSDoc comment" and "Write comments ... in Simplified
Technical English" items in the conventions section of `AGENTS.md`.
