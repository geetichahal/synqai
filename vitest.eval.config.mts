import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// `npm run eval`: the evaluation in src/eval, which writes docs/EVALUATION.md.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/eval/**/*.eval.ts"],
    testTimeout: 600_000,
  },
});
