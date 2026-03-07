import { describe, it, expect } from "vitest";
import {
  computeIngredientVarianceDecomposition,
  computeVarianceDecomposition,
} from "@/domain/varianceDecomposition";

describe("computeIngredientVarianceDecomposition", () => {
  it("decomposes price variance and usage variance correctly", () => {
    // Price went up $2/KG, bought 1 KG more than expected
    // PV = (22 - 20) × 11 = $22
    // UV = (11 - 10) × 20 = $20
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baseUnit: "KG",
      expectedQuantity: 10,
      expectedUnitPrice: 20,
      actualQuantity: 11,
      actualUnitPrice: 22,
      actualTotalCost: 242, // 11 × 22
    });
    expect(result.priceVarianceAud).toBe(22);
    expect(result.usageVarianceAud).toBe(20);
    expect(result.totalVarianceAud).toBe(42);
    expect(result.unexplainedAud).toBeCloseTo(0, 2);
    expect(result.priceChangePct).toBeCloseTo(10, 2); // +10%
    expect(result.usageChangePct).toBeCloseTo(10, 2); // +10%
  });

  it("reports favorable (negative) variance when actual is below expected", () => {
    // Price down $0.50, bought 10 fewer than expected
    // PV = (4.5 - 5) × 40 = -$20
    // UV = (40 - 50) × 5 = -$50
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-2",
      ingredientName: "Avocado",
      baseUnit: "EACH",
      expectedQuantity: 50,
      expectedUnitPrice: 5,
      actualQuantity: 40,
      actualUnitPrice: 4.5,
      actualTotalCost: 180, // 40 × 4.5
    });
    expect(result.priceVarianceAud).toBe(-20);
    expect(result.usageVarianceAud).toBe(-50);
    expect(result.totalVarianceAud).toBe(-70);
    expect(result.unexplainedAud).toBeCloseTo(0, 2);
  });

  it("returns zero variance when actual quantity is zero (not purchased)", () => {
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baseUnit: "KG",
      expectedQuantity: 5,
      expectedUnitPrice: 20,
      actualQuantity: 0,
      actualUnitPrice: 0,
      actualTotalCost: 0,
    });
    expect(result.priceVarianceAud).toBe(0);
    expect(result.usageVarianceAud).toBe(0);
    expect(result.totalVarianceAud).toBe(0);
  });

  it("attributes all to price variance when expected quantity is zero (new ingredient)", () => {
    // Purchased but not in any recipe — entire cost is price variance
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-3",
      ingredientName: "Mystery Herb",
      baseUnit: "KG",
      expectedQuantity: 0,
      expectedUnitPrice: 10,
      actualQuantity: 2,
      actualUnitPrice: 10,
      actualTotalCost: 20,
    });
    expect(result.priceVarianceAud).toBe(20);
    expect(result.usageVarianceAud).toBe(0);
  });

  it("attributes all to usage variance when expected price is zero", () => {
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-4",
      ingredientName: "Test Ingredient",
      baseUnit: "KG",
      expectedQuantity: 5,
      expectedUnitPrice: 0,
      actualQuantity: 8,
      actualUnitPrice: 10,
      actualTotalCost: 80,
    });
    expect(result.priceVarianceAud).toBe(0);
    expect(result.usageVarianceAud).toBe(80);
  });

  it("computes priceChangePct as zero when expected price is zero", () => {
    const result = computeIngredientVarianceDecomposition({
      ingredientId: "ing-1",
      ingredientName: "X",
      baseUnit: "KG",
      expectedQuantity: 5,
      expectedUnitPrice: 0,
      actualQuantity: 5,
      actualUnitPrice: 20,
      actualTotalCost: 100,
    });
    expect(result.priceChangePct).toBe(0);
  });
});

describe("computeVarianceDecomposition (aggregate)", () => {
  it("sums price and usage variance across multiple ingredients", () => {
    // Chicken: price up → PV = (22-20)×10 = $20, UV = 0
    // Avocado: price down → PV = (4-5)×50 = -$50, UV = 0
    // Net PV = $20 + (-$50) = -$30
    const summary = computeVarianceDecomposition([
      {
        ingredientId: "a",
        ingredientName: "Chicken",
        baseUnit: "KG",
        expectedQuantity: 10,
        expectedUnitPrice: 20,
        actualQuantity: 10,
        actualUnitPrice: 22,
        actualTotalCost: 220,
      },
      {
        ingredientId: "b",
        ingredientName: "Avocado",
        baseUnit: "EACH",
        expectedQuantity: 50,
        expectedUnitPrice: 5,
        actualQuantity: 50,
        actualUnitPrice: 4,
        actualTotalCost: 200,
      },
    ]);
    expect(summary.totalPriceVarianceAud).toBe(-30); // 20 + (-50)
    expect(summary.totalUsageVarianceAud).toBe(0);
    expect(summary.details).toHaveLength(2);
  });

  it("sorts details by absolute total variance descending", () => {
    const summary = computeVarianceDecomposition([
      {
        ingredientId: "a",
        ingredientName: "Small",
        baseUnit: "KG",
        expectedQuantity: 10,
        expectedUnitPrice: 10,
        actualQuantity: 11,
        actualUnitPrice: 10,
        actualTotalCost: 110,
      },
      {
        ingredientId: "b",
        ingredientName: "Large",
        baseUnit: "KG",
        expectedQuantity: 10,
        expectedUnitPrice: 10,
        actualQuantity: 20,
        actualUnitPrice: 10,
        actualTotalCost: 200,
      },
    ]);
    // "Large" has bigger absolute variance ($100) vs "Small" ($10)
    expect(summary.details[0].ingredientName).toBe("Large");
    expect(summary.details[1].ingredientName).toBe("Small");
  });

  it("returns zero totals for empty input", () => {
    const summary = computeVarianceDecomposition([]);
    expect(summary.totalPriceVarianceAud).toBe(0);
    expect(summary.totalUsageVarianceAud).toBe(0);
    expect(summary.details).toHaveLength(0);
  });
});
