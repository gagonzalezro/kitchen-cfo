/**
 * Playwright auth setup — runs once before all authenticated tests.
 * Logs in as test@kitchen-cfo.com and saves session cookies to e2e/.auth/user.json.
 *
 * Uses the Neon Auth API directly to avoid Shadow DOM / UI timing issues.
 * Falls back to browser form interaction if the API approach fails.
 */
import { test as setup, expect } from "@playwright/test";
import path from "path";

const AUTH_FILE = path.join(__dirname, "../.auth/user.json");
const EMAIL = "test@kitchen-cfo.com";
const PASSWORD = "TestPass123!";

setup("authenticate", async ({ page }) => {
  // Step 1: Use page.request so cookies are shared with the browser context
  const apiRes = await page.request.post("/api/auth/sign-in/email", {
    data: { email: EMAIL, password: PASSWORD, callbackURL: "/admin" },
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
    },
  });

  if (apiRes.ok()) {
    // Verify the session works by loading a protected page
    await page.goto("/admin");
    const landed = page.url();
    if (!landed.includes("/auth/sign-in")) {
      console.log("✓ Auth setup: API sign-in succeeded");
      await page.context().storageState({ path: AUTH_FILE });
      return;
    }
  }

  // Step 2: Fallback — browser form interaction
  console.log("⚠ API sign-in failed, falling back to browser form...");
  await page.goto("/auth/sign-in");

  // Wait for the form to render (Neon Auth uses Better Auth UI)
  await page.waitForSelector("input[type='email'], input[name='email']", {
    timeout: 15_000,
  });

  await page.fill("input[type='email'], input[name='email']", EMAIL);
  await page.fill("input[type='password']", PASSWORD);
  await page.click("button[type='submit']");

  // Wait for successful redirect to /admin
  await page.waitForURL(/\/admin/, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/admin/);

  console.log("✓ Auth setup: browser form sign-in succeeded");
  await page.context().storageState({ path: AUTH_FILE });
});
