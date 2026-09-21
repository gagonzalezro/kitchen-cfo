import { describe, it, expect } from "vitest";
import {
  generateOwnerNarrative,
  generateChefNarrative,
} from "@/services/llm/generateNarrative.deterministic";
import type { WeeklyMetricsJSON } from "@/domain/types";

// ─── Shared Fixture ─────────────────────────────────────────────────────────

const BASE_METRICS: WeeklyMetricsJSON = {
  restaurant: "Fonda Test",
  restaurantId: "rest-1",
  weekStart: "2026-03-02",
  weekEnd: "2026-03-08",
  currency: "AUD",
  generatedAt: "2026-03-09T00:00:00Z",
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
  totalPurchaseExcess_kg: 2.5,
  totalPurchaseExcessPct: 16.67,
  totalPurchaseExcessAud: 50,
  weeklyTargetPct: 29,
  potentialSavingsAud: 56,
  dci: "HIGH",
  dciScore: 90,
  dciReasons: [],
  dciSalesCoverage: 100,
  dciPurchaseCoverage: 100,
  recipeCoveragePct: 100,

  engineMode: "FULL_VARIANCE",
  contractVersion: "2.1",
  methodologyVersion: "v2.1-purchase-variance",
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
  varianceBreakdown: null,
  prepLossSignals: [],
  narrativeNotes: [],

  topMarginDrops: [
    {
      ingredientName: "Chicken",
      ingredientId: "ing-1",
      priceAPPrevious: 20,
      priceAPCurrent: 22,
      priceChangePct: 10,
      marginPrevPct: 0,
      marginCurrPct: 0,
      weeklyImpactAud: 80,
    },
  ],
  wins: [],
  suggestedChefActions: [],
  purchaseExcessFlags: [
    {
      ingredientName: "Chicken",
      ingredientId: "ing-1",
      purchasedAP_kg: 15,
      theoreticalAP_kg: 12.5,
      differenceKg: 2.5,
      excessPct: 16.67,
      estimatedExcessAud: 50,
    },
  ],
  ingredientBreakdown: [
    {
      ingredientName: "Chicken",
      ingredientId: "ing-1",
      baseUnit: "KG",
      currentPriceAP: 20,
      yieldPct: 80,
      theoreticalConsumptionAP: 12.5,
      actualPurchasedAP: 15,
      differenceAP: 2.5,
      costTheoreticalAud: 250,
      costActualAud: 330,
      varianceAud: 80,
    },
  ],
};

const PRIOR_METRICS: WeeklyMetricsJSON = {
  ...BASE_METRICS,
  weekStart: "2026-02-23",
  weekEnd: "2026-03-01",
  ingredientBreakdown: [
    {
      ...BASE_METRICS.ingredientBreakdown[0],
      currentPriceAP: 16, // was $16 last week → now $20 = +25% drift
    },
  ],
};

const METRICS_WITH_WOW: WeeklyMetricsJSON = {
  ...BASE_METRICS,
  wowSalesChangePct: -18,
  wowFoodCostPtChange: 3.5,
  wowVarianceAudChange: 60,
};

// ─── Owner Narrative Tests ──────────────────────────────────────────────────

describe("generateOwnerNarrative", () => {
  it("produces a non-empty string with financial opening", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result.length).toBeGreaterThan(50);
    expect(result).toContain("$1000.00");
    expect(result).toContain("33.0%");
  });

  it("includes compound issue when ingredient has both price + usage", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).toContain("Chicken");
    expect(result).toContain("Priority alerts");
  });

  it("includes savings closing when potentialSavingsAud > 0", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).toContain("$56.00");
  });

  it("includes DCI warning when dci is LOW", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      dci: "LOW",
      dciReasons: ["Sales data covers 1/7 days"],
    };
    const result = generateOwnerNarrative(metrics);
    expect(result).toContain("WARNING");
  });

  it("includes Trends section when wow fields are present", () => {
    const result = generateOwnerNarrative(METRICS_WITH_WOW);
    expect(result).toContain("Trends:");
    expect(result).toContain("down");
    expect(result).toContain("18.0%");
  });

  it("does NOT include Trends section when no wow fields", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).not.toContain("Trends:");
  });

  it("includes ingredient price drift when priorMetrics provided", () => {
    const result = generateOwnerNarrative(BASE_METRICS, PRIOR_METRICS);
    expect(result).toContain("Trends:");
    expect(result).toContain("Chicken");
    // 20 vs 16 = +25% drift
    expect(result).toContain("25.0%");
  });

  it("does NOT include drift when priorMetrics is null", () => {
    const result = generateOwnerNarrative(BASE_METRICS, null);
    // No wow fields + no prior = no trend section
    expect(result).not.toContain("Trends:");
  });
});

// ─── Chef Narrative Tests ───────────────────────────────────────────────────

describe("generateChefNarrative", () => {
  it("produces a non-empty string with collaborative opening", () => {
    const result = generateChefNarrative(BASE_METRICS);
    expect(result.length).toBeGreaterThan(50);
    expect(result).toContain("kitchen");
    expect(result).toContain("$1000.00");
  });

  it("includes opportunities when issues exist", () => {
    const result = generateChefNarrative(BASE_METRICS);
    expect(result).toContain("Opportunities");
    expect(result).toContain("Chicken");
  });

  it("includes weekly focus", () => {
    const result = generateChefNarrative(BASE_METRICS);
    expect(result).toContain("This week's focus");
  });

  it("includes DCI note when LOW", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      dci: "LOW",
      dciReasons: ["Partial data"],
    };
    const result = generateChefNarrative(metrics);
    expect(result).toContain("partial");
  });

  it("includes Trend context when priorMetrics provided with notable drift", () => {
    const result = generateChefNarrative(BASE_METRICS, PRIOR_METRICS);
    expect(result).toContain("Trend context");
    expect(result).toContain("Chicken");
  });

  it("includes Trend context when wow FC change is present", () => {
    const result = generateChefNarrative(METRICS_WITH_WOW);
    expect(result).toContain("Trend context");
    expect(result).toContain("3.5%");
  });

  it("does NOT include Trend context when no trends", () => {
    const result = generateChefNarrative(BASE_METRICS, null);
    expect(result).not.toContain("Trend context");
  });

  it("does not use blame words", () => {
    const result = generateChefNarrative(BASE_METRICS);
    const forbidden = ["loss", "theft", "stealing", "waste", "problem", "failure", "blame"];
    for (const word of forbidden) {
      expect(result.toLowerCase()).not.toContain(word);
    }
  });
});

// ─── Fix 5: FC% Confidence Label ─────────────────────────────────────────────

describe("FC% confidence label", () => {
  const LOW_COVERAGE_METRICS: WeeklyMetricsJSON = {
    ...BASE_METRICS,
    dci: "LOW",
    dciScore: 35,
    dciReasons: ["Sales data covers 1/7 days"],
    dciPurchaseCoverage: 55,
    recipeCoveragePct: 40,
  };

  it("owner narrative includes LOW confidence label when DCI is LOW", () => {
    const result = generateOwnerNarrative(LOW_COVERAGE_METRICS);
    expect(result).toContain("LOW confidence");
  });

  it("chef narrative includes LOW confidence label when DCI is LOW", () => {
    const result = generateChefNarrative(LOW_COVERAGE_METRICS);
    expect(result).toContain("LOW confidence");
  });

  it("owner narrative has NO confidence label when coverages are adequate", () => {
    const result = generateOwnerNarrative(BASE_METRICS); // 100% coverage
    expect(result).not.toContain("LOW confidence");
  });

  it("chef narrative has NO confidence label when coverages are adequate", () => {
    const result = generateChefNarrative(BASE_METRICS);
    expect(result).not.toContain("LOW confidence");
  });
});

// ─── Fix 4: Typed Action Engine ──────────────────────────────────────────────

describe("typed action engine", () => {
  it("renders supplier-specific action for price_spike", () => {
    // BASE_METRICS has a price spike on Chicken (also compound due to purchase excess)
    // Remove purchase excess to isolate price_spike
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, purchaseExcessFlags: [] };
    const result = generateOwnerNarrative(metrics);
    expect(result).toContain("Review Chicken supplier pricing");
    expect(result).toContain("compare against backup suppliers");
  });

  it("renders prep-specific action for usage_anomaly", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, topMarginDrops: [] };
    const result = generateOwnerNarrative(metrics);
    expect(result).toContain("Audit Chicken prep quantities");
    expect(result).toContain("portioning against recipe spec");
  });
});

// ─── Fix 1+3: Coverage Gap in Narrative ─────────────────────────────────────

describe("coverage gap rendering in narrative", () => {
  const GAP_METRICS: WeeklyMetricsJSON = {
    ...BASE_METRICS,
    topMarginDrops: [
      {
        ingredientName: "Braised Beef",
        ingredientId: "ing-99",
        priceAPPrevious: 0,
        priceAPCurrent: 12.33,
        priceChangePct: 0,
        marginPrevPct: 0,
        marginCurrPct: 0,
        weeklyImpactAud: 185,
      },
    ],
    purchaseExcessFlags: [],
    ingredientBreakdown: [
      ...BASE_METRICS.ingredientBreakdown,
      {
        ingredientName: "Braised Beef",
        ingredientId: "ing-99",
        baseUnit: "KG",
        currentPriceAP: 12.33,
        yieldPct: 100,
        theoreticalConsumptionAP: 0,
        actualPurchasedAP: 15,
        differenceAP: 15,
        costTheoreticalAud: 0,
        costActualAud: 185,
        varianceAud: 185,
      },
    ],
  };

  it("owner narrative shows Data quality section for per-ingredient coverage gaps", () => {
    const result = generateOwnerNarrative(GAP_METRICS);
    expect(result).toContain("Data quality");
    expect(result).toContain("Braised Beef");
    expect(result).toContain("no recipe");
    // Should NOT contain price spike action for this ingredient
    expect(result).not.toContain("Review Braised Beef supplier pricing");
  });

  it("chef narrative shows recipe-needed note for per-ingredient coverage gaps", () => {
    const result = generateChefNarrative(GAP_METRICS);
    expect(result).toContain("recipes added");
    expect(result).toContain("Braised Beef");
  });
});

// ─── Fix 3: Signal Cap on LOW DCI ───────────────────────────────────────────

describe("signal cap on LOW DCI", () => {
  // Create metrics with many operational signals + LOW DCI
  const MANY_SIGNALS_LOW_DCI: WeeklyMetricsJSON = {
    ...BASE_METRICS,
    dci: "LOW",
    dciScore: 40,
    dciReasons: ["Sales data covers 1/7 days"],
    topMarginDrops: [
      { ingredientName: "Ing A", ingredientId: "a", priceAPPrevious: 10, priceAPCurrent: 15, priceChangePct: 50, marginPrevPct: 0, marginCurrPct: 0, weeklyImpactAud: 200 },
      { ingredientName: "Ing B", ingredientId: "b", priceAPPrevious: 10, priceAPCurrent: 14, priceChangePct: 40, marginPrevPct: 0, marginCurrPct: 0, weeklyImpactAud: 150 },
      { ingredientName: "Ing C", ingredientId: "c", priceAPPrevious: 10, priceAPCurrent: 13, priceChangePct: 30, marginPrevPct: 0, marginCurrPct: 0, weeklyImpactAud: 120 },
      { ingredientName: "Ing D", ingredientId: "d", priceAPPrevious: 10, priceAPCurrent: 12, priceChangePct: 20, marginPrevPct: 0, marginCurrPct: 0, weeklyImpactAud: 100 },
    ],
    purchaseExcessFlags: [],
    ingredientBreakdown: [
      { ingredientName: "Ing A", ingredientId: "a", baseUnit: "KG", currentPriceAP: 15, yieldPct: 100, theoreticalConsumptionAP: 10, actualPurchasedAP: 20, differenceAP: 10, costTheoreticalAud: 150, costActualAud: 300, varianceAud: 200 },
      { ingredientName: "Ing B", ingredientId: "b", baseUnit: "KG", currentPriceAP: 14, yieldPct: 100, theoreticalConsumptionAP: 10, actualPurchasedAP: 18, differenceAP: 8, costTheoreticalAud: 140, costActualAud: 252, varianceAud: 150 },
      { ingredientName: "Ing C", ingredientId: "c", baseUnit: "KG", currentPriceAP: 13, yieldPct: 100, theoreticalConsumptionAP: 10, actualPurchasedAP: 16, differenceAP: 6, costTheoreticalAud: 130, costActualAud: 208, varianceAud: 120 },
      { ingredientName: "Ing D", ingredientId: "d", baseUnit: "KG", currentPriceAP: 12, yieldPct: 100, theoreticalConsumptionAP: 10, actualPurchasedAP: 15, differenceAP: 5, costTheoreticalAud: 120, costActualAud: 180, varianceAud: 100 },
    ],
  };

  it("owner narrative caps operational signals to 3 when DCI is LOW", () => {
    const result = generateOwnerNarrative(MANY_SIGNALS_LOW_DCI);
    // Should NOT mention Ing D (4th signal)
    expect(result).not.toContain("Ing D");
    // Should mention top 3
    expect(result).toContain("Ing A");
    expect(result).toContain("Ing B");
    expect(result).toContain("Ing C");
  });

  it("chef narrative caps opportunities to 3 when DCI is LOW", () => {
    const result = generateChefNarrative(MANY_SIGNALS_LOW_DCI);
    expect(result).not.toContain("Ing D");
  });
});
