import ts from "typescript";
import { $ } from "bun";

const BASELINE_FILE = "comment-baseline.json";

const SCOPE = [
  /^(entrypoints|src|test|scripts)\//,
  /^(wxt\.config|types\.d)\.ts$/,
  /^\.github\/workflows\/.*\.ya?ml$/,
  /^\.githooks\//,
  /\.(css|html|svg)$/,
];

const TSDOC_TAGS = new Set(
  "alpha beta decorator defaultValue deprecated eventProperty example experimental inheritDoc internal jsx jsxFrag jsxImportSource jsxRuntime label link override packageDocumentation param public readonly returns sealed see throws typeParam virtual"
    .split(" ")
    .map((tag) => `@${tag}`)
);

const DIRECTIVE = /^\/\/\s*@ts-expect-error\b|^\/\/\/\s*<reference\s/;

const PINNED_ACTION = /^\s*(-\s+)?uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/;

const ANY_TAG = /(?<![\w`])@\w+/g;

const BLOCK_TAG = /(?<![\w{`])@\w+/;

const lineCount = (text: string): number => text.split("\n").length;

const lineAt = (text: string, offset: number): number => lineCount(text.slice(0, offset));

/** A comment that ADR-0001 does not allow, with its 1-based start line. */
export interface FoundComment {
  line: number;
  text: string;
}

/** Returns whether a TSDoc comment has a one-sentence summary and only allowed TSDoc tags. */
export const isAllowedTsdoc = (comment: string): boolean => {
  const body = comment
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/, ""))
    .join("\n");
  const tags = [...body.matchAll(ANY_TAG)].map((match) => match[0]);
  if (!tags.every((tag) => TSDOC_TAGS.has(tag))) {
    return false;
  }
  const summary = body
    .split(BLOCK_TAG)[0]!
    .replace(/`[^`]*`/g, "code")
    .trim();
  const sentences = summary.split(/[.!?](?:\s|$)/).filter((part) => part.trim());
  return sentences.length === 1;
};

/** Returns whether a node is a declaration that may carry a TSDoc comment. */
const takesTsdoc = (node: ts.Node): boolean => {
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isExportAssignment(node)
  ) {
    return true;
  }
  if (!ts.isVariableStatement(node)) {
    return false;
  }
  const modifiers = ts.getModifiers(node) ?? [];
  const exportedOrDeclared = modifiers.some(
    (modifier) =>
      modifier.kind === ts.SyntaxKind.ExportKeyword ||
      modifier.kind === ts.SyntaxKind.DeclareKeyword
  );
  const initializer = node.declarationList.declarations[0]?.initializer;
  const isFunction =
    !!initializer &&
    (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer));
  return exportedOrDeclared || isFunction;
};

/** Finds the comments in TypeScript or JavaScript source that ADR-0001 does not allow. */
const findScriptComments = (path: string, text: string): FoundComment[] => {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const comments = new Map<number, ts.CommentRange>();
  const tsdocStarts = new Set<number>();

  const visit = (node: ts.Node): void => {
    const leading = ts.getLeadingCommentRanges(text, node.pos) ?? [];
    const trailing = ts.getTrailingCommentRanges(text, node.end) ?? [];
    for (const range of [...leading, ...trailing]) {
      comments.set(range.pos, range);
    }
    const last = leading.at(-1);
    if (last && takesTsdoc(node) && text.startsWith("/**", last.pos)) {
      tsdocStarts.add(last.pos);
    }
    node.getChildren(source).forEach(visit);
  };
  visit(source);

  const isAllowed = (range: ts.CommentRange): boolean => {
    const comment = text.slice(range.pos, range.end);
    return (
      DIRECTIVE.test(comment) ||
      (tsdocStarts.has(range.pos) && path.endsWith(".ts") && isAllowedTsdoc(comment))
    );
  };
  return [...comments.values()]
    .filter((range) => !isAllowed(range))
    .sort((a, b) => a.pos - b.pos)
    .map((range) => ({ line: lineAt(text, range.pos), text: text.slice(range.pos, range.end) }));
};

const findBlockComments = (text: string, pattern: RegExp): FoundComment[] =>
  [...text.matchAll(pattern)].map((match) => ({ line: lineAt(text, match.index), text: match[0] }));

/**
 * Finds the comments in one file that ADR-0001 does not allow.
 *
 * @param path - The repository-relative path, which selects the comment syntax.
 * @param text - The file content.
 * @returns Each comment with its start line, or an empty list for a file type without comments.
 */
export const findComments = (path: string, text: string): FoundComment[] => {
  if (/\.(ts|mts|js|mjs)$/.test(path)) {
    return findScriptComments(path, text);
  }
  if (/\.css$/.test(path)) {
    return findBlockComments(text, /\/\*[\s\S]*?\*\//g);
  }
  if (/\.(html|svg)$/.test(path)) {
    return findBlockComments(text, /<!--[\s\S]*?-->/g);
  }
  if (/\.ya?ml$/.test(path) || path.startsWith(".githooks/")) {
    return text
      .split("\n")
      .map((line, index) => ({ line: index + 1, text: line.trim() }))
      .filter(({ line, text: content }) => {
        if (line === 1 && content.startsWith("#!")) {
          return false;
        }
        const unquoted = content.replace(/"[^"]*"|'[^']*'/g, "");
        return /(^|\s)#/.test(unquoted) && !PINNED_ACTION.test(content);
      });
  }
  return [];
};

/** Counts the comment lines in one file that ADR-0001 does not allow. */
export const countCommentLines = (path: string, text: string): number =>
  findComments(path, text).reduce((sum, comment) => sum + lineCount(comment.text), 0);

/** Compares the comment line count of each file in scope with the baseline, lists each comment with `--list`, and lowers the baseline with `--update`. */
const main = async (): Promise<void> => {
  const files = (await $`git ls-files`.text())
    .split("\n")
    .filter((path) => SCOPE.some((pattern) => pattern.test(path)));

  const actual: Record<string, number> = {};
  for (const path of files) {
    const found = findComments(path, await Bun.file(path).text());
    if (process.argv.includes("--list")) {
      found.forEach(({ line, text }) => console.log(`${path}:${line}: ${text.split("\n")[0]}`));
    }
    const count = found.reduce((sum, comment) => sum + lineCount(comment.text), 0);
    if (count > 0) {
      actual[path] = count;
    }
  }
  if (process.argv.includes("--list")) {
    return;
  }

  const baselineFile = Bun.file(BASELINE_FILE);
  const baseline: Record<string, number> = (await baselineFile.exists())
    ? await baselineFile.json()
    : {};

  const raised: string[] = [];
  const lowered: string[] = [];
  for (const path of new Set([...Object.keys(actual), ...Object.keys(baseline)])) {
    const now = actual[path] ?? 0;
    const allowed = baseline[path] ?? 0;
    if (now > allowed) {
      raised.push(`${path}: ${now} comment lines, baseline ${allowed}`);
    } else if (now < allowed) {
      lowered.push(`${path}: ${now} comment lines, baseline ${allowed}`);
    }
  }

  if (raised.length > 0) {
    console.error(
      "Comments are not allowed (see docs/adr/0001-comment-policy.md). Run `bun run lint:comments --list` to see each one, then remove them:"
    );
    raised.forEach((line) => console.error(`  ${line}`));
    process.exit(1);
  }

  if (lowered.length > 0) {
    if (process.argv.includes("--update")) {
      await Bun.write(BASELINE_FILE, `${JSON.stringify(actual, null, 2)}\n`);
      console.log(`Lowered ${BASELINE_FILE} for ${lowered.length} file(s).`);
      return;
    }
    console.error(
      `Fewer comments than ${BASELINE_FILE} allows. Run \`bun run lint:comments --update\` and commit the result:`
    );
    lowered.forEach((line) => console.error(`  ${line}`));
    process.exit(1);
  }

  console.log(`Comment ratchet: ${files.length} files checked, no change.`);
};

if (import.meta.main) {
  await main();
}
