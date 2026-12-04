import { defineConfig } from "wxt";

export default defineConfig({
  manifest: {
    name: "Apple Docs Alt Formats",
    description:
      "Add Markdown and JSON buttons to Apple Developer Documentation pages.",
    homepage_url: "https://github.com/cr2007/apple-docs-alt-formats",
  },
  vite: () => ({
    define: {
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
  }),
});
