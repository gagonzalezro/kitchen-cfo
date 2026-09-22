/**
 * E03 local browser proof (dev bypass — NOT an RBAC test).
 * Seeds verified invoice evidence + a DONE action, drives the review UI on
 * /chef/[report], and asserts the 30.00 AUD estimate with methodology plus
 * exactly one exclusive claim in the database.
 */
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { BASE_WEEKLY_METRICS } from "../../src/__tests__/fixtures/weeklyMetrics";

const db = new PrismaClient();
const R = "price-a";

test.beforeAll(async () => {
  await db.priceAttributionClaim.deleteMany({ where: { restaurantId: R } });
  await db.actionOutcomeAssessment.deleteMany({ where: { restaurantId: R } });
  await db.chefAction.deleteMany({ where: { restaurantId: R } });
  await db.weeklyReport.deleteMany({ where: { restaurantId: R } });
  await db.purchaseLine.deleteMany({ where: { purchaseBatch: { restaurantId: R } } });
  await db.purchaseBatch.deleteMany({ where: { restaurantId: R } });
  await db.moduleEntitlement.deleteMany({ where: { restaurantId: R } });
  await db.userRestaurant.deleteMany({ where: { restaurantId: R } });
  await db.supplier.deleteMany({ where: { restaurantId: R, name: "Price Browser Supplier" } });
  await db.ingredient.deleteMany({ where: { restaurantId: R, name: "Price Browser Chicken" } });
  await db.restaurant.deleteMany({ where: { id: R } });

  await db.restaurant.create({ data: { id: R, name: "Price Browser Venue" } });
  await db.user.upsert({
    where: { id: "validation-user" },
    create: { id: "validation-user", email: "validation@example.invalid" },
    update: {},
  });
  await db.userRestaurant.create({
    data: { userId: "validation-user", restaurantId: R, role: "FOUNDER_ADMIN" },
  });
  await db.moduleEntitlement.create({
    data: { restaurantId: R, moduleId: "FINANCIAL_CORE", origin: "CONTRACT" },
  });
  const ingredient = await db.ingredient.create({
    data: { restaurantId: R, name: "Price Browser Chicken", baseUnit: "KG" },
  });
  const supplier = await db.supplier.create({
    data: { restaurantId: R, name: "Price Browser Supplier" },
  });
  const baseBatch = await db.purchaseBatch.create({
    data: {
      restaurantId: R,
      supplierId: supplier.id,
      invoiceDate: new Date("2026-09-08"),
      invoiceRef: "BROWSER-BASE",
      fileHash: "browser-hash-base",
      verifiedAt: new Date("2026-09-20"),
      verifiedBy: "validation-user",
    },
  });
  const curBatch = await db.purchaseBatch.create({
    data: {
      restaurantId: R,
      supplierId: supplier.id,
      invoiceDate: new Date("2026-09-20"),
      invoiceRef: "BROWSER-CUR",
      fileHash: "browser-hash-cur",
      verifiedAt: new Date("2026-09-21"),
      verifiedBy: "validation-user",
    },
  });
  await db.purchaseLine.create({
    data: {
      purchaseBatchId: baseBatch.id,
      ingredientId: ingredient.id,
      quantityAP: 15,
      unit: "KG",
      totalCost: 330,
      invoiceUnit: "kg",
      invoiceUnitCost: 22,
      baseQuantity: 15,
      baseUnitCost: 22,
    },
  });
  await db.purchaseLine.create({
    data: {
      purchaseBatchId: curBatch.id,
      ingredientId: ingredient.id,
      quantityAP: 15,
      unit: "KG",
      totalCost: 300,
      invoiceUnit: "kg",
      invoiceUnitCost: 20,
      baseQuantity: 15,
      baseUnitCost: 20,
    },
  });
  const metrics = { ...BASE_WEEKLY_METRICS, restaurantId: R } as unknown as never;
  const prior = await db.weeklyReport.create({
    data: {
      id: "price-prior",
      restaurantId: R,
      weekStart: new Date("2026-09-07"),
      weekEnd: new Date("2026-09-13"),
      metricsJson: metrics,
    },
  });
  await db.weeklyReport.create({
    data: {
      id: "price-eval",
      restaurantId: R,
      weekStart: new Date("2026-09-15"),
      weekEnd: new Date("2026-09-21"),
      metricsJson: metrics,
    },
  });
  await db.chefAction.create({
    data: {
      restaurantId: R,
      weeklyReportId: prior.id,
      actionKey: "browser-price-action",
      title: "Renegotiate chicken price",
      status: "DONE",
      completedAt: new Date("2026-09-14T10:00:00Z"),
      ingredientId: ingredient.id,
      ingredientName: "Price Browser Chicken",
    },
  });
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("browser price review selects evidence and shows the 30.00 estimate", async ({ page, context }) => {
  await context.addCookies([
    { name: "pfl_active_restaurant", value: R, url: "http://127.0.0.1:3109" },
  ]);
  await page.goto("/chef/price-prior");

  await expect(page.getByText("Price attribution", { exact: true }).first()).toBeVisible();
  // Evidence pre-split by execution day; both verified lines pre-checked.
  await expect(page.getByText(/BROWSER-BASE/).first()).toBeVisible();
  await expect(page.getByText(/BROWSER-CUR/).first()).toBeVisible();

  await page.getByLabel("Evaluated report").selectOption({ label: "Week of 2026-09-15 (DRAFT)" });
  await page.getByPlaceholder("e.g. owner review 2026-09-21").fill("browser review 2026-09-21");
  await page.getByRole("button", { name: "Review attribution", exact: true }).click();

  const result = page.getByTestId("price-result");
  await expect(result).toBeVisible();
  await expect(result.getByText("$30.00", { exact: false })).toBeVisible();
  await expect(result.getByText(/price-change-v1/)).toBeVisible();

  // Exactly one effective attribution in the database.
  const assessments = await db.actionOutcomeAssessment.findMany({
    where: { restaurantId: R, methodologyType: "price_change_v1" },
  });
  expect(assessments).toHaveLength(1);
  expect(Number(assessments[0].attributableBenefitAud)).toBe(30);
  expect(await db.priceAttributionClaim.count({ where: { restaurantId: R } })).toBe(1);
});
