import { defineConfig } from "vitest/config";

// Files wrangler.jsonc loads as Text modules (their source as a string); do the same in tests.
const TEXT_MODULES = ["/src/render/cart.js", "/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js"];

export default defineConfig({
  // Dependencies are normally loaded by Node directly, skipping plugins; inline this one so the transform applies.
  test: { server: { deps: { inline: [/@modelcontextprotocol\/ext-apps/] } } },
  plugins: [
    {
      name: "text-modules",
      enforce: "pre",
      transform(code, id) {
        const path = id.split("\\").join("/");
        if (TEXT_MODULES.some((m) => path.endsWith(m))) {
          return { code: `export default ${JSON.stringify(code)};`, map: null };
        }
      },
    },
  ],
});
