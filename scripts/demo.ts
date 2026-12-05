import { chromium, type BrowserContext } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const extensionPath = path.resolve(".output/chrome-mv3");
const template = readFileSync("docs/demo/composition.html", "utf8");
const CROP = { width: 800, height: 450, left: 40, top: 66 };
const scenes = {
  apple: "https://developer.apple.com/documentation/swiftui/declaring-a-custom-view",
  generated: "https://developer.apple.com/tutorials/develop-in-swift/test-your-app",
};

/**
 * Escapes text for HTML.
 *
 * @param text - Plain text.
 * @returns The text with `&`, `<` and `>` escaped.
 */
const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Marks up Markdown source for the composition: the header comment in the accent color, and syntax marks muted.
 *
 * @param markdown - The text that the extension wrote to the clipboard.
 * @returns HTML lines for the first 40 lines of the text.
 */
const highlight = (markdown: string): string[] => {
  let inHeader = false;
  return markdown
    .split("\n")
    .slice(0, 40)
    .map((line) => {
      if (line.startsWith("<!--")) inHeader = true;
      const html = escape(line);
      const done = inHeader ? `<span class="c">${html}</span>` : html
        .replace(/^(#{1,6} |&gt; |\s*[-*] |\s*\d+\. )/, '<span class="m">$1</span>')
        .replace(/(\*\*|`+)/g, '<span class="m">$1</span>');
      if (line.includes("-->")) inHeader = false;
      return done || " ";
    });
};

/** One pointer step of a scene: the element to point at, and whether to click it. */
interface Step {
  selector: string;
  click: boolean;
}

/** The captured data of one scene, which the composition reads. */
interface Scene {
  states: number;
  targets: { x: number; y: number }[];
  lines: string[];
  chars: number;
}

/**
 * Captures each state of one page from the real extension, with the clipboard text and the cursor targets.
 *
 * @param context - A browser context with the extension loaded.
 * @param scheme - `light` or `dark`, for the file names.
 * @param name - The scene name.
 * @param url - The live page.
 * @param steps - Selectors to hover or click, in order. Each step saves one PNG.
 * @returns The scene data for the composition.
 */
async function captureScene(context: BrowserContext, scheme: string, name: string, url: string, steps: Step[]): Promise<Scene> {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.bringToFront();
  const row = await (await page.waitForSelector(".adde-button-row .adde-button", { timeout: 20000 })).evaluate(
    (button) => button.closest(".adde-button-row")!.getBoundingClientRect().toJSON() as DOMRect
  );
  const clip = { x: row.x - CROP.left, y: row.y - CROP.top, width: CROP.width, height: CROP.height };
  const out = `docs/demo/build/${scheme}`;
  const shot = async (index: number) => page.screenshot({ path: `${out}/${name}-${index}.png`, clip });
  await page
    .waitForFunction(() => [...document.images].every((image) => image.complete), null, { timeout: 15000 })
    .catch(() => {});
  await page.mouse.move(1270, 710);
  await page.waitForTimeout(1500);
  await shot(0);
  const targets: Scene["targets"] = [];
  for (const [index, { selector, click }] of steps.entries()) {
    const box = (await page.locator(selector).boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    targets.push({ x: x - clip.x, y: y - clip.y });
    await page.mouse.move(x, y, { steps: 8 });
    if (click) {
      await page.mouse.down();
      await page.mouse.up();
    }
    await page.waitForTimeout(click && selector.includes("toggle") ? 350 : 500);
    if (index === steps.length - 1) {
      await page.waitForFunction(() => document.querySelector(".adde-status")?.textContent === "Copied");
    }
    await shot(index + 1);
  }
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  await page.close();
  return { states: steps.length + 1, targets, lines: highlight(markdown), chars: markdown.length };
}

for (const scheme of ["light", "dark"] as const) {
  mkdirSync(`docs/demo/build/${scheme}`, { recursive: true });
  const context = await chromium.launchPersistentContext("", {
    headless: false,
    colorScheme: scheme,
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    args: ["--headless=new", "--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://developer.apple.com" });
  const data = {
    scheme,
    apple: await captureScene(context, scheme, "apple", scenes.apple, [
      { selector: ".adde-split-toggle", click: true },
      { selector: ".adde-menu button", click: false },
      { selector: ".adde-menu button", click: true },
    ]),
    generated: await captureScene(context, scheme, "generated", scenes.generated, [
      { selector: ".adde-button-row button.adde-button", click: false },
      { selector: ".adde-button-row button.adde-button", click: true },
    ]),
  };
  await context.close();
  writeFileSync(`docs/demo/build/${scheme}/index.html`, template.replace("/*CAPTURE*/ null", JSON.stringify(data)));
  console.log(`${scheme}: apple ${data.apple.chars} chars, generated ${data.generated.chars} chars`);
}

/**
 * Runs a command and stops the script when it fails.
 *
 * @param command - The program and its arguments.
 * @throws Error when the command exits with a status that is not 0.
 */
const run = (command: string[]): void => {
  const result = Bun.spawnSync(command, { stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`${command.join(" ")} exited with ${result.exitCode}`);
};

for (const scheme of ["light", "dark"]) {
  const build = `docs/demo/build/${scheme}`;
  run(["bunx", "--bun", "hyperframes", "render", build, "-o", `${build}.mp4`, "-f", "30", "-q", "delivery", "--chroma-subsampling", "444", "--workers", "3", "--quiet"]);
  run(["ffmpeg", "-v", "error", "-y", "-i", `${build}.mp4`, "-vf", "fps=15,scale=830:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-loop", "0", `docs/images/demo-${scheme}.gif`]);
  run(["ffmpeg", "-v", "error", "-y", "-ss", "2.3", "-i", `${build}.mp4`, "-frames:v", "1", "-vf", "scale=830:-1:flags=lanczos", `docs/images/demo-${scheme}.png`]);
}
