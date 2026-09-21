import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { BASE_WEEKLY_METRICS } from "../../src/__tests__/fixtures/weeklyMetrics";
import { verifyPriorChefActions } from "../../src/services/chef-actions/chef-action-service";
import { prisma as serviceDb } from "../../src/lib/db";
const db = new PrismaClient();

test.beforeAll(async () => {
  await db.prepTask.deleteMany({ where: { prepItemId: "validation-prep" } });
  await db.moduleAccessEvent.deleteMany({ where: { restaurantId: "validation-a", moduleId: "PREP" } });
  await db.restaurantModuleSetting.deleteMany({ where: { restaurantId: "validation-a", moduleId: "PREP" } });
  await db.moduleEntitlement.deleteMany({ where: { restaurantId: "validation-a", moduleId: "PREP" } });
  await db.user.upsert({ where: { id: "validation-user" }, create: { id: "validation-user", email: "validation@example.invalid" }, update: {} });
  for (const restaurantId of ["validation-a", "validation-b"]) {
    await db.userRestaurant.upsert({ where: { userId_restaurantId: { userId: "validation-user", restaurantId } }, create: { userId: "validation-user", restaurantId, role: "FOUNDER_ADMIN" }, update: {} });
  }
  await db.prepItem.upsert({ where: { id: "validation-prep" }, create: { id: "validation-prep", restaurantId: "validation-a", name: "Rice", type: "PREPARATION", unitLabel: "kg", baseQty: 2 }, update: {} });
  await db.weeklyReport.update({ where: { id: "legacy-report" }, data: { metricsJson: { ...BASE_WEEKLY_METRICS, restaurantId: "validation-a", contractVersion: "2.0", methodologyVersion: "v2.0-legacy", varianceAud: null, totalPurchaseExcess_kg: null, totalPurchaseExcessAud: null } as unknown as never } });
});
test.afterAll(async () => { await db.$disconnect(); await serviceDb.$disconnect(); });

test("browser module lifecycle, persisted grants and branch separation (dev auth)", async ({ page, context }) => {
  await page.goto("/admin/modules");
  const toggle = page.getByRole("switch", { name: "Prep active", exact: true });
  await expect(toggle).toBeDisabled();
  expect((await page.request.get("/api/prep/tasks?date=2026-09-21")).status()).toBe(200);
  expect(await db.prepTask.count({ where: { restaurantId: "validation-a" } })).toBe(0);

  expect((await page.request.post("/api/admin/modules/PREP/grant", { data: { origin: "PILOT", reason: "Isolated browser validation" } })).status()).toBe(201);
  expect(await db.moduleAccessEvent.count({ where: { restaurantId: "validation-a", moduleId: "PREP", kind: "ENTITLEMENT_GRANTED" } })).toBe(1);
  await page.reload();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect((await page.request.get("/api/prep/tasks?date=2026-09-22")).status()).toBe(200);
  expect(await db.prepTask.count({ where: { restaurantId: "validation-a" } })).toBe(0);
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect((await page.request.get("/api/prep/tasks?date=2026-09-23")).status()).toBe(200);
  expect(await db.prepTask.count({ where: { restaurantId: "validation-a" } })).toBe(1);

  await db.moduleEntitlement.update({ where: { restaurantId_moduleId: { restaurantId: "validation-a", moduleId: "PREP" } }, data: { suspendedAt: new Date() } });
  await page.reload();
  await expect(toggle).toBeDisabled();
  await expect(page.getByText("Suspended", { exact: true })).toBeVisible();
  expect((await page.request.get("/api/prep/tasks?date=2026-09-24")).status()).toBe(200);
  expect(await db.prepTask.count({ where: { restaurantId: "validation-a" } })).toBe(1);
  expect((await page.request.get("/api/prep/tasks?date=2026-09-23")).status()).toBe(200);

  await context.addCookies([{ name: "pfl_active_restaurant", value: "validation-b", url: "http://127.0.0.1:3109" }]);
  await page.reload();
  await expect(toggle).toBeDisabled();
  expect(await db.moduleEntitlement.count({ where: { restaurantId: "validation-b" } })).toBe(0);
});

test("legacy report renders unavailable values in the browser", async ({ page }) => {
  await page.goto("/chef/legacy-report");
  await expect(page.getByText("n/a", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Purchase Excess Kg", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Waste Kg", { exact: true })).toHaveCount(0);
});

test("database integration: concurrent evaluation retries append once", async () => {
  await db.weeklyReport.create({ data: { id: "outcome-report", restaurantId: "validation-a", weekStart: new Date("2026-08-31"), weekEnd: new Date("2026-09-06"), metricsJson: {} } });
  await db.chefAction.create({ data: { id: "outcome-action", restaurantId: "validation-a", weeklyReportId: "outcome-report", actionKey: "price", title: "Check invoice", ingredientName: "Chicken", ingredientId: "ing-1" } });
  const input = {
    restaurantId: "validation-a", priorReportId: "outcome-report", evaluatedReportId: "legacy-report",
    priorMetrics: BASE_WEEKLY_METRICS,
    currentMetrics: BASE_WEEKLY_METRICS,
  };
  const results = await Promise.all([verifyPriorChefActions(input), verifyPriorChefActions(input)]);
  expect(results.reduce((sum, result) => sum + result.assessmentsCreated, 0)).toBe(1);
  const assessments = await db.actionOutcomeAssessment.findMany({ where: { chefActionId: "outcome-action" } });
  expect(assessments).toHaveLength(1);
  expect(assessments[0].attributableBenefitAud).toBeNull();
});
