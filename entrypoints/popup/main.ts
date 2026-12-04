const SOURCE_URL = "https://github.com/cr2007/apple-docs-alt-formats";
const AUTHOR = "CSK";

/**
 * Fills the popup with the extension's name, version, build target,
 * build time, author and source link.
 */
function renderPopup(): void {
  const manifest = browser.runtime.getManifest();

  setText("name", manifest.name);
  setText("description", manifest.description ?? "");
  setText("version", manifest.version);

  setText(
    "target",
    `${import.meta.env.BROWSER} (Manifest V${import.meta.env.MANIFEST_VERSION})`
  );
  setText("build-time", new Date(__BUILD_TIME__).toLocaleString());

  setText("author", AUTHOR);
  const link = document.getElementById("source-link");
  if (link instanceof HTMLAnchorElement) {
    link.href = SOURCE_URL;
  }
}

/** Sets the text of the element with the given id, if it exists. */
function setText(id: string, text: string): void {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = text;
  }
}

renderPopup();
