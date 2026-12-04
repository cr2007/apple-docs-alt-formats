import { readFileSync } from "node:fs";
import { defineConfig } from "wxt";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const HOMEPAGE_URL = "https://github.com/cr2007/apple-docs-alt-formats";

export default defineConfig({
  manifest: ({ browser }) => ({
    name: "Apple Docs Alt Formats",
    homepage_url: HOMEPAGE_URL,
    ...(browser === "firefox" && {
      developer: { name: pkg.author.name, url: HOMEPAGE_URL },
    }),
  }),
  vite: () => ({
    define: {
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
      __AUTHOR__: JSON.stringify(pkg.author.name),
    },
  }),
});
