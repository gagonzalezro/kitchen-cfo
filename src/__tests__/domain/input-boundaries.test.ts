import { describe, expect, it } from "vitest";
import { computeDCI, type DCIInput } from "@/domain/engine/computeDCI";
import { NormalizationError, normalizeToBaseQuantity } from "@/domain/purchases/normalize";
import { PurchaseInvoiceJsonSchema } from "@/validators/purchaseInvoiceJson";

describe("financial input boundaries", () => {
  const validDCI: DCIInput = { salesDays: 7, purchasedIngredientCount: 1, totalActiveIngredients: 1, recipeCoveragePct: 100 };
  it.each(Object.keys(validDCI) as Array<keyof DCIInput>)("fails closed for non-finite %s", (key) => {
    for (const value of [NaN, Infinity, -Infinity]) {
      const result = computeDCI({ ...validDCI, [key]: value });
      expect(result).toEqual({ level: "LOW", score: 0, purchaseCoverage: 0, reasons: ["Data confidence unavailable: non-finite input"] });
    }
  });

  const line = { quantityAP: 1, totalCost: 1, unit: "KG", ingredientBaseUnit: "KG" };
  it.each(["quantityAP", "totalCost"] as const)("rejects invalid %s during normalization", (key) => {
    for (const value of [-1, NaN, Infinity, -Infinity]) {
      expect(() => normalizeToBaseQuantity({ ...line, [key]: value })).toThrow(NormalizationError);
    }
  });
  it.each([0, -1, NaN, Infinity])("rejects invalid selected conversion factor %s", (factor) => {
    expect(() => normalizeToBaseQuantity({ ...line, invoiceUnit: "box", ingredientConversions: { box: factor } })).toThrow(NormalizationError);
  });

  const item = { Name: "Flour", Quantity: 1, ReceiveQuantity: 0, Price: 2, Total: 2, ItemMeasureTypeName: "KG" };
  const invoice = (entry: unknown) => ({ Doc: { VendorName: "Vendor", Date: "01/12/2026" }, Items: [entry] });
  it.each(["Quantity", "ReceiveQuantity", "Price", "Total"] as const)("rejects negative or non-finite invoice %s", (key) => {
    for (const value of [-1, NaN, Infinity, -Infinity]) {
      expect(PurchaseInvoiceJsonSchema.safeParse(invoice({ ...item, [key]: value })).success).toBe(false);
    }
  });
  it("accepts zero quantities and costs, but requires positive finite conversion factors", () => {
    expect(PurchaseInvoiceJsonSchema.safeParse(invoice({ ...item, Quantity: 0, Price: 0, Total: 0, ConversionRatioByReceiveType: { "1": 1 } })).success).toBe(true);
    for (const value of [0, -1, NaN, Infinity]) {
      expect(PurchaseInvoiceJsonSchema.safeParse(invoice({ ...item, ConversionRatioByReceiveType: { "1": value } })).success).toBe(false);
    }
  });
});
