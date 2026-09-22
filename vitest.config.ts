import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    exclude: ["e2e/**", "**/node_modules/**", ".opencode/**"],
    projects: [
      {
        test: {
          name: "node",
          environment: "node",
          include: ["src/__tests__/**/*.test.ts"],
          exclude: ["src/__tests__/**/*.test.tsx"],
        },
      },
      {
        test: {
          name: "components",
          environment: "jsdom",
          include: ["src/__tests__/**/*.test.tsx"],
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
