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
