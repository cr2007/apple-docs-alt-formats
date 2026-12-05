import { renderNodeToMarkdown } from "../src/docc-markdown";
import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";

const ORIGIN = "https://developer.apple.com";

const CORPUS = [
  "/documentation/swiftui/declaring-a-custom-view",
  "/documentation/safariservices/running-your-safari-web-extension",
  "/documentation/uikit/about-app-development-with-uikit",
  "/documentation/xcode/creating-an-xcode-project-for-an-app",
  "/documentation/swiftdata/preserving-your-apps-model-data-across-launches",
  "/documentation/foundation/encoding-and-decoding-custom-types",
  "/documentation/coredata/setting-up-a-core-data-stack",
  "/documentation/visionos/creating-your-first-visionos-app",
  "/documentation/storekit/testing-in-app-purchases-with-sandbox",
  "/documentation/combine/receiving-and-handling-events-with-combine",
  "/documentation/swift/choosing-between-structures-and-classes",
  "/documentation/healthkit/setting-up-healthkit",
  "/documentation/avfoundation/requesting-authorization-to-capture-and-save-media",
  "/documentation/corelocation/requesting-authorization-to-use-location-services",
  "/documentation/usernotifications/asking-permission-to-use-notifications",
  "/documentation/widgetkit/creating-a-widget-extension",
  "/documentation/testing/migratingfromxctest",
  "/documentation/security/storing-keys-in-the-keychain",
  "/documentation/cloudkit/designing-and-creating-a-cloudkit-database",
  "/documentation/metal/setting-up-a-command-structure",
  "/tutorials/develop-in-swift/add-depth-to-your-app",
  "/tutorials/swiftui/building-lists-and-navigation",
  "/tutorials/swiftui-concepts/adjusting-the-space-between-views",
  "/tutorials/sample-apps/aboutme",
  "/tutorials/app-dev-training/adding-and-deleting-reminders",
];

/**
 * A run of lines that differ between Apple's file and the generated file.
 *
 * @see {@link diff}
 */
interface Hunk {
  apple: string[];
  mine: string[];
}

/**
 * Waits the given number of milliseconds.
 *
 * @param ms - The wait in milliseconds.
 * @returns A promise that resolves after the wait.
 */
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches a URL as text, then waits 150 ms so that the requests stay slow.
 *
 * @param url - The absolute URL.
 * @returns The response body.
 * @throws Error when the response status is not OK, or the network fails.
 * @see {@link sleep}
 */
const fetchText = async (url: string): Promise<string> => {
  const response = await fetch(url);
  await sleep(150);
  if (!response.ok) {
    throw new Error(`${response.status} ${url}`);
  }
  return response.text();
};

/**
 * Removes the header comment and the blank lines after it.
 *
 * @param markdown - Apple's file or the generated file.
 * @returns The lines after the header comment.
 */
const stripHeader = (markdown: string): string[] =>
  markdown.replace(/^<!--[\s\S]*?-->\n*/, "").split("\n");

/**
 * Returns the runs of lines that differ, from a longest common subsequence of the two files.
 *
 * @param apple - The lines of Apple's file.
 * @param mine - The lines of the generated file.
 * @returns The number of equal lines and each run of different lines.
 */
const diff = (apple: string[], mine: string[]): { equal: number; hunks: Hunk[] } => {
  const rows = apple.length + 1;
  const cols = mine.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = apple.length - 1; i >= 0; i -= 1) {
    for (let j = mine.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] =
        apple[i] === mine[j]
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const hunks: Hunk[] = [];
  let open: Hunk | undefined;
  let i = 0;
  let j = 0;
  while (i < apple.length || j < mine.length) {
    if (i < apple.length && j < mine.length && apple[i] === mine[j]) {
      open = undefined;
      i += 1;
      j += 1;
      continue;
    }
    if (!open) {
      open = { apple: [], mine: [] };
      hunks.push(open);
    }
    if (j >= mine.length || (i < apple.length && table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!)) {
      open.apple.push(apple[i]!);
      i += 1;
    } else {
      open.mine.push(mine[j]!);
      j += 1;
    }
  }
  return { equal: table[0]!, hunks };
};

/**
 * Collapses whitespace so that a soft break and a space compare equal.
 *
 * @param lines - Lines of Markdown.
 * @returns The lines on one line, with single spaces.
 */
const flat = (lines: string[]): string => lines.join(" ").replace(/\s+/g, " ").trim();

/**
 * Removes Markdown backslash escapes.
 *
 * @param text - Markdown text.
 * @returns The text without a backslash before punctuation.
 */
const unescape = (text: string): string => text.replace(/\\([!-/:-@[-`{-~])/g, "$1");

/**
 * Names the kind of a difference.
 *
 * @param hunk - A run of different lines.
 * @returns A short name that groups the difference with others of its kind.
 * @see {@link flat}
 * @see {@link unescape}
 */
const classify = ({ apple, mine }: Hunk): string => {
  const a = flat(apple);
  const m = flat(mine);
  if (apple.length === 0 && mine.some((line) => line.startsWith("## "))) {
    return "section that Apple omits: assessments or call to action";
  }
  if (
    apple.some((line) => /> {4,}\w[\w ]*:/.test(line)) ||
    (apple.length === 0 && mine.every((line) => !line || line.startsWith(">")))
  ) {
    return "aside that Apple indents as code, a block quote here";
  }
  if (apple.length === 1 && mine.length === 1 && /^`{3,}$/.test(apple[0]!) && /^`{3,}\S+$/.test(mine[0]!)) {
    return "code fence language from JSON syntax";
  }
  if (a === "## Discussion" && m === "## Overview") {
    return "Overview heading from JSON, Discussion in Apple";
  }
  if (a === m) {
    return "line breaks or trailing spaces";
  }
  if (unescape(a) === unescape(m)) {
    return "escape that Apple does not write";
  }
  if (a.replace(/~dark|@\dx/g, "") === m.replace(/~dark|@\dx/g, "")) {
    return "image or video variant";
  }
  if (/<doc:\/\/|\]\(doc:\/\//.test(a)) {
    return "link that Apple leaves as doc://, resolved here";
  }
  if (a.replace(/\[[^\]]*\]\(/g, "](") === m.replace(/\[[^\]]*\]\(/g, "](")) {
    return "link text: the reference title here, a path component in Apple";
  }
  if (apple.length === 0) {
    return "only generated: a See Also group title, or a link that Apple drops from a list";
  }
  if (mine.length === 0) {
    return "only Apple";
  }
  return "other";
};

/**
 * Fetches each corpus page, converts its JSON, and prints how the result compares with Apple's Markdown.
 *
 * @returns A promise that resolves when the report is printed; `--all` also prints each difference.
 * @throws Error when a page cannot be fetched.
 * @see {@link renderNodeToMarkdown}
 * @see {@link classify}
 */
const main = async (): Promise<void> => {
  const kinds = new Map<string, { count: number; example: Hunk; page: string }>();
  let totalEqual = 0;
  let totalLines = 0;
  let exact = 0;
  for (const path of CORPUS) {
    const jsonUrl = `${ORIGIN}${getJsonUrl(path)}`;
    const json: unknown = JSON.parse(await fetchText(jsonUrl));
    const apple = stripHeader(await fetchText(`${ORIGIN}${getMarkdownUrl(path)}`));
    const mine = stripHeader(renderNodeToMarkdown(json, jsonUrl));
    const { equal, hunks } = diff(apple, mine);
    const lines = Math.max(apple.length, mine.length);
    totalEqual += equal;
    totalLines += lines;
    exact += hunks.length === 0 ? 1 : 0;
    console.log(`${hunks.length === 0 ? "yes" : "no "} ${((100 * equal) / lines).toFixed(1).padStart(5)}% ${path}`);
    for (const hunk of hunks) {
      const kind = classify(hunk);
      if (process.argv.includes("--all")) {
        console.log(`  [${kind}]\n${hunk.apple.map((line) => `  - ${line}`).concat(hunk.mine.map((line) => `  + ${line}`)).join("\n")}`);
      }
      const entry = kinds.get(kind);
      kinds.set(kind, { count: (entry?.count ?? 0) + 1, example: entry?.example ?? hunk, page: entry?.page ?? path });
    }
  }
  console.log(`\nTotal: ${exact}/${CORPUS.length} exact, ${((100 * totalEqual) / totalLines).toFixed(1)}% equal lines\n`);
  for (const [kind, { count, example, page }] of [...kinds].sort((a, b) => b[1].count - a[1].count)) {
    console.log(`${count} x ${kind} (${page})`);
    example.apple.slice(0, 4).forEach((line) => console.log(`  - ${line.slice(0, 160)}`));
    example.mine.slice(0, 4).forEach((line) => console.log(`  + ${line.slice(0, 160)}`));
  }
};

await main();
