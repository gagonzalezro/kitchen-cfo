import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    insightRule: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/services/intelligence/ingredient-intelligence", () => ({
  getIngredientIntelligence: vi.fn(),
}));

vi.mock("@/services/intelligence/supplier-scorecards", () => ({
  getSupplierScorecards: vi.fn(),
}));

vi.mock("@/services/intelligence/hq-overview", () => ({
  getHqOverview: vi.fn(),
}));

describe("getInsightRuleEvaluations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("evaluates only the datasets required by the configured rules", async () => {
    const { prisma } = await import("@/lib/db");
    const { getIngredientIntelligence } = await import("@/services/intelligence/ingredient-intelligence");
    const { getSupplierScorecards } = await import("@/services/intelligence/supplier-scorecards");
    const { getHqOverview } = await import("@/services/intelligence/hq-overview");
    const { getInsightRuleEvaluations } = await import("@/services/intelligence/insight-rules");

    vi.mocked(prisma.insightRule.findMany).mockResolvedValue([
      {
        id: "rule-1",
        name: "Escalate avocado leakage",
        metric: "RECURRING_INGREDIENT_LEAKAGE",
        scope: "RESTAURANT",
        severity: "WATCH",
        threshold: 50,
        minOccurrences: 2,
        isActive: true,
        note: null,
        updatedAt: new Date("2026-03-01T00:00:00Z"),
      },
      {
        id: "rule-2",
        name: "Network variance watch",
        metric: "BRANCH_VARIANCE",
        scope: "BRAND",
        severity: "CRITICAL",
        threshold: 150,
        minOccurrences: 1,
        isActive: true,
        note: "Escalate to HQ",
        updatedAt: new Date("2026-03-02T00:00:00Z"),
      },
    ] as never);

    vi.mocked(getIngredientIntelligence).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      weeks: 12,
      summary: {
        trackedIngredients: 1,
        recurringIngredients: 1,
        memoryTracked: 0,
        totalLeakageAud: 75,
        wasteLeakageAud: 15,
        purchaseLeakageAud: 0,
      },
      rows: [
        {
          ingredientId: "ing-1",
          ingredientName: "Avocado",
          weeksFlagged: 2,
          priceWeeks: 2,
          purchaseWeeks: 0,
          usageWeeks: 0,
          wasteWeeks: 1,
          prepLossWeeks: 1,
          occurrences: 3,
          totalLeakageAud: 75,
          totalPriceAud: 60,
          totalPurchaseAud: 0,
          totalUsageAud: 0,
          totalWasteAud: 10,
          totalPrepLossAud: 5,
          dominantSignal: "price_variance",
          trend: "worsening",
          lastSeenWeek: "2026-02-10",
          memory: null,
          series: [],
        },
      ],
    });

    vi.mocked(getSupplierScorecards).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      weeks: 12,
      summary: {
        trackedSuppliers: 0,
        highRiskSuppliers: 0,
        totalSpendAud: 0,
        averageHealthScore: 0,
      },
      rows: [],
    });

    vi.mocked(getHqOverview).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      weeks: 8,
      summary: {
        locations: 2,
        reportingLocations: 2,
        totalSalesAud: 3800,
        avgFoodCostRealPct: 32.5,
        totalPotentialSavingsAud: 160,
      },
      locations: [
        {
          restaurantId: "branch-1",
          name: "Bondi",
          latestWeekStart: "2026-02-11",
          latestWeekEnd: "2026-02-11",
          status: "SENT",
          dataConfidence: "MEDIUM",
          salesTotal: 1800,
          foodCostRealPct: 34,
          varianceAud: 210,
          potentialSavingsAud: 90,
          dciScore: 84,
        },
      ],
      recurringIngredients: [],
    });

    const result = await getInsightRuleEvaluations({
      restaurantId: "rest-1",
      brandId: "brand-1",
      userId: "user-1",
    });

    expect(getIngredientIntelligence).toHaveBeenCalledWith("rest-1");
    expect(getSupplierScorecards).not.toHaveBeenCalled();
    expect(getHqOverview).toHaveBeenCalledWith("user-1", "brand-1");

    expect(result[0]).toMatchObject({
      id: "rule-1",
      matchCount: 1,
      topMatches: [
        {
          label: "Avocado",
          value: 75,
          detail: "2 weeks flagged",
        },
      ],
    });

    expect(result[1]).toMatchObject({
      id: "rule-2",
      matchCount: 1,
      topMatches: [
        {
          label: "Bondi",
          value: 210,
          detail: "Latest week 2026-02-11",
        },
      ],
    });
  });

  it("returns no matches for inactive rules", async () => {
    const { prisma } = await import("@/lib/db");
    const { getSupplierScorecards } = await import("@/services/intelligence/supplier-scorecards");
    const { getInsightRuleEvaluations } = await import("@/services/intelligence/insight-rules");

    vi.mocked(prisma.insightRule.findMany).mockResolvedValue([
      {
        id: "rule-3",
        name: "Muted supplier volatility",
        metric: "SUPPLIER_PRICE_VOLATILITY",
        scope: "RESTAURANT",
        severity: "WATCH",
        threshold: 10,
        minOccurrences: 1,
        isActive: false,
        note: null,
        updatedAt: new Date("2026-03-03T00:00:00Z"),
      },
    ] as never);

    vi.mocked(getSupplierScorecards).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      weeks: 12,
      summary: {
        trackedSuppliers: 1,
        highRiskSuppliers: 1,
        totalSpendAud: 220,
        averageHealthScore: 48,
      },
      rows: [
        {
          supplierId: "sup-1",
          supplierName: "Harbor Produce",
          leadTimeDays: 5,
          totalSpendAud: 220,
          spendSharePct: 73.33,
          invoiceCount: 2,
          ingredientCount: 1,
          averageAbsPriceChangePct: 20,
          priceIncreaseCount: 1,
          healthScore: 48,
          risk: "critical",
          lastInvoiceDate: "2026-02-10",
          topIngredients: ["Avocado"],
          memory: null,
          series: [],
        },
      ],
    });

    const result = await getInsightRuleEvaluations({
      restaurantId: "rest-1",
      brandId: "brand-1",
      userId: "user-1",
    });

    expect(getSupplierScorecards).toHaveBeenCalledWith("rest-1");
    expect(result[0]).toMatchObject({
      id: "rule-3",
      matchCount: 0,
      topMatches: [],
    });
  });
});
