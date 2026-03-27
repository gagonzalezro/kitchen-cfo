import { describe, it, expect } from "vitest";
import { Decimal } from "decimal.js";
import { detectPurchaseAnomalies } from "@/domain/engine/detectors/detectPurchaseAnomalies";

function makePurchaseMap(entries: [string, number, number, string][]) {
  const map = new Map<string, { qty: Decimal; cost: Decimal; name: string }>();
  for (const [id, qty, cost, name] of entries) {
    map.set(id, { qty: new Decimal(qty), cost: new Decimal(cost), name });
  }
  return map;
}

function makePriorWeek(entries: [string, number, number][]) {
  const map = new Map<string, { qty: Decimal; cost: Decimal }>();
  for (const [id, qty, cost] of entries) {
    map.set(id, { qty: new Decimal(qty), cost: new Decimal(cost) });
  }
  return map;
}

describe("detectPurchaseAnomalies", () => {
  it("returns empty when fewer than 2 prior weeks", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([["ing-1", 50, 500, "Chicken"]]),
      priorWeeksPurchases: [makePriorWeek([["ing-1", 30, 300]])], // only 1 week
    });
    expect(result).toHaveLength(0);
  });

  it("flags ingredient >30% above 2-week baseline", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([["ing-1", 50, 500, "Chicken"]]), // 50 units
      priorWeeksPurchases: [
        makePriorWeek([["ing-1", 30, 300]]),  // week -1: 30
        makePriorWeek([["ing-1", 30, 300]]),  // week -2: 30 → baseline 30
      ],
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].baselineQty).toBeCloseTo(30, 0);
    expect(result[0].actualQty).toBe(50);
    expect(result[0].deltaPct).toBeCloseTo(66.7, 0); // (50-30)/30 × 100
  });

  it("ignores ingredient within 30% of baseline", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([["ing-1", 35, 350, "Rice"]]), // 35 vs baseline 30 → 16.7%
      priorWeeksPurchases: [
        makePriorWeek([["ing-1", 30, 300]]),
        makePriorWeek([["ing-1", 30, 300]]),
      ],
    });
    expect(result).toHaveLength(0);
  });

  it("ignores new ingredient with no prior history", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([["ing-new", 50, 500, "New Item"]]),
      priorWeeksPurchases: [
        makePriorWeek([["ing-old", 30, 300]]),
        makePriorWeek([["ing-old", 30, 300]]),
      ],
    });
    expect(result).toHaveLength(0);
  });

  it("calculates baseline from weeks with data only", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([["ing-1", 50, 500, "Chicken"]]),
      priorWeeksPurchases: [
        makePriorWeek([["ing-1", 30, 300]]),  // week -1: 30
        makePriorWeek([]),                      // week -2: no data for this ingredient
        makePriorWeek([["ing-1", 30, 300]]),  // week -3: 30 → baseline still 30
      ],
    });
    expect(result).toHaveLength(1);
    expect(result[0].baselineQty).toBeCloseTo(30, 0); // avg of 2 weeks with data
  });

  it("sorts by estimated impact descending", () => {
    const result = detectPurchaseAnomalies({
      currentPurchases: makePurchaseMap([
        ["ing-1", 50, 500, "Chicken"],  // baseline 30, delta $200
        ["ing-2", 100, 2000, "Beef"],   // baseline 50, delta $1000
      ]),
      priorWeeksPurchases: [
        makePriorWeek([["ing-1", 30, 300], ["ing-2", 50, 1000]]),
        makePriorWeek([["ing-1", 30, 300], ["ing-2", 50, 1000]]),
      ],
    });
    expect(result).toHaveLength(2);
    expect(result[0].ingredientName).toBe("Beef"); // larger impact first
  });
});
