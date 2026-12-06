import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";
import { urlExists } from "../src/existence-check";
import { buildButtonRow, findAnchor, isButtonRowMounted, mountButtonRow, removeButtonRow } from "../src/inject";
import "../src/styles.css";

/**
 * Shows the Markdown and JSON buttons on Apple Developer pages and
 * updates them after each in-page navigation.
 *
 * @see docs/adr/0002-refresh-on-every-dom-change.md
 */
export default defineContentScript({
  matches: [
    "https://developer.apple.com/documentation*",
    "https://developer.apple.com/tutorials/*",
    "https://developer.apple.com/design/*",
  ],
  main() {
    let generation = 0;
    let checkedPath = "";
    let existence: Promise<[boolean, boolean]>;

    const observer = new MutationObserver(() => {
      void refresh();
    });
    const watch = () => observer.observe(document.body, { childList: true, subtree: true });

    /**
     * Checks which alternates of the current page exist, then mounts or removes the button row.
     *
     * @returns A promise that resolves when this refresh is done or a newer one replaced it. It never rejects.
     * @see {@link buildButtonRow}, {@link isButtonRowMounted}
     */
    async function refresh() {
      const currentGeneration = ++generation;

      const markdownPath = getMarkdownUrl(location.pathname);
      const jsonPath = getJsonUrl(location.pathname);
      if (location.pathname !== checkedPath) {
        checkedPath = location.pathname;
        observer.disconnect();
        removeButtonRow(document);
        watch();
        existence = Promise.all([
          markdownPath ? urlExists(location.origin + markdownPath) : false,
          jsonPath ? urlExists(location.origin + jsonPath) : false,
        ]);
      }
      const [markdownOk, jsonOk] = await existence;

      if (currentGeneration !== generation) {
        return;
      }

      if ((markdownOk || jsonOk) && findAnchor(document) && !isButtonRowMounted(document)) {
        observer.disconnect();
        mountButtonRow(
          document,
          buildButtonRow({
            markdownUrl: markdownOk ? markdownPath : null,
            jsonUrl: jsonOk ? jsonPath : null,
          })
        );
        watch();
      }
    }

    void refresh();
  },
});
