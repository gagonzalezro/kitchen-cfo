import { describe, expect, it } from "vitest";
import {
  calculateWeeklyMetrics,
  type EngineInput,
} from "@/domain/engine/calculateWeeklyMetrics";
import { applyWhatIfAssumptions } from "@/domain/what-if/apply-assumptions";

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
        { ingredientId: "ing-1", quantityEP: 0.1, recipeFactor: 1, yieldPct: 80 },
      ],
    },
  ],
  purchaseLines: [
    { ingredientId: "ing-1", baseQuantity: 15, baseUnitCost: 22, totalCost: 330 },
  ],
  ingredients: [
    {
      id: "ing-1",
      name: "Chicken",
      baseUnit: "KG",
      defaultYieldPct: 80,
      currentPriceAP: 20,
    },
  ],
};

describe("What-If simulation", () => {
  it("reduces real food cost when ingredient price is lowered", () => {
    const adjustedInput = applyWhatIfAssumptions(BASE_INPUT, [
      {
        id: "a1",
        type: "ingredient_price",
        ingredientId: "ing-1",
        nextUnitCost: 18,
      },
    ]);

    const result = calculateWeeklyMetrics(adjustedInput);

    expect(result.foodCostRealAud).toBe(270);
    expect(result.foodCostRealPct).toBe(27);
    expect(result.foodCostTheoreticalAud).toBe(225);
  });

  it("improves food cost ratio when menu price goes up", () => {
    const adjustedInput = applyWhatIfAssumptions(BASE_INPUT, [
      {
        id: "a1",
        type: "menu_price",
        posItemId: "pos-1",
        deltaPct: 10,
      },
    ]);

    const result = calculateWeeklyMetrics(adjustedInput);

    expect(result.salesTotal).toBe(1100);
    expect(result.foodCostRealPct).toBe(30);
    expect(result.foodCostTheoreticalPct).toBeCloseTo(22.7, 1);
  });

  it("increases theoretical cost pressure when yield worsens", () => {
    const adjustedInput = applyWhatIfAssumptions(BASE_INPUT, [
      {
        id: "a1",
        type: "ingredient_yield",
        ingredientId: "ing-1",
        nextYieldPct: 70,
      },
    ]);

    const result = calculateWeeklyMetrics(adjustedInput);

    expect(result.foodCostTheoreticalAud).toBeCloseTo(285.71, 2);
    expect(result.varianceAud).toBeCloseTo(44.29, 2);
  });
});
