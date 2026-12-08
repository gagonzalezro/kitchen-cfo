import { describe, expect, it } from "vitest";
import { CreateIngredientSchema, PackInputSchema } from "@/domain/schemas/ingredients";
import { CreatePurchaseBatchSchema, PurchaseLineSchema } from "@/domain/schemas/purchases";
import { RecipeIngredientSchema, RecipeSubRecipeSchema } from "@/domain/schemas/recipes";

// JSON mutations at the public request boundaries, using otherwise valid payloads.
const invalid: Array<[string, unknown]> = [["null", null], ["false", false], ["true", true], ["empty string", ""], ["whitespace", "  "], ["array", [1]]];
const cases = [
  { name: "purchase quantity", schema: PurchaseLineSchema, base: { ingredientId: "i", unit: "KG", quantityAP: 1, totalCost: 10 }, field: "quantityAP", values: invalid.filter(([name]) => ["true", "array"].includes(name)) },
  { name: "purchase total cost", schema: PurchaseLineSchema, base: { ingredientId: "i", unit: "KG", quantityAP: 1, totalCost: 10 }, field: "totalCost", values: invalid },
  { name: "ingredient price", schema: CreateIngredientSchema, base: { name: "Flour", baseUnit: "KG", currentPriceAP: 10 }, field: "currentPriceAP", values: invalid },
  { name: "pack factor", schema: PackInputSchema, base: { packName: "Case", factor: 12 }, field: "factor", values: invalid.filter(([name]) => ["true", "array"].includes(name)) },
  { name: "recipe ingredient quantity", schema: RecipeIngredientSchema, base: { ingredientId: "i", quantityEP: 1 }, field: "quantityEP", values: invalid.filter(([name]) => ["true", "array"].includes(name)) },
  { name: "subrecipe quantity", schema: RecipeSubRecipeSchema, base: { subRecipeId: "r", quantity: 1 }, field: "quantity", values: invalid.filter(([name]) => ["true", "array"].includes(name)) },
];

describe("financial input mutation fuzzing", () => {
  for (const c of cases) {
    it.each(c.values)(`${c.name} rejects %s`, (_label, value) => {
      expect(c.schema.safeParse({ ...c.base, [c.field]: value }).success).toBe(false);
    });
  }
  it.each(["2026-02-29", "2026-02-30", "2026-04-31"])("purchase batch rejects impossible invoice date %s", (invoiceDate) => {
    const result = CreatePurchaseBatchSchema.safeParse({ supplierId: "s", invoiceDate, lines: [{ ingredientId: "i", quantityAP: 1, unit: "KG", totalCost: 10 }] });
    expect(result.success).toBe(false);
  });
  it("retains numeric string compatibility and explicit nullable optional fields", () => {
    expect(PurchaseLineSchema.parse({ ingredientId: "i", unit: "KG", quantityAP: "1.5", totalCost: "0" })).toMatchObject({ quantityAP: 1.5, totalCost: 0 });
    expect(PackInputSchema.parse({ packName: "Case", factor: "12", price: null, yieldPct: null })).toMatchObject({ factor: 12, price: null, yieldPct: null });
  });
  it("accepts a valid leap-day invoice", () => {
    expect(CreatePurchaseBatchSchema.safeParse({ supplierId: "s", invoiceDate: "2024-02-29", lines: [{ ingredientId: "i", quantityAP: 1, unit: "KG", totalCost: 10 }] }).success).toBe(true);
  });
});
