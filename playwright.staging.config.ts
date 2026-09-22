import { defineConfig, devices } from "@playwright/test";

const STAGING_URL = "https://kitchen-9mjlztvj1-gagonzalezro-4823s-projects.vercel.app";
const EVIDENCE_DIR = "/tmp/profitlens-g2-evidence";

export default defineConfig({
  testDir: "./e2e",
  testIgnore: ["**/validation/**", "**/*.setup.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: 1,
  reporter: [
    ["html", { outputFolder: `${EVIDENCE_DIR}/playwright-report` }],
    ["json", { outputFile: `${EVIDENCE_DIR}/playwright.json` }],
    ["junit", { outputFile: `${EVIDENCE_DIR}/playwright-junit.xml` }],
  ],
  timeout: 60_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: STAGING_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },

  projects: [
    // Auth setup — runs once, saves session to e2e/.auth/staging.json
    {
      name: "setup-staging",
      testMatch: /.*\.setup-staging\.ts/,
    },
    // Test projects
    {
      name: "chromium-staging",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup-staging"],
    },
  ],

  // No webServer - we test against deployed staging
  webServer: undefined,
});
