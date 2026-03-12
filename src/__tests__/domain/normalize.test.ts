import { describe, it, expect } from "vitest";
import {
  normalizeToBaseQuantity,
  NormalizationError,
} from "@/domain/purchases/normalize";

describe("normalizeToBaseQuantity", () => {
  it("passes through when unit matches base unit (KG)", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 5,
      unit: "KG",
      totalCost: 100,
      ingredientBaseUnit: "KG",
    });
    expect(result.baseQuantity.toNumber()).toBe(5);
    expect(result.baseUnitCost.toNumber()).toBe(20); // 100 / 5
    expect(result.normalized).toBe(false);
  });

  it("passes through for EACH base unit", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 24,
      unit: "EACH",
      totalCost: 12,
      ingredientBaseUnit: "EACH",
    });
    expect(result.baseQuantity.toNumber()).toBe(24);
    expect(result.baseUnitCost.toNumber()).toBe(0.5); // 12 / 24
    expect(result.normalized).toBe(false);
  });

  it("converts G → KG (factor 0.001)", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 500,
      unit: "G",
      totalCost: 10,
      ingredientBaseUnit: "KG",
    });
    expect(result.baseQuantity.toNumber()).toBe(0.5);  // 500 × 0.001
    expect(result.baseUnitCost.toNumber()).toBe(20);   // 10 / 0.5
    expect(result.normalized).toBe(true);
  });

  it("converts ML → L (factor 0.001)", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 2000,
      unit: "ML",
      totalCost: 6,
      ingredientBaseUnit: "L",
    });
    expect(result.baseQuantity.toNumber()).toBe(2);  // 2000 × 0.001
    expect(result.baseUnitCost.toNumber()).toBe(3);  // 6 / 2
    expect(result.normalized).toBe(true);
  });

  it("uses custom conversion (box → KG via ingredient.conversions)", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 3,
      unit: "KG",
      totalCost: 90,
      invoiceUnit: "box",
      ingredientConversions: { box: 5 }, // 1 box = 5 KG
      ingredientBaseUnit: "KG",
    });
    expect(result.baseQuantity.toNumber()).toBe(15);  // 3 × 5
    expect(result.baseUnitCost.toNumber()).toBe(6);   // 90 / 15
    expect(result.normalized).toBe(true);
    expect(result.conversionNote).toBe("box × 5 → KG");
  });

  it("custom conversion is case-insensitive on invoiceUnit", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 2,
      unit: "KG",
      totalCost: 40,
      invoiceUnit: "BOX", // uppercase in invoice
      ingredientConversions: { box: 10 }, // key lowercase
      ingredientBaseUnit: "KG",
    });
    expect(result.baseQuantity.toNumber()).toBe(20); // 2 × 10
  });

  it("converts KG → EACH via conversions map (cross-unit, e.g. pineapple invoiced by weight)", () => {
    // 1 EA = 2 KG → conversions["kg"] = 0.5 (1 KG = 0.5 EACH)
    const result = normalizeToBaseQuantity({
      quantityAP: 10, // 10 KG received
      unit: "KG",
      totalCost: 42.50,
      ingredientConversions: { kg: 0.5 },
      ingredientBaseUnit: "EACH",
    });
    expect(result.baseQuantity.toNumber()).toBe(5);    // 10 × 0.5 = 5 EACH
    expect(result.baseUnitCost.toNumber()).toBe(8.5);  // 42.50 / 5
    expect(result.normalized).toBe(true);
    expect(result.conversionNote).toBe("KG × 0.5 → EACH");
  });

  it("throws NormalizationError when no conversion path exists", () => {
    expect(() =>
      normalizeToBaseQuantity({
        quantityAP: 1,
        unit: "PALLET",
        totalCost: 500,
        ingredientBaseUnit: "KG",
      })
    ).toThrowError(NormalizationError);
  });

  it("throws NormalizationError for G when base unit is L (wrong direction)", () => {
    // G → KG is the only sub-unit rule; G → L is not defined
    expect(() =>
      normalizeToBaseQuantity({
        quantityAP: 500,
        unit: "G",
        totalCost: 10,
        ingredientBaseUnit: "L",
      })
    ).toThrowError(NormalizationError);
  });

  it("returns zero cost when quantity is zero (no division by zero)", () => {
    const result = normalizeToBaseQuantity({
      quantityAP: 0,
      unit: "KG",
      totalCost: 0,
      ingredientBaseUnit: "KG",
    });
    expect(result.baseQuantity.toNumber()).toBe(0);
    expect(result.baseUnitCost.toNumber()).toBe(0);
  });
});
