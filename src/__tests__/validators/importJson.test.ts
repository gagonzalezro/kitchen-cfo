import { describe, it, expect } from "vitest";
import { buildConversions } from "@/validators/importJson";

describe("buildConversions", () => {
  it("returns null when no convertible defs", () => {
    expect(
      buildConversions([
        { Text: "L", Units: 1.0, UOMOnHandConversionRatio: 1.0 },
      ])
    ).toBeNull();
  });

  it("uses PackNickname as key for pack conversions", () => {
    const result = buildConversions([
      { Text: "East Coast BTL 2 L", Units: 2.0, PackNickname: "East Coast BTL", UOMOnHandConversionRatio: 2.0 },
    ]);
    expect(result).toEqual({ "east coast btl": 2.0 });
  });

  it("uses first word of Text when PackNickname is null", () => {
    const result = buildConversions([
      { Text: "Pack 2 L", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 2.0 },
    ]);
    expect(result).toEqual({ pack: 2.0 });
  });

  it("uses UOMOnHandConversionRatio (not Units) for case-of-packs — lime juice case scenario", () => {
    // "Case (6 * 2 L)": Units=2 per bottle, but 1 case = 6 bottles × 2L = 12L total
    const result = buildConversions([
      { Text: "Case (6 * 2 L)", Units: 2.0, PackNickname: null, UOMOnHandConversionRatio: 12.0 },
    ]);
    expect(result).toEqual({ case: 12.0 });
  });

  it("captures cross-unit conversion (Units ≤ 1, ratio ≠ 1.0)", () => {
    // e.g. pineapple: 1 KG = 0.666 EACH
    const result = buildConversions([
      { Text: "KG something", Units: 1.0, UOMOnHandConversionRatio: 0.666 },
    ]);
    expect(result).toEqual({ kg: 0.666 });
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
    const result = buildConversions(defs);
    expect(result).toEqual({
      "east coast btl": 2.0,
      bottle: 2.0,
      pack: 2.0,
      case: 12.0,
    });
  });

  // ── CatalogItems as conversion keys ──

  it("adds CatalogItem names as conversion keys", () => {
    const result = buildConversions(
      [], // no CountDefs
      [
        { Name: "Lime Bulk", ItemUnits: 9.5 },
        { Name: "Lime Bulk 10kg", ItemUnits: 9.5 },
      ],
    );
    expect(result).toEqual({
      "lime bulk": 9.5,
      "lime bulk 10kg": 9.5,
    });
  });

  it("skips deleted CatalogItems", () => {
    const result = buildConversions(
      [],
      [
        { Name: "Lime Bulk", ItemUnits: 9.5, IsDeleted: false },
        { Name: "Old Lime Product", ItemUnits: 5.0, IsDeleted: true },
      ],
    );
    expect(result).toEqual({ "lime bulk": 9.5 });
  });

  it("skips CatalogItems with short names (< 3 chars)", () => {
    const result = buildConversions(
      [],
      [{ Name: "LB", ItemUnits: 9.5 }],
    );
    expect(result).toBeNull();
  });

  it("does not overwrite CountDefs keys with CatalogItem keys", () => {
    const result = buildConversions(
      [{ Text: "Box 9.5 Kg", Units: 9.5, PackNickname: "Box", UOMOnHandConversionRatio: 9.5 }],
      [{ Name: "Box", ItemUnits: 1.0 }], // same key "box" but different value
    );
    // CountDefs "box" → 9.5 should win over CatalogItem "Box" → 1.0
    expect(result).toEqual({ box: 9.5 });
  });

  it("merges CountDefs and CatalogItems into one conversions map", () => {
    // Real Limes scenario from MarketMan
    const countDefs = [
      { Text: "Kg", Units: 1.0, PackNickname: null, UOMOnHandConversionRatio: 1.0 },
      { Text: "Pack 9.5 Kg", Units: 9.5, PackNickname: null, UOMOnHandConversionRatio: 9.5 },
      { Text: "Box 9.5 Kg", Units: 9.5, PackNickname: "Box", UOMOnHandConversionRatio: 9.5 },
    ];
    const catalogItems = [
      { Name: "Lime Bulk", ItemUnits: 9.5 },
      { Name: "Lime Bulk 10kg", ItemUnits: 9.5 },
    ];
    const result = buildConversions(countDefs, catalogItems);
    expect(result).toEqual({
      pack: 9.5,
      box: 9.5,
      "lime bulk": 9.5,
      "lime bulk 10kg": 9.5,
    });
  });

  it("defaults ItemUnits to 1 when zero or negative", () => {
    const result = buildConversions(
      [],
      [{ Name: "Mens Staple Tee Black SMALL", ItemUnits: 0 }],
    );
    expect(result).toEqual({ "mens staple tee black small": 1 });
  });
});
