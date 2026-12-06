import { chromium, firefox, webkit, type Browser, type BrowserType, type Page } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BUILD = path.resolve(".output/chrome-mv3");
const OUT = path.resolve(".output/ui-check");
const ORIGIN = "https://developer.apple.com";
const TOLERANCE = 0.5;
const TEXT_CONTRAST = 4.5;
const RING_CONTRAST = 3;
const TEXT_LC = 60;

const script = await Bun.file(`${BUILD}/content-scripts/apple-devdocs.js`).text();
const style = await Bun.file(`${BUILD}/content-scripts/apple-devdocs.css`).text();
const manifest = await Bun.file(`${BUILD}/manifest.json`).json();

/** An icon and the label that it must center on, found by CSS selectors. */
interface Pair {
  name: string;
  container: string;
  icon: string | null;
  label?: string;
}

/** One browser setup: color scheme, viewport width and device pixel ratio. */
interface Variant {
  scheme: "light" | "dark";
  width: number;
  dpr: number;
  forcedColors?: boolean;
}

const ROW_PAIRS: Pair[] = [
  { name: "Markdown", container: ".adde-split > a.adde-button", icon: ".adde-icon" },
  { name: "Markdown chevron", container: ".adde-split-toggle", icon: null, label: ".adde-split > a.adde-button" },
  { name: "JSON", container: ".adde-button-row > a.adde-button", icon: ".adde-icon" },
];
const MENU_PAIRS: Pair[] = [
  { name: "menu Open Markdown", container: ".adde-menu a.adde-menu-item", icon: ".adde-icon" },
  { name: "menu Copy as Markdown", container: ".adde-menu button.adde-menu-item", icon: ".adde-icon" },
];
const COPY_PAIRS: Pair[] = [
  { name: "Copy as Markdown", container: ".adde-tip-anchor > .adde-button", icon: ".adde-icon" },
  { name: "JSON (copy page)", container: ".adde-button-row > a.adde-button", icon: ".adde-icon" },
];
const POPUP_PAIRS: Pair[] = [
  { name: "popup docs link", container: "#docs-link", icon: ".action-link__icon" },
  { name: "popup source link", container: "#source-link", icon: ".action-link__icon" },
];

const VARIANTS: Variant[] = [
  { scheme: "light", width: 1280, dpr: 1 },
  { scheme: "dark", width: 1280, dpr: 1 },
  { scheme: "light", width: 1280, dpr: 2 },
  { scheme: "dark", width: 1280, dpr: 2 },
  { scheme: "light", width: 640, dpr: 4 },
  { scheme: "dark", width: 320, dpr: 2 },
];

const ENGINES: Record<string, BrowserType> = { chromium, firefox, webkit };
const chosen = process.argv.slice(2).filter((name) => name in ENGINES);

const server = Bun.serve({
  port: 0,
  fetch: (request) => new Response(Bun.file(BUILD + new URL(request.url).pathname)),
});

let failed = false;
mkdirSync(OUT, { recursive: true });

/** Prints one check result and records a failure. */
const report = (label: string, pass: boolean, detail: string): void => {
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}: ${detail}`);
  if (!pass) failed = true;
};

/** Parses a computed `rgb()` or `rgba()` color into its channels. */
const channels = (color: string): number[] => (color.match(/[\d.]+/g) ?? []).map(Number);

/** Returns the WCAG 2.2 contrast ratio of two computed colors. */
const contrast = (a: string, b: string): number => {
  const luminance = (color: string) => {
    const [r = 0, g = 0, b = 0] = channels(color).map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** Returns the APCA lightness contrast (Lc) of text on a background, from APCA-W3 0.1.9; the sign shows the polarity. */
const apca = (text: string, background: string): number => {
  const luminance = (color: string) => {
    const [r = 0, g = 0, b = 0] = channels(color).map((value) => (value / 255) ** 2.4);
    const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    return y > 0.022 ? y : y + (0.022 - y) ** 1.414;
  };
  const [t, b] = [luminance(text), luminance(background)];
  const s = b > t ? (b ** 0.56 - t ** 0.57) * 1.14 : (b ** 0.65 - t ** 0.62) * 1.14;
  return Math.abs(s) < 0.1 ? 0 : (s > 0 ? s - 0.027 : s + 0.027) * 100;
};

/** Reports the WCAG 2 ratio and the APCA Lc of a text color on its background. */
const reportText = (label: string, text: string, background: string): void => {
  const ratio = contrast(text, background);
  const lc = Math.abs(apca(text, background));
  report(label, ratio >= TEXT_CONTRAST && lc >= TEXT_LC, `${ratio.toFixed(2)}:1, Lc ${lc.toFixed(1)} (${text} on ${background})`);
};

/**
 * Measures the vertical offset between each icon and the first capital letter of its label.
 *
 * @param file - Gets the screenshot, four times larger, with a pink line at each icon center and a blue line at each cap center.
 * @returns The offset in CSS px for each pair, positive when the icon sits lower. `null` when the pair is not on the page.
 */
async function measure(page: Page, helper: Page, pairs: Pair[], dpr: number, file?: string): Promise<(number | null)[]> {
  const boxes = await page.evaluate((specs) => {
    const rect = (element: Element | Range) => {
      const box = element.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
    };
    return specs.map(({ container, icon, label }) => {
      const host = document.querySelector(container);
      const labelHost = label ? document.querySelector(label) : host;
      if (!host || !labelHost) return null;
      const walker = document.createTreeWalker(labelHost, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => (node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
      });
      const text = walker.nextNode();
      if (!text?.textContent) return null;
      const start = text.textContent.search(/\S/);
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      const iconElement = icon ? host.querySelector(icon) : host;
      if (!iconElement) return null;
      return { icon: rect(iconElement), iconHost: rect(host), letter: rect(range), letterHost: rect(labelHost) };
    });
  }, pairs);

  const found = boxes.filter((box) => box !== null);
  if (found.length === 0) return boxes.map(() => null);
  const all = found.flatMap((box) => [box.iconHost, box.letterHost]);
  const clip = {
    x: Math.floor(Math.min(...all.map((box) => box.left))),
    y: Math.floor(Math.min(...all.map((box) => box.top))),
    width: 0,
    height: 0,
  };
  clip.width = Math.ceil(Math.max(...all.map((box) => box.right))) - clip.x;
  clip.height = Math.ceil(Math.max(...all.map((box) => box.bottom))) - clip.y;
  const png = await page.screenshot({ clip });

  const regions = found.flatMap((box) => {
    const region = (columns: { left: number; right: number }, rows: { top: number; bottom: number }, pad: number) => ({
      x0: Math.ceil((columns.left + pad - clip.x) * dpr),
      x1: Math.floor((columns.right - pad - clip.x) * dpr),
      y0: Math.ceil((rows.top + 2 - clip.y) * dpr),
      y1: Math.floor((rows.bottom - 2 - clip.y) * dpr),
    });
    const sameBox = box.icon.left === box.iconHost.left && box.icon.right === box.iconHost.right;
    return [region(box.icon, box.iconHost, sameBox ? 3 : 0),region(box.letter, box.letterHost, 1 / dpr)];
  });

  const centers: number[] = await helper.evaluate(
    async ({ base64, regions, scale }): Promise<{ centers: number[]; marks: string }> => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const { data, width } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const pixel = (x: number, y: number) => [0, 1, 2].map((i) => data[(y * width + x) * 4 + i] ?? 0);
      const centers = regions.map(({ x0, x1, y0, y1 }) => {
        const counts = new Map<string, number>();
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const key = pixel(x, y).join();
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        const background = ([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "").split(",").map(Number);
        const distance = (x: number, y: number) => Math.max(...pixel(x, y).map((value, i) => Math.abs(value - (background[i] ?? 0))));
        let full = 1;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) full = Math.max(full, distance(x, y));
        const rows: number[] = [];
        for (let y = y0; y < y1; y++) {
          let row = 0;
          for (let x = x0; x < x1; x++) row = Math.max(row, distance(x, y) / full);
          rows.push(row);
        }
        const first = rows.findIndex((row) => row > 0.1);
        const last = rows.findLastIndex((row) => row > 0.1);
        return (y0 + first + 1 - (rows[first] ?? 0) + y0 + last + (rows[last] ?? 0)) / 2;
      });
      const marked = new OffscreenCanvas(bitmap.width * scale, bitmap.height * scale);
      const pen = marked.getContext("2d")!;
      pen.imageSmoothingEnabled = false;
      pen.drawImage(bitmap, 0, 0, marked.width, marked.height);
      regions.forEach(({ x0, x1 }, i) => {
        pen.fillStyle = i % 2 === 0 ? "#ff2bd6" : "#00c2ff";
        pen.fillRect(x0 * scale, (centers[i] ?? 0) * scale - 1, (x1 - x0) * scale, 2);
      });
      const blob = await marked.convertToBlob({ type: "image/png" });
      const marks = btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(""));
      return { centers, marks };
    },
    { base64: png.toString("base64"), regions, scale: Math.max(1, Math.round(8 / dpr)) }
  ).then(async ({ centers, marks }) => {
    if (file) await Bun.write(file, Buffer.from(marks, "base64"));
    return centers;
  });

  let index = 0;
  return boxes.map((box) => {
    if (!box) return null;
    const [icon = 0, letter = 0] = [centers[index], centers[index + 1]];
    index += 2;
    return (icon - letter) / dpr;
  });
}

/**
 * Reads the colors of an element in its current state.
 *
 * @returns The text, background, border and outline colors, the outline width and the page background.
 */
const colors = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const element = document.querySelector(selector)!;
    const computed = getComputedStyle(element);
    let surface = element.parentElement;
    while (surface && channels(getComputedStyle(surface).backgroundColor)[3] === 0) surface = surface.parentElement;
    function channels(color: string) {
      const values = (color.match(/[\d.]+/g) ?? []).map(Number);
      return values.length === 4 ? values : [...values, 1];
    }
    return {
      text: computed.color,
      background: computed.backgroundColor,
      border: computed.borderTopColor,
      outline: computed.outlineStyle === "none" ? null : computed.outlineColor,
      outlineWidth: parseFloat(computed.outlineWidth),
      surface: getComputedStyle(surface ?? document.documentElement).backgroundColor,
    };
  }, selector);

/** Checks text contrast at rest, on hover, on keyboard focus and while pressed, and the hover border and focus ring against the surface. */
async function checkStates(page: Page, label: string, selector: string): Promise<void> {
  const settle = () => page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  await settle();
  const rest = await colors(page, selector);
  await page.hover(selector);
  await settle();
  const hover = await colors(page, selector);
  await page.mouse.down();
  await settle();
  const active = await colors(page, selector);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 10 && !(await page.evaluate((selector) => document.activeElement?.matches(selector), selector)); i++)
    await page.keyboard.press("Tab");
  await settle();
  const focus = await colors(page, selector);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  for (const [state, value] of Object.entries({ rest, hover, active, focus })) {
    reportText(`${label} text, ${state}`, value.text, value.background);
  }
  const border = contrast(hover.border, hover.surface);
  report(`${label} hover edge`, border >= RING_CONTRAST, `${border.toFixed(2)}:1 (${hover.border} on ${hover.surface})`);
  const ring = focus.outline ? contrast(focus.outline, focus.surface) : 0;
  report(
    `${label} focus ring`,
    ring >= RING_CONTRAST && focus.outlineWidth >= 2,
    focus.outline ? `${ring.toFixed(2)}:1, ${focus.outlineWidth}px (${focus.outline} on ${focus.surface})` : "no outline"
  );
}

/** Loads an Apple page, runs the built content script on it and waits for the button row. */
async function openApplePage(browser: Browser, variant: Variant, pathname: string) {
  const context = await browser.newContext({
    colorScheme: variant.scheme,
    viewport: { width: variant.width, height: 900 },
    deviceScaleFactor: variant.dpr,
    bypassCSP: true,
  });
  const page = await context.newPage();
  await page.goto(ORIGIN + pathname, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#app-main h1", { timeout: 30000 });
  await page.addStyleTag({ content: style });
  await page.evaluate(script);
  await page.waitForSelector(".adde-button-row .adde-button", { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return { context, page };
}

/** Shows the longest status text, then checks that the row and its hidden tooltip fit the viewport and that every button keeps one line. */
async function checkRowFits(page: Page, prefix: string, file: string): Promise<void> {
  const fit = await page.evaluate(() => {
    const row = document.querySelector(".adde-button-row")!;
    row.querySelector(".adde-status")!.textContent = "Copy failed";
    const heights = [...row.querySelectorAll(".adde-button")].map((button) => Math.round(button.getBoundingClientRect().height));
    const right = Math.max(...[...row.querySelectorAll("*")].map((element) => element.getBoundingClientRect().right));
    const overflow = Math.max(0, Math.ceil(right - innerWidth));
    return { overflow, heights };
  });
  report(`${prefix} row fits the viewport`, fit.overflow === 0, `${fit.overflow} px overflow with "Copy failed"`);
  report(`${prefix} buttons keep one line`, new Set(fit.heights).size === 1, `heights ${fit.heights.join(", ")} px`);
  await page.locator(".adde-button-row").screenshot({ path: file });
  await page.evaluate(() => (document.querySelector(".adde-status")!.textContent = ""));
}

/** Prints the offset of each pair and fails a pair that is more than the tolerance off. */
function reportOffsets(prefix: string, pairs: Pair[], offsets: (number | null)[]): void {
  pairs.forEach((pair, i) => {
    const offset = offsets[i] ?? null;
    report(
      `${prefix} ${pair.name} icon center`,
      offset !== null && Math.round(Math.abs(offset) * 100) / 100 <= TOLERANCE,
      offset === null ? "not found" : `${offset >= 0 ? "+" : ""}${offset.toFixed(2)} px from the label's cap center`
    );
  });
}

for (const [engineName, engine] of Object.entries(ENGINES)) {
  if (chosen.length > 0 && !chosen.includes(engineName)) continue;
  const browser = await engine.launch();
  const helper = await (await browser.newContext()).newPage();

  for (const variant of VARIANTS) {
    const prefix = `[${engineName} ${variant.scheme} ${variant.width}px @${variant.dpr}x]`;
    const shot = (name: string) => path.join(OUT, `${engineName}-${variant.scheme}-${variant.width}-${variant.dpr}x-${name}.png`);

    const split = await openApplePage(browser, variant, "/documentation/swiftui/view");
    const font = await split.page.evaluate(() => [...document.fonts].some((face) => face.family.includes("SF Pro Text") && face.status === "loaded"));
    console.log(`${prefix} SF Pro Text web font loaded: ${font}`);
    reportOffsets(prefix, ROW_PAIRS, await measure(split.page, helper, ROW_PAIRS, variant.dpr, shot("row-measure")));
    await checkRowFits(split.page, prefix, shot("row"));
    if (variant.width === 1280 && variant.dpr === 2) {
      for (const selector of [".adde-split > a.adde-button", ".adde-button-row > a.adde-button"]) {
        await split.page.hover(selector);
        await split.page.waitForTimeout(300);
        const value = await colors(split.page, selector);
        reportText(`${prefix} ${selector} text, hover`, value.text, value.background);
      }
    }
    await split.page.mouse.move(0, 0);
    await split.page.evaluate(() => (document.querySelector(".adde-menu") as HTMLElement).showPopover());
    await split.page.waitForTimeout(300);
    reportOffsets(prefix, MENU_PAIRS, await measure(split.page, helper, MENU_PAIRS, variant.dpr, shot("menu-measure")));
    await split.page.locator(".adde-menu").screenshot({ path: shot("menu") });
    await split.context.close();

    const copy = await openApplePage(browser, variant, "/tutorials/develop-in-swift/test-your-app");
    reportOffsets(prefix, COPY_PAIRS, await measure(copy.page, helper, COPY_PAIRS, variant.dpr, shot("copy-row-measure")));
    await checkRowFits(copy.page, prefix, shot("copy-row"));
    await copy.context.close();

    if (variant.width === 320) continue;
    const popupContext = await browser.newContext({
      colorScheme: variant.scheme,
      viewport: { width: 280, height: 360 },
      deviceScaleFactor: variant.dpr,
    });
    await popupContext.addInitScript((manifest) => {
      Object.assign(globalThis, { browser: { runtime: { id: "ui-check", getManifest: () => manifest } } });
    }, manifest);
    const popup = await popupContext.newPage();
    await popup.goto(`${server.url}popup.html`, { waitUntil: "domcontentloaded" });
    await popup.waitForSelector("#name:not(:empty)");
    await popup.evaluate(() => document.fonts.ready);
    reportOffsets(prefix, POPUP_PAIRS, await measure(popup, helper, POPUP_PAIRS, variant.dpr, shot("popup-measure")));
    for (const name of ["Open Apple Developer Docs (opens in a new tab)", "View source on GitHub (opens in a new tab)"]) {
      const count = await popup.getByRole("link", { name, exact: true }).count();
      report(`${prefix} popup link named "${name}"`, count === 1, `${count} found`);
    }
    await popup.screenshot({ path: shot("popup"), fullPage: true });
    if (variant.dpr === 2) {
      await checkStates(popup, `${prefix} popup docs link`, "#docs-link");
      await checkStates(popup, `${prefix} popup source link`, "#source-link");
      await popup.hover("#docs-link");
      await popup.waitForTimeout(300);
      await popup.screenshot({ path: shot("popup-hover"), fullPage: true });
      await popup.mouse.move(0, 0);
      await popup.focus("#docs-link");
      await popup.waitForTimeout(300);
      await popup.screenshot({ path: shot("popup-focus"), fullPage: true });
    }
    await popupContext.close();
  }

  if (engineName === "chromium") {
    const forced = await browser.newContext({ forcedColors: "active", viewport: { width: 280, height: 360 }, deviceScaleFactor: 2 });
    await forced.addInitScript((manifest) => {
      Object.assign(globalThis, { browser: { runtime: { id: "ui-check", getManifest: () => manifest } } });
    }, manifest);
    const page = await forced.newPage();
    await page.goto(`${server.url}popup.html`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#name:not(:empty)");
    await page.hover("#docs-link");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, "chromium-forced-colors-popup-hover.png"), fullPage: true });
    await forced.close();
  }

  await browser.close();
}

server.stop(true);
console.log(failed ? "UI_CHECK_FAILED" : "UI_CHECK_PASSED");
process.exit(failed ? 1 : 0);
