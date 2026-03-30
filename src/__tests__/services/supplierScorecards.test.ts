import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    purchaseBatch: {
      findMany: vi.fn(),
    },
    actionMemory: {
      findMany: vi.fn(),
    },
  },
}));

describe("getSupplierScorecards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-30T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("scores supplier volatility, spend concentration and memory tracking", async () => {
    const { prisma } = await import("@/lib/db");
    const { getSupplierScorecards } = await import("@/services/intelligence/supplier-scorecards");

    vi.mocked(prisma.purchaseBatch.findMany).mockResolvedValue([
      {
        id: "batch-1",
        supplierId: "sup-1",
        invoiceDate: new Date("2026-02-03T00:00:00Z"),
        supplier: { id: "sup-1", name: "Harbor Produce", leadTimeDays: 5 },
        lines: [
          {
            ingredientId: "ing-1",
            totalCost: 100,
            baseUnitCost: 10,
            ingredient: { name: "Avocado" },
          },
        ],
      },
      {
        id: "batch-2",
        supplierId: "sup-1",
        invoiceDate: new Date("2026-02-10T00:00:00Z"),
        supplier: { id: "sup-1", name: "Harbor Produce", leadTimeDays: 5 },
        lines: [
          {
            ingredientId: "ing-1",
            totalCost: 120,
            baseUnitCost: 12,
            ingredient: { name: "Avocado" },
          },
        ],
      },
      {
        id: "batch-3",
        supplierId: "sup-2",
        invoiceDate: new Date("2026-02-11T00:00:00Z"),
        supplier: { id: "sup-2", name: "Metro Dairy", leadTimeDays: 2 },
        lines: [
          {
            ingredientId: "ing-2",
            totalCost: 80,
            baseUnitCost: 4,
            ingredient: { name: "Milk" },
          },
        ],
      },
    ] as never);

    vi.mocked(prisma.actionMemory.findMany).mockResolvedValue([
      {
        id: "memory-supplier-1",
        kind: "SUPPLIER",
        memoryKey: "supplier:sup-1",
        title: "Harbor Produce price volatility",
        status: "WATCH",
        note: null,
        impactAud: 220,
        occurrences: 1,
        entityId: "sup-1",
        entityName: "Harbor Produce",
        firstSeenWeek: new Date("2026-02-03T00:00:00Z"),
        lastSeenWeek: new Date("2026-02-10T00:00:00Z"),
        updatedAt: new Date("2026-03-01T00:00:00Z"),
      },
    ] as never);

    const result = await getSupplierScorecards("rest-1", 12);

    expect(result.summary.trackedSuppliers).toBe(2);
    expect(result.summary.highRiskSuppliers).toBe(1);
    expect(result.summary.totalSpendAud).toBe(300);

    const harbor = result.rows[0];
    expect(harbor.supplierId).toBe("sup-1");
    expect(harbor.totalSpendAud).toBe(220);
    expect(harbor.averageAbsPriceChangePct).toBe(20);
    expect(harbor.priceIncreaseCount).toBe(1);
    expect(harbor.risk).toBe("critical");
    expect(harbor.topIngredients).toEqual(["Avocado"]);
    expect(harbor.memory?.id).toBe("memory-supplier-1");
    expect(harbor.series.map((point) => point.spendAud)).toEqual([100, 120]);

    const dairy = result.rows[1];
    expect(dairy.risk).toBe("healthy");
  });
});
