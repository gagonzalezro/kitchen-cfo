import { defineConfig } from "vitest/config";
import path from "path";

const alias = {
  "@": path.resolve(__dirname, "./src"),
};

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
        resolve: { alias },
      },
      {
        test: {
          name: "components",
          environment: "jsdom",
          include: ["src/__tests__/**/*.test.tsx"],
          setupFiles: ["./src/__tests__/setup-components.ts"],
        },
        resolve: { alias },
      },
    ],
  },
  resolve: {
    alias,
  },
});
