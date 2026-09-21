import { describe, it, expect } from "vitest";
import {
  calculateWeeklyMetrics,
  type EngineInput,
} from "@/domain/engine/calculateWeeklyMetrics";
import { RULES } from "@/domain/config/rules";

// ─── Fixtures: 0% recipe coverage (DAILY_TOTAL sentinel, no recipeIngredients) ──

const CHICKEN = {
  id: "ing-1",
  name: "Chicken",
  baseUnit: "KG",
  defaultYieldPct: 80,
  currentPriceAP: 20,
};

const BEEF = {
  id: "ing-2",
  name: "Beef",
  baseUnit: "KG",
  defaultYieldPct: 85,
  currentPriceAP: 30,
};

const AVOCADO = {
  id: "ing-3",
  name: "Avocado",
  baseUnit: "KG",
  defaultYieldPct: 70,
  currentPriceAP: 15,
};

/** Sales from manual daily totals — no recipeIngredients (DAILY_TOTAL sentinel). */
const DEGRADED_INPUT: EngineInput = {
  restaurant: {
    id: "rest-2",
    name: "Restaurant Two",
    foodCostTargetPct: 29,
  },
  weekStart: "2026-03-16",
  weekEnd: "2026-03-22",
  salesDaysCount: 5,
  salesLines: [
    { date: "2026-03-16", posItemId: "daily-total", quantity: 1, revenue: 3200, recipeIngredients: [] },
    { date: "2026-03-17", posItemId: "daily-total", quantity: 1, revenue: 2800, recipeIngredients: [] },
    { date: "2026-03-18", posItemId: "daily-total", quantity: 1, revenue: 3100, recipeIngredients: [] },
    { date: "2026-03-19", posItemId: "daily-total", quantity: 1, revenue: 3400, recipeIngredients: [] },
    { date: "2026-03-20", posItemId: "daily-total", quantity: 1, revenue: 4500, recipeIngredients: [] },
  ],
  purchaseLines: [
    { ingredientId: "ing-1", baseQuantity: 50, baseUnitCost: 22, totalCost: 1100 },
    { ingredientId: "ing-2", baseQuantity: 30, baseUnitCost: 32, totalCost: 960 },
    { ingredientId: "ing-3", baseQuantity: 20, baseUnitCost: 16, totalCost: 320 },
  ],
  ingredients: [CHICKEN, BEEF, AVOCADO],
};

/** Normal input with recipe coverage — should NOT degrade. */
const NORMAL_INPUT: EngineInput = {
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

describe("calculateWeeklyMetrics — degraded mode (0% recipe coverage)", () => {
  it("runs without throwing when recipe coverage is 0%", () => {
    expect(() => calculateWeeklyMetrics(DEGRADED_INPUT)).not.toThrow();
  });

  it("forces DCI to LOW with score ≤ DCI_SCORE_CAP_DEGRADED", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.dci).toBe("LOW");
    expect(result.dciScore).toBeLessThanOrEqual(RULES.DCI_SCORE_CAP_DEGRADED);
  });

  it("includes degraded mode reason in dciReasons", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.dciReasons[0]).toContain("degraded mode");
  });

  it("sets foodCostTheoreticalAud/Pct to 0 (no recipe baseline)", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.foodCostTheoreticalAud).toBe(0);
    expect(result.foodCostTheoreticalPct).toBe(0);
  });

  it("sets varianceAud/Pct to null (no theoretical baseline = no variance)", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.varianceAud).toBeNull();
    expect(result.variancePct).toBeNull();
    expect(result.varianceDirection).toBe("ON_TARGET");
  });

  it("still calculates correct salesTotal and foodCostRealAud", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.salesTotal).toBe(17000); // 3200+2800+3100+3400+4500
    expect(result.foodCostRealAud).toBe(2380); // 1100+960+320
    expect(result.foodCostRealPct).toBeCloseTo(14, 0); // 2380/17000 * 100 ≈ 14%
  });

  it("returns empty topMarginDrops, purchaseExcessFlags, and wins", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.topMarginDrops).toHaveLength(0);
    expect(result.purchaseExcessFlags).toHaveLength(0);
    expect(result.wins).toHaveLength(0);
  });

  it("zeroes out purchase excess metrics", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.totalPurchaseExcess_kg).toBeNull(); // No theoretical baseline → excess unknown
    expect(result.totalPurchaseExcessPct).toBeNull();
    expect(result.totalPurchaseExcessAud).toBeNull();
  });

  it("generates generic suggestedChefActions ranked by spend (never recipe-based)", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.suggestedChefActions.length).toBeGreaterThan(0);
    expect(result.suggestedChefActions.length).toBeLessThanOrEqual(3);
    // Top spend is Chicken ($1100), then Beef ($960), then Avocado ($320)
    expect(result.suggestedChefActions[0]).toContain("Chicken");
    expect(result.suggestedChefActions[1]).toContain("Beef");
    // No recipe-based actions
    for (const action of result.suggestedChefActions) {
      expect(action).not.toContain("recipe");
      expect(action).not.toContain("above recipe target");
      expect(action).not.toContain("usage above baseline");
    }
  });

  it("still populates ingredientBreakdown from purchases", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.ingredientBreakdown.length).toBe(3);
    const chicken = result.ingredientBreakdown.find((ib) => ib.ingredientName === "Chicken");
    expect(chicken).toBeDefined();
    expect(chicken!.costActualAud).toBe(1100);
    expect(chicken!.theoreticalConsumptionAP).toBe(0); // no recipes
  });

  it("sets recipeCoveragePct to 0", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.recipeCoveragePct).toBe(0);
  });

  it("preserves potentialSavingsAud at 0 (no variance to recover from)", () => {
    const result = calculateWeeklyMetrics(DEGRADED_INPUT);
    expect(result.potentialSavingsAud).toBe(0);
  });
});

describe("calculateWeeklyMetrics — normal path unchanged (no regression)", () => {
  it("still throws on zero sales", () => {
    const input: EngineInput = {
      ...NORMAL_INPUT,
      salesLines: [],
      salesDaysCount: 0,
    };
    expect(() => calculateWeeklyMetrics(input)).toThrow("Sales total is zero");
  });

  it("still calculates theoretical and real FC when recipe coverage is 100%", () => {
    const result = calculateWeeklyMetrics(NORMAL_INPUT);
    expect(result.foodCostTheoreticalAud).toBe(250);
    expect(result.foodCostRealAud).toBe(330);
    expect(result.varianceAud).toBe(80);
    expect(result.varianceDirection).toBe("OVER");
    // With 100% recipe coverage, 7 sales days, 1/1 ingredients: DCI should be HIGH
    expect(result.topMarginDrops.length).toBeGreaterThan(0);
    expect(result.purchaseExcessFlags.length).toBeGreaterThan(0);
  });
});