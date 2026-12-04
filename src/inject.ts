/** The alternate URLs for a button row, where a `null` URL has no button. */
export interface ButtonLinks {
  markdownUrl: string | null;
  jsonUrl: string | null;
}

const ROW_CLASS = "adde-button-row";
const BUTTON_CLASS = "adde-button";

/**
 * Finds the element that the button row goes directly before.
 *
 * @param root - The document, or a subtree of it, to search.
 * @returns The anchor element, or `null` if the page has no known shape.
 */
export const findAnchor = (root: ParentNode): Element | null =>
  root.querySelector("#app-main .documentation-hero__content > .topictitle") ??
  root.querySelector("#app-main h1");

/**
 * Builds a detached button row with one link for each available alternate.
 *
 * @param links - The alternate URLs. A `null` URL omits its button.
 * @returns A `<div>` with zero, one or two `<a>` buttons.
 */
export function buildButtonRow(links: ButtonLinks): HTMLElement {
  const row = document.createElement("div");
  row.className = ROW_CLASS;

  if (links.markdownUrl) {
    row.appendChild(buildButton(links.markdownUrl, "Markdown"));
  }
  if (links.jsonUrl) {
    row.appendChild(buildButton(links.jsonUrl, "JSON"));
  }

  return row;
}

/** Builds one button as an `<a>` link that opens in a new tab. */
function buildButton(url: string, label: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.className = BUTTON_CLASS;
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = label;
  return link;
}

/**
 * Mounts a button row before the anchor element and replaces any
 * row that is already there.
 *
 * @param root - The document to mount into.
 * @param row - A row from {@link buildButtonRow}.
 */
export function mountButtonRow(root: ParentNode, row: HTMLElement): void {
  removeButtonRow(root);
  findAnchor(root)?.before(row);
}

/** Removes the mounted button row, if there is one. */
export const removeButtonRow = (root: ParentNode): void =>
  root.querySelector(`.${ROW_CLASS}`)?.remove();
