import { describe, expect, it } from "vitest";
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";
import { computeDCI } from "@/domain/engine/computeDCI";
import { computeIngredientVarianceDecomposition } from "@/domain/varianceDecomposition";
import { suggestPrepQuantity } from "@/domain/prep/suggestPrepQuantity";

function random(seed: number) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
}

describe("seeded financial and operations invariants", () => {
  it("keeps recoverable margin bounded and suppresses unexplained losses at low coverage (10,000 cases)", () => {
    const rand = random(0x53414c45);
    for (let i = 0; i < 10000; i++) {
      const price = Math.round((rand() * 200000 - 100000)) / 100;
      const usage = Math.round((rand() * 200000 - 100000)) / 100;
      const unexplained = Math.round((rand() * 200000 - 100000)) / 100;
      const input = { totalPriceVarianceAud: price, totalUsageVarianceAud: usage, totalUnexplainedVarianceAud: unexplained, purchaseCoverageIsLow: true };
      const low = computeRecoverableMargin(input);
      const full = computeRecoverableMargin({ ...input, purchaseCoverageIsLow: false });
      expect(low.recoverableFromUnexplainedAud).toBe(0);
      expect(low.totalRecoverableAud).toBeGreaterThanOrEqual(0);
      expect(low.totalRecoverableAud).toBeLessThanOrEqual(full.totalRecoverableAud);
      expect(full.totalRecoverableAud).toBeLessThanOrEqual(Math.max(0, price) + Math.max(0, usage) + Math.max(0, unexplained) + 0.01);
      expect(Math.abs(full.totalRecoverableAud - full.recoverableBreakdown.reduce((sum, item) => sum + item.recoverableAud, 0))).toBeLessThan(0.016);
    }
  });
  it("keeps DCI within 0–100 for valid coverage (5,000 cases)", () => {
    const rand = random(0x444349);
    for (let i = 0; i < 5000; i++) {
      const total = Math.floor(rand() * 100) + 1;
      const dci = computeDCI({ salesDays: Math.floor(rand() * 8), purchasedIngredientCount: Math.floor(rand() * (total + 1)), totalActiveIngredients: total, recipeCoveragePct: rand() * 100 });
      expect(dci.score).toBeGreaterThanOrEqual(0);
      expect(dci.score).toBeLessThanOrEqual(100);
      expect(dci.purchaseCoverage).toBeLessThanOrEqual(100);
    }
  });
  it("keeps DCI coverage within 0–100 for out-of-domain mutations", () => {
    const cases = [
      { salesDays: 8, purchasedIngredientCount: 2, totalActiveIngredients: 1, recipeCoveragePct: 120 },
      { salesDays: -2, purchasedIngredientCount: -1, totalActiveIngredients: 1, recipeCoveragePct: -50 },
      { salesDays: 7, purchasedIngredientCount: 4, totalActiveIngredients: 0, recipeCoveragePct: 100 },
    ];
    for (const input of cases) {
      const dci = computeDCI(input);
      expect(dci.score).toBeGreaterThanOrEqual(0);
      expect(dci.score).toBeLessThanOrEqual(100);
      expect(dci.purchaseCoverage).toBeGreaterThanOrEqual(0);
      expect(dci.purchaseCoverage).toBeLessThanOrEqual(100);
    }
    expect(computeDCI(cases[0]).score).toBe(100);
    expect(computeDCI(cases[0]).purchaseCoverage).toBe(100);
  });
  it("reconciles variance components with actual minus theoretical cost within rounding (5,000 cases)", () => {
    const rand = random(0x564152);
    for (let i = 0; i < 5000; i++) {
      const expectedQuantity = Math.round(rand() * 10000) / 100;
      const expectedUnitPrice = Math.round(rand() * 10000) / 100;
      const actualQuantity = Math.round(rand() * 10000) / 100;
      const actualUnitPrice = Math.round(rand() * 10000) / 100;
      const actualTotalCost = Math.round(actualQuantity * actualUnitPrice * 100) / 100;
      const result = computeIngredientVarianceDecomposition({ ingredientId: "i", ingredientName: "Item", baseUnit: "KG", expectedQuantity, expectedUnitPrice, actualQuantity, actualUnitPrice, actualTotalCost });
      const actualVariance = actualTotalCost - expectedQuantity * expectedUnitPrice;
      expect(Math.abs(result.totalVarianceAud + result.unexplainedAud - actualVariance)).toBeLessThan(0.011);
    }
  });
  it("never suggests a negative prep quantity for valid nonnegative feedback (2,000 cases)", () => {
    const rand = random(0x50524550);
    for (let i = 0; i < 2000; i++) {
      const preparedQty = Math.round(rand() * 1000) / 10;
      const feedbackQty = Math.round(rand() * 1000) / 10;
      const feedback = (["LEFTOVER", "JUST_RIGHT", "RAN_OUT"] as const)[Math.floor(rand() * 3)];
      const result = suggestPrepQuantity({ baseQty: preparedQty, targetDayOfWeek: 1, history: [{ date: new Date("2026-03-16T00:00:00Z"), preparedQty, feedbackQty, feedback }] });
      expect(result.isFinite() && result.greaterThanOrEqualTo(0)).toBe(true);
    }
  });
});
