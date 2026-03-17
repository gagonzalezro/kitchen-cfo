import { describe, it, expect } from "vitest";
import { buildPacksFromMarketMan } from "@/validators/importJson";

// Helper: convert pack array to Record<string, number> for concise assertions
function toRecord(packs: ReturnType<typeof buildPacksFromMarketMan>): Record<string, number> | null {
  if (!packs || packs.length === 0) return null;
  const result: Record<string, number> = {};
  for (const p of packs) result[p.packName] = p.factor;
  return result;
}

describe("buildPacksFromMarketMan — CountDefs", () => {
  it("returns empty array when no convertible defs", () => {
    const packs = buildPacksFromMarketMan([
      { Text: "L", Units: 1.0, UOMOnHandConversionRatio: 1.0 },
    ]);
    expect(packs).toHaveLength(0);
  });

  it("uses PackNickname as key for pack conversions", () => {
    const packs = buildPacksFromMarketMan([
      { Text: "East Coast BTL 2 L", Units: 2.0, PackNickname: "East Coast BTL", UOMOnHandConversionRatio: 2.0 },
    ]);
    expect(packs).toHaveLength(1);
    expect(packs[0].packName).toBe("east coast btl");
    expect(packs[0].factor).toBe(2.0);
    expect(packs[0].vendorName).toBeNull();
    expect(packs[0].price).toBeNull();
  });

  it("uses first word of Text when PackNickname is null", () => {
    const packs = buildPacksFromMarketMan([
      { Text: "Pack 2 L", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 2.0 },
    ]);
    expect(toRecord(packs)).toEqual({ pack: 2.0 });
  });

  it("uses UOMOnHandConversionRatio (not Units) for case-of-packs — lime juice case scenario", () => {
    const packs = buildPacksFromMarketMan([
      { Text: "Case (6 * 2 L)", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 12.0 },
    ]);
    expect(toRecord(packs)).toEqual({ case: 12.0 });
  });

  it("captures cross-unit conversion (Units ≤ 1, ratio ≠ 1.0)", () => {
    const packs = buildPacksFromMarketMan([
      { Text: "KG something", Units: 1.0, UOMOnHandConversionRatio: 0.666 },
    ]);
    expect(toRecord(packs)).toEqual({ kg: 0.666 });
  });

  it("returns full lime juice conversions correctly", () => {
    const defs = [
      { Text: "L", Units: 1.0, PackNickname: null, UOMOnHandConversionRatio: 1.0 },
      { Text: "Market BTL 1 L", Units: 1.0, PackNickname: "Market BTL", UOMOnHandConversionRatio: 1.0 },
      { Text: "East Coast BTL 2 L", Units: 2.0, PackNickname: "East Coast BTL", UOMOnHandConversionRatio: 2.0 },
      { Text: "Bottle 2 L", Units: 2.0, PackNickname: "Bottle", UOMOnHandConversionRatio: 2.0 },
      { Text: "Pack 2 L", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 2.0 },
      { Text: "Case (6 * 2 L)", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 12.0 },
    ];
    expect(toRecord(buildPacksFromMarketMan(defs))).toEqual({
      "east coast btl": 2.0,
      bottle: 2.0,
      pack: 2.0,
      case: 12.0,
    });
  });
});

describe("buildPacksFromMarketMan — CatalogItems", () => {
  it("adds CatalogItem names as pack rows with vendorName and price", () => {
    const packs = buildPacksFromMarketMan(
      [],
      [
        { Name: "Lime Bulk", ItemUnits: 9.5, VendorName: "Bidvest", Price: 17.22 },
        { Name: "Lime Bulk 10kg", ItemUnits: 9.5, VendorName: null, Price: null },
      ],
    );
    expect(packs).toHaveLength(2);
    expect(packs[0]).toMatchObject({ packName: "Lime Bulk", factor: 9.5, vendorName: "Bidvest", price: 17.22 });
    expect(packs[1]).toMatchObject({ packName: "Lime Bulk 10kg", factor: 9.5, vendorName: null, price: null });
  });

  it("skips deleted CatalogItems", () => {
    const packs = buildPacksFromMarketMan(
      [],
      [
        { Name: "Lime Bulk", ItemUnits: 9.5, IsDeleted: false },
        { Name: "Old Lime Product", ItemUnits: 5.0, IsDeleted: true },
      ],
    );
    expect(packs).toHaveLength(1);
    expect(packs[0].packName).toBe("Lime Bulk");
  });

  it("skips CatalogItems with short names (< 3 chars)", () => {
    const packs = buildPacksFromMarketMan([], [{ Name: "LB", ItemUnits: 9.5 }]);
    expect(packs).toHaveLength(0);
  });

  it("does not overwrite CountDefs keys with CatalogItem of same lowercase name", () => {
    const packs = buildPacksFromMarketMan(
      [{ Text: "Box 9.5 Kg", Units: 9.5, PackNickname: "Box", UOMOnHandConversionRatio: 9.5 }],
      [{ Name: "Box", ItemUnits: 1.0 }], // same key "box" but different value
    );
    // CountDefs "box" → 9.5 should win; CatalogItem "Box" skipped
    expect(toRecord(packs)).toEqual({ box: 9.5 });
  });

  it("merges CountDefs and CatalogItems into one pack list", () => {
    const countDefs = [
      { Text: "Kg", Units: 1.0, PackNickname: null, UOMOnHandConversionRatio: 1.0 },
      { Text: "Pack 9.5 Kg", Units: 9.5, PackNickname: null, UOMOnHandConversionRatio: 9.5 },
      { Text: "Box 9.5 Kg", Units: 9.5, PackNickname: "Box", UOMOnHandConversionRatio: 9.5 },
    ];
    const catalogItems = [
      { Name: "Lime Bulk", ItemUnits: 9.5 },
      { Name: "Lime Bulk 10kg", ItemUnits: 9.5 },
    ];
    const packs = buildPacksFromMarketMan(countDefs, catalogItems);
    // CountDef packs: "pack" and "box"; CatalogItem packs: "Lime Bulk", "Lime Bulk 10kg"
    const record = toRecord(packs);
    expect(record).toMatchObject({ pack: 9.5, box: 9.5, "Lime Bulk": 9.5, "Lime Bulk 10kg": 9.5 });
  });

  it("defaults ItemUnits to 1 when zero or negative", () => {
    const packs = buildPacksFromMarketMan([], [{ Name: "Mens Staple Tee Black SMALL", ItemUnits: 0 }]);
    expect(packs[0].factor).toBe(1);
  });
});
