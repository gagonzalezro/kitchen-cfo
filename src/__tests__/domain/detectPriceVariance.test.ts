import { describe, it, expect } from "vitest";
import { Decimal } from "decimal.js";
import { detectPriceVariance } from "@/domain/engine/detectors/detectPriceVariance";

function makePurchaseMap(entries: [string, number, number, string][]) {
  const map = new Map<string, { qty: Decimal; cost: Decimal; name: string }>();
  for (const [id, qty, cost, name] of entries) {
    map.set(id, { qty: new Decimal(qty), cost: new Decimal(cost), name });
  }
  return map;
}

function makePrevMap(entries: [string, number, number][]) {
  const map = new Map<string, { qty: Decimal; cost: Decimal }>();
  for (const [id, qty, cost] of entries) {
    map.set(id, { qty: new Decimal(qty), cost: new Decimal(cost) });
  }
  return map;
}

describe("detectPriceVariance", () => {
  it("flags ingredient with >5% price increase", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([["ing-1", 10, 220, "Chicken"]]),  // $22/unit
      previousPurchases: makePrevMap([["ing-1", 10, 200]]),               // $20/unit → +10%
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].priceDeltaPct).toBeCloseTo(10, 0);
    expect(result[0].impactAud).toBeCloseTo(20, 0); // ($22-$20) × 10
  });

  it("flags ingredient with >5% price decrease", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([["ing-1", 10, 180, "Beef"]]),   // $18/unit
      previousPurchases: makePrevMap([["ing-1", 10, 200]]),              // $20/unit → -10%
    });
    expect(result).toHaveLength(1);
    expect(result[0].priceDeltaPct).toBeCloseTo(-10, 0);
    expect(result[0].impactAud).toBeCloseTo(-20, 0);
  });

  it("ignores ingredient with <5% price change", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([["ing-1", 10, 204, "Rice"]]),   // $20.40/unit
      previousPurchases: makePrevMap([["ing-1", 10, 200]]),              // $20/unit → +2%
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredient with no previous purchases", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([["ing-1", 10, 220, "Chicken"]]),
      previousPurchases: new Map(),
    });
    expect(result).toHaveLength(0);
  });

  it("sorts results by absolute impact descending", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([
        ["ing-1", 10, 220, "Chicken"],  // +$20 impact
        ["ing-2", 50, 600, "Beef"],     // +$100 impact ($12 vs $10)
      ]),
      previousPurchases: makePrevMap([
        ["ing-1", 10, 200],
        ["ing-2", 50, 500],
      ]),
    });
    expect(result).toHaveLength(2);
    expect(result[0].ingredientName).toBe("Beef");   // larger impact first
    expect(result[1].ingredientName).toBe("Chicken");
  });

  it("handles zero-quantity purchases gracefully", () => {
    const result = detectPriceVariance({
      currentPurchases: makePurchaseMap([["ing-1", 0, 0, "Empty"]]),
      previousPurchases: makePrevMap([["ing-1", 10, 200]]),
    });
    expect(result).toHaveLength(0);
  });
});
