import { test as setup, expect } from "@playwright/test";

const AUTH_FILE = "e2e/.auth/founder.json";
const EMAIL = "founder@kitchencfo.app";
const PASSWORD = "TestPass123!";

setup("authenticate as founder", async ({ page }) => {
  const apiRes = await page.request.post(`${process.env.E2E_BASE_URL || "https://kitchen-9mjlztvj1-gagonzalezro-4823s-projects.vercel.app"}/api/auth/sign-in/email`, {
    data: { email: EMAIL, password: PASSWORD, callbackURL: "/admin" },
    headers: { "Content-Type": "application/json", Origin: process.env.E2E_BASE_URL || "https://kitchen-9mjlztvj1-gagonzalezro-4823s-projects.vercel.app" },
  });

  if (apiRes.ok()) {
    await page.goto("/admin");
    if (!page.url().includes("/auth/sign-in")) {
      console.log("✓ Auth setup: API sign-in succeeded (founder)");
      await page.context().storageState({ path: AUTH_FILE });
      return;
    }
  }

  console.log("⚠ API sign-in failed, falling back to browser form...");
  await page.goto("/auth/sign-in");
  await page.waitForSelector("input[type='email'], input[name='email']", { timeout: 15_000 });
  await page.fill("input[type='email'], input[name='email']", EMAIL);
  await page.fill("input[type='password']", PASSWORD);
  await page.click("button[type='submit']");
  await page.waitForURL(/\/admin/, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/admin/);
  console.log("✓ Auth setup: browser form sign-in succeeded (founder)");
  await page.context().storageState({ path: AUTH_FILE });
});
