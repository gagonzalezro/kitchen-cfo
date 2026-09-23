import { expect, test } from "@playwright/test";

// Temporary G2 staging smoke (removed after the run; see G2 logs).
// Proves in a real browser, with real Neon Auth login and Deployment
// Protection bypass limited to the protection layer, that:
//  1. the owner sees the withdrawn-benefit badge (never a current saving)
//     for the evaluation whose evidence was revoked then re-verified
//     (/chef/:reportId renders PriceAttributionReview per action);
//  2. unauthenticated browsers get 404 (tenant existence is not leaked;
//     middleware redirects only its own routes).
test("owner sees withdrawn benefit, never a current saving", async ({ page }) => {
  const res = await page.goto("/chef/g2smoke-rep1");
  expect(res?.status()).toBe(200);
  await expect(page.getByText("Price attribution")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Benefit not current — evidence withdrawn")).toBeVisible({ timeout: 15000 });
});

test("unauthenticated browser sees only generic not-found (no tenant disclosure)", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/chef/g2smoke-rep1");
  await expect(page.getByText("Page not found")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("G2 smoke renegotiation")).toHaveCount(0);
  await expect(page.getByText("Price attribution")).toHaveCount(0);
  await ctx.close();
});
