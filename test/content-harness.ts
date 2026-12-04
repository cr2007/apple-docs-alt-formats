import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Window as HappyWindow } from "happy-dom";

const START_URL = "https://developer.apple.com/documentation/start";

/** Registers happy-dom globals and the WXT `defineContentScript` global, and returns a function that undoes both. */
export const registerDom = (): (() => Promise<void>) => {
  GlobalRegistrator.register({ url: START_URL });
  const realFetch = globalThis.fetch;
  (globalThis as Record<string, unknown>).defineContentScript = (definition: unknown) => definition;
  return async () => {
    globalThis.fetch = realFetch;
    await GlobalRegistrator.unregister();
  };
};

/** Builds a DocC `#app-main` element with a hero title, like a documentation page. */
export const appMain = (): HTMLElement => {
  const main = document.createElement("main");
  main.id = "app-main";
  main.innerHTML = `<div class="documentation-hero__content"><h1 class="topictitle">Title</h1></div>`;
  return main;
};

/** Changes `location` without a page load, like a DocC in-page navigation. */
export const setUrl = (url: string): void => (window as unknown as HappyWindow).happyDOM.setURL(url);

/** Waits for pending mutation observer callbacks and promise jobs. */
export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

/** Gives the page a new body with a fresh `#app-main`, then starts a new content script run on the start URL. */
export const startContentScript = async (): Promise<void> => {
  const { default: contentScript } = await import("../entrypoints/apple-devdocs.content");
  const body = document.createElement("body");
  body.append(appMain());
  document.documentElement.replaceChild(body, document.body);
  setUrl(START_URL);
  contentScript.main(undefined as never);
};
