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
    expect(result).toContain("AUD $1000.00");
    expect(result).toContain("33.0%");
  });

  it("includes compound issue when ingredient has both price + usage", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).toContain("Chicken");
    expect(result).toContain("Priority alerts");
  });

  it("includes savings closing when potentialSavingsAud > 0", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).toContain("AUD $56.00");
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

  it("includes Week-over-week section when wow fields are present", () => {
    const result = generateOwnerNarrative(METRICS_WITH_WOW);
    expect(result).toContain("Week-over-week");
    expect(result).toContain("down");
    expect(result).toContain("18.0%");
  });

  it("does NOT include Week-over-week section when no wow fields", () => {
    const result = generateOwnerNarrative(BASE_METRICS);
    expect(result).not.toContain("Week-over-week");
  });

  it("includes ingredient price drift when priorMetrics provided", () => {
    const result = generateOwnerNarrative(BASE_METRICS, PRIOR_METRICS);
    expect(result).toContain("Week-over-week");
    expect(result).toContain("Chicken");
    // 20 vs 16 = +25% drift
    expect(result).toContain("25.0%");
  });

  it("does NOT include drift when priorMetrics is null", () => {
    const result = generateOwnerNarrative(BASE_METRICS, null);
    // No wow fields + no prior = no trend section
    expect(result).not.toContain("Week-over-week");
  });
});

// ─── Chef Narrative Tests ───────────────────────────────────────────────────

describe("generateChefNarrative", () => {
  it("produces a non-empty string with collaborative opening", () => {
    const result = generateChefNarrative(BASE_METRICS);
    expect(result.length).toBeGreaterThan(50);
    expect(result).toContain("kitchen");
    expect(result).toContain("AUD $1000.00");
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
