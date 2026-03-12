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
});
