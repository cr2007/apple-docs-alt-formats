import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fc from "fast-check";
import { buildButtonRow, mountButtonRow, removeButtonRow } from "../src/inject";
import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";
import { appMain, registerDom, setUrl, settle, startContentScript } from "./content-harness";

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

const docPath = fc
  .array(fc.stringMatching(/^[a-z0-9-]{1,8}$/), { minLength: 1, maxLength: 3 })
  .map((segments) => `/documentation/${segments.join("/")}`);

const pagePath = fc.oneof(
  { arbitrary: docPath, weight: 3 },
  docPath.map((path) => `${path}.md`),
  docPath.map((path) => `/tutorials/data${path}.json`)
);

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
          expect(markdown).toMatch(/^\/(documentation|design|tutorials\/data)\/.+\.md$/);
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

describe("DOM invariants", () => {
  let unregister: () => Promise<void>;
  beforeAll(() => {
    unregister = registerDom();
  });
  afterAll(() => unregister());

  test("there is at most one row after any series of mounts and removals", () => {
    const link = fc.option(fc.constant("/a.md"), { nil: null });
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.tuple(link, link), fc.constant("remove" as const)), { maxLength: 8 }),
        (operations) => {
          document.body.replaceChildren(appMain());
          for (const operation of operations) {
            if (operation === "remove") {
              removeButtonRow(document);
            } else {
              mountButtonRow(document, buildButtonRow({ markdownUrl: operation[0], jsonUrl: operation[1] }));
            }
            expect(document.querySelectorAll(".adde-button-row").length).toBeLessThanOrEqual(1);
          }
        }
      )
    );
  });

  test("a row is never empty or stale, whatever order the existence checks resolve in", async () => {
    const pending: { url: string; resolve: (response: Response) => void }[] = [];
    globalThis.fetch = ((input: string | URL) =>
      new Promise<Response>((resolve) => pending.push({ url: String(input), resolve }))) as typeof fetch;

    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(pagePath, fc.boolean(), fc.boolean()), { minLength: 1, maxLength: 4 }),
        fc.infiniteStream(fc.nat()),
        fc.boolean(),
        async (navigations, picks, replaceAppMain) => {
          const exists = new Map<string, boolean>();
          for (const [path, markdownOk, jsonOk] of navigations) {
            exists.set(`https://developer.apple.com${getMarkdownUrl(path)}`, markdownOk);
            exists.set(`https://developer.apple.com${getJsonUrl(path)}`, jsonOk);
          }
          pending.length = 0;
          await startContentScript();
          await settle();
          pending.length = 0;

          const assertRowIsCurrent = () => {
            const rows = document.querySelectorAll(".adde-button-row");
            expect(rows.length).toBeLessThanOrEqual(1);
            const hrefs = [...document.querySelectorAll(".adde-button-row a")].map((a) => a.getAttribute("href"));
            if (rows.length === 1) {
              expect(hrefs.length).toBeGreaterThan(0);
            }
            for (const href of hrefs) {
              expect([getMarkdownUrl(location.pathname), getJsonUrl(location.pathname)]).toContain(href);
            }
          };

          const order = picks[Symbol.iterator]();
          const resolveSome = async (count: number) => {
            for (let i = 0; i < count && pending.length > 0; i++) {
              const [request] = pending.splice(order.next().value % pending.length, 1);
              request!.resolve(new Response(null, { status: exists.get(request!.url) ? 200 : 404 }));
              await settle();
              assertRowIsCurrent();
            }
          };

          for (const [path] of navigations) {
            await resolveSome(order.next().value % (pending.length + 1));
            setUrl(`https://developer.apple.com${path}`);
            if (replaceAppMain) {
              document.getElementById("app-main")!.replaceWith(appMain());
            } else {
              document.querySelector(".documentation-hero__content")!.append(document.createElement("p"));
            }
            await settle();
            assertRowIsCurrent();
          }

          await resolveSome(pending.length);

          const [lastPath, markdownOk, jsonOk] = navigations.at(-1)!;
          const hrefs = [...document.querySelectorAll(".adde-button-row a.adde-button")].map((a) => a.getAttribute("href"));
          const markdown = getMarkdownUrl(lastPath);
          const json = getJsonUrl(lastPath);
          expect(hrefs).toEqual([...(markdownOk && markdown ? [markdown] : []), ...(jsonOk && json ? [json] : [])]);
        }
      ),
      { numRuns: 60 }
    );
  });

  test("a DOM change keeps the mounted row, so its copy status and open menu survive", async () => {
    globalThis.fetch = (async (_input: string | URL) => new Response(null, { status: 200 })) as typeof fetch;
    await startContentScript();
    setUrl("https://developer.apple.com/documentation/swiftui/view");
    document.querySelector(".documentation-hero__content")!.append(document.createElement("p"));
    await settle();
    const row = document.querySelector(".adde-button-row")!;
    row.querySelector(".adde-status")!.textContent = "Copied";
    document.querySelector(".documentation-hero__content")!.append(document.createElement("p"));
    await settle();
    expect(document.querySelector(".adde-button-row")).toBe(row);
    expect(row.querySelector(".adde-status")!.textContent).toBe("Copied");
  });

  test("a page sends its two existence checks once, however often the DOM changes", async () => {
    const requested: string[] = [];
    globalThis.fetch = (async (input: string | URL) => {
      requested.push(String(input));
      return new Response(null, { status: 200 });
    }) as typeof fetch;

    await startContentScript();
    await settle();
    requested.length = 0;
    setUrl("https://developer.apple.com/documentation/swiftui/view");
    for (let change = 0; change < 5; change++) {
      document.querySelector(".documentation-hero__content")!.append(document.createElement("p"));
      await settle();
    }
    expect(requested).toEqual([
      "https://developer.apple.com/documentation/swiftui/view.md",
      "https://developer.apple.com/tutorials/data/documentation/swiftui/view.json",
    ]);
  });
});
