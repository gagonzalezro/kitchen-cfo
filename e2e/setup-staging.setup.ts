import { test as setup, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const AUTH_FILE = path.join(__dirname, "../.auth/staging.json");
const EMAIL = "founder@kitchencfo.app";
const BASE_URL = process.env.E2E_BASE_URL || "https://kitchen-9mjlztvj1-gagonzalezro-4823s-projects.vercel.app";

/**
 * Staging auth setup using Neon Auth email magic link.
 * 
 * PREREQUISITES:
 * 1. Neon Auth must have email/password or magic link enabled
 * 2. Test user must exist in Neon Auth with known credentials
 * 3. For magic link: access to the email inbox to retrieve the link
 * 
 * CURRENT LIMITATION: Neon Auth users created via CLI don't have passwords set.
 * To enable E2E tests, either:
 * - Set passwords via Better Auth admin API
 * - Use magic link flow with accessible email inbox
 * - Create test users via the application's sign-up flow
 */
setup("authenticate for staging", async ({ page }) => {
  // Try API sign-in first (if password auth is enabled)
  const apiRes = await page.request.post(`${BASE_URL}/api/auth/sign-in/email`, {
    data: { email: EMAIL, password: "TestPass123!", callbackURL: "/admin" },
    headers: { "Content-Type": "application/json", Origin: BASE_URL },
  });

  if (apiRes.ok()) {
    await page.goto("/admin");
    if (!page.url().includes("/auth/sign-in")) {
      console.log("✓ Staging auth: API sign-in succeeded");
      await page.context().storageState({ path: AUTH_FILE });
      return;
    }
  }

  // Fallback: Magic link flow
  console.log("⚠ API sign-in failed, attempting magic link flow...");
  
  // Request magic link
  const magicLinkRes = await page.request.post(`${BASE_URL}/api/auth/sign-in/email`, {
    data: { email: EMAIL, callbackURL: "/admin" },
    headers: { "Content-Type": "application/json", Origin: BASE_URL },
  });

  if (!magicLinkRes.ok()) {
    throw new Error(`Failed to request magic link: ${await magicLinkRes.text()}`);
  }

  console.log("✓ Magic link requested. Check email inbox for sign-in link.");
  console.log("  For automated testing, configure email inbox access or use password auth.");
  
  // NOTE: In CI, you would:
  // 1. Use a test email service (e.g., Ethereal, Mailosaur) to receive the magic link
  // 2. Extract the link from the email
  // 3. Navigate to the link to complete authentication
  // 4. Save the storage state
  
  // For now, save a placeholder to indicate manual step needed
  fs.writeFileSync(AUTH_FILE, JSON.stringify({
    origins: [],
    cookies: [],
    note: "MANUAL_AUTH_REQUIRED: Complete magic link sign-in manually, then run 'npx playwright test --update-snapshots' to save auth state"
  }, null, 2));
  
  throw new Error("MANUAL_AUTH_REQUIRED: Complete magic link sign-in at " + BASE_URL + "/auth/sign-in, then save storage state to " + AUTH_FILE);
});
