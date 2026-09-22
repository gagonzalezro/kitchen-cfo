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

describe.skipIf(process.env.VALIDATION_PG_RUN !== "1")("G2 evidence lifecycle on real PostgreSQL", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let assessActionPriceChange: typeof import("@/services/chef-actions/price-change-assessment-service").assessActionPriceChange;
  let checkAssessmentEvidenceValidity: typeof import("@/services/purchases/verification-service").checkAssessmentEvidenceValidity;
  let g: Record<string, string>;

  async function makeBatch(suffix: string, invoiceDate: string, invoiceRef: string, restaurantId: string, supplierId: string, withEvent: boolean) {
    const batch = await prisma.purchaseBatch.create({
      data: {
        restaurantId,
        supplierId,
        invoiceDate: new Date(invoiceDate),
        invoiceRef,
        fileHash: `pg-g2-hash-${suffix}`,
        verifiedAt: new Date("2026-09-21T10:00:00Z"),
        verifiedBy: "owner-pg",
      },
    });
    let eventId: string | null = null;
    if (withEvent) {
      const ev = await prisma.purchaseBatchVerificationAudit.create({
        data: {
          restaurantId,
          purchaseBatchId: batch.id,
          kind: "VERIFIED",
          actor: "owner-pg",
          reason: "seed verification",
          evidenceSnapshot: { fileHash: `pg-g2-hash-${suffix}` },
        },
      });
      eventId = ev.id;
    }
    return { batch, eventId };
  }

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ assessActionPriceChange } = await import(
      "@/services/chef-actions/price-change-assessment-service"
    ));
    ({ checkAssessmentEvidenceValidity } = await import(
      "@/services/purchases/verification-service"
    ));
    const restaurant = await prisma.restaurant.create({ data: { name: "Price PG G2 Venue" } });
    const ingredient = await prisma.ingredient.create({
      data: { restaurantId: restaurant.id, name: "Chicken", baseUnit: "KG" },
    });
    const supplier = await prisma.supplier.create({
      data: { restaurantId: restaurant.id, name: "Bidfood" },
    });
    const base = await makeBatch("g2base", "2026-09-08", "INV-G2-BASE", restaurant.id, supplier.id, true);
    const cur = await makeBatch("g2cur", "2026-09-20", "INV-G2-CUR", restaurant.id, supplier.id, true);
    // Separate current batch/line for the lifecycle test: the idempotency
    // race above consumes curLine's exclusivity (append-only, by design).
    const cur2 = await makeBatch("g2cur2", "2026-09-21", "INV-G2-CUR2", restaurant.id, supplier.id, true);
    const mkLine = (batchId: string, total: number, unitPrice: number) =>
      prisma.purchaseLine.create({
        data: {
          purchaseBatchId: batchId,
          ingredientId: ingredient.id,
          quantityAP: 15,
          unit: "KG",
          totalCost: total,
          invoiceUnit: "kg",
          invoiceUnitCost: unitPrice,
          baseQuantity: 15,
          baseUnitCost: unitPrice,
        },
      });
    const baseLine = await mkLine(base.batch.id, 330, 22);
    const curLine = await mkLine(cur.batch.id, 300, 20);
    const curLine2 = await mkLine(cur2.batch.id, 300, 20);
    const priorReport = await prisma.weeklyReport.create({
      data: { restaurantId: restaurant.id, weekStart: new Date("2026-09-07"), weekEnd: new Date("2026-09-13"), metricsJson: {} },
    });
    const evaluatedReport = await prisma.weeklyReport.create({
      data: { restaurantId: restaurant.id, weekStart: new Date("2026-09-15"), weekEnd: new Date("2026-09-21"), metricsJson: {} },
    });
    const action = await prisma.chefAction.create({
      data: {
        restaurantId: restaurant.id,
        weeklyReportId: priorReport.id,
        actionKey: "pg-g2-price-action",
        title: "Renegotiate chicken price",
        status: "DONE",
        completedAt: new Date("2026-09-14T10:00:00Z"),
        ingredientId: ingredient.id,
      },
    });
    g = {
      restaurant: restaurant.id,
      action: action.id,
      evaluatedReport: evaluatedReport.id,
      baseLine: baseLine.id,
      curLine: curLine.id,
      curBatch: cur.batch.id,
      baseBatch: base.batch.id,
      curLine2: curLine2.id,
      curBatch2: cur2.batch.id,
    };
  });

  afterAll(async () => {
    await prisma.priceAttributionClaim.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.purchaseBatchVerificationAudit.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.actionOutcomeAssessment.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.chefAction.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.weeklyReport.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.purchaseLine.deleteMany({ where: { purchaseBatch: { restaurantId: g.restaurant } } });
    await prisma.purchaseBatch.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.supplier.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.ingredient.deleteMany({ where: { restaurantId: g.restaurant } });
    await prisma.restaurant.deleteMany({ where: { id: g.restaurant } });
    await prisma.$disconnect();
  });

  const g2input = (key: string, extra = {}) => ({
    evaluatedReportId: g.evaluatedReport,
    baselinePurchaseLineIds: [g.baseLine],
    currentPurchaseLineIds: [g.curLine],
    comparisonEvidenceId: "pg-g2-review-1",
    idempotencyKey: key,
    ...extra,
  });

  it("concurrent identical replays attribute once (idempotency race)", async () => {
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map(() =>
        assessActionPriceChange({
          restaurantId: g.restaurant,
          chefActionId: g.action,
          actor: "owner-pg",
          input: g2input("pg-g2-key-idem"),
        }),
      ),
    );
    const fresh = results.filter((r) => !r.deduped);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ status: "ATTRIBUTABLE_BENEFIT", attributableBenefitAud: 30 });
    const rows = await prisma.actionOutcomeAssessment.findMany({
      where: { restaurantId: g.restaurant, idempotencyKey: "pg-g2-key-idem" },
    });
    expect(rows).toHaveLength(1);
    expect(await prisma.priceAttributionClaim.count({ where: { assessmentId: rows[0].id } })).toBe(1);
  });

  it("concurrent insufficient evaluations with one key persist a single row", async () => {
    await prisma.purchaseBatch.update({
      where: { id: g.curBatch },
      data: { verifiedAt: null, verifiedBy: null },
    });
    const results = await Promise.all([
      assessActionPriceChange({
        restaurantId: g.restaurant,
        chefActionId: g.action,
        actor: "owner-pg",
        input: g2input("pg-g2-key-insuf"),
      }),
      assessActionPriceChange({
        restaurantId: g.restaurant,
        chefActionId: g.action,
        actor: "owner-pg",
        input: g2input("pg-g2-key-insuf"),
      }),
    ]);
    for (const r of results) {
      expect(r).toMatchObject({ status: "INSUFFICIENT_EVIDENCE", attributableBenefitAud: null });
    }
    const rows = await prisma.actionOutcomeAssessment.findMany({
      where: { restaurantId: g.restaurant, idempotencyKey: "pg-g2-key-insuf" },
    });
    expect(rows).toHaveLength(1);
    // Restore verification for the lifecycle test below.
    await prisma.purchaseBatch.update({
      where: { id: g.curBatch },
      data: { verifiedAt: new Date("2026-09-21T10:00:00Z"), verifiedBy: "owner-pg" },
    });
  });

  it("SELECT FOR UPDATE serializes a concurrent batch writer until commit", async () => {
    // G2 lock proof with the same statement the assessment transaction
    // executes: a concurrent writer on the locked row cannot interleave
    // between check and commit — it waits out (nearly) the whole hold.
    // Control first: uncontended write latency on the same row.
    const c0 = Date.now();
    await prisma.purchaseBatch.update({
      where: { id: g.baseBatch },
      data: { invoiceRef: "INV-G2-BASE" },
    });
    const controlMs = Date.now() - c0;
    const HOLD_MS = 1500;
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PurchaseBatch" WHERE "id" = ${g.baseBatch} FOR UPDATE`;
      await new Promise((r) => setTimeout(r, HOLD_MS));
    });
    // Let the holder acquire the lock before the writer fires.
    await new Promise((r) => setTimeout(r, 400));
    const t0 = Date.now();
    await prisma.purchaseBatch.update({
      where: { id: g.baseBatch },
      data: { invoiceRef: "INV-G2-BASE" },
    });
    const elapsed = Date.now() - t0;
    await holder;
    expect(controlMs).toBeLessThan(500);
    // Dispatched ~400ms into a 1500ms hold: a serializing lock forces
    // ~1100ms of waiting. Bounds are generous against scheduling skew.
    expect(elapsed).toBeGreaterThan(700);
    expect(elapsed).toBeLessThan(HOLD_MS + 1500);
  });

  it("revoke withdraws validity with claims kept; re-verify never revalidates; no double attribution", async () => {
    const lifeInput = (key: string) => g2input(key, { currentPurchaseLineIds: [g.curLine2] });
    const benefit = await assessActionPriceChange({
      restaurantId: g.restaurant,
      chefActionId: g.action,
      actor: "owner-pg",
      input: lifeInput("pg-g2-key-life"),
    });
    expect(benefit).toMatchObject({ status: "ATTRIBUTABLE_BENEFIT", attributableBenefitAud: 30 });
    const assessment = await prisma.actionOutcomeAssessment.findUniqueOrThrow({
      where: { id: benefit.assessmentId },
    });
    const refs = assessment.evidenceRefs as Array<{ kind: string; ref: string }>;
    expect(refs.some((r) => r.kind === "verification-pin")).toBe(true);

    const validityOf = () =>
      checkAssessmentEvidenceValidity({
        restaurantId: g.restaurant,
        evidenceRefs: assessment.evidenceRefs,
        assessedAt: assessment.createdAt,
      });
    // NOTE: the assessment row was read before any withdrawal; re-read the
    // stored refs for each check (refs are immutable, but this mirrors a
    // fresh consumer read).
    expect((await validityOf()).evidenceValid).toBe(true);

    // 1. Revoke WITH dependent claims (route-equivalent statements: the
    // route performs this conditional clear + REVOKED event in one tx).
    const cleared = await prisma.$transaction(async (tx) => {
      const c = await tx.purchaseBatch.updateMany({
        where: { id: g.curBatch2, verifiedAt: { not: null } },
        data: { verifiedAt: null, verifiedBy: null },
      });
      await tx.purchaseBatchVerificationAudit.create({
        data: {
          restaurantId: g.restaurant,
          purchaseBatchId: g.curBatch2,
          kind: "REVOKED",
          actor: "owner-pg",
          reason: "pg lifecycle: evidence found incorrect",
          evidenceSnapshot: {},
        },
      });
      return c;
    });
    expect(cleared.count).toBe(1);
    // Claims are NOT released.
    expect(await prisma.priceAttributionClaim.count({ where: { assessmentId: benefit.assessmentId } })).toBe(1);
    const afterRevoke = await validityOf();
    expect(afterRevoke.evidenceValid).toBe(false);
    expect(afterRevoke.batches.find((b) => b.batchId === g.curBatch2)?.invalidatedByEventId).not.toBeNull();

    // 2. Re-verify (new version): the past evaluation stays invalid.
    await prisma.$transaction(async (tx) => {
      await tx.purchaseBatch.updateMany({
        where: { id: g.curBatch2, verifiedAt: null },
        data: { verifiedAt: new Date("2026-09-24T10:00:00Z"), verifiedBy: "owner-pg" },
      });
      await tx.purchaseBatchVerificationAudit.create({
        data: {
          restaurantId: g.restaurant,
          purchaseBatchId: g.curBatch2,
          kind: "VERIFIED",
          actor: "owner-pg",
          reason: "pg lifecycle: re-verified after correction",
          // Snapshot must match current content, like the route builds it;
          // otherwise the batch would (correctly) read as changed.
          evidenceSnapshot: { fileHash: "pg-g2-hash-g2cur2" },
        },
      });
    });
    expect((await validityOf()).evidenceValid).toBe(false);

    // 3. Fresh evaluation on the same lines cannot double-attribute.
    await expect(
      assessActionPriceChange({
        restaurantId: g.restaurant,
        chefActionId: g.action,
        actor: "owner-pg",
        input: lifeInput("pg-g2-key-life2"),
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await prisma.priceAttributionClaim.count({ where: { purchaseLineId: g.curLine2 } })).toBe(1);
  });
});
