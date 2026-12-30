import { defineConfig } from "vitest/config";

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: "../../node_modules/.vite/packages/nx-lua",
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    name: "nx-lua",
    watch: false,
    environment: "node",
    include: ["spec/**/*.test.ts"],
    // the compile and coverage specs start Lua processes that check real Teal
    testTimeout: 60_000,
    reporters: ["default"],
  },
}));
