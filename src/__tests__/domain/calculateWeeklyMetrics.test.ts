import { describe, it, expect } from "vitest";
import {
  calculateWeeklyMetrics,
  EngineGuardrailError,
  type EngineInput,
} from "@/domain/engine/calculateWeeklyMetrics";

// ─── Shared Fixtures ───────────────────────────────────────────────────────────
//
// Scenario: 100 × Pollo Taco @ $10 = $1000 revenue
// Recipe:   0.1 KG EP per serving, 80% yield → 0.125 KG AP each → 12.5 KG total
// Theoretical: 12.5 KG × $20/KG = $250 (25% FC)
// Purchases:   15 KG × $22/KG = $330 (33% FC), variance = +$80 (OVER)
// Purchase Excess: 15 − 12.5 = 2.5 KG → 16.7% of purchased (> 8% threshold → flagged)

const CHICKEN = {
  id: "ing-1",
  name: "Chicken",
  baseUnit: "KG",
  defaultYieldPct: 80,
  currentPriceAP: 20,
};

const BASE_INPUT: EngineInput = {
  restaurant: {
    id: "rest-1",
    name: "Fonda Test",
    foodCostTargetPct: 29,
  },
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
  ingredients: [CHICKEN],
};

// ─── Normal Path ────────────────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — food cost math", () => {
  it("calculates theoretical and real food cost percentages", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.salesTotal).toBe(1000);
    expect(result.foodCostTheoreticalAud).toBe(250);  // 12.5 × $20
    expect(result.foodCostTheoreticalPct).toBe(25);   // 250 / 1000
    expect(result.foodCostRealAud).toBe(330);
    expect(result.foodCostRealPct).toBe(33);
    expect(result.varianceAud).toBe(80);              // 330 − 250
    expect(result.varianceDirection).toBe("OVER");    // 80 > $50 threshold
  });

  it("returns ON_TARGET variance when within ±$50 of theoretical", () => {
    const input: EngineInput = {
      ...BASE_INPUT,
      purchaseLines: [
        // theoretical = $250; actual = $265 → variance = $15 → ON_TARGET
        { ingredientId: "ing-1", baseQuantity: 13, baseUnitCost: 20, totalCost: 265 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.varianceDirection).toBe("ON_TARGET");
    expect(result.varianceAud).toBe(15);
  });

  it("returns UNDER variance when actual FC is well below theoretical", () => {
    const input: EngineInput = {
      ...BASE_INPUT,
      purchaseLines: [
        // theoretical = $250; actual = $144 → variance = −$106 → UNDER
        { ingredientId: "ing-1", baseQuantity: 8, baseUnitCost: 18, totalCost: 144 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.varianceDirection).toBe("UNDER");
    expect(result.varianceAud).toBe(-106);
  });

  it("includes potentialSavingsAud > 0 for OVER variance", () => {
    // Now uses real PV/UV from detectors when varianceBreakdown is available.
    // Exact value depends on what detectors find; verify it's positive and reasonable.
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.potentialSavingsAud).toBeGreaterThan(0);
    expect(result.potentialSavingsAud).toBeLessThan(200); // sanity bound
    // Verify varianceBreakdown is populated
    expect(result.varianceBreakdown).not.toBeNull();
    // varianceAud is number|null per v2.1 contract (null when baseline unavailable); ?? 0 is safe here (baseline present).
    expect(result.varianceBreakdown!.priceVarianceAud + result.varianceBreakdown!.usageVarianceAud + result.varianceBreakdown!.unexplainedAud).toBeCloseTo(result.varianceAud ?? 0, 1);
  });

  it("output includes required contract fields", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.restaurant).toBe("Fonda Test");
    expect(result.weekStart).toBe("2026-03-02");
    expect(result.weekEnd).toBe("2026-03-08");
    expect(result.currency).toBe("AUD");
    expect(result.generatedAt).toBeTruthy();
    expect(result.foodCostTargetPct).toBe(29);
    expect(result.weeklyTargetPct).toBe(29);
  });
});

// ─── DCI ─────────────────────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — DCI weighted score", () => {
  it("returns HIGH with score 100 for 7 days, 100% purchase, 100% recipe", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.dci).toBe("HIGH");
    expect(result.dciScore).toBe(100);
    expect(result.dciSalesCoverage).toBe(100);   // 7/7 × 100
    expect(result.dciPurchaseCoverage).toBe(100); // 1/1 × 100
  });

  it("returns HIGH for 5 sales days with full purchase + recipe coverage", () => {
    // sales: 71.4×40=2856, purchase: 100×35=3500, recipe: 100×25=2500 → 8856/100=88.6 → HIGH
    const input: EngineInput = { ...BASE_INPUT, salesDaysCount: 5 };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("HIGH");
    expect(result.dciScore).toBeCloseTo(88.6, 0);
  });

  it("returns MEDIUM for 3 sales days with full purchase + recipe coverage", () => {
    // sales: 42.9×40=1714, purchase: 100×35=3500, recipe: 100×25=2500 → 7714/100=77.1 → MEDIUM
    const input: EngineInput = { ...BASE_INPUT, salesDaysCount: 3 };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("MEDIUM");
    expect(result.dciScore).toBeCloseTo(77.1, 0);
  });

  it("returns MEDIUM when purchase coverage is 50%", () => {
    // sales: 100×40=4000, purchase: 50×35=1750, recipe: 100×25=2500 → 8250/100=82.5 → MEDIUM
    const input: EngineInput = {
      ...BASE_INPUT,
      ingredients: [
        CHICKEN,
        { id: "ing-2", name: "Avocado", baseUnit: "EACH", defaultYieldPct: 90, currentPriceAP: 5 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("MEDIUM");
    expect(result.dciScore).toBeCloseTo(82.5, 0);
    expect(result.dciPurchaseCoverage).toBe(50);
  });

  it("includes reason strings in dciReasons when data is incomplete", () => {
    const input: EngineInput = { ...BASE_INPUT, salesDaysCount: 4 };
    const result = calculateWeeklyMetrics(input);
    expect(result.dciReasons.length).toBeGreaterThan(0);
    expect(result.dciReasons.some((r) => r.includes("Sales data covers 4/7"))).toBe(true);
  });

  it("returns LOW when score is below 60", () => {
    // 1 day sales, 1/3 purchase coverage, 100% recipe
    // sales: 14.3×40=571, purchase: 33.3×35=1167, recipe: 100×25=2500 → 4238/100=42.4 → LOW
    const input: EngineInput = {
      ...BASE_INPUT,
      salesDaysCount: 1,
      ingredients: [
        CHICKEN,
        { id: "ing-2", name: "Avocado", baseUnit: "EACH", defaultYieldPct: 90, currentPriceAP: 5 },
        { id: "ing-3", name: "Lime", baseUnit: "EACH", defaultYieldPct: 100, currentPriceAP: 1 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("LOW");
    expect(result.dciScore).toBeLessThan(60);
  });
});

// ─── Recipe Coverage + Purchase Excess Flags ──────────────────────────────────

describe("calculateWeeklyMetrics — recipe coverage and purchase excess", () => {
  it("reports 100% recipe coverage when all revenue is mapped", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.recipeCoveragePct).toBe(100);
  });

  it("flags purchase excess when purchased quantity exceeds theoretical by > 8%", () => {
    // 15 purchased, 12.5 theoretical → 16.7% excess → flagged
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.purchaseExcessFlags).toHaveLength(1);
    expect(result.purchaseExcessFlags[0].ingredientName).toBe("Chicken");
    expect(result.purchaseExcessFlags[0].excessPct).toBeCloseTo(16.67, 1);
    expect(result.purchaseExcessFlags[0].estimatedExcessAud).toBe(50); // 2.5 × $20
  });

  it("does not flag purchase excess when difference is within 8% threshold", () => {
    const input: EngineInput = {
      ...BASE_INPUT,
      purchaseLines: [
        // 12.5 KG theoretical, 13 KG purchased → 3.8% excess → no flag
        { ingredientId: "ing-1", baseQuantity: 13, baseUnitCost: 20, totalCost: 260 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.purchaseExcessFlags).toHaveLength(0);
  });

  it("generates a topMarginDrop alert when ingredient variance exceeds $50", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.topMarginDrops).toHaveLength(1);
    expect(result.topMarginDrops[0].weeklyImpactAud).toBe(80);
    expect(result.topMarginDrops[0].ingredientName).toBe("Chicken");
  });

  it("generates a win when ingredient cost is $20+ under theoretical", () => {
    const input: EngineInput = {
      ...BASE_INPUT,
      purchaseLines: [
        // 8 KG purchased at $18, theoretical = 12.5 × $20 = $250
        // varianceIng = 144 − 250 = −$106 < −$20 threshold → win
        { ingredientId: "ing-1", baseQuantity: 8, baseUnitCost: 18, totalCost: 144 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.wins).toHaveLength(1);
    expect(result.wins[0].metric).toContain("Chicken");
  });
});

// ─── Guardrails ───────────────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — guardrails", () => {
  it("G1: throws ABORT_SALES when sales revenue is zero", () => {
    const input: EngineInput = {
      ...BASE_INPUT,
      salesLines: [{ ...BASE_INPUT.salesLines[0], revenue: 0 }],
    };
    let caught: unknown;
    try { calculateWeeklyMetrics(input); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(EngineGuardrailError);
    expect((caught as EngineGuardrailError).code).toBe("ABORT_SALES");
  });

  it("G2: runs in degraded mode (DCI LOW) when no sales lines have recipe mappings", () => {
    // 0% coverage: all sales lines have empty recipeIngredients
    // Was ABORT — now runs in degraded mode with DCI LOW.
    const input: EngineInput = {
      ...BASE_INPUT,
      salesLines: [{ ...BASE_INPUT.salesLines[0], recipeIngredients: [] }],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("LOW");
    expect(result.dciScore).toBeLessThanOrEqual(40);
    expect(result.varianceAud).toBeNull(); // No theoretical baseline → variance unknown
    expect(result.topMarginDrops).toHaveLength(0);
    expect(result.dciReasons[0]).toContain("degraded mode");
  });

  it("G3: forces DCI to LOW and caps score ≤ 59 when recipe coverage is 30–59%", () => {
    // Mapped: $500 (with recipes), unmapped: $500 (no recipes) → 50% coverage → LOW
    const input: EngineInput = {
      ...BASE_INPUT,
      salesLines: [
        { ...BASE_INPUT.salesLines[0], revenue: 500 },
        { date: "2026-03-03", posItemId: "pos-2", quantity: 50, revenue: 500, recipeIngredients: [] },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.dci).toBe("LOW");
    expect(result.dciScore).toBeLessThanOrEqual(59);
    expect(result.recipeCoveragePct).toBe(50);
  });

  it("G4: adds a dciReason warning when recipe coverage is 60–79%", () => {
    // Mapped: $700 (with recipes), unmapped: $300 (no recipes) → 70% coverage → WARNING
    const input: EngineInput = {
      ...BASE_INPUT,
      salesLines: [
        { ...BASE_INPUT.salesLines[0], revenue: 700 },
        { date: "2026-03-03", posItemId: "pos-2", quantity: 30, revenue: 300, recipeIngredients: [] },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.recipeCoveragePct).toBe(70);
    expect(result.dciReasons.some((r) => r.includes("Recipe coverage"))).toBe(true);
  });

  it("G7: suppresses purchase excess flags when purchase coverage is below 70%", () => {
    // 2 ingredients, only chicken purchased → 50% < 70% → purchase excess suppressed
    const input: EngineInput = {
      ...BASE_INPUT,
      ingredients: [
        CHICKEN,
        { id: "ing-2", name: "Avocado", baseUnit: "EACH", defaultYieldPct: 90, currentPriceAP: 5 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.purchaseExcessFlags).toHaveLength(0);
  });
});

// ─── Edge Cases ───────────────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — edge cases", () => {
  it("handles zero purchases (all zero food cost)", () => {
    const input: EngineInput = { ...BASE_INPUT, purchaseLines: [] };
    const result = calculateWeeklyMetrics(input);
    expect(result.foodCostRealAud).toBe(0);
    expect(result.foodCostRealPct).toBe(0);
    expect(result.varianceAud).toBe(-250); // theoretical − 0 = under by $250
    expect(result.varianceDirection).toBe("UNDER");
    expect(result.purchaseExcessFlags).toHaveLength(0); // no purchases = coverage 0/1 = 0% < 70% → G7
  });

  it("handles recipeFactor less than 1 (combo item)", () => {
    // recipeFactor = 0.5 → half a recipe per sale
    const input: EngineInput = {
      ...BASE_INPUT,
      salesLines: [
        {
          ...BASE_INPUT.salesLines[0],
          recipeIngredients: [
            { ingredientId: "ing-1", quantityEP: 0.1, recipeFactor: 0.5, yieldPct: 80 },
          ],
        },
      ],
    };
    // AP per serving = 0.1 × 0.5 / 0.8 = 0.0625; total = 6.25 KG
    const result = calculateWeeklyMetrics(input);
    expect(result.foodCostTheoreticalAud).toBe(125); // 6.25 × $20
    expect(result.foodCostTheoreticalPct).toBe(12.5);
  });

  it("salesLineCount equals the number of sales line records", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.salesLineCount).toBe(1);
  });
});

// ─── WoW Trend ────────────────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — WoW trend", () => {
  it("wow fields are undefined when no previousReport", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.wowSalesChangePct).toBeUndefined();
    expect(result.wowFoodCostPtChange).toBeUndefined();
    expect(result.wowVarianceAudChange).toBeUndefined();
  });

  it("calculates wow fields correctly when previousReport is provided", () => {
    // current: sales=1000, FC%=33, variance=80
    // previous: sales=800, FC%=30, variance=40
    // wowSalesChangePct = (1000-800)/800×100 = +25%
    // wowFoodCostPtChange = 33 - 30 = +3 pts
    // wowVarianceAudChange = 80 - 40 = +40
    const input: EngineInput = {
      ...BASE_INPUT,
      previousReport: { salesTotal: 800, foodCostRealPct: 30, varianceAud: 40, salesDaysCount: 7 },
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.wowSalesChangePct).toBeCloseTo(25, 1);
    expect(result.wowFoodCostPtChange).toBeCloseTo(3, 1);
    expect(result.wowVarianceAudChange).toBeCloseTo(40, 1);
  });
});

// ─── suggestedChefActions ─────────────────────────────────────────────────────

describe("calculateWeeklyMetrics — suggestedChefActions", () => {
  it("always returns an array", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(Array.isArray(result.suggestedChefActions)).toBe(true);
  });

  it("includes action mentioning flagged ingredient when purchase excess flag exists", () => {
    // BASE_INPUT: Chicken has 16.7% purchase excess → should appear in actions
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.suggestedChefActions.some((a) => a.includes("Chicken"))).toBe(true);
  });

  it("returns no more than 3 actions", () => {
    const result = calculateWeeklyMetrics(BASE_INPUT);
    expect(result.suggestedChefActions.length).toBeLessThanOrEqual(3);
  });

  it("returns empty array for clean ON_TARGET week with no flags", () => {
    // 13 KG purchased vs 12.5 theoretical → 3.8% excess → no flag; variance $10 → ON_TARGET
    const input: EngineInput = {
      ...BASE_INPUT,
      purchaseLines: [
        { ingredientId: "ing-1", baseQuantity: 13, baseUnitCost: 20, totalCost: 260 },
      ],
    };
    const result = calculateWeeklyMetrics(input);
    expect(result.purchaseExcessFlags).toHaveLength(0);
    expect(result.topMarginDrops).toHaveLength(0);
    expect(result.suggestedChefActions).toHaveLength(0);
  });
});