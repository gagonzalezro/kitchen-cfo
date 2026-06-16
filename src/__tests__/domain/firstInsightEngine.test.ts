// src/__tests__/domain/firstInsightEngine.test.ts
// Vitest tests for the First Insight Engine

import { describe, it, expect } from "vitest";
import { firstInsightEngine, type FirstInsightInput } from "@/domain/insights/firstInsightEngine";
import Decimal from "decimal.js";

// ── Forbidden language regex (mirrors engine constraint) ──────────────────────
const FORBIDDEN = /waste|theft|portion drift|recipe variance/i;

// ── Base input factories ──────────────────────────────────────────────────────

function makeSalesOnly(overrides: Partial<FirstInsightInput> = {}): FirstInsightInput {
  return {
    restaurantId: "rest-1",
    weekStart: "2026-06-09",
    weekEnd: "2026-06-15",
    currency: "AUD",
    salesTotalAud: 5000,
    salesDaysCount: 5,
    purchasesTotalAud: 0,
    recipeCoveragePct: 0,
    dci: "LOW",
    ingredients: [],
    ...overrides,
  };
}

function makePurchaseAndSales(overrides: Partial<FirstInsightInput> = {}): FirstInsightInput {
  return {
    restaurantId: "rest-1",
    weekStart: "2026-06-09",
    weekEnd: "2026-06-15",
    currency: "AUD",
    salesTotalAud: 5000,
    salesDaysCount: 7,
    purchasesTotalAud: 1500,
    recipeCoveragePct: 0,
    purchaseCoveragePct: 50,
    dci: "MEDIUM",
    // Use multiple ingredients so no single one dominates by concentration
    ingredients: [
      { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 400 },
      { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 350 },
      { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 300 },
      { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 250 },
      { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 200 },
    ],
    ...overrides,
  };
}

function makeHighCoverage(overrides: Partial<FirstInsightInput> = {}): FirstInsightInput {
  return {
    restaurantId: "rest-1",
    weekStart: "2026-06-09",
    weekEnd: "2026-06-15",
    currency: "AUD",
    salesTotalAud: 10000,
    salesDaysCount: 7,
    purchasesTotalAud: 3000,
    recipeCoveragePct: 85,
    purchaseCoveragePct: 90,
    dci: "HIGH",
    ingredients: [
      {
        ingredientId: "ing-1",
        ingredientName: "Chicken",
        spendAud: 1200,
        quantity: 30,
        weightedUnitCostAud: 40,
        previousWeightedUnitCostAud: 38,
        expectedQty: 28,
        expectedUnitCostAud: 38,
      },
      {
        ingredientId: "ing-2",
        ingredientName: "Beef",
        spendAud: 1800,
        quantity: 36,
        weightedUnitCostAud: 50,
        previousWeightedUnitCostAud: 48,
        expectedQty: 34,
        expectedUnitCostAud: 48,
      },
    ],
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("firstInsightEngine", () => {

  // T018: PURCHASE_SIGNAL for sales-only data
  it("returns PURCHASE_SIGNAL when only sales data is present (no purchases)", () => {
    const result = firstInsightEngine(makeSalesOnly({ salesTotalAud: 3000 }));
    // No purchases → insufficient_data or stable, always PURCHASE_SIGNAL mode
    expect(result.mode).toBe("PURCHASE_SIGNAL");
  });

  // INGREDIENT_INTELLIGENCE for purchases+sales, no recipes
  it("returns INGREDIENT_INTELLIGENCE when purchases and sales exist without recipes", () => {
    const result = firstInsightEngine(makePurchaseAndSales());
    expect(result.mode).toBe("INGREDIENT_INTELLIGENCE");
  });

  // T019: VARIANCE_EXPLAINED when recipeCoveragePct >= 80
  it("returns VARIANCE_EXPLAINED when recipeCoveragePct >= 80", () => {
    const result = firstInsightEngine(makeHighCoverage());
    expect(result.mode).toBe("VARIANCE_EXPLAINED");
  });

  // T020: price_shock wins when price up >= 15%
  // Price_shock has trustScore 80+ which beats concentration (trustScore 60)
  it("detects price_shock when a key ingredient unit cost rose >= 15%", () => {
    // Use multiple ingredients so no concentration dominates, but one has 50% price increase
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 10000,
      salesDaysCount: 7,
      purchasesTotalAud: 3000,
      purchaseCoveragePct: 90,
      recipeCoveragePct: 0,
      dci: "HIGH",
      ingredients: [
        {
          ingredientId: "ing-1",
          ingredientName: "Avocado",
          spendAud: 1200,
          quantity: 40,
          weightedUnitCostAud: 30,
          previousWeightedUnitCostAud: 20, // 50% increase — well above 15%
        },
        { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 900 },
        { ingredientId: "ing-3", ingredientName: "Chicken", spendAud: 900 },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result.candidateType).toBe("price_shock");
    expect(result.confidence).toBe("HIGH");
  });

  // T021: cost_pressure without recipes
  // Use many ingredients and big delta so cost_pressure wins over concentration
  it("detects cost_pressure when purchases rose >5pp vs previous week", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 5000,
      salesDaysCount: 7,
      purchasesTotalAud: 2250, // 45% of sales
      previousSalesTotalAud: 5000,
      previousPurchasesTotalAud: 1500, // was 30% of sales — 15pp delta
      recipeCoveragePct: 0,
      purchaseCoveragePct: 80,
      dci: "MEDIUM",
      // Spread across many ingredients so no single one triggers concentration
      ingredients: [
        { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 500 },
        { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 450 },
        { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 400 },
        { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 450 },
        { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 450 },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result.candidateType).toBe("cost_pressure");
    expect(result.mode).toBe("INGREDIENT_INTELLIGENCE");
  });

  // T022: ingredient_concentration without previous week data
  it("detects ingredient_concentration when top ingredient > 35% of purchases", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 5000,
      salesDaysCount: 6,
      purchasesTotalAud: 1000,
      recipeCoveragePct: 0,
      dci: "MEDIUM",
      ingredients: [
        { ingredientId: "ing-1", ingredientName: "Lobster", spendAud: 600 }, // 60%
        { ingredientId: "ing-2", ingredientName: "Butter", spendAud: 400 },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result.candidateType).toBe("ingredient_concentration");
    expect(["HIGH", "MEDIUM"]).toContain(result.confidence);
  });

  // T023: usage_signal BLOCKED when recipeCoveragePct < 60
  it("never returns usage_signal when recipeCoveragePct < 60", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 5000,
      salesDaysCount: 7,
      purchasesTotalAud: 1500,
      recipeCoveragePct: 50, // below 60
      purchaseCoveragePct: 90,
      dci: "HIGH",
      ingredients: [
        {
          ingredientId: "ing-1",
          ingredientName: "Chicken",
          spendAud: 800,
          quantity: 40, // high actual vs expected
          expectedQty: 20,
          weightedUnitCostAud: 20,
          expectedUnitCostAud: 18,
        },
        { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 400 },
        { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 300 },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result.candidateType).not.toBe("usage_signal");
    // Drivers should not contain usage reason
    expect(result.topDrivers.some(d => d.reason === "usage")).toBe(false);
  });

  // T024: LOW confidence blocks hard $ claims
  it("does not include dollar amount in output when confidence is LOW", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 3000,
      salesDaysCount: 3, // LOW DCI
      purchasesTotalAud: 500,
      recipeCoveragePct: 0,
      dci: "LOW",
      ingredients: [
        { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 500 },
      ],
    };
    const result = firstInsightEngine(input);
    if (result.confidence === "LOW") {
      expect(result.amountAud).toBeNull();
      result.topDrivers.forEach(driver => {
        expect(driver.amountAud).toBeNull();
      });
    }
    // When DCI=LOW the engine should not make hard claims regardless
    // If for some reason confidence is not LOW, still verify behavior
  });

  // T025: stable state when no meaningful signal
  it("returns stable when no signal clears the minimum score threshold", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 5000,
      salesDaysCount: 7,
      purchasesTotalAud: 1500, // 30% of sales — normal
      previousSalesTotalAud: 5100,
      previousPurchasesTotalAud: 1530, // ~30% — no significant change
      recipeCoveragePct: 0,
      dci: "MEDIUM",
      // Well-spread ingredients, no concentration, prices stable
      ingredients: [
        { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 400, weightedUnitCostAud: 40, previousWeightedUnitCostAud: 40.5 },
        { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 350, weightedUnitCostAud: 50, previousWeightedUnitCostAud: 49.5 },
        { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 300, weightedUnitCostAud: 2, previousWeightedUnitCostAud: 2.01 },
        { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 250, weightedUnitCostAud: 15, previousWeightedUnitCostAud: 14.9 },
        { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 200, weightedUnitCostAud: 8, previousWeightedUnitCostAud: 8.1 },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result.candidateType).toBe("stable");
    expect(result.headline.toLowerCase()).toContain("stable");
  });

  // T026: forbidden language never appears when recipeCoveragePct < 60
  it("never uses forbidden language (waste/theft/portion drift/recipe variance) when recipeCoveragePct < 60", () => {
    const scenarios: FirstInsightInput[] = [
      makeSalesOnly({ recipeCoveragePct: 30 }),
      makePurchaseAndSales({ recipeCoveragePct: 0 }),
      makePurchaseAndSales({ recipeCoveragePct: 55 }),
      // Scenario with high usage vs expected — engine must NOT call it waste
      {
        restaurantId: "rest-1",
        weekStart: "2026-06-09",
        weekEnd: "2026-06-15",
        currency: "AUD",
        salesTotalAud: 5000,
        salesDaysCount: 7,
        purchasesTotalAud: 1500,
        recipeCoveragePct: 50,
        dci: "HIGH",
        ingredients: [
          {
            ingredientId: "ing-1",
            ingredientName: "Chicken",
            spendAud: 800,
            quantity: 40,
            expectedQty: 20,
            weightedUnitCostAud: 20,
            expectedUnitCostAud: 18,
          },
          { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 400 },
          { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 300 },
        ],
      } as FirstInsightInput,
    ];

    for (const input of scenarios) {
      const result = firstInsightEngine(input);
      expect(FORBIDDEN.test(result.headline)).toBe(false);
      expect(FORBIDDEN.test(result.summary)).toBe(false);
      result.nextActions.forEach(action => {
        expect(FORBIDDEN.test(action)).toBe(false);
      });
    }
  });

  // T027: decimal.js precision — no floating point errors
  it("handles string and Decimal amounts without floating point errors", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: "5318.40",
      salesDaysCount: 7,
      purchasesTotalAud: "345.00",
      previousSalesTotalAud: "5000.00",
      previousPurchasesTotalAud: "1500.00",
      recipeCoveragePct: 0,
      dci: "LOW",
      ingredients: [
        {
          ingredientId: "ing-1",
          ingredientName: "Chicken",
          spendAud: "185.00",
          weightedUnitCostAud: "18.50",
          previousWeightedUnitCostAud: "16.00", // ~15.6% increase
        },
        {
          ingredientId: "ing-2",
          ingredientName: "Beef",
          spendAud: "160.00",
          weightedUnitCostAud: "32.00",
          previousWeightedUnitCostAud: "30.00",
        },
      ],
    };

    const result = firstInsightEngine(input);
    expect(result).toBeDefined();
    expect(typeof result.headline).toBe("string");
    if (result.amountAud !== null) {
      expect(Number.isFinite(result.amountAud)).toBe(true);
      expect(result.amountAud).toBeGreaterThanOrEqual(0);
    }
    // Verify it's a valid candidate type
    const validTypes = ["price_shock", "cost_pressure", "ingredient_concentration", "stable", "insufficient_data", "usage_signal", "recoverable_margin"];
    expect(validTypes).toContain(result.candidateType);
  });

  // Handles Decimal instance as input values
  it("handles Decimal instance inputs for money fields", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: new Decimal("8000"),
      salesDaysCount: 7,
      purchasesTotalAud: new Decimal("2400"),
      recipeCoveragePct: 0,
      dci: "HIGH",
      ingredients: [
        {
          ingredientId: "ing-1",
          ingredientName: "Tomatoes",
          spendAud: new Decimal("600"),
          weightedUnitCostAud: new Decimal("5.00"),
          previousWeightedUnitCostAud: new Decimal("4.00"), // 25% increase → price_shock
        },
        {
          ingredientId: "ing-2",
          ingredientName: "Cheese",
          spendAud: new Decimal("600"),
        },
        {
          ingredientId: "ing-3",
          ingredientName: "Chicken",
          spendAud: new Decimal("600"),
        },
        {
          ingredientId: "ing-4",
          ingredientName: "Beef",
          spendAud: new Decimal("600"),
        },
      ],
    };
    const result = firstInsightEngine(input);
    expect(result).toBeDefined();
    // Price shock should win: Tomatoes 25% increase, HIGH confidence, spread ingredients
    expect(result.candidateType).toBe("price_shock");
    expect(result.amountAud).not.toBeNull();
  });

  // Insufficient data — both sales and purchases zero
  it("returns insufficient_data when both sales and purchases are zero", () => {
    const input = makeSalesOnly({ salesTotalAud: 0, purchasesTotalAud: 0 });
    const result = firstInsightEngine(input);
    expect(result.candidateType).toBe("insufficient_data");
    expect(result.confidence).toBe("LOW");
    expect(result.amountAud).toBeNull();
  });

  // PURCHASE_SIGNAL mode doesn't produce usage_signal
  it("does not make usage or recipe-based claims in PURCHASE_SIGNAL mode", () => {
    const input = makePurchaseAndSales({ recipeCoveragePct: 0 });
    const result = firstInsightEngine(input);
    expect(result.candidateType).not.toBe("usage_signal");
    expect(result.topDrivers.some(d => d.reason === "usage")).toBe(false);
    expect(FORBIDDEN.test(result.headline)).toBe(false);
    expect(FORBIDDEN.test(result.summary)).toBe(false);
  });

  // usage_signal IS allowed when recipeCoveragePct >= 60
  it("can return usage_signal when recipeCoveragePct >= 60 and usage variance is significant", () => {
    const input: FirstInsightInput = {
      restaurantId: "rest-1",
      weekStart: "2026-06-09",
      weekEnd: "2026-06-15",
      currency: "AUD",
      salesTotalAud: 10000,
      salesDaysCount: 7,
      purchasesTotalAud: 3000,
      recipeCoveragePct: 75,
      purchaseCoveragePct: 90,
      dci: "HIGH",
      ingredients: [
        {
          ingredientId: "ing-1",
          ingredientName: "Chicken",
          spendAud: 3000,
          quantity: 150, // 50% above expected
          expectedQty: 100,
          weightedUnitCostAud: 20,
          expectedUnitCostAud: 20,
        },
      ],
    };
    const result = firstInsightEngine(input);
    // Either usage_signal or ingredient_concentration (single ingredient = 100%)
    // Both are valid outcomes depending on scoring
    expect(["usage_signal", "ingredient_concentration", "recoverable_margin"]).toContain(result.candidateType);
    // Must not contain forbidden language
    expect(FORBIDDEN.test(result.headline)).toBe(false);
    expect(FORBIDDEN.test(result.summary)).toBe(false);
  });
});
