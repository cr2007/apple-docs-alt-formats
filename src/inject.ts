import { renderNodeToMarkdown } from "./docc-markdown";

/**
 * The alternate URLs for a button row, where a `null` URL has no button.
 *
 * @see {@link buildButtonRow}
 */
export interface ButtonLinks {
  markdownUrl: string | null;
  jsonUrl: string | null;
}

const ROW_CLASS = "adde-button-row";
const BUTTON_CLASS = "adde-button";
const MENU_ID = "adde-markdown-menu";
const TIP_ID = "adde-copy-tip";
const TIP_TEXT = "Apple publishes no Markdown for this page. This copy is built from the page's JSON.";
const SVG_NS = "http://www.w3.org/2000/svg";

/** The icon of each button kind: the Markdown mark (CC0, Dustin Curtis), two sheets for copy, and braces for JSON. */
type IconName = "markdown" | "copy" | "json";

/**
 * Finds the element that the button row goes directly before.
 *
 * @param root - The document, or a subtree of it, to search.
 * @returns The anchor element, or `null` if the page has no known shape.
 * @see {@link mountButtonRow}, {@link isButtonRowMounted}
 */
export const findAnchor = (root: ParentNode): Element | null =>
  root.querySelector("#app-main .documentation-hero__content > .topictitle") ??
  root.querySelector("#app-main h1");

/**
 * Builds a detached button row for the available alternates.
 *
 * @param links - The alternate URLs. A `null` URL omits its button.
 * @returns A `<div>` with a Markdown split button, or a "Copy as Markdown" button when only JSON exists, and a JSON link. It is empty when both URLs are `null`.
 * @throws TypeError if `links.jsonUrl` is not a valid URL relative to the page.
 * @see {@link mountButtonRow}, {@link copyMarkdown}, docs/adr/0004-markdown-from-docc-json.md
 */
export function buildButtonRow(links: ButtonLinks): HTMLElement {
  const row = element("div", ROW_CLASS);
  const status = element("span", "adde-status");
  status.setAttribute("role", "status");

  if (links.markdownUrl) {
    const markdownUrl = links.markdownUrl;
    row.append(buildMarkdownSplit(markdownUrl, () => fetchText(markdownUrl), status));
  } else if (links.jsonUrl) {
    const jsonUrl = new URL(links.jsonUrl, location.href).href;
    row.append(
      buildCopyButton(
        () => fetchText(jsonUrl).then((text) => renderNodeToMarkdown(JSON.parse(text), jsonUrl)),
        status
      )
    );
  }
  if (links.jsonUrl) {
    row.append(buildLink(links.jsonUrl, "JSON", BUTTON_CLASS, "json"));
  }
  if (row.childElementCount > 0) {
    row.append(status);
  }

  return row;
}

/**
 * Builds the Markdown link and a menu toggle that offers "Open Markdown" and "Copy as Markdown".
 *
 * @param url - The Markdown URL, for the link and the menu.
 * @param source - Gets Apple's Markdown text for the copy item.
 * @param status - The row's status element for the copy result.
 * @returns A `role="group"` element with the link, the toggle and its popover menu.
 * @see {@link copyMarkdown}, {@link placeMenu}
 */
function buildMarkdownSplit(url: string, source: () => Promise<string>, status: HTMLElement): HTMLElement {
  const group = element("div", "adde-split");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Markdown");

  const toggle = element("button", `${BUTTON_CLASS} adde-split-toggle`);
  toggle.type = "button";
  toggle.setAttribute("popovertarget", MENU_ID);
  toggle.setAttribute("aria-label", "More Markdown options");

  const menu = element("div", "adde-menu");
  menu.id = MENU_ID;
  menu.setAttribute("popover", "");
  const open = buildLink(url, "Open Markdown", "adde-menu-item", "markdown");
  const copy = element("button", "adde-menu-item");
  copy.type = "button";
  copy.append(icon("copy"), labelText("Copy as Markdown"));
  open.addEventListener("click", () => menu.hidePopover());
  copy.addEventListener("click", () => {
    void copyMarkdown(source, status);
    menu.hidePopover();
  });
  menu.addEventListener("toggle", () => placeMenu(menu, group));
  menu.append(open, copy);

  group.append(buildLink(url, "Markdown", BUTTON_CLASS, "markdown"), toggle, menu);
  return group;
}

/**
 * Builds the "Copy as Markdown" button and its tooltip, for a page that has JSON but no Markdown.
 *
 * @param source - Gets the Markdown text built from the page JSON.
 * @param status - The row's status element for the copy result.
 * @returns A `<span>` with the button and its `role="tooltip"` element. `Escape` hides the tooltip.
 * @see {@link copyMarkdown}
 */
function buildCopyButton(source: () => Promise<string>, status: HTMLElement): HTMLElement {
  const wrapper = element("span", "adde-tip-anchor");
  const button = element("button", BUTTON_CLASS);
  button.type = "button";
  button.append(icon("copy"), labelText("Copy as Markdown"));
  button.setAttribute("aria-describedby", TIP_ID);
  button.addEventListener("click", () => void copyMarkdown(source, status));

  const tip = element("span", "adde-tip");
  tip.id = TIP_ID;
  tip.setAttribute("role", "tooltip");
  tip.textContent = TIP_TEXT;

  const onKey = (event: KeyboardEvent) => {
    if (!tip.isConnected) return document.removeEventListener("keydown", onKey);
    if (event.key === "Escape") tip.dataset.dismissed = "";
  };
  document.addEventListener("keydown", onKey);
  const undismiss = () => delete tip.dataset.dismissed;
  wrapper.addEventListener("pointerleave", undismiss);
  button.addEventListener("blur", undismiss);

  wrapper.append(button, tip);
  return wrapper;
}

/**
 * Positions the open menu below its group from script, for browsers without CSS anchor positioning.
 *
 * @param menu - The popover menu. A closed menu is not changed.
 * @param group - The split button group to place the menu under.
 */
function placeMenu(menu: HTMLElement, group: HTMLElement): void {
  if (!menu.matches(":popover-open") || CSS.supports("position-area", "block-end")) return;
  const box = group.getBoundingClientRect();
  Object.assign(menu.style, { position: "absolute", inset: "auto", margin: "0", top: `${box.bottom + scrollY + 4}px`, left: `${box.left + scrollX}px` });
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Writes Markdown to the clipboard and reports the result in the row's status element.
 *
 * @param source - Gets the Markdown text. It runs after the click, so the write takes a promise to keep the click's user activation.
 * @param status - The `role="status"` element that shows "Copied" or "Copy failed" for 2 s.
 * @returns A promise that resolves after the status is set. It never rejects: a failure shows "Copy failed".
 * @see {@link buildButtonRow}
 */
export async function copyMarkdown(source: () => Promise<string>, status: HTMLElement): Promise<void> {
  const text = source();
  let ok = true;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) }),
    ]);
  } catch {
    ok = await text.then((value) => navigator.clipboard.writeText(value)).then(() => true, () => false);
  }
  clearTimeout(statusTimer);
  status.textContent = ok ? "Copied" : "Copy failed";
  statusTimer = setTimeout(() => (status.textContent = ""), 2000);
}

/**
 * Fetches a same-site URL and returns its body.
 *
 * @param url - An absolute URL, or a path relative to the page.
 * @returns The response body as text.
 * @throws Error when the response status is not OK, or a network error from `fetch`.
 */
const fetchText = async (url: string): Promise<string> => {
  const response = await fetch(new URL(url, location.href));
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
};

/**
 * Builds an `<a>` link that opens in a new tab.
 *
 * @param url - The link target.
 * @param label - The visible text, which is also the accessible name.
 * @param className - The class for the link.
 * @param iconName - The icon before the label.
 * @returns The link, with `target="_blank"` and `rel="noopener"`.
 * @see {@link icon}
 */
function buildLink(url: string, label: string, className: string, iconName: IconName): HTMLAnchorElement {
  const link = element("a", className);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.append(icon(iconName), labelText(label));
  return link;
}

/**
 * Builds a decorative icon that takes the text color, so hover and dark mode apply to it.
 *
 * @param name - The icon to build.
 * @returns An `aria-hidden` element. The JSON braces come from CSS, so the element has no text.
 * @see src/styles.css (`.adde-icon`)
 */
function icon(name: IconName): Element {
  if (name === "json") {
    const braces = element("span", "adde-icon adde-icon-json");
    braces.setAttribute("aria-hidden", "true");
    return braces;
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  const paths =
    name === "markdown"
      ? [
          "m15 10c-2.76 0-5 2.24-5 5v98c0 2.76 2.24 5 5 5h178c2.76 0 5-2.24 5-5v-98c0-2.76-2.24-5-5-5zm-15 5c0-8.28 6.72-15 15-15h178c8.28 0 15 6.72 15 15v98c0 8.28-6.72 15-15 15h-178c-8.28 0-15-6.72-15-15z",
          "m30 98v-68h20l20 25 20-25h20v68h-20v-39l-20 25-20-25v39zm125 0-30-33h20v-35h20v35h20z",
        ]
      : [
          "M7.25 1.25h5.5a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-5.5a2 2 0 0 1-2-2v-6.5a2 2 0 0 1 2-2z",
          "M3.5 4.5h-.25a2 2 0 0 0-2 2v6.25a2 2 0 0 0 2 2h6.5a2 2 0 0 0 2-2v-.25",
        ];
  svg.setAttribute("class", `adde-icon adde-icon-${name}`);
  svg.setAttribute("viewBox", name === "markdown" ? "0 0 208 128" : "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/**
 * Builds the visible text of a button, link or menu item.
 *
 * @param text - The text, which is also the accessible name.
 * @returns A `<span class="adde-label">` with the text.
 * @see docs/adr/0005-center-icons-on-the-cap-height.md
 */
const labelText = (text: string): HTMLSpanElement => Object.assign(element("span", "adde-label"), { textContent: text });

/**
 * Creates an element with a class name.
 *
 * @param tag - The HTML tag name.
 * @param className - The class for the element.
 * @returns The new, detached element.
 */
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(tag), { className });

/**
 * Mounts a button row before the anchor element and replaces any
 * row that is already there.
 *
 * @param root - The document to mount into.
 * @param row - A row from {@link buildButtonRow}.
 * @see {@link findAnchor}, {@link removeButtonRow}
 */
export function mountButtonRow(root: ParentNode, row: HTMLElement): void {
  removeButtonRow(root);
  findAnchor(root)?.before(row);
}

/**
 * Tells if a button row is mounted directly before the anchor element.
 *
 * @param root - The document to check.
 * @returns `true` if a row is in place, so a refresh can keep it.
 * @see docs/adr/0002-refresh-on-every-dom-change.md
 */
export const isButtonRowMounted = (root: ParentNode): boolean =>
  findAnchor(root)?.previousElementSibling?.classList.contains(ROW_CLASS) ?? false;

/**
 * Removes the mounted button row, if there is one.
 *
 * @param root - The document to remove the row from.
 */
export const removeButtonRow = (root: ParentNode): void =>
  root.querySelector(`.${ROW_CLASS}`)?.remove();
