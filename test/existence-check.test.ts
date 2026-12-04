import { afterEach, describe, expect, mock, test } from "bun:test";
import { urlExists } from "../src/existence-check";

const realFetch = globalThis.fetch;

describe("urlExists", () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("returns true when HEAD responds ok", async () => {
    globalThis.fetch = mock(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    expect(await urlExists("https://example.com/page.md")).toBe(true);
  });

  test("returns false when HEAD responds not found", async () => {
    globalThis.fetch = mock(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    expect(await urlExists("https://example.com/missing.md")).toBe(false);
  });

  test("falls back to a ranged GET when HEAD is not allowed", async () => {
    let headCalled = false;
    let getRange: string | undefined;
    globalThis.fetch = mock(async (_url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") {
        headCalled = true;
        return new Response(null, { status: 405 });
      }
      getRange = new Headers(init?.headers).get("Range") ?? undefined;
      return new Response(null, { status: 206 });
    }) as unknown as typeof fetch;
    expect(await urlExists("https://example.com/page.json")).toBe(true);
    expect(headCalled).toBe(true);
    expect(getRange).toBe("bytes=0-0");
  });

  test("returns false when both requests fail", async () => {
    globalThis.fetch = mock(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    expect(await urlExists("https://example.com/page.md")).toBe(false);
  });
});
