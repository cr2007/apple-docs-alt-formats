import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import {
  buildButtonRow,
  copyMarkdown,
  findAnchor,
  isButtonRowMounted,
  mountButtonRow,
  removeButtonRow,
} from "../src/inject";

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

GlobalRegistrator.register({ url: "https://developer.apple.com/tutorials/a" });
const realFetch = globalThis.fetch;

function setBody(html: string) {
  document.body.innerHTML = html;
}

describe("findAnchor", () => {
  test("finds .topictitle inside documentation-hero__content", () => {
    setBody(`
      <main id="app-main">
        <div class="documentation-hero"><div class="documentation-hero__content">
          <ul class="nav-menu-items hierarchy"></ul>
          <div class="topictitle"><h1>View</h1></div>
        </div></div>
      </main>
    `);
    const anchor = findAnchor(document);
    expect(anchor?.className).toBe("topictitle");
  });

  test("falls back to the first h1 when the hero has no .topictitle", () => {
    setBody(`
      <main id="app-main">
        <div class="documentation-hero"><div class="documentation-hero__content">
          <div class="abstract content">Some text</div>
        </div></div>
        <h1>Title</h1>
      </main>
    `);
    const anchor = findAnchor(document);
    expect(anchor?.tagName).toBe("H1");
  });

  test("falls back to the first h1 in app-main when hero content is missing", () => {
    setBody(`<main id="app-main"><section><h1>Tutorial</h1></section></main>`);
    const anchor = findAnchor(document);
    expect(anchor?.tagName).toBe("H1");
  });

  test("returns null when nothing matches", () => {
    setBody(`<main id="app-main"></main>`);
    expect(findAnchor(document)).toBeNull();
  });
});

describe("buildButtonRow", () => {
  test("gives a Markdown split button with a menu, and a JSON link, when both exist", () => {
    const row = buildButtonRow({ markdownUrl: "/a.md", jsonUrl: "/a.json" });
    expect(row.className).toBe("adde-button-row");
    const buttons = [...row.querySelectorAll("a.adde-button")] as HTMLAnchorElement[];
    expect(buttons.map((a) => [a.getAttribute("href"), a.textContent, a.target, a.rel])).toEqual([
      ["/a.md", "Markdown", "_blank", "noopener"],
      ["/a.json", "JSON", "_blank", "noopener"],
    ]);
    const toggle = row.querySelector(".adde-split-toggle")!;
    const menu = row.querySelector(".adde-menu")!;
    expect(toggle.getAttribute("popovertarget")).toBe(menu.id);
    expect(menu.hasAttribute("popover")).toBe(true);
    expect([...menu.children].map((item) => [item.tagName, item.textContent, item.getAttribute("href")])).toEqual([
      ["A", "Open Markdown", "/a.md"],
      ["BUTTON", "Copy as Markdown", null],
    ]);
    expect(row.querySelector('[role="tooltip"]')).toBeNull();
  });

  test("gives a Copy as Markdown button with a tooltip when only JSON exists", () => {
    const row = buildButtonRow({ markdownUrl: null, jsonUrl: "/a.json" });
    const copy = row.querySelector("button.adde-button")!;
    expect(copy.textContent).toBe("Copy as Markdown");
    const tip = row.querySelector(`#${copy.getAttribute("aria-describedby")}`)!;
    expect(tip.getAttribute("role")).toBe("tooltip");
    expect(tip.textContent).toContain("Apple publishes no Markdown for this page");
    expect([...row.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/a.json"]);
    expect(row.querySelector(".adde-split")).toBeNull();
  });

  test("gives only the Markdown split button when JSON does not exist", () => {
    const row = buildButtonRow({ markdownUrl: "/a.md", jsonUrl: null });
    expect([...row.querySelectorAll("a.adde-button")].map((a) => a.textContent)).toEqual(["Markdown"]);
  });

  test("gives each button and menu item an aria-hidden icon that adds no text to its name", () => {
    const icons = (row: HTMLElement) =>
      [...row.querySelectorAll("a, button:not(.adde-split-toggle)")].map((item) => {
        const icon = item.firstElementChild;
        return [item.textContent, icon?.getAttribute("class"), icon?.getAttribute("aria-hidden")];
      });
    expect(icons(buildButtonRow({ markdownUrl: "/a.md", jsonUrl: "/a.json" }))).toEqual([
      ["Markdown", "adde-icon adde-icon-markdown", "true"],
      ["Open Markdown", "adde-icon adde-icon-markdown", "true"],
      ["Copy as Markdown", "adde-icon adde-icon-copy", "true"],
      ["JSON", "adde-icon adde-icon-json", "true"],
    ]);
    expect(icons(buildButtonRow({ markdownUrl: null, jsonUrl: "/a.json" }))).toEqual([
      ["Copy as Markdown", "adde-icon adde-icon-copy", "true"],
      ["JSON", "adde-icon adde-icon-json", "true"],
    ]);
  });

  test("is empty when nothing exists", () => {
    expect(buildButtonRow({ markdownUrl: null, jsonUrl: null }).childElementCount).toBe(0);
  });
});

describe("copy", () => {
  let written: string[];
  let requested: string[];

  beforeEach(() => {
    written = [];
    requested = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: async (items: ClipboardItem[]) => {
          for (const item of items) written.push(await (await item.getType("text/plain")).text());
        },
        writeText: async (text: string) => void written.push(text),
      },
    });
    globalThis.fetch = (async (input: string | URL) => {
      requested.push(String(input));
      const url = String(input);
      if (url.endsWith(".md")) return new Response("# Apple file");
      if (url.endsWith(".json")) return new Response(JSON.stringify({ metadata: { title: "T" } }));
      return new Response(null, { status: 404 });
    }) as typeof fetch;
  });

  test("the Markdown menu copies Apple's file as it is, then closes", async () => {
    const hidePopover = mock(() => {});
    Object.assign(HTMLElement.prototype, { hidePopover });
    const row = buildButtonRow({ markdownUrl: "/a.md", jsonUrl: "/a.json" });
    row.querySelector<HTMLButtonElement>(".adde-menu button")!.click();
    await settle();
    delete (HTMLElement.prototype as Partial<HTMLElement>).hidePopover;
    expect(written).toEqual(["# Apple file"]);
    expect(row.querySelector('[role="status"]')?.textContent).toBe("Copied");
    expect(hidePopover).toHaveBeenCalledTimes(1);
  });

  test("the copy button copies Markdown built from the JSON and names the source", async () => {
    const row = buildButtonRow({ markdownUrl: null, jsonUrl: "/tutorials/data/a.json" });
    row.querySelector<HTMLButtonElement>("button.adde-button")!.click();
    await settle();
    expect(requested).toEqual([`${location.origin}/tutorials/data/a.json`]);
    expect(written).toHaveLength(1);
    expect(written[0]!.split("\n")[0]).toBe(
      `<!-- Generated by Apple DevDocs from ${location.origin}/tutorials/data/a.json. Apple publishes no Markdown for this page. -->`
    );
  });

  test("falls back to writeText when the clipboard does not take a ClipboardItem", async () => {
    (navigator.clipboard as { write: unknown }).write = async () => {
      throw new Error("not allowed");
    };
    const status = document.createElement("span");
    await copyMarkdown(async () => "text", status);
    expect(written).toEqual(["text"]);
    expect(status.textContent).toBe("Copied");
  });

  test("reports a failure when the source cannot be fetched", async () => {
    const status = document.createElement("span");
    await copyMarkdown(() => Promise.reject(new Error("404")), status);
    expect(written).toEqual([]);
    expect(status.textContent).toBe("Copy failed");
  });
});

describe("mountButtonRow and removeButtonRow", () => {
  beforeEach(() => {
    setBody(`
      <main id="app-main">
        <div class="documentation-hero"><div class="documentation-hero__content">
          <ul class="nav-menu-items hierarchy"></ul>
          <div class="topictitle"><h1>View</h1></div>
        </div></div>
      </main>
    `);
  });

  test("mounts the row directly before .topictitle", () => {
    const row = buildButtonRow({ markdownUrl: "/a.md", jsonUrl: "/a.json" });
    mountButtonRow(document, row);
    const topicTitle = document.querySelector(".topictitle");
    expect(topicTitle?.previousElementSibling?.className).toBe(
      "adde-button-row"
    );
  });

  test("replaces an existing row instead of duplicating it", () => {
    mountButtonRow(
      document,
      buildButtonRow({ markdownUrl: "/a.md", jsonUrl: null })
    );
    mountButtonRow(
      document,
      buildButtonRow({ markdownUrl: "/b.md", jsonUrl: null })
    );
    expect(document.querySelectorAll(".adde-button-row")).toHaveLength(1);
    expect(
      document.querySelector(".adde-button-row a")?.getAttribute("href")
    ).toBe("/b.md");
  });

  test("mounts nothing when there is nowhere to mount", () => {
    setBody(`<main id="app-main"></main>`);
    mountButtonRow(document, buildButtonRow({ markdownUrl: "/a.md", jsonUrl: null }));
    expect(document.querySelector(".adde-button-row")).toBeNull();
  });

  test("isButtonRowMounted tells if the row is directly before the anchor", () => {
    expect(isButtonRowMounted(document)).toBe(false);
    mountButtonRow(document, buildButtonRow({ markdownUrl: "/a.md", jsonUrl: null }));
    expect(isButtonRowMounted(document)).toBe(true);
    document.querySelector(".topictitle")!.before(document.createElement("p"));
    expect(isButtonRowMounted(document)).toBe(false);
  });

    test("removeButtonRow removes a mounted row", () => {
    mountButtonRow(
      document,
      buildButtonRow({ markdownUrl: "/a.md", jsonUrl: null })
    );
    removeButtonRow(document);
    expect(document.querySelector(".adde-button-row")).toBeNull();
  });
});

afterAll(() => {
  globalThis.fetch = realFetch;
  GlobalRegistrator.unregister();
});
