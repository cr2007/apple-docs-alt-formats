import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fc from "fast-check";
import { Glob } from "bun";
import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";
import { appMain, registerDom, setUrl, settle, startContentScript } from "./content-harness";

const segment = fc.stringMatching(/^[a-z0-9-]{1,12}$/);
const pagePath = (sections: string[]) =>
  fc
    .tuple(fc.constantFrom(...sections), fc.array(segment, { minLength: 1, maxLength: 4 }))
    .map(([section, segments]) => `${section}/${segments.join("/")}`);

describe("38ae647: a trailing slash on the page path", () => {
  test("gives the same alternate URLs as the path without it", () => {
    fc.assert(
      fc.property(pagePath(["/documentation", "/tutorials", "/design"]), (path) => {
        for (const alternate of [getMarkdownUrl, getJsonUrl]) {
          expect(alternate(`${path}/`)).toBe(alternate(path));
          expect(alternate(`${path}/`)).not.toContain("/.");
        }
      })
    );
  });
});

describe("b1c3701: DocC replaces #app-main on in-page navigation", () => {
  let unregister: () => Promise<void>;
  beforeAll(() => {
    unregister = registerDom();
  });
  afterAll(() => unregister());

  test("the row matches the last page after any series of navigations", async () => {
    globalThis.fetch = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;

    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(pagePath(["/documentation"]), fc.boolean()), { minLength: 1, maxLength: 4 }),
        async (navigations) => {
          await startContentScript();
          await settle();

          for (const [path, replaceAppMain] of navigations) {
            setUrl(`https://developer.apple.com${path}`);
            if (replaceAppMain) {
              document.getElementById("app-main")!.replaceWith(appMain());
            } else {
              document.querySelector(".topictitle")!.textContent = path;
              document.querySelector(".documentation-hero__content")!.append(document.createElement("p"));
            }
            await settle();
          }

          const [lastPath] = navigations.at(-1)!;
          expect(document.querySelector(".adde-button-row a")?.getAttribute("href")).toBe(`${lastPath}.md`);
        }
      ),
      { numRuns: 30 }
    );
  });
});

describe("a93a427: page.goto with waitUntil load hangs on developer.apple.com", () => {
  test("every page.goto in scripts/ waits for domcontentloaded", async () => {
    for await (const file of new Glob("scripts/*.{mjs,ts}").scan()) {
      const text = await Bun.file(file).text();
      for (const call of text.matchAll(/\.goto\(([\s\S]*?)\);/g)) {
        expect(`${file}: ${call[1]}`).toContain('waitUntil: "domcontentloaded"');
      }
    }
  });
});
