import { test, expect } from "@playwright/test";

/**
 * Admin navigation tests.
 * Requires authenticated session — run after `npx playwright test --project=setup`.
 * If no storageState exists, these tests will be redirected to sign-in and skip.
 */

const ADMIN_PAGES = [
  { path: "/admin", title: "Dashboard" },
  { path: "/admin/ingredients", title: "Ingredients" },
  { path: "/admin/recipes", title: "Recipes" },
  { path: "/admin/sales", title: "Sales" },
  { path: "/admin/purchases", title: "Purchases" },
  { path: "/admin/reports", title: "Reports" },
  { path: "/admin/import", title: "Import" },
  { path: "/admin/suppliers", title: "Suppliers" },
  { path: "/admin/settings", title: "Settings" },
];

test.describe("Admin navigation (authenticated)", () => {
  // Use stored auth state if available
  test.use({ storageState: "e2e/.auth/user.json" });

  for (const { path, title } of ADMIN_PAGES) {
    test(`${title} page (${path}) loads without error`, async ({ page }) => {
      const res = await page.goto(path);

      // If redirected to sign-in, skip — no auth session available
      if (page.url().includes("/auth/sign-in")) {
        test.skip(true, "No authenticated session — skipping");
        return;
      }

      expect(res?.status()).toBeLessThan(500);
      // No Next.js error overlay
      const errorOverlay = page.locator("[data-nextjs-dialog]");
      await expect(errorOverlay).toHaveCount(0);
      // Page has content
      const body = await page.locator("body").innerText();
      expect(body.length).toBeGreaterThan(10);
    });
  }

  test("top nav contains all expected links", async ({ page }) => {
    await page.goto("/admin/ingredients");

    if (page.url().includes("/auth/sign-in")) {
      test.skip(true, "No authenticated session — skipping");
      return;
    }

    for (const { title } of ADMIN_PAGES) {
      const link = page.getByRole("link", { name: title }).first();
      await expect(link).toBeVisible();
    }
  });

  test("clicking nav link navigates correctly", async ({ page }) => {
    await page.goto("/admin/ingredients");

    if (page.url().includes("/auth/sign-in")) {
      test.skip(true, "No authenticated session — skipping");
      return;
    }

    // Navigate to Recipes via top nav
    await page.getByRole("link", { name: "Recipes" }).first().click();
    await page.waitForURL(/\/admin\/recipes/);
    expect(page.url()).toContain("/admin/recipes");
  });
});
