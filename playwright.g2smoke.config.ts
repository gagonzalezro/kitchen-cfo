import { defineConfig } from "@playwright/test";
const BP = process.env.G2_BYPASS ?? "";
export default defineConfig({
  testDir: "/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo/e2e",
  testMatch: ["g2-smoke.staging.spec.ts"],
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [["line"]],
  use: {
    baseURL: "https://kitchen-dr0xvry7x-gagonzalezro-4823s-projects.vercel.app",
    extraHTTPHeaders: { "x-vercel-protection-bypass": BP },
    storageState: "/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/staging-secrets/owner-state.json",
  },
});
