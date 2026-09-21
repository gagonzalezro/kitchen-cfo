import { defineConfig, devices } from "@playwright/test";

// Local disposable-DB browser validation. Auth bypass means this is NOT an RBAC test.
if (!process.env.DATABASE_URL?.includes("@127.0.0.1:55439/profitlens_validation")) {
  throw new Error("Use the isolated validation database on port 55439.");
}
export default defineConfig({
  testDir: "./e2e/validation",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: "/tmp/profitlens-staging-validation/playwright.json" }]],
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3109", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3109",
    url: "http://127.0.0.1:3109",
    reuseExistingServer: false,
    timeout: 90_000,
    env: { DB_MODE: "local", DEV_AUTH_BYPASS: "true", NEXT_PUBLIC_DEV_AUTH_BYPASS: "true", ANTHROPIC_API_KEY: "", RESEND_API_KEY: "", NARRATIVE_MODE: "deterministic", OLLAMA_BASE_URL: "http://127.0.0.1:1" },
  },
});
