import { describe, it, expect } from "vitest";
import {
  calculateWeeklyMetrics,
  type EngineInput,
} from "@/domain/engine/calculateWeeklyMetrics";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import {
  getPurchaseExcessFlags,
  getTotalPurchaseExcessAud,
  isRecoverableTotalConsistent,
} from "@/domain/finance/financial-semantics";

const KG_CHICKEN = {
  id: "ing-1",
  name: "Chicken",
  baseUnit: "KG",
  defaultYieldPct: 80,
  currentPriceAP: 20,
};

function baseInput(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    restaurant: { id: "rest-1", name: "Fonda Test", foodCostTargetPct: 29 },
    weekStart: "2026-03-02",
    weekEnd: "2026-03-08",
    salesDaysCount: 7,
    salesLines: [
      {
        date: "2026-03-02",
        posItemId: "pos-1",
        quantity: 100,
        revenue: 1000,
        recipeIngredients: [
          { ingredientId: "ing-1", quantityEP: 0.1, recipeFactor: 1.0, yieldPct: 80 },
        ],
      },
    ],
    purchaseLines: [
      { ingredientId: "ing-1", baseQuantity: 15, baseUnitCost: 22, totalCost: 330 },
    ],
    ingredients: [KG_CHICKEN],
    ...overrides,
  };
}

describe("v2.1 financial contract", () => {
  it("1. over-purchasing with stock build is purchase variance, never confirmed waste", () => {
    const result = calculateWeeklyMetrics(baseInput());
    // Language guard: flags and notes must not claim physical waste.
    expect(result.purchaseExcessFlags.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.purchaseExcessFlags)).not.toMatch(/waste/i);
    const notes = result.narrativeNotes.join(" ");
    expect(notes).not.toMatch(/waste confirmed/i);
    // Engine has no stock counts, so no field may claim waste.
    expect("totalWasteAud" in result).toBe(false);
    expect("wasteFlags" in result).toBe(false);
  });

  it("2. incomplete data yields limited metrics (null, not zero)", () => {
    const degraded = calculateWeeklyMetrics(
      baseInput({
        salesLines: [
          { date: "2026-03-02", posItemId: "daily-total", quantity: 1, revenue: 1000, recipeIngredients: [] },
        ],
        salesDaysCount: 1,
      }),
    );
    expect(degraded.engineMode).toBe("INGREDIENT_INTELLIGENCE");
    expect(degraded.varianceAud).toBeNull();
    expect(degraded.variancePct).toBeNull();
    expect(degraded.totalPurchaseExcessAud).toBeNull();
    expect(degraded.totalPurchaseExcess_kg).toBeNull();
    expect(degraded.dci).toBe("LOW");
  });

  it("3. one difference is never summed twice (recoverable total is exclusive)", () => {
    const result = calculateWeeklyMetrics(baseInput());
    expect(isRecoverableTotalConsistent(result)).toBe(true);
    // Breakdown amounts partition the variance (no hidden extra bucket).
    const parts = (result.recoverableBreakdown ?? []).reduce((s, b) => s + b.amountAud, 0);
    if (result.varianceBreakdown && result.varianceAud != null) {
      expect(Math.abs(parts - result.varianceAud)).toBeLessThan(1.01);
    }
    // Breakdown sources are exclusive — no "purchaseExcess" extra bucket.
    const sources = (result.recoverableBreakdown ?? []).map((b) => b.source).sort();
    expect(sources).not.toContain("purchaseExcess" as never);
    expect(new Set(sources).size).toBe(sources.length);
  });

  it("4. incompatible units are never aggregated into kg totals", () => {
    const eachIngredient = {
      id: "ing-each",
      name: "Buns",
      baseUnit: "EACH",
      defaultYieldPct: 100,
      currentPriceAP: 1,
    };
    const result = calculateWeeklyMetrics(
      baseInput({
        salesLines: [
          {
            date: "2026-03-02",
            posItemId: "pos-1",
            quantity: 10,
            revenue: 500,
            recipeIngredients: [
              { ingredientId: "ing-each", quantityEP: 1, recipeFactor: 1.0, yieldPct: 100 },
            ],
          },
        ],
        purchaseLines: [
          { ingredientId: "ing-each", baseQuantity: 20, baseUnitCost: 1, totalCost: 20 },
        ],
        ingredients: [eachIngredient],
      }),
    );
    // No mass ingredients → kg totals unavailable, AUD stays additive.
    expect(result.totalPurchasesAP_kg).toBeNull();
    expect(result.totalTheoreticalAP_kg).toBeNull();
    expect(result.totalPurchaseExcess_kg).toBeNull();
    expect(result.totalPurchaseExcessAud).not.toBeNull();
  });

  it("5. legacy reports stay readable (V1 waste → V2.1 purchase excess)", () => {
    const legacy = {
      restaurant: "Fonda Test",
      restaurantId: "rest-1",
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
      currency: "AUD",
      generatedAt: "2026-03-09T00:00:00Z",
      engineMode: "FULL_VARIANCE",
      salesTotal: 1000,
      salesDaysCount: 7,
      salesLineCount: 100,
      foodCostTheoreticalAud: 250,
      foodCostTheoreticalPct: 25,
      foodCostRealAud: 330,
      foodCostRealPct: 33,
      foodCostTargetPct: 29,
      variancePct: 8,
      varianceAud: 80,
      varianceDirection: "OVER",
      totalPurchasesAP_kg: 15,
      totalTheoreticalAP_kg: 12.5,
      totalWaste_kg: 2.5,
      totalWastePct: 16.67,
      totalWasteAud: 50,
      weeklyTargetPct: 29,
      potentialSavingsAud: 56,
      dci: "HIGH",
      dciScore: 90,
      dciReasons: [],
      dciSalesCoverage: 100,
      dciPurchaseCoverage: 100,
      recipeCoveragePct: 100,
      confidence: {
        foodCostTheoretical: "HIGH",
        foodCostReal: "HIGH",
        variance: "HIGH",
        waste: "HIGH",
        marginKillers: "HIGH",
        recoverableMargin: "HIGH",
        trend: "UNAVAILABLE",
      },
      estimatedLeakAud: null,
      priceVarianceDetails: [],
      purchaseAnomalies: [],
      usageVarianceDetails: [],
      recipeDriftFlags: [],
      varianceBreakdown: {
        priceVarianceAud: 40,
        usageVarianceAud: 30,
        unexplainedAud: 10,
      },
      prepLossSignals: [],
      narrativeNotes: [],
      topMarginDrops: [],
      wasteFlags: [
        {
          ingredientName: "Chicken",
          ingredientId: "ing-1",
          purchasedAP_kg: 15,
          theoreticalAP_kg: 12.5,
          differenceKg: 2.5,
          wastePct: 16.67,
          estimatedWasteAud: 50,
        },
      ],
      wins: [],
      suggestedChefActions: [],
      ingredientBreakdown: [],
    };
    const normalized = normalizeWeeklyMetrics(legacy);
    expect(normalized.contractVersion).toBe("2.1");
    expect(normalized.purchaseExcessFlags).toHaveLength(1);
    expect(normalized.purchaseExcessFlags[0].excessPct).toBeCloseTo(16.67, 2);
    expect(normalized.purchaseExcessFlags[0].estimatedExcessAud).toBe(50);
    expect(getPurchaseExcessFlags(normalized)).toHaveLength(1);
    expect(getTotalPurchaseExcessAud(normalized)).toBe(50);
    // Legacy "waste"-sourced breakdown is reinterpreted as unexplained (no double count).
    expect(
      (normalized.recoverableBreakdown ?? []).map((b) => b.source),
    ).not.toContain("waste" as never);
  });
});
