import { defineConfig } from "wxt";

export default defineConfig({
  manifest: {
    name: "Apple Docs Alt Formats",
    homepage_url: "https://github.com/cr2007/apple-docs-alt-formats",
  },
  vite: () => ({
    define: {
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
  }),
});
