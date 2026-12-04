import { describe, expect, test } from "bun:test";
import { countCommentLines, findComments, isAllowedTsdoc } from "../scripts/comment-ratchet";

describe("isAllowedTsdoc", () => {
  test("allows a one-sentence summary with standard tags", () => {
    expect(
      isAllowedTsdoc(
        "/**\n * Builds a row for {@link ButtonLinks}.\n *\n * @param url - The URL.\n * @returns The row.\n */"
      )
    ).toBe(true);
  });

  test("rejects a summary with two sentences", () => {
    expect(isAllowedTsdoc("/** Builds a row. It also mounts it. */")).toBe(false);
  });

  test("rejects @remarks and @privateRemarks", () => {
    expect(isAllowedTsdoc("/**\n * Builds a row.\n *\n * @remarks Why.\n */")).toBe(false);
    expect(isAllowedTsdoc("/**\n * Builds a row.\n *\n * @privateRemarks Why.\n */")).toBe(false);
  });

  test("rejects a tag that TSDoc does not define", () => {
    expect(isAllowedTsdoc("/**\n * Builds a row.\n *\n * @todo Later.\n */")).toBe(false);
  });

  test("ignores a dot inside inline code", () => {
    expect(isAllowedTsdoc("/** Reads `a.b. c` from the page. */")).toBe(true);
  });
});

describe("countCommentLines", () => {
  test("allows a valid TSDoc above a function and counts a line comment", () => {
    const text = "/** Adds one. */\nexport const add = (n: number) => n + 1; // why\n";
    expect(countCommentLines("src/a.ts", text)).toBe(1);
  });

  test("counts a TSDoc that is not above a declaration", () => {
    expect(countCommentLines("src/a.ts", "const x = 1;\n/** Loose text. */\n")).toBe(1);
  });

  test("counts a TSDoc in a .mjs file", () => {
    expect(countCommentLines("scripts/a.mjs", "/** Adds one. */\nfunction add() {}\n")).toBe(1);
  });

  test("allows TypeScript directives", () => {
    const text = '/// <reference types="bun" />\n// @ts-expect-error stub\nconst x: number = "a";\n';
    expect(countCommentLines("test/a.ts", text)).toBe(0);
  });

  test("counts every line of a multi-line block comment", () => {
    expect(countCommentLines("src/a.ts", "/*\n a\n b\n*/\nconst x = 1;\n")).toBe(4);
  });

  test("counts YAML and hook comments but not a shebang", () => {
    expect(countCommentLines(".github/workflows/a.yml", "# a\non: push\n  # b\n")).toBe(2);
    expect(countCommentLines(".githooks/pre-push", "#!/bin/sh\n# a\nexit 0\n")).toBe(1);
  });

  test("counts trailing YAML comments but not a SHA pin version or a shell parameter expansion", () => {
    const sha = "0123456789abcdef0123456789abcdef01234567";
    const yaml = [
      `      - uses: actions/checkout@${sha} # v7.0.1`,
      "      - uses: actions/checkout@v7 # floating",
      '        run: echo "${GITHUB_REF_NAME#v}"',
      '        run: echo "Issue #1"',
      "        run: bun test # quick",
    ].join("\n");
    expect(countCommentLines(".github/workflows/a.yml", yaml)).toBe(2);
  });

  test("finds each comment with its start line", () => {
    const text = "const a = 1;\n// why\n/** Adds one. */\nexport const add = (n: number) => n + 1;\n/*\n x\n*/\n";
    expect(findComments("src/a.ts", text)).toEqual([
      { line: 2, text: "// why" },
      { line: 5, text: "/*\n x\n*/" },
    ]);
    expect(findComments(".github/workflows/a.yml", "on: push\n  # b\n")).toEqual([{ line: 2, text: "# b" }]);
  });

  test("counts CSS and HTML comments", () => {
    expect(countCommentLines("src/a.css", "/* a\n b */\na {}\n")).toBe(2);
    expect(countCommentLines("x/a.html", "<!-- a -->\n<p></p>\n")).toBe(1);
  });
});
