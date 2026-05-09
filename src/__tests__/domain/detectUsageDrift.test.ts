import { describe, it, expect } from "vitest";
import { Decimal } from "decimal.js";
import { detectUsageDrift } from "@/domain/engine/detectors/detectUsageDrift";

function makeExpected(entries: [string, number][]) {
  const map = new Map<string, Decimal>();
  for (const [id, qty] of entries) map.set(id, new Decimal(qty));
  return map;
}

function makeActual(entries: [string, number, number, string][]) {
  const map = new Map<string, { qty: Decimal; cost: Decimal; name: string }>();
  for (const [id, qty, cost, name] of entries) {
    map.set(id, { qty: new Decimal(qty), cost: new Decimal(cost), name });
  }
  return map;
}

describe("detectUsageDrift", () => {
  it("flags ingredient with >15% over-usage", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10]]),        // recipe says 10
      actualPurchases: makeActual([["ing-1", 12, 240, "Chicken"]]), // bought 12 → +20%
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].usageDeltaPct).toBeCloseTo(20, 0);
    expect(result[0].impactAud).toBeCloseTo(40, 0); // (12-10) × ($240/12)
  });

  it("flags ingredient with >15% under-usage", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10]]),
      actualPurchases: makeActual([["ing-1", 8, 160, "Chicken"]]), // -20%
    });
    expect(result).toHaveLength(1);
    expect(result[0].usageDeltaPct).toBeCloseTo(-20, 0);
    expect(result[0].impactAud).toBeCloseTo(-40, 0);
  });

  it("ignores ingredient within 15% threshold", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10]]),
      actualPurchases: makeActual([["ing-1", 11, 220, "Chicken"]]), // +10%, below threshold
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredient with zero expected consumption", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 0]]),
      actualPurchases: makeActual([["ing-1", 5, 100, "Unknown"]]),
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredient with a tiny baseline that would produce a misleading percentage", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 0.1]]),
      actualPurchases: makeActual([["ing-1", 5, 100, "Lime"]]),
    });
    expect(result).toHaveLength(0);
  });

  it("ignores ingredient with no purchases", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10]]),
      actualPurchases: new Map(),
    });
    expect(result).toHaveLength(0);
  });

  it("respects custom threshold", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10]]),
      actualPurchases: makeActual([["ing-1", 11.5, 230, "Chicken"]]), // +15% — below 20% threshold
      thresholdPct: 20,
    });
    expect(result).toHaveLength(0);
  });

  it("sorts by absolute impact descending", () => {
    const result = detectUsageDrift({
      expectedConsumption: makeExpected([["ing-1", 10], ["ing-2", 20]]),
      actualPurchases: makeActual([
        ["ing-1", 12, 240, "Chicken"],  // +$40 impact
        ["ing-2", 30, 600, "Beef"],     // +$200 impact
      ]),
    });
    expect(result).toHaveLength(2);
    expect(result[0].ingredientName).toBe("Beef"); // larger impact
  });
});
