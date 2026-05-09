import { describe, expect, it } from "vitest";
import type { EngineInput } from "@/domain/engine/calculateWeeklyMetrics";
import {
  buildReportSnapshot,
  deserializeEngineInputSnapshot,
  getPriceSnapshot,
} from "@/services/reports/report-snapshot";

const BASE_INPUT: EngineInput = {
  restaurant: {
    id: "rest-1",
    name: "Fonda Test",
    foodCostTargetPct: 29,
    ownerEmail: null,
    chefEmail: null,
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
  previousReport: {
    foodCostRealPct: 31,
    varianceAud: 40,
    salesTotal: 920,
    salesDaysCount: 7,
    suggestedChefActions: ["Check prep weights"],
  },
  previousPurchaseLines: [
    { ingredientId: "ing-1", baseQuantity: 12, baseUnitCost: 20, totalCost: 240 },
  ],
  priorWeeksPurchaseLines: [
    [{ ingredientId: "ing-1", baseQuantity: 10, baseUnitCost: 19, totalCost: 190 }],
  ],
  priorWeeksIngredientUsage: [
    new Map([["ing-1", { expectedQty: 12.5, actualQty: 14 }]]),
  ],
  disabledDetectors: new Set(["detector.prepLoss"]),
};

describe("report snapshot", () => {
  it("serializes and restores the full engine input used by What-If", () => {
    const snapshot = buildReportSnapshot(BASE_INPUT);
    const restored = deserializeEngineInputSnapshot(snapshot);

    expect(restored).toEqual(BASE_INPUT);
    expect(snapshot.version).toBe(2);
  });

  it("reads price snapshots from both the new and legacy snapshot shapes", () => {
    const snapshot = buildReportSnapshot(BASE_INPUT);
    const legacySnapshot = {
      ingredientPrices: {
        "ing-1": {
          name: "Chicken",
          priceAP: 20,
        },
      },
      capturedAt: "2026-03-09T00:00:00.000Z",
    };

    expect(getPriceSnapshot(snapshot)?.["ing-1"]?.priceAP).toBe(20);
    expect(getPriceSnapshot(legacySnapshot)?.["ing-1"]?.name).toBe("Chicken");
  });
});
