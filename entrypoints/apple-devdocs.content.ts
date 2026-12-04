import { getJsonUrl, getMarkdownUrl } from "../src/url-transform";
import { urlExists } from "../src/existence-check";
import { buildButtonRow, mountButtonRow, removeButtonRow } from "../src/inject";
import "../src/styles.css";

/**
 * Shows the Markdown and JSON buttons on Apple Developer pages and
 * updates them after each in-page navigation.
 *
 * @see docs/adr/0002-refresh-on-every-dom-change.md
 */
export default defineContentScript({
  matches: [
    "https://developer.apple.com/documentation/*",
    "https://developer.apple.com/tutorials/*",
    "https://developer.apple.com/design/*",
  ],
  main() {
    let generation = 0;
    let checkedPath = "";
    let existence: Promise<[boolean, boolean]> = Promise.resolve([false, false]);

    const observer = new MutationObserver(() => {
      void refresh();
    });
    const watch = () => observer.observe(document.body, { childList: true, subtree: true });

    /** Checks which alternates of the current page exist, then mounts or removes the button row. */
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
          markdownPath
            ? urlExists(new URL(markdownPath, location.origin).toString())
            : false,
          jsonPath
            ? urlExists(new URL(jsonPath, location.origin).toString())
            : false,
        ]);
      }
      const [markdownOk, jsonOk] = await existence;

      if (currentGeneration !== generation) {
        return;
      }

      observer.disconnect();
      if (!markdownOk && !jsonOk) {
        removeButtonRow(document);
      } else {
        const row = buildButtonRow(
          {
            markdownUrl: markdownOk ? markdownPath : null,
            jsonUrl: jsonOk ? jsonPath : null,
          },
          document
        );
        mountButtonRow(document, row);
      }
      watch();
    }

    void refresh();
    watch();
  },
});
