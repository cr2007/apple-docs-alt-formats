import { chromium } from "playwright";
import path from "node:path";
import process from "node:process";

const extensionPath = path.resolve(".output/chrome-mv3");

const pages = [
  {
    name: "documentation page (has markdown and json)",
    url: "https://developer.apple.com/documentation/swiftui/view",
    expectButtons: ["Markdown", "JSON"],
  },
  {
    name: "design page (has markdown and json)",
    url: "https://developer.apple.com/design/human-interface-guidelines",
    expectButtons: ["Markdown", "JSON"],
  },
  {
    name: "tutorial article page (json only, it has no markdown)",
    url: "https://developer.apple.com/tutorials/develop-in-swift/test-your-app",
    expectButtons: ["Copy as Markdown", "JSON"],
  },
  {
    name: "non-matching page (no buttons)",
    url: "https://developer.apple.com/support/",
    expectButtons: [],
  },
  {
    name: "documentation page that does not exist (no buttons)",
    url: "https://developer.apple.com/documentation/doesnotexist123/nope",
    expectButtons: [],
  },
  {
    name: "design page with a trailing slash (has markdown and json)",
    url: "https://developer.apple.com/design/human-interface-guidelines/",
    expectButtons: ["Markdown", "JSON"],
  },
];

let failed = false;

for (const colorScheme of ["light", "dark"]) {
  const context = await chromium.launchPersistentContext("", {
    headless: false,
    colorScheme,
    args: [
      "--headless=new",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  for (const check of pages) {
    const page = await context.newPage();
    await page.goto(check.url, { waitUntil: "domcontentloaded", timeout: 30000 });

    if (check.expectButtons.length > 0) {
      await page
        .waitForSelector(".adde-button-row a", { timeout: 15000 })
        .catch(() => {});
    } else {
      await page.waitForTimeout(3000);
    }

    const hrefs = await page.$$eval(".adde-button-row a.adde-button", (as) =>
      as.map((a) => a.getAttribute("href"))
    );
    const labels = await page.$$eval(
      ".adde-button-row :is(a, button).adde-button:not(.adde-split-toggle)",
      (buttons) => buttons.map((button) => button.textContent)
    );

    const ok = JSON.stringify(labels) === JSON.stringify(check.expectButtons);
    console.log(
      `[${colorScheme}] ${check.name}: expected ${JSON.stringify(check.expectButtons)}, found ${JSON.stringify(labels)}. ${ok ? "PASS" : "FAIL"}`
    );
    if (hrefs.length > 0) {
      console.log(`  hrefs: ${JSON.stringify(hrefs)}`);
    }
    if (!ok) {
      failed = true;
    }

    await page.screenshot({
      path: `verify-${colorScheme}-${check.name.replace(/[^a-z0-9]+/gi, "-")}.jpg`,
      type: "jpeg",
      quality: 70,
    });
    await page.close();
  }

  if (colorScheme === "light") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: "https://developer.apple.com",
    });
    const report = (name, pass, detail) => {
      console.log(`[copy] ${name}: ${detail}. ${pass ? "PASS" : "FAIL"}`);
      if (!pass) {
        failed = true;
      }
    };
    const copied = async (page) => {
      await page.waitForFunction(
        () => document.querySelector(".adde-status")?.textContent !== "",
        null,
        { timeout: 15000 }
      );
      const status = await page.textContent(".adde-status");
      return { status, text: await page.evaluate(() => navigator.clipboard.readText()) };
    };

    const article = await context.newPage();
    await article.goto("https://developer.apple.com/tutorials/develop-in-swift/test-your-app", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await article.bringToFront();
    const copyButton = article.locator(".adde-button-row button.adde-button");
    await copyButton.waitFor({ timeout: 15000 });
    await copyButton.hover();
    const shownAfter = await article.evaluate(async () => {
      const tip = document.querySelector(".adde-tip");
      const start = performance.now();
      while (performance.now() - start < 1000) {
        if (getComputedStyle(tip).visibility === "visible" && Number(getComputedStyle(tip).opacity) > 0) {
          return Math.round(performance.now() - start);
        }
        await new Promise(requestAnimationFrame);
      }
      return null;
    });
    report("tooltip on hover", shownAfter !== null && shownAfter <= 350, `visible after ${shownAfter} ms (limit 350)`);
    await article.waitForTimeout(400);
    const onTop = await article.evaluate(() => {
      const tip = document.querySelector(".adde-tip");
      const box = tip.getBoundingClientRect();
      return tip.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
    report("tooltip not covered or clipped", onTop, `tooltip is the top element at its center: ${onTop}`);
    await article.screenshot({ path: "verify-light-tooltip.jpg", type: "jpeg", quality: 80 });
    await article.keyboard.press("Escape");
    await article.waitForTimeout(150);
    const dismissed = await article.evaluate(
      () => getComputedStyle(document.querySelector(".adde-tip")).visibility === "hidden"
    );
    report("tooltip closes on Escape", dismissed, `hidden: ${dismissed}`);
    await copyButton.click();
    const generated = await copied(article);
    const marker =
      "<!-- Generated by Apple DevDocs from https://developer.apple.com/tutorials/data/tutorials/develop-in-swift/test-your-app.json.";
    report(
      "copy built from JSON",
      generated.status === "Copied" && generated.text.startsWith(marker),
      `status "${generated.status}", ${generated.text.length} chars, first line ${JSON.stringify(generated.text.split("\n")[0].slice(0, 70))}`
    );
    await article.close();

    const documentation = await context.newPage();
    await documentation.goto("https://developer.apple.com/documentation/swiftui/view", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await documentation.bringToFront();
    const toggle = documentation.locator(".adde-split-toggle");
    await toggle.waitFor({ timeout: 15000 });
    await toggle.click();
    const placement = await documentation.evaluate(() => {
      const menu = document.querySelector(".adde-menu");
      const group = document.querySelector(".adde-split").getBoundingClientRect();
      const box = menu.getBoundingClientRect();
      return {
        open: menu.matches(":popover-open"),
        below: box.top >= group.bottom && box.top - group.bottom < 12,
        aligned: Math.abs(box.left - group.left) < 2,
      };
    });
    report(
      "menu opens below the split button",
      placement.open && placement.below && placement.aligned,
      JSON.stringify(placement)
    );
    await documentation.screenshot({ path: "verify-light-menu.jpg", type: "jpeg", quality: 80 });
    await documentation.locator(".adde-menu button").click();
    const apple = await copied(documentation);
    const expected = await documentation.evaluate(async () => (await fetch("/documentation/swiftui/view.md")).text());
    const closed = await documentation.evaluate(() => !document.querySelector(".adde-menu").matches(":popover-open"));
    report(
      "menu copies Apple's Markdown",
      apple.status === "Copied" && apple.text === expected && closed,
      `status "${apple.status}", ${apple.text.length} chars, equal to the .md file: ${apple.text === expected}, menu closed: ${closed}`
    );
    await documentation.close();

    const page = await context.newPage();
    let checks = 0;
    page.on("request", (request) => {
      if (request.method() === "HEAD" || request.headers()["range"]) {
        checks++;
      }
    });
    await page.goto("https://developer.apple.com/documentation/swiftui/view", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    for (let step = 0; step <= 3; step++) {
      if (step > 0) {
        await page.locator('#app-main a[href^="/documentation/swiftui/"]').nth(step * 3).click();
      }
      const ok = await page
        .waitForFunction(
          () =>
            document.querySelector(".adde-button-row a")?.getAttribute("href") ===
            `${location.pathname}.md`,
          null,
          { timeout: 15000 }
        )
        .then(() => true, () => false);
      await page.waitForTimeout(3000);
      const pathname = new URL(page.url()).pathname;
      const pass = ok && checks === 2;
      console.log(
        `[in-page navigation ${step}] ${pathname}: row matches the page: ${ok}, existence checks: ${checks} (expected 2). ${pass ? "PASS" : "FAIL"}`
      );
      if (!pass) {
        failed = true;
      }
      checks = 0;
    }
    await page.close();
  }

  await context.close();
}

if (failed) {
  console.log("VERIFY_FAILED");
  process.exit(1);
}
console.log("VERIFY_PASSED");
