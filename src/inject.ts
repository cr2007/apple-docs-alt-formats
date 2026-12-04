/** The alternate URLs for a button row, where a `null` URL has no button. */
export interface ButtonLinks {
  markdownUrl: string | null;
  jsonUrl: string | null;
}

const ROW_ID_AND_CLASS = "adde-button-row";
const BUTTON_CLASS = "adde-button";
const MARKDOWN_BUTTON_ID = "adde-button-markdown";
const JSON_BUTTON_ID = "adde-button-json";

/**
 * Finds the element that the button row goes directly before.
 *
 * @param root - The document, or a subtree of it, to search.
 * @returns The anchor element, or `null` if the page has no known shape.
 */
export function findAnchor(root: ParentNode): Element | null {
  const heroContent = root.querySelector(
    "#app-main .documentation-hero__content"
  );
  if (heroContent) {
    const topicTitle = heroContent.querySelector(":scope > .topictitle");
    if (topicTitle) {
      return topicTitle;
    }
    return heroContent.firstElementChild ?? heroContent;
  }
  return root.querySelector("#app-main h1");
}

/**
 * Builds a detached button row with one link for each available alternate.
 *
 * @param links - The alternate URLs. A `null` URL omits its button.
 * @param doc - The document that creates the elements.
 * @returns A `<div>` with zero, one or two `<a>` buttons.
 */
export function buildButtonRow(
  links: ButtonLinks,
  doc: Document
): HTMLElement {
  const row = doc.createElement("div");
  row.id = ROW_ID_AND_CLASS;
  row.className = ROW_ID_AND_CLASS;

  if (links.markdownUrl) {
    row.appendChild(
      buildButton(links.markdownUrl, "Markdown", MARKDOWN_BUTTON_ID, doc)
    );
  }
  if (links.jsonUrl) {
    row.appendChild(buildButton(links.jsonUrl, "JSON", JSON_BUTTON_ID, doc));
  }

  return row;
}

/** Builds one button as an `<a>` link that opens in a new tab. */
function buildButton(
  url: string,
  label: string,
  id: string,
  doc: Document
): HTMLAnchorElement {
  const link = doc.createElement("a");
  link.id = id;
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
 * @returns `true` if the row was mounted, `false` if the page has no anchor.
 */
export function mountButtonRow(root: ParentNode, row: HTMLElement): boolean {
  removeButtonRow(root);

  const anchor = findAnchor(root);
  if (!anchor?.parentElement) {
    return false;
  }

  anchor.parentElement.insertBefore(row, anchor);
  return true;
}

/** Removes the mounted button row, if there is one. */
export const removeButtonRow = (root: ParentNode): void =>
  root.querySelector(`.${ROW_ID_AND_CLASS}`)?.remove();
