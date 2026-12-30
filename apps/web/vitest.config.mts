import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// For component tests (src/components/*.test.tsx) only: the "@/..." path of tsconfig.json, and JSX compiled the way Next
// does (the automatic runtime - tsconfig says "preserve", which leaves JSX for Next). Everything else is vitest's default,
// as before this file existed.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // vite reads this package's own path map wrongly; Next and Node find the file
      "@anthropic-ai/sdk/helpers/beta/json-schema": fileURLToPath(new URL("./node_modules/@anthropic-ai/sdk/helpers/beta/json-schema.mjs", import.meta.url)),
    },
  },
  esbuild: { jsx: "automatic" },
});
