import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    ingredient: {
      findMany: vi.fn(),
    },
    posItem: {
      findMany: vi.fn(),
    },
    recipe: {
      findMany: vi.fn(),
    },
    supplier: {
      findMany: vi.fn(),
    },
  },
}));

describe("previewImport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("auto-detects menu items JSON and counts updates", async () => {
    const { prisma } = await import("@/lib/db");
    const { previewImport } = await import("@/services/imports/preview-import");

    vi.mocked(prisma.posItem.findMany).mockResolvedValue([
      { posCode: "100" },
    ] as never);

    const result = await previewImport({
      brandId: "brand-1",
      text: JSON.stringify({
        MenuItems: [
          {
            ItemID: 1,
            Name: "Burger",
            POSCodes: "100",
            BOMPrice: 8,
            BOMPriceFC: 32,
            SalePriceWithVAT: 25,
          },
        ],
      }),
    });

    expect(result.detectedType).toBe("menuitems");
    expect(result.created).toBe(0);
    expect(result.updated).toBe(1);
    expect(result.filteredNoPosCode).toBe(0);
  });

  it("summarizes MarketMan sub-recipe previews", async () => {
    const { prisma } = await import("@/lib/db");
    const { previewImport } = await import("@/services/imports/preview-import");

    vi.mocked(prisma.recipe.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.ingredient.findMany).mockResolvedValue([
      { name: "Tomato" },
    ] as never);

    const result = await previewImport({
      brandId: "brand-1",
      text: JSON.stringify({
        Item: {
          ID: 1,
          Name: "Salsa Roja",
          ItemMeasureTypeName: "Ea",
          IsProduction: true,
          IsSale: true,
          IsArchived: false,
          ProdQuantity: 1,
          POSCodes: "A1|A2",
          POSSeparator: "|",
          SubItems: [
            { Name: "Tomato", UsageNet: 1, UOM: "kg" },
            { Name: "Onion", UsageNet: 0.5, UOM: "kg" },
          ],
          CatalogItems: [],
        },
        CountDefs: [],
      }),
    });

    expect(result.detectedType).toBe("mmitem");
    expect(result.created).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.ingredientsLinked).toBe(2);
    expect(result.ingredientsAutoCreated).toBe(1);
    expect(result.posItemsLinked).toBe(2);
  });
});
