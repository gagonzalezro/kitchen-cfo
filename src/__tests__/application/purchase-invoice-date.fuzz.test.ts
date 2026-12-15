import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ supplier: vi.fn(), ingredients: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { supplier: { findFirst: mocks.supplier }, ingredient: { findMany: mocks.ingredients } } }));

import { preparePurchaseUpload } from "@/application/usecases/purchases/prepare-purchase-upload";

describe("purchase invoice calendar mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.supplier.mockResolvedValue(null);
    mocks.ingredients.mockResolvedValue([]);
  });
  it.each(["30/02/2026", "29/02/2026", "31/04/2026", "2026-02-30", "2026-01-01T00:00:00Z"])(
    "rejects %s before querying suppliers or persisting a purchase",
    async (date) => {
      await expect(preparePurchaseUpload({
        brandId: "brand",
        restaurantId: "restaurant",
        rawPayload: { Doc: { VendorName: "Vendor", Date: date }, Items: [] },
      })).rejects.toThrow("Could not parse invoice date");
      expect(mocks.supplier).not.toHaveBeenCalled();
      expect(mocks.ingredients).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["29/02/2024", "2024-02-29"],
    ["1/3/2026", "2026-03-01"],
    ["2026-03-01", "2026-03-01"],
  ])("accepts %s as %s", async (date, expected) => {
    const result = await preparePurchaseUpload({
      brandId: "brand",
      restaurantId: "restaurant",
      rawPayload: { Doc: { VendorName: "Vendor", Date: date }, Items: [] },
    });
    expect(result.invoiceDate).toBe(expected);
  });
  it("uses the next matching ingredient when the best match cannot be normalized", async () => {
    mocks.ingredients.mockResolvedValue([
      { id: "milk", name: "Milk", baseUnit: "L", conversions: null, packs: [] },
      { id: "powder", name: "Milk Powder", baseUnit: "KG", conversions: null, packs: [] },
    ]);
    const result = await preparePurchaseUpload({
      brandId: "brand", restaurantId: "restaurant",
      rawPayload: { Doc: { VendorName: "Vendor", Date: "01/12/2026" }, Items: [
        { Name: "Milk", Quantity: 2, ReceiveQuantity: 2, Price: 3.15, Total: 6.30, ItemMeasureTypeName: "KG" },
      ] },
    });
    expect(result.unmatchedItems).toHaveLength(0);
    expect(result.matchedLines).toHaveLength(1);
    expect(result.matchedLines[0]).toMatchObject({ ingredientId: "powder", matchConfidence: "MEDIUM", matchMethod: "ingredient_contains_item" });
    expect(result.matchedLines[0].totalCost.toString()).toBe("6.3");
    expect(result.matchedLines[0].baseQuantity.toString()).toBe("2");
  });
  it("rejects negative invoice amounts before querying suppliers", async () => {
    await expect(preparePurchaseUpload({
      brandId: "brand",
      restaurantId: "restaurant",
      rawPayload: { Doc: { VendorName: "Vendor", Date: "01/12/2026" }, Items: [{ Name: "Flour", Quantity: 1, ReceiveQuantity: 1, Price: 2, Total: -2, ItemMeasureTypeName: "KG" }] },
    })).rejects.toThrow("JSON validation failed");
    expect(mocks.supplier).not.toHaveBeenCalled();
    expect(mocks.ingredients).not.toHaveBeenCalled();
  });
});
