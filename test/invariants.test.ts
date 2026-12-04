import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";

const segment = fc.stringMatching(/^[a-zA-Z0-9_():.-]{1,10}$/);
const anyPath = fc
  .tuple(
    fc.constantFrom("/documentation", "/tutorials", "/design", "/tutorials/data", "/support", "/videos", ""),
    fc.array(segment, { maxLength: 4 }),
    fc.constantFrom("", ".md", ".json"),
    fc.boolean()
  )
  .map(([section, segments, extension, slash]) => {
    const path = `${section}/${segments.join("/")}${segments.length > 0 ? extension : ""}`;
    return slash && !path.endsWith("/") ? `${path}/` : path;
  });


describe("URL invariants", () => {
  test("an alternate path has no alternate of its own", () => {
    fc.assert(
      fc.property(anyPath, (path) => {
        for (const alternate of [getMarkdownUrl(path), getJsonUrl(path)]) {
          if (alternate !== null) {
            expect(getMarkdownUrl(alternate)).toBeNull();
            expect(getJsonUrl(alternate)).toBeNull();
          }
        }
      }),
      { numRuns: 2000 }
    );
  });

  test("a page has both alternates or neither", () => {
    fc.assert(
      fc.property(anyPath, (path) => {
        expect(getMarkdownUrl(path) === null).toBe(getJsonUrl(path) === null);
      }),
      { numRuns: 2000 }
    );
  });

  test("each alternate has the expected prefix, extension and no empty segment", () => {
    fc.assert(
      fc.property(anyPath, (path) => {
        const markdown = getMarkdownUrl(path);
        const json = getJsonUrl(path);
        if (markdown !== null) {
          expect(markdown).toMatch(/^\/(documentation|tutorials\/data)\/.+\.md$/);
        }
        if (json !== null) {
          expect(json).toMatch(/^\/tutorials\/data\/.+\.json$/);
        }
        for (const alternate of [markdown, json]) {
          expect(alternate ?? "").not.toMatch(/\/\/|\/\.(md|json)$/);
        }
      }),
      { numRuns: 2000 }
    );
  });
});
