import { describe, it, expect } from "vitest";
import { deriveInsights } from "@/domain/insights/derive";
import type { WeeklyMetricsJSON } from "@/domain/types";

// ─── Shared Fixture ─────────────────────────────────────────────────────────
// Mirrors the calculateWeeklyMetrics test scenario:
// 100 × Pollo Taco @ $10 = $1000 revenue
// Theoretical: 12.5 KG × $20/KG = $250 (25% FC)
// Purchases:   15 KG × $22/KG = $330 (33% FC), variance = +$80 (OVER)
// Purchase Excess: 15 − 12.5 = 2.5 KG → 16.7% (> 8% threshold → flagged)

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

  wins: [],

  suggestedChefActions: [
    "Check Chicken prep quantities — 16.7% above recipe target.",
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

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("deriveInsights", () => {
  it("returns insights array sorted by severity then impact", () => {
    const insights = deriveInsights(BASE_METRICS);
    expect(insights.length).toBeGreaterThan(0);

    // Verify sorting: critical before notable before informational
    for (let i = 1; i < insights.length; i++) {
      const prev = insights[i - 1];
      const curr = insights[i];
      const order = { critical: 0, notable: 1, informational: 2 };
      expect(order[prev.severity]).toBeLessThanOrEqual(order[curr.severity]);
    }
  });

  it("detects compound issue when ingredient has both price and usage flags", () => {
    const insights = deriveInsights(BASE_METRICS);
    const compounds = insights.filter((i) => i.type === "compound_issue");
    expect(compounds.length).toBe(1);
    expect(compounds[0].ingredientName).toBe("Chicken");
    expect(compounds[0].severity).toBe("critical");
    expect(compounds[0].impactAud).toBe(130); // 80 + 50
  });

  it("detects price spike from topMarginDrops", () => {
    const insights = deriveInsights(BASE_METRICS);
    const spikes = insights.filter((i) => i.type === "price_spike");
    expect(spikes.length).toBe(1);
    expect(spikes[0].ingredientName).toBe("Chicken");
    expect(spikes[0].impactAud).toBe(80);
  });

  it("detects usage anomaly from purchaseExcessFlags", () => {
    const insights = deriveInsights(BASE_METRICS);
    const anomalies = insights.filter((i) => i.type === "usage_anomaly");
    expect(anomalies.length).toBe(1);
    expect(anomalies[0].ingredientName).toBe("Chicken");
  });

  it("detects cost target breach when real FC > target", () => {
    const insights = deriveInsights(BASE_METRICS);
    const breaches = insights.filter((i) => i.type === "cost_target_breach");
    expect(breaches.length).toBe(1);
    expect(breaches[0].headline).toContain("33.0%");
    expect(breaches[0].headline).toContain("29.0%");
  });

  it("does NOT produce cost_target_breach when FC is under target", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      foodCostRealPct: 25,
      foodCostTargetPct: 29,
    };
    const insights = deriveInsights(metrics);
    const breaches = insights.filter((i) => i.type === "cost_target_breach");
    expect(breaches.length).toBe(0);
  });

  it("produces coverage_gap with critical severity when DCI is LOW", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      dci: "LOW",
      dciReasons: ["Sales data covers 1/7 days", "Purchase data covers 2/11 ingredients (18.2%)"],
    };
    const insights = deriveInsights(metrics);
    const gaps = insights.filter((i) => i.type === "coverage_gap");
    expect(gaps.length).toBe(1);
    expect(gaps[0].severity).toBe("critical");
    expect(gaps[0].headline).toContain("LOW");
  });

  it("produces coverage_gap with informational severity when DCI is MEDIUM", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      dci: "MEDIUM",
      dciReasons: ["Purchase data covers 5/11 ingredients (45.5%)"],
    };
    const insights = deriveInsights(metrics);
    const gaps = insights.filter((i) => i.type === "coverage_gap");
    expect(gaps.length).toBe(1);
    expect(gaps[0].severity).toBe("informational");
  });

  it("produces NO coverage_gap when DCI is HIGH", () => {
    const insights = deriveInsights(BASE_METRICS); // DCI: HIGH
    const gaps = insights.filter((i) => i.type === "coverage_gap");
    expect(gaps.length).toBe(0);
  });

  it("produces efficiency_win when variance is UNDER by significant amount", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      varianceDirection: "UNDER",
      varianceAud: -80,
      foodCostRealPct: 17,
      foodCostRealAud: 170,
      topMarginDrops: [],
      purchaseExcessFlags: [],
    };
    const insights = deriveInsights(metrics);
    const wins = insights.filter((i) => i.type === "efficiency_win");
    expect(wins.length).toBe(1);
    expect(wins[0].headline).toContain("$80.00");
  });

  it("always produces a variance_summary as last informational insight", () => {
    const insights = deriveInsights(BASE_METRICS);
    const summaries = insights.filter((i) => i.type === "variance_summary");
    expect(summaries.length).toBe(1);
    expect(summaries[0].headline).toContain("OVER");
  });

  it("marks price spike as critical when impact > $100", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      topMarginDrops: [
        {
          ...BASE_METRICS.topMarginDrops[0],
          weeklyImpactAud: 150,
        },
      ],
      purchaseExcessFlags: [],
    };
    const insights = deriveInsights(metrics);
    const spikes = insights.filter((i) => i.type === "price_spike");
    expect(spikes[0].severity).toBe("critical");
  });

  it("marks price spike as notable when impact <= $100", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      topMarginDrops: [
        {
          ...BASE_METRICS.topMarginDrops[0],
          weeklyImpactAud: 60,
        },
      ],
      purchaseExcessFlags: [],
    };
    const insights = deriveInsights(metrics);
    const spikes = insights.filter((i) => i.type === "price_spike");
    expect(spikes[0].severity).toBe("notable");
  });

  it("produces positive_trend from wins array", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wins: [{ metric: "Beef: $30 under theoretical", impactAud: 30 }],
    };
    const insights = deriveInsights(metrics);
    const trends = insights.filter((i) => i.type === "positive_trend");
    expect(trends.length).toBe(1);
    expect(trends[0].impactAud).toBe(30);
  });

  it("handles empty alerts gracefully (no margin drops, no purchase excess)", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      topMarginDrops: [],
      purchaseExcessFlags: [],
      varianceDirection: "ON_TARGET",
      varianceAud: 5,
      foodCostRealPct: 26,
    };
    const insights = deriveInsights(metrics);
    // Should still have at least variance_summary
    expect(insights.length).toBeGreaterThanOrEqual(1);
    expect(insights.some((i) => i.type === "variance_summary")).toBe(true);
    // No compounds, spikes, or anomalies
    expect(insights.filter((i) => i.type === "compound_issue").length).toBe(0);
    expect(insights.filter((i) => i.type === "price_spike").length).toBe(0);
    expect(insights.filter((i) => i.type === "usage_anomaly").length).toBe(0);
  });
});

// ─── Trend Insights (WoW + Ingredient Price Drift) ──────────────────────────

describe("deriveInsights — week-over-week trends", () => {
  it("produces wow_revenue insight when wowSalesChangePct is present", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowSalesChangePct: -20,
    };
    const insights = deriveInsights(metrics);
    const wow = insights.filter((i) => i.type === "wow_revenue");
    expect(wow.length).toBe(1);
    expect(wow[0].headline).toContain("down");
    expect(wow[0].headline).toContain("20.0%");
    expect(wow[0].severity).toBe("notable"); // >15% is notable
  });

  it("produces wow_revenue as informational for small changes", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowSalesChangePct: 5,
    };
    const insights = deriveInsights(metrics);
    const wow = insights.filter((i) => i.type === "wow_revenue");
    expect(wow.length).toBe(1);
    expect(wow[0].severity).toBe("informational");
    expect(wow[0].headline).toContain("up");
  });

  it("does NOT produce wow_revenue when field is undefined", () => {
    const insights = deriveInsights(BASE_METRICS); // no wow fields
    const wow = insights.filter((i) => i.type === "wow_revenue");
    expect(wow.length).toBe(0);
  });

  it("produces wow_fc_trend when FC% changes by >= 0.5 points", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowFoodCostPtChange: 3.2,
    };
    const insights = deriveInsights(metrics);
    const fc = insights.filter((i) => i.type === "wow_fc_trend");
    expect(fc.length).toBe(1);
    expect(fc[0].severity).toBe("notable"); // >2 points is notable
    expect(fc[0].headline).toContain("up");
    expect(fc[0].headline).toContain("3.2%");
  });

  it("does NOT produce wow_fc_trend for tiny changes (< 0.5 points)", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowFoodCostPtChange: 0.3,
    };
    const insights = deriveInsights(metrics);
    const fc = insights.filter((i) => i.type === "wow_fc_trend");
    expect(fc.length).toBe(0);
  });

  it("produces wow_variance_trend when variance change exceeds $30", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowVarianceAudChange: 75,
    };
    const insights = deriveInsights(metrics);
    const v = insights.filter((i) => i.type === "wow_variance_trend");
    expect(v.length).toBe(1);
    expect(v[0].headline).toContain("increased");
  });

  it("does NOT produce wow_variance_trend for small changes (<= $30)", () => {
    const metrics: WeeklyMetricsJSON = {
      ...BASE_METRICS,
      wowVarianceAudChange: 15,
    };
    const insights = deriveInsights(metrics);
    const v = insights.filter((i) => i.type === "wow_variance_trend");
    expect(v.length).toBe(0);
  });
});

describe("deriveInsights — ingredient price drift", () => {
  const PRIOR_METRICS: WeeklyMetricsJSON = {
    ...BASE_METRICS,
    weekStart: "2026-02-23",
    weekEnd: "2026-03-01",
    ingredientBreakdown: [
      {
        ingredientName: "Chicken",
        ingredientId: "ing-1",
        baseUnit: "KG",
        currentPriceAP: 18, // was $18 last week
        yieldPct: 80,
        theoreticalConsumptionAP: 12.5,
        actualPurchasedAP: 13,
        differenceAP: 0.5,
        costTheoreticalAud: 225,
        costActualAud: 234,
        varianceAud: 9,
      },
    ],
  };

  it("detects ingredient price drift when AP changes > 5%", () => {
    // Current: $20/kg, Prior: $18/kg → +11.1%
    const insights = deriveInsights(BASE_METRICS, PRIOR_METRICS);
    const drifts = insights.filter((i) => i.type === "ingredient_price_drift");
    expect(drifts.length).toBe(1);
    expect(drifts[0].ingredientName).toBe("Chicken");
    expect(drifts[0].headline).toContain("up");
    expect(drifts[0].headline).toContain("11.1%");
  });

  it("ignores ingredient price drift when AP change <= 5%", () => {
    const priorSmallChange: WeeklyMetricsJSON = {
      ...PRIOR_METRICS,
      ingredientBreakdown: [
        {
          ...PRIOR_METRICS.ingredientBreakdown[0],
          currentPriceAP: 19.5, // $19.50 → $20 = +2.6% < 5%
        },
      ],
    };
    const insights = deriveInsights(BASE_METRICS, priorSmallChange);
    const drifts = insights.filter((i) => i.type === "ingredient_price_drift");
    expect(drifts.length).toBe(0);
  });

  it("detects downward price drift as informational", () => {
    // Current has $20, prior had $24 → -16.7%
    const priorExpensive: WeeklyMetricsJSON = {
      ...PRIOR_METRICS,
      ingredientBreakdown: [
        {
          ...PRIOR_METRICS.ingredientBreakdown[0],
          currentPriceAP: 24,
        },
      ],
    };
    const insights = deriveInsights(BASE_METRICS, priorExpensive);
    const drifts = insights.filter((i) => i.type === "ingredient_price_drift");
    expect(drifts.length).toBe(1);
    expect(drifts[0].headline).toContain("down");
    expect(drifts[0].headline).toContain("16.7%");
    expect(drifts[0].severity).toBe("notable"); // >15%
  });

  it("produces no drift insights when priorMetrics is null", () => {
    const insights = deriveInsights(BASE_METRICS, null);
    const drifts = insights.filter((i) => i.type === "ingredient_price_drift");
    expect(drifts.length).toBe(0);
  });

  it("produces no drift insights when priorMetrics is undefined", () => {
    const insights = deriveInsights(BASE_METRICS);
    const drifts = insights.filter((i) => i.type === "ingredient_price_drift");
    expect(drifts.length).toBe(0);
  });
});

// ─── Multi-Week Trend Detection ─────────────────────────────────────────────

describe("deriveInsights — multi-week trends", () => {
  // Build 4 weeks of FC% series: 33 (current) → 31 → 29 → 27 (3 consecutive rises)
  const week3: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-09", weekEnd: "2026-02-15", foodCostRealPct: 27 };
  const week2: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-16", weekEnd: "2026-02-22", foodCostRealPct: 29 };
  const week1: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-23", weekEnd: "2026-03-01", foodCostRealPct: 31 };
  // Current: foodCostRealPct: 33 (from BASE_METRICS)

  it("detects FC% rising 3+ consecutive weeks as multi_week_fc_trend", () => {
    const insights = deriveInsights(BASE_METRICS, week1, [week2, week3]);
    const multiFC = insights.filter((i) => i.type === "multi_week_fc_trend");
    expect(multiFC.length).toBe(1);
    expect(multiFC[0].headline).toContain("rising");
    expect(multiFC[0].headline).toContain("4 consecutive weeks");
    expect(multiFC[0].severity).toBe("critical"); // >=3 rises
  });

  it("detects FC% falling consecutively as informational", () => {
    // Series: 25 → 28 → 31 → 33 (3 consecutive drops from current perspective: 25 < 28 < 31 < 33)
    const currentLow: WeeklyMetricsJSON = { ...BASE_METRICS, foodCostRealPct: 25 };
    const prior1: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-23", foodCostRealPct: 28 };
    const prior2: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-16", foodCostRealPct: 31 };
    const prior3: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-09", foodCostRealPct: 33 };

    const insights = deriveInsights(currentLow, prior1, [prior2, prior3]);
    const multiFC = insights.filter((i) => i.type === "multi_week_fc_trend");
    expect(multiFC.length).toBe(1);
    expect(multiFC[0].headline).toContain("improving");
    expect(multiFC[0].severity).toBe("informational");
  });

  it("does NOT detect multi_week_fc_trend with only 1 prior week", () => {
    // 2 data points = 1 rise, needs >=2 rises for multi-week
    const insights = deriveInsights(BASE_METRICS, week1, []);
    const multiFC = insights.filter((i) => i.type === "multi_week_fc_trend");
    expect(multiFC.length).toBe(0);
  });

  it("detects multi_week_price_drift for ingredient rising 3+ weeks", () => {
    const ingBreakdown = (price: number) => [{
      ...BASE_METRICS.ingredientBreakdown[0],
      currentPriceAP: price,
    }];

    const current: WeeklyMetricsJSON = { ...BASE_METRICS, ingredientBreakdown: ingBreakdown(24) };
    const prior1: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-23", ingredientBreakdown: ingBreakdown(22) };
    const prior2: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-16", ingredientBreakdown: ingBreakdown(20) };
    const prior3: WeeklyMetricsJSON = { ...BASE_METRICS, weekStart: "2026-02-09", ingredientBreakdown: ingBreakdown(18) };

    const insights = deriveInsights(current, prior1, [prior2, prior3]);
    const drifts = insights.filter((i) => i.type === "multi_week_price_drift");
    expect(drifts.length).toBe(1);
    expect(drifts[0].ingredientName).toBe("Chicken");
    expect(drifts[0].headline).toContain("rising");
    expect(drifts[0].headline).toContain("consecutive weeks");
  });

  it("does NOT produce multi-week trends when priorWeeks is empty", () => {
    const insights = deriveInsights(BASE_METRICS, week1);
    const multiFC = insights.filter((i) => i.type === "multi_week_fc_trend");
    const multiPrice = insights.filter((i) => i.type === "multi_week_price_drift");
    expect(multiFC.length).toBe(0);
    expect(multiPrice.length).toBe(0);
  });
});

// ─── Coverage Gap Reclassification ──────────────────────────────────────────

describe("deriveInsights — coverage gap reclassification", () => {
  const NO_RECIPE_METRICS: WeeklyMetricsJSON = {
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

  it("reclassifies margin drop as coverage_gap when theoreticalConsumptionAP < epsilon", () => {
    const insights = deriveInsights(NO_RECIPE_METRICS);
    const spikes = insights.filter((i) => i.type === "price_spike" && i.ingredientId === "ing-99");
    const gaps = insights.filter((i) => i.type === "coverage_gap" && i.ingredientId === "ing-99");

    expect(spikes.length).toBe(0);
    expect(gaps.length).toBe(1);
    expect(gaps[0].headline).toContain("Braised Beef");
    expect(gaps[0].headline).toContain("no recipe");
    expect(gaps[0].headline).toContain("$185.00");
    expect(gaps[0].actionable).toContain("recipe/mapping");
  });

  it("uses notable severity for coverage_gap with impact > $100", () => {
    const insights = deriveInsights(NO_RECIPE_METRICS);
    const gap = insights.find((i) => i.type === "coverage_gap" && i.ingredientId === "ing-99");
    expect(gap?.severity).toBe("notable");
  });

  it("uses informational severity for coverage_gap with impact <= $100", () => {
    const metrics: WeeklyMetricsJSON = {
      ...NO_RECIPE_METRICS,
      topMarginDrops: [{ ...NO_RECIPE_METRICS.topMarginDrops[0], weeklyImpactAud: 60 }],
    };
    const insights = deriveInsights(metrics);
    const gap = insights.find((i) => i.type === "coverage_gap" && i.ingredientId === "ing-99");
    expect(gap?.severity).toBe("informational");
  });

  it("does NOT add coverage_gap ingredient to priceIssueIds (no compound_issue)", () => {
    const metrics: WeeklyMetricsJSON = {
      ...NO_RECIPE_METRICS,
      purchaseExcessFlags: [
        {
          ingredientName: "Braised Beef",
          ingredientId: "ing-99",
          purchasedAP_kg: 15,
          theoreticalAP_kg: 0,
          differenceKg: 15,
          excessPct: 100,
          estimatedExcessAud: 185,
        },
      ],
    };
    const insights = deriveInsights(metrics);
    const compounds = insights.filter((i) => i.type === "compound_issue" && i.ingredientId === "ing-99");
    expect(compounds.length).toBe(0);
  });

  it("preserves normal price_spike when theoreticalConsumptionAP > 0", () => {
    // BASE_METRICS Chicken has theoretical 12.5 — should stay as price_spike
    const insights = deriveInsights(BASE_METRICS);
    const spikes = insights.filter((i) => i.type === "price_spike");
    expect(spikes.length).toBe(1);
    expect(spikes[0].ingredientName).toBe("Chicken");
  });
});

// ─── WoW Suppression ───────────────────────────────────────────────────────

describe("deriveInsights — WoW suppression when prior week has insufficient data", () => {
  const SPARSE_PRIOR: WeeklyMetricsJSON = {
    ...BASE_METRICS,
    weekStart: "2026-02-23",
    weekEnd: "2026-03-01",
    salesDaysCount: 1,
  };

  it("suppresses wow_revenue when priorMetrics.salesDaysCount < 3", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowSalesChangePct: 1152.2 };
    const insights = deriveInsights(metrics, SPARSE_PRIOR);
    expect(insights.filter((i) => i.type === "wow_revenue").length).toBe(0);
  });

  it("suppresses wow_fc_trend when priorMetrics.salesDaysCount < 3", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowFoodCostPtChange: 25 };
    const insights = deriveInsights(metrics, SPARSE_PRIOR);
    expect(insights.filter((i) => i.type === "wow_fc_trend").length).toBe(0);
  });

  it("suppresses wow_variance_trend when priorMetrics.salesDaysCount < 3", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowVarianceAudChange: 500 };
    const insights = deriveInsights(metrics, SPARSE_PRIOR);
    expect(insights.filter((i) => i.type === "wow_variance_trend").length).toBe(0);
  });

  it("allows WoW insights when priorMetrics.salesDaysCount >= 3", () => {
    const validPrior: WeeklyMetricsJSON = { ...SPARSE_PRIOR, salesDaysCount: 3 };
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowSalesChangePct: -20 };
    const insights = deriveInsights(metrics, validPrior);
    expect(insights.filter((i) => i.type === "wow_revenue").length).toBe(1);
  });

  it("allows WoW insights when priorMetrics is undefined (existing behavior)", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowSalesChangePct: -20 };
    const insights = deriveInsights(metrics);
    expect(insights.filter((i) => i.type === "wow_revenue").length).toBe(1);
  });

  it("allows WoW insights when priorMetrics is null (existing behavior)", () => {
    const metrics: WeeklyMetricsJSON = { ...BASE_METRICS, wowSalesChangePct: -20 };
    const insights = deriveInsights(metrics, null);
    expect(insights.filter((i) => i.type === "wow_revenue").length).toBe(1);
  });
});
