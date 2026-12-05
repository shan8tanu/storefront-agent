import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    {
      // wrangler.jsonc loads cart.js as a Text module (a string served at /assets/cart.js); do the same in tests.
      name: "cart-js-as-text",
      enforce: "pre",
      transform(code, id) {
        if (id.split("\\").join("/").endsWith("/src/render/cart.js")) {
          return { code: `export default ${JSON.stringify(code)};`, map: null };
        }
      },
    },
  ],
});
