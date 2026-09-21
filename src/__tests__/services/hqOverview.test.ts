import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    userRestaurant: {
      findMany: vi.fn(),
    },
    weeklyReport: {
      findMany: vi.fn(),
    },
  },
}));

function buildMetrics(params: {
  restaurantId: string;
  restaurant: string;
  weekStart: string;
  salesTotal: number;
  foodCostRealPct: number;
  varianceAud: number;
  potentialSavingsAud: number;
  dciScore: number;
  priceImpact?: number;
}) {
  return {
    restaurantId: params.restaurantId,
    restaurant: params.restaurant,
    weekStart: params.weekStart,
    weekEnd: params.weekStart,
    salesTotal: params.salesTotal,
    foodCostRealPct: params.foodCostRealPct,
    varianceAud: params.varianceAud,
    potentialSavingsAud: params.potentialSavingsAud,
    dciScore: params.dciScore,
    priceVarianceDetails: params.priceImpact
      ? [{ ingredientId: "ing-1", ingredientName: "Avocado", impactAud: params.priceImpact }]
      : [],
    purchaseAnomalies: [],
    usageVarianceDetails: [],
    purchaseExcessFlags: [],
    prepLossSignals: [],
  };
}

describe("getHqOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-30T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("compares branches and surfaces recurring ingredients across the brand", async () => {
    const { prisma } = await import("@/lib/db");
    const { getHqOverview } = await import("@/services/intelligence/hq-overview");

    vi.mocked(prisma.userRestaurant.findMany).mockResolvedValue([
      {
        restaurantId: "brand-1",
        restaurant: { id: "brand-1", name: "ProfitLens HQ" },
      },
      {
        restaurantId: "branch-1",
        restaurant: { id: "branch-1", name: "Bondi" },
      },
    ] as never);

    vi.mocked(prisma.weeklyReport.findMany).mockResolvedValue([
      {
        restaurantId: "brand-1",
        status: "GENERATED",
        dataConfidence: "HIGH",
        metricsJson: buildMetrics({
          restaurantId: "brand-1",
          restaurant: "ProfitLens HQ",
          weekStart: "2026-02-10",
          salesTotal: 2000,
          foodCostRealPct: 31,
          varianceAud: 180,
          potentialSavingsAud: 70,
          dciScore: 91,
          priceImpact: 30,
        }),
      },
      {
        restaurantId: "branch-1",
        status: "SENT",
        dataConfidence: "MEDIUM",
        metricsJson: buildMetrics({
          restaurantId: "branch-1",
          restaurant: "Bondi",
          weekStart: "2026-02-11",
          salesTotal: 1800,
          foodCostRealPct: 34,
          varianceAud: 210,
          potentialSavingsAud: 90,
          dciScore: 84,
          priceImpact: 25,
        }),
      },
    ] as never);

    const result = await getHqOverview("user-1", "brand-1", 12);

    expect(result.summary.locations).toBe(2);
    expect(result.summary.reportingLocations).toBe(2);
    expect(result.summary.totalSalesAud).toBe(3800);
    expect(result.summary.totalPotentialSavingsAud).toBe(160);
    expect(result.summary.avgFoodCostRealPct).toBe(32.5);

    expect(result.locations.map((row) => row.name)).toEqual(["ProfitLens HQ", "Bondi"]);
    expect(result.recurringIngredients).toHaveLength(1);
    expect(result.recurringIngredients[0]).toMatchObject({
      ingredientId: "ing-1",
      ingredientName: "Avocado",
      branchCount: 2,
      dominantSignal: "price_variance",
      totalLeakageAud: 55,
    });
  });
});
