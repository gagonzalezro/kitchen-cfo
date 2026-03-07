import { describe, it, expect } from "vitest";
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";

describe("computeRecoverableMargin", () => {
  it("applies recovery rates: price 80%, usage 70%, waste 50%", () => {
    const result = computeRecoverableMargin({
      totalPriceVarianceAud: 100,
      totalUsageVarianceAud: 100,
      totalWasteAud: 100,
      purchaseCoverageIsLow: false,
    });
    expect(result.recoverableFromPriceAud).toBe(80);
    expect(result.recoverableFromUsageAud).toBe(70);
    expect(result.recoverableFromWasteAud).toBe(50);
    expect(result.totalRecoverableAud).toBe(200);
  });

  it("ignores negative variances (gains are not recoverable losses)", () => {
    const result = computeRecoverableMargin({
      totalPriceVarianceAud: -50,
      totalUsageVarianceAud: -30,
      totalWasteAud: -10,
      purchaseCoverageIsLow: false,
    });
    expect(result.recoverableFromPriceAud).toBe(0);
    expect(result.recoverableFromUsageAud).toBe(0);
    expect(result.recoverableFromWasteAud).toBe(0);
    expect(result.totalRecoverableAud).toBe(0);
  });

  it("suppresses waste recovery when purchaseCoverageIsLow", () => {
    const result = computeRecoverableMargin({
      totalPriceVarianceAud: 100,
      totalUsageVarianceAud: 100,
      totalWasteAud: 200,
      purchaseCoverageIsLow: true,
    });
    expect(result.recoverableFromWasteAud).toBe(0);
    expect(result.totalRecoverableAud).toBe(150); // 80 + 70, no waste
  });

  it("returns zeros for all-zero inputs", () => {
    const result = computeRecoverableMargin({
      totalPriceVarianceAud: 0,
      totalUsageVarianceAud: 0,
      totalWasteAud: 0,
      purchaseCoverageIsLow: false,
    });
    expect(result.totalRecoverableAud).toBe(0);
  });

  it("handles mixed positive and negative variances", () => {
    // Only positive components are recoverable
    const result = computeRecoverableMargin({
      totalPriceVarianceAud: 200,  // bad: supplier price up
      totalUsageVarianceAud: -100, // good: under-consumed (not recoverable)
      totalWasteAud: 50,
      purchaseCoverageIsLow: false,
    });
    expect(result.recoverableFromPriceAud).toBe(160);  // 200 × 0.80
    expect(result.recoverableFromUsageAud).toBe(0);    // negative → 0
    expect(result.recoverableFromWasteAud).toBe(25);   // 50 × 0.50
    expect(result.totalRecoverableAud).toBe(185);
  });
});
