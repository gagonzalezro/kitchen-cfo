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
    // Purchased 10 kg, yield 80%, consumed EP = 6 kg
    // theoreticalAP = 6 / 0.8 = 7.5 kg → unexplained = 10 - 7.5 = 2.5 kg (25% loss)
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 6]]),
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].unexplainedQty).toBeCloseTo(2.5, 1); // 10 - 7.5 = 2.5
    expect(result[0].estimatedImpactAud).toBeCloseTo(50, 0); // 2.5 × $20
  });

  it("does not flag when purchased matches theoretical AP need", () => {
    // Purchased 10, yield 80%, consumed EP = 8 → theoreticalAP = 8/0.8 = 10 → 0 unexplained
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 8]]),
    });
    expect(result).toHaveLength(0);
  });

  it("does not flag when loss is below 5% threshold", () => {
    // Purchased 100, yield 80%, consumed EP = 77 → theoreticalAP = 77/0.8 = 96.25
    // unexplained = 100 - 96.25 = 3.75, lossPct = 3.75% (below 5%)
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 100]]),
      expectedConsumption: makeExpected([["ing-1", 77]]),
    });
    expect(result).toHaveLength(0);
  });

  it("does not flag when 100% yield ingredient has no loss", () => {
    // Rice: yield 100%, purchased 10, consumed EP = 10 → theoreticalAP = 10 → 0 unexplained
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
    // Chicken: purchased 20, yield 80%, consumed EP = 6
    //   theoreticalAP = 6/0.8 = 7.5, unexplained = 12.5, impact = $250
    // Beef: purchased 20, yield 75%, consumed EP = 6
    //   theoreticalAP = 6/0.75 = 8, unexplained = 12, impact = $300
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 20], ["ing-2", 20]]),
      expectedConsumption: makeExpected([["ing-1", 6], ["ing-2", 6]]),
    });
    expect(result).toHaveLength(2);
    expect(result[0].ingredientName).toBe("Beef"); // higher impact ($300 vs $250)
    expect(result[1].ingredientName).toBe("Chicken");
  });

  it("respects custom threshold", () => {
    // Purchased 10, yield 80%, consumed EP = 6 → theoreticalAP = 7.5
    // unexplained = 2.5, lossPct = 25%. With threshold 30%: 25% < 30% → no flag
    const result = detectPrepLoss({
      ingredients: INGREDIENTS,
      purchasedByIngredient: makePurchased([["ing-1", 10]]),
      expectedConsumption: makeExpected([["ing-1", 6]]),
      thresholdPct: 30,
    });
    expect(result).toHaveLength(0);
  });
});
