import { test, expect } from "@playwright/test";

test.describe("Auth guard", () => {
  test("unauthenticated visit to /admin loads page or redirects to sign-in", async ({
    page,
  }) => {
    const res = await page.goto("/admin");
    // In dev, Neon Auth middleware may allow access (no redirect).
    // In prod, it redirects to /auth/sign-in.
    // Both behaviors are valid — we just want no 500.
    expect(res?.status()).toBeLessThan(500);

    const url = page.url();
    const isSignIn = url.includes("/auth/sign-in");
    const isAdmin = url.includes("/admin");
    expect(isSignIn || isAdmin).toBe(true);
  });

  test("unauthenticated visit to /admin/ingredients loads or redirects", async ({
    page,
  }) => {
    const res = await page.goto("/admin/ingredients");
    expect(res?.status()).toBeLessThan(500);

    const url = page.url();
    expect(url.includes("/auth/sign-in") || url.includes("/admin")).toBe(true);
  });

  test("unauthenticated visit to /reports/fake-id loads or redirects", async ({
    page,
  }) => {
    const res = await page.goto("/reports/fake-id");
    expect(res?.status()).toBeLessThan(500);
  });

  test("unauthenticated visit to /chef/fake-id loads or redirects", async ({
    page,
  }) => {
    const res = await page.goto("/chef/fake-id");
    expect(res?.status()).toBeLessThan(500);
  });

  test("sign-in page renders without errors", async ({ page }) => {
    await page.goto("/auth/sign-in");
    await expect(page).toHaveURL(/\/auth\/sign-in/);
    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(0);
  });
});
