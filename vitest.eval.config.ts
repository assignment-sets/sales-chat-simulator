import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    globals: true,
    include: ["tests/eval/**/*.test.ts"],
    setupFiles: ["./tests/eval/setup.ts"],
    testTimeout: 45_000,
    fileParallelism: false,
  },
});
