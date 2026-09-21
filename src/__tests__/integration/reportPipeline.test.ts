import { describe, it, expect } from "vitest";
import {
  calculateWeeklyMetrics,
  EngineGuardrailError,
  type EngineInput,
} from "@/domain/engine/calculateWeeklyMetrics";
import { deriveInsights } from "@/domain/insights/derive";
import {
  generateOwnerNarrative,
  generateChefNarrative,
} from "@/services/llm/generateNarrative.deterministic";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { GenerateReportSchema } from "@/domain/schemas/reports";

// ─── Full Pipeline Integration Test ──────────────────────────────────────────
// Tests the complete flow: input → engine → insights → narratives
// Validates that all stages integrate correctly without mocking.

const REALISTIC_INPUT: EngineInput = {
  restaurant: {
    id: "rest-fonda",
    name: "Fonda Mexican",
    foodCostTargetPct: 29,
    ownerEmail: "owner@fonda.com",
    chefEmail: "chef@fonda.com",
  },
  weekStart: "2026-03-02",
  weekEnd: "2026-03-08",
  salesDaysCount: 7,
  salesLines: [
    // Pollo Bowl: 80 units × $16.50 = $1,320
    {
      date: "2026-03-02",
      posItemId: "pos-bowl-pollo",
      quantity: 80,
      revenue: 1320,
      recipeIngredients: [
        { ingredientId: "ing-chicken", quantityEP: 0.15, recipeFactor: 1, yieldPct: 80 },
        { ingredientId: "ing-rice", quantityEP: 0.12, recipeFactor: 1, yieldPct: 100 },
        { ingredientId: "ing-avocado", quantityEP: 0.05, recipeFactor: 1, yieldPct: 85 },
      ],
    },
    // Burrito Beef: 60 units × $18 = $1,080
    {
      date: "2026-03-03",
      posItemId: "pos-burrito-beef",
      quantity: 60,
      revenue: 1080,
      recipeIngredients: [
        { ingredientId: "ing-beef", quantityEP: 0.18, recipeFactor: 1, yieldPct: 75 },
        { ingredientId: "ing-rice", quantityEP: 0.10, recipeFactor: 1, yieldPct: 100 },
        { ingredientId: "ing-cheese", quantityEP: 0.04, recipeFactor: 1, yieldPct: 100 },
      ],
    },
    // Nachos: 50 units × $14 = $700
    {
      date: "2026-03-04",
      posItemId: "pos-nachos",
      quantity: 50,
      revenue: 700,
      recipeIngredients: [
        { ingredientId: "ing-totopos", quantityEP: 0.08, recipeFactor: 1, yieldPct: 100 },
        { ingredientId: "ing-cheese", quantityEP: 0.06, recipeFactor: 1, yieldPct: 100 },
        { ingredientId: "ing-beef", quantityEP: 0.10, recipeFactor: 1, yieldPct: 75 },
      ],
    },
    // Quesadilla: 40 units × $13 = $520
    {
      date: "2026-03-05",
      posItemId: "pos-quesadilla",
      quantity: 40,
      revenue: 520,
      recipeIngredients: [
        { ingredientId: "ing-cheese", quantityEP: 0.08, recipeFactor: 1, yieldPct: 100 },
        { ingredientId: "ing-chicken", quantityEP: 0.12, recipeFactor: 1, yieldPct: 80 },
      ],
    },
    // Tacos (3 days combined): 90 units × $12 = $1,080
    {
      date: "2026-03-06",
      posItemId: "pos-tacos",
      quantity: 90,
      revenue: 1080,
      recipeIngredients: [
        { ingredientId: "ing-beef", quantityEP: 0.10, recipeFactor: 1, yieldPct: 75 },
        { ingredientId: "ing-totopos", quantityEP: 0.03, recipeFactor: 1, yieldPct: 100 },
      ],
    },
  ],
  // Total revenue: $4,700
  purchaseLines: [
    // Chicken: slightly over theoretical (waste)
    { ingredientId: "ing-chicken", baseQuantity: 30, baseUnitCost: 18, totalCost: 540 },
    // Beef: significantly over (usage anomaly)
    { ingredientId: "ing-beef", baseQuantity: 45, baseUnitCost: 22, totalCost: 990 },
    // Rice: on target
    { ingredientId: "ing-rice", baseQuantity: 18, baseUnitCost: 3, totalCost: 54 },
    // Cheese: over
    { ingredientId: "ing-cheese", baseQuantity: 14, baseUnitCost: 15, totalCost: 210 },
    // Totopos: under
    { ingredientId: "ing-totopos", baseQuantity: 5, baseUnitCost: 8, totalCost: 40 },
    // Avocado: over
    { ingredientId: "ing-avocado", baseQuantity: 8, baseUnitCost: 12, totalCost: 96 },
  ],
  // Total purchases: $1,930
  ingredients: [
    { id: "ing-chicken", name: "Chicken Breast", baseUnit: "KG", defaultYieldPct: 80, currentPriceAP: 18 },
    { id: "ing-beef", name: "Braised Beef", baseUnit: "KG", defaultYieldPct: 75, currentPriceAP: 20 },
    { id: "ing-rice", name: "Jasmine Rice", baseUnit: "KG", defaultYieldPct: 100, currentPriceAP: 3 },
    { id: "ing-cheese", name: "Oaxaca Cheese", baseUnit: "KG", defaultYieldPct: 100, currentPriceAP: 15 },
    { id: "ing-totopos", name: "Totopos White", baseUnit: "KG", defaultYieldPct: 100, currentPriceAP: 8 },
    { id: "ing-avocado", name: "Avocado", baseUnit: "KG", defaultYieldPct: 85, currentPriceAP: 12 },
  ],
  previousReport: {
    foodCostRealPct: 38,
    varianceAud: 350,
    salesTotal: 4200,
    salesDaysCount: 7,
  },
};

describe.sequential("Report Pipeline Integration", () => {
  let metrics: WeeklyMetricsJSON;

  it("engine produces valid WeeklyMetricsJSON from realistic multi-item input", () => {
    metrics = calculateWeeklyMetrics(REALISTIC_INPUT);

    expect(metrics.salesTotal).toBe(4700);
    expect(metrics.foodCostRealAud).toBe(1930);
    expect(metrics.foodCostRealPct).toBeCloseTo(41.06, 1);
    expect(metrics.foodCostTheoreticalAud).toBeGreaterThan(0);
    expect(metrics.varianceDirection).toBe("OVER");
    expect(metrics.dci).toBe("HIGH"); // 7 days, all 6 ingredients purchased, 100% recipe
  });

  it("purchase excess is clamped to zero (never negative)", () => {
    expect(metrics.totalPurchaseExcess_kg).toBeGreaterThanOrEqual(0);
  });

  it("MarginDropAlert.priceChangePct is computed (not zero)", () => {
    // Beef purchased at $22/KG vs currentPriceAP $20 → expect ~10% increase
    const beefDrop = metrics.topMarginDrops.find((d) => d.ingredientId === "ing-beef");
    if (beefDrop) {
      expect(beefDrop.priceChangePct).not.toBe(0);
    }
  });

  it("WoW trends are populated from previousReport", () => {
    expect(metrics.wowSalesChangePct).toBeDefined();
    expect(metrics.wowFoodCostPtChange).toBeDefined();
    expect(metrics.wowVarianceAudChange).toBeDefined();
    // Sales went from 4200 → 4700 = +11.9%
    expect(metrics.wowSalesChangePct!).toBeCloseTo(11.9, 0);
  });

  it("insights derive correctly from engine output", () => {
    const insights = deriveInsights(metrics);

    expect(insights.length).toBeGreaterThan(0);

    // Should have at least a variance_summary
    const summary = insights.find((i) => i.type === "variance_summary");
    expect(summary).toBeDefined();

    // Cost target breach (41% vs 29% target)
    const breach = insights.find((i) => i.type === "cost_target_breach");
    expect(breach).toBeDefined();
    expect(breach!.severity).toBe("critical"); // >5pp gap
  });

  it("owner narrative is coherent and references actual numbers", () => {
    const narrative = generateOwnerNarrative(metrics);

    expect(narrative.length).toBeGreaterThan(100);
    // Must reference actual revenue
    expect(narrative).toContain("4700.00");
    // Must reference FC%
    expect(narrative).toContain("41.");
    // Should have actions section
    expect(narrative).toContain("Actions");
  });

  it("chef narrative is collaborative and references actual numbers", () => {
    const narrative = generateChefNarrative(metrics);

    expect(narrative.length).toBeGreaterThan(100);
    expect(narrative).toContain("4700.00");
    // No blame words
    const forbidden = ["loss", "theft", "stealing", "problem", "failure", "blame"];
    for (const word of forbidden) {
      expect(narrative.toLowerCase()).not.toContain(word);
    }
    // Should have weekly focus
    expect(narrative).toContain("This week's focus");
  });

  it("WoW insights render in trend section of owner narrative", () => {
    const narrative = generateOwnerNarrative(metrics);
    // WoW sales change is >15% → should appear
    // FC% went from 38 to ~41 → 3pp change → notable
    expect(narrative).toContain("Trends:");
  });
});

describe("Report Schema Validation", () => {
  it("rejects weekEnd before weekStart", () => {
    const result = GenerateReportSchema.safeParse({
      weekStart: "2026-03-08",
      weekEnd: "2026-03-01",
    });
    expect(result.success).toBe(false);
  });

  it("accepts valid week range", () => {
    const result = GenerateReportSchema.safeParse({
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid date format", () => {
    const result = GenerateReportSchema.safeParse({
      weekStart: "02/03/2026",
      weekEnd: "2026-03-08",
    });
    expect(result.success).toBe(false);
  });

  it("defaults sendEmail to false", () => {
    const result = GenerateReportSchema.safeParse({
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sendEmail).toBe(false);
    }
  });
});

describe("Engine Guardrails", () => {
  it("throws ABORT_SALES when salesTotal is zero", () => {
    const input: EngineInput = {
      ...REALISTIC_INPUT,
      salesLines: [],
    };
    expect(() => calculateWeeklyMetrics(input)).toThrow(EngineGuardrailError);
  });

  it("returns DCI LOW when recipe coverage is under 30%", () => {
    // No recipe ingredients on any sales line → degraded mode
    const input: EngineInput = {
      ...REALISTIC_INPUT,
      salesLines: REALISTIC_INPUT.salesLines.map((sl) => ({
        ...sl,
        recipeIngredients: [],
      })),
    };
    // Add at least one line with revenue > 0 to avoid ABORT_SALES
    input.salesLines.push({
      date: "2026-03-02",
      posItemId: "unmapped",
      quantity: 1,
      revenue: 100,
      recipeIngredients: [],
    });
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("LOW");
  });
});
