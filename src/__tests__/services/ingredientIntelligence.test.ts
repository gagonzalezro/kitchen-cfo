import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    weeklyReport: {
      findMany: vi.fn(),
    },
    actionMemory: {
      findMany: vi.fn(),
    },
  },
}));

function buildMetrics(weekStart: string, overrides: Record<string, unknown> = {}) {
  return {
    weekStart,
    weekEnd: weekStart,
    restaurantId: "rest-1",
    restaurant: "Bondi",
    salesTotal: 1000,
    foodCostRealPct: 32,
    varianceAud: 120,
    potentialSavingsAud: 80,
    dciScore: 88,
    priceVarianceDetails: [],
    purchaseAnomalies: [],
    usageVarianceDetails: [],
    purchaseExcessFlags: [],
    prepLossSignals: [],
    ...overrides,
  };
}

describe("getIngredientIntelligence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-30T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("aggregates recurring ingredient leakage and attaches action memory", async () => {
    const { prisma } = await import("@/lib/db");
    const { getIngredientIntelligence } = await import("@/services/intelligence/ingredient-intelligence");

    vi.mocked(prisma.weeklyReport.findMany).mockResolvedValue([
      {
        metricsJson: buildMetrics("2026-02-03", {
          priceVarianceDetails: [
            { ingredientId: "ing-1", ingredientName: "Avocado", impactAud: 40 },
          ],
          purchaseExcessFlags: [
            { ingredientId: "ing-1", ingredientName: "Avocado", estimatedExcessAud: 10 },
          ],
        }),
      },
      {
        metricsJson: buildMetrics("2026-02-10", {
          priceVarianceDetails: [
            { ingredientId: "ing-1", ingredientName: "Avocado", impactAud: 20 },
            { ingredientId: "ing-2", ingredientName: "Lime", impactAud: 12 },
          ],
          prepLossSignals: [
            { ingredientId: "ing-1", ingredientName: "Avocado", estimatedImpactAud: 5 },
          ],
        }),
      },
    ] as never);

    vi.mocked(prisma.actionMemory.findMany).mockResolvedValue([
      {
        id: "memory-1",
        kind: "INGREDIENT",
        memoryKey: "ingredient:ing-1",
        title: "Avocado recurring leakage",
        status: "WATCH",
        note: "Watch this for two more weeks",
        impactAud: 75,
        occurrences: 3,
        entityId: "ing-1",
        entityName: "Avocado",
        firstSeenWeek: new Date("2026-02-03T00:00:00Z"),
        lastSeenWeek: new Date("2026-02-10T00:00:00Z"),
        updatedAt: new Date("2026-03-01T00:00:00Z"),
      },
    ] as never);

    const result = await getIngredientIntelligence("rest-1", 12);

    expect(result.summary.trackedIngredients).toBe(2);
    expect(result.summary.recurringIngredients).toBe(1);
    expect(result.summary.totalLeakageAud).toBe(87);
    expect(result.summary.wasteLeakageAud).toBe(15);

    const avocado = result.rows[0];
    expect(avocado.ingredientId).toBe("ing-1");
    expect(avocado.totalLeakageAud).toBe(75);
    expect(avocado.priceWeeks).toBe(2);
    expect(avocado.wasteWeeks).toBe(1);
    expect(avocado.prepLossWeeks).toBe(1);
    expect(avocado.weeksFlagged).toBe(2);
    expect(avocado.dominantSignal).toBe("price_variance");
    expect(avocado.memory?.id).toBe("memory-1");
    expect(avocado.series.map((point) => point.totalLeakageAud)).toEqual([50, 25]);

    const lime = result.rows[1];
    expect(lime.ingredientName).toBe("Lime");
    expect(lime.totalLeakageAud).toBe(12);
  });
});
