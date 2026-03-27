import { describe, it, expect } from "vitest";
import { Decimal } from "decimal.js";
import { detectPrepLoss } from "@/domain/engine/detectors/detectPrepLoss";

function makePurchased(entries: [string, number][]) {
  const map = new Map<string, Decimal>();
  for (const [id, qty] of entries) map.set(id, new Decimal(qty));
  return map;
}

function makeExpected(entries: [string, number][]) {
  const map = new Map<string, Decimal>();
  for (const [id, qty] of entries) map.set(id, new Decimal(qty));
  return map;
}

const INGREDIENTS = [
  { id: "ing-1", name: "Chicken", yieldPct: 80, currentPriceAP: 20 },
  { id: "ing-2", name: "Beef", yieldPct: 75, currentPriceAP: 25 },
  { id: "ing-3", name: "Rice", yieldPct: 100, currentPriceAP: 3 },
];

describe("detectPrepLoss", () => {
  it("flags ingredient with unexplained prep loss >5%", () => {
    // Purchased 10 kg, yield 80% → usable 8 kg, consumed (recipe) 9 kg → 1 kg unexplained
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 9]]),
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].unexplainedQty).toBeCloseTo(1, 0); // 9 - (10×0.8) = 1
    expect(result[0].estimatedImpactAud).toBeCloseTo(20, 0); // 1 × $20
  });

  it("does not flag when consumed <= expected usable", () => {
    // Purchased 10, yield 80% → usable 8, consumed 7 → no loss
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 7]]),
    });
    expect(result).toHaveLength(0);
  });

  it("does not flag when loss is below 5% threshold", () => {
    // Purchased 100, yield 80% → usable 80, consumed 80.5 → 0.5% loss
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 100]]),
      expectedConsumption: makeExpected([["ing-1", 80.5]]),
    });
    expect(result).toHaveLength(0);
  });

  it("does not flag when 100% yield ingredient has no loss", () => {
    // Rice: yield 100%, purchased 10, consumed 10 → no loss
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-3", 10]]),
      expectedConsumption: makeExpected([["ing-3", 10]]),
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredients with no purchases", () => {
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: new Map(),
      expectedConsumption: makeExpected([["ing-1", 10]]),
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredients with no expected consumption", () => {
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: new Map(),
    });
    expect(result).toHaveLength(0);
  });

  it("sorts by impact descending", () => {
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10], ["ing-2", 10]]),
      expectedConsumption: makeExpected([["ing-1", 9], ["ing-2", 9]]),
      // Chicken: usable=8, consumed=9, loss=1, impact=$20
      // Beef: usable=7.5, consumed=9, loss=1.5, impact=$37.50
    });
    expect(result).toHaveLength(2);
    expect(result[0].ingredientName).toBe("Beef"); // higher impact
    expect(result[1].ingredientName).toBe("Chicken");
  });

  it("respects custom threshold", () => {
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 9]]),
      thresholdPct: 15, // 1/10 = 10% < 15% threshold
    });
    expect(result).toHaveLength(0);
  });
});
