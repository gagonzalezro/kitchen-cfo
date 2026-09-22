/**
 * E03 proof against independent PostgreSQL — NOT part of the mocked suite.
 * Runs only when VALIDATION_PG_RUN=1 (see scripts/validation/price-attribution-pg.sh):
 * disposable cluster, full `prisma migrate deploy`, real rows, fake nothing.
 * Plain `npm test` skips this file.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const enabled = process.env.VALIDATION_PG_RUN === "1";

describe.skipIf(!enabled)("E03 price attribution on real PostgreSQL", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let assessActionPriceChange: typeof import("@/services/chef-actions/price-change-assessment-service").assessActionPriceChange;
  let ids: Record<string, string>;
  let otherRestaurantLine: string;

  async function seed() {
    const restaurant = await prisma.restaurant.create({ data: { name: "Price PG Venue" } });
    const other = await prisma.restaurant.create({ data: { name: "Price PG Other" } });
    const ingredient = await prisma.ingredient.create({
      data: { restaurantId: restaurant.id, name: "Chicken", baseUnit: "KG" },
    });
    const supplier = await prisma.supplier.create({
      data: { restaurantId: restaurant.id, name: "Bidfood" },
    });
    const baseBatch = await prisma.purchaseBatch.create({
      data: {
        restaurantId: restaurant.id,
        supplierId: supplier.id,
        invoiceDate: new Date("2026-09-08"),
        invoiceRef: "INV-BASE",
        fileHash: "pg-hash-base",
        verifiedAt: new Date("2026-09-20"),
        verifiedBy: "owner-pg",
      },
    });
    const curBatch = await prisma.purchaseBatch.create({
      data: {
        restaurantId: restaurant.id,
        supplierId: supplier.id,
        invoiceDate: new Date("2026-09-20"),
        invoiceRef: "INV-CUR",
        fileHash: "pg-hash-cur",
        verifiedAt: new Date("2026-09-21"),
        verifiedBy: "owner-pg",
      },
    });
    const baseLine = await prisma.purchaseLine.create({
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
    const curLine = await prisma.purchaseLine.create({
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
    // Second current line (distinct canonical invoice) for the concurrency case.
    const curBatch2 = await prisma.purchaseBatch.create({
      data: {
        restaurantId: restaurant.id,
        supplierId: supplier.id,
        invoiceDate: new Date("2026-09-21"),
        invoiceRef: "INV-CUR2",
        fileHash: "pg-hash-cur2",
        verifiedAt: new Date("2026-09-21"),
        verifiedBy: "owner-pg",
      },
    });
    const curLine2 = await prisma.purchaseLine.create({
      data: {
        purchaseBatchId: curBatch2.id,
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
    const priorReport = await prisma.weeklyReport.create({
      data: {
        restaurantId: restaurant.id,
        weekStart: new Date("2026-09-07"),
        weekEnd: new Date("2026-09-13"),
        metricsJson: {},
      },
    });
    const evaluatedReport = await prisma.weeklyReport.create({
      data: {
        restaurantId: restaurant.id,
        weekStart: new Date("2026-09-15"),
        weekEnd: new Date("2026-09-21"),
        metricsJson: {},
      },
    });
    const action = await prisma.chefAction.create({
      data: {
        restaurantId: restaurant.id,
        weeklyReportId: priorReport.id,
        actionKey: "pg-price-action",
        title: "Renegotiate chicken price",
        status: "DONE",
        completedAt: new Date("2026-09-14T10:00:00Z"),
        ingredientId: ingredient.id,
      },
    });
    // Foreign line for the cross-tenant case.
    const otherSupplier = await prisma.supplier.create({
      data: { restaurantId: other.id, name: "Other supplier" },
    });
    const otherBatch = await prisma.purchaseBatch.create({
      data: {
        restaurantId: other.id,
        supplierId: otherSupplier.id,
        invoiceDate: new Date("2026-09-20"),
        invoiceRef: "INV-OTHER",
        fileHash: "pg-hash-other",
        verifiedAt: new Date("2026-09-21"),
        verifiedBy: "owner-pg",
      },
    });
    const otherLine = await prisma.purchaseLine.create({
      data: {
        purchaseBatchId: otherBatch.id,
        ingredientId: ingredient.id,
        quantityAP: 5,
        unit: "KG",
        totalCost: 100,
        invoiceUnit: "kg",
        invoiceUnitCost: 20,
        baseQuantity: 5,
        baseUnitCost: 20,
      },
    });
    otherRestaurantLine = otherLine.id;
    ids = {
      restaurant: restaurant.id,
      other: other.id,
      action: action.id,
      evaluatedReport: evaluatedReport.id,
      baseLine: baseLine.id,
      curLine: curLine.id,
      curLine2: curLine2.id,
    };
  }

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ assessActionPriceChange } = await import(
      "@/services/chef-actions/price-change-assessment-service"
    ));
    await seed();
  });

  afterAll(async () => {
    // Foreign restaurant first: its probe line references the main ingredient.
    await prisma.priceAttributionClaim.deleteMany({ where: { restaurantId: ids.other } });
    await prisma.purchaseLine.deleteMany({ where: { purchaseBatch: { restaurantId: ids.other } } });
    await prisma.purchaseBatch.deleteMany({ where: { restaurantId: ids.other } });
    await prisma.supplier.deleteMany({ where: { restaurantId: ids.other } });
    await prisma.priceAttributionClaim.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.actionOutcomeAssessment.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.chefAction.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.weeklyReport.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.purchaseLine.deleteMany({
      where: { purchaseBatch: { restaurantId: ids.restaurant } },
    });
    await prisma.purchaseBatch.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.supplier.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.ingredient.deleteMany({ where: { restaurantId: ids.restaurant } });
    await prisma.restaurant.deleteMany({ where: { id: { in: [ids.restaurant, ids.other] } } });
    await prisma.$disconnect();
  });

  const input = (key: string, extra = {}) => ({
    evaluatedReportId: ids.evaluatedReport,
    baselinePurchaseLineIds: [ids.baseLine],
    currentPurchaseLineIds: [ids.curLine],
    comparisonEvidenceId: "pg-review-1",
    idempotencyKey: key,
    ...extra,
  });

  it("22→20 AUD/kg × 15 verified kg persists 30.00 with an exclusive claim", async () => {
    const result = await assessActionPriceChange({
      restaurantId: ids.restaurant,
      chefActionId: ids.action,
      actor: "owner-pg",
      input: input("pg-key-00000001"),
    });
    expect(result).toMatchObject({
      status: "ATTRIBUTABLE_BENEFIT",
      attributableBenefitAud: 30,
      deduped: false,
      claimCount: 1,
    });
    const claims = await prisma.priceAttributionClaim.findMany({
      where: { assessmentId: result.assessmentId },
    });
    expect(claims).toHaveLength(1);
    expect(claims[0].purchaseLineId).toBe(ids.curLine);
    expect(Number(claims[0].claimedQty)).toBe(15);
  });

  it("identical replay returns the same assessment with no new rows", async () => {
    const before = await prisma.priceAttributionClaim.count({ where: { restaurantId: ids.restaurant } });
    const replay = await assessActionPriceChange({
      restaurantId: ids.restaurant,
      chefActionId: ids.action,
      actor: "owner-pg",
      input: input("pg-key-00000001"),
    });
    expect(replay.deduped).toBe(true);
    expect(replay.attributableBenefitAud).toBe(30);
    expect(await prisma.priceAttributionClaim.count({ where: { restaurantId: ids.restaurant } })).toBe(before);
  });

  it("same key with different evidence conflicts", async () => {
    await expect(
      assessActionPriceChange({
        restaurantId: ids.restaurant,
        chefActionId: ids.action,
        actor: "owner-pg",
        input: input("pg-key-00000001", { comparisonEvidenceId: "pg-review-2" }),
      }),
    ).rejects.toMatchObject({ name: "PriceAssessmentError", status: 409 });
  });

  it("two concurrent evaluations of the same line attribute the benefit once", async () => {
    const concurrentInput = (key: string) => ({
      evaluatedReportId: ids.evaluatedReport,
      baselinePurchaseLineIds: [ids.baseLine],
      currentPurchaseLineIds: [ids.curLine2],
      comparisonEvidenceId: "pg-review-1",
      idempotencyKey: key,
    });
    const [a, b] = await Promise.allSettled([
      assessActionPriceChange({
        restaurantId: ids.restaurant,
        chefActionId: ids.action,
        actor: "owner-pg",
        input: concurrentInput("pg-key-00000002"),
      }),
      assessActionPriceChange({
        restaurantId: ids.restaurant,
        chefActionId: ids.action,
        actor: "owner-pg",
        input: concurrentInput("pg-key-00000003"),
      }),
    ]);
    const fulfilled = [a, b].filter((r) => r.status === "fulfilled");
    const rejected = [a, b].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    // One effective attribution across both attempts: total 30.00, not 60.00.
    const assessments = await prisma.actionOutcomeAssessment.findMany({
      where: {
        restaurantId: ids.restaurant,
        methodologyType: "price_change_v1",
        idempotencyKey: { in: ["pg-key-00000002", "pg-key-00000003"] },
      },
    });
    const total = assessments.reduce((sum, r) => sum + Number(r.attributableBenefitAud ?? 0), 0);
    expect(total).toBe(30);
    expect(
      await prisma.priceAttributionClaim.count({ where: { purchaseLineId: ids.curLine2 } }),
    ).toBe(1);
  });

  it("cross-tenant line is rejected without disclosure", async () => {
    await expect(
      assessActionPriceChange({
        restaurantId: ids.restaurant,
        chefActionId: ids.action,
        actor: "owner-pg",
        input: input("pg-key-00000004", { currentPurchaseLineIds: [otherRestaurantLine] }),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("unverified batch yields null benefit with no claims", async () => {
    await prisma.purchaseBatch.update({
      where: { id: (await prisma.purchaseLine.findUnique({ where: { id: ids.curLine }, select: { purchaseBatchId: true } }))!.purchaseBatchId },
      data: { verifiedAt: null, verifiedBy: null },
    });
    const result = await assessActionPriceChange({
      restaurantId: ids.restaurant,
      chefActionId: ids.action,
      actor: "owner-pg",
      input: input("pg-key-00000005"),
    });
    expect(result).toMatchObject({ status: "INSUFFICIENT_EVIDENCE", attributableBenefitAud: null, claimCount: 0 });
  });
});
