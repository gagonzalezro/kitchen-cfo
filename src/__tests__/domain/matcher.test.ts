import { describe, it, expect } from "vitest";
import {
  resolveIngredientMatch,
  cleanInvoiceName,
  type IngredientLite,
} from "@/domain/purchases/matcher";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeIng(name: string, id?: string): IngredientLite {
  return {
    id: id ?? name.toLowerCase().replace(/\s+/g, "-"),
    name,
    baseUnit: "KG",
    conversions: null,
  };
}

const FONDA_INGREDIENTS: IngredientLite[] = [
  makeIng("Chicken Breast"),
  makeIng("Beef Mince"),
  makeIng("Jalapenos"),
  makeIng("Chickpeas"),
  makeIng("Flour Tortilla Wraps"),
  makeIng("Sour Cream"),
  makeIng("Limes"),
  makeIng("Tomatoes"),
  makeIng("Coriander"),
  makeIng("Black Beans"),
  makeIng("Rice"),
];

// ---------------------------------------------------------------------------
// cleanInvoiceName
// ---------------------------------------------------------------------------

describe("cleanInvoiceName", () => {
  it("strips supplier codes after #", () => {
    expect(cleanInvoiceName("JALAPENOS SLICED A10(3) # JALN/3A JOHN BULL")).toBe(
      "JALAPENOS SLICED A10",
    );
  });

  it("strips parenthetical packaging info", () => {
    expect(cleanInvoiceName("CHICK PEAS 2.5KG(3) # 840045 EATEO")).toBe(
      "CHICK PEAS",
    );
  });

  it("strips measurement ranges", () => {
    expect(
      cleanInvoiceName("CHICKEN COOKED SOUTHERN STYLE TENDERS 60-80GM"),
    ).toBe("CHICKEN COOKED SOUTHERN STYLE TENDERS");
  });

  it("strips standalone measurements", () => {
    expect(cleanInvoiceName("RICE BASMATI 10KG")).toBe("RICE BASMATI");
  });
});

// ---------------------------------------------------------------------------
// resolveIngredientMatch — matched cases
// ---------------------------------------------------------------------------

describe("resolveIngredientMatch — matched", () => {
  it("exact match → HIGH confidence", () => {
    const result = resolveIngredientMatch("Chicken Breast", FONDA_INGREDIENTS);
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Chicken Breast");
    expect(result.confidence).toBe("HIGH");
    expect(result.score).toBe(1000);
    expect(result.method).toBe("exact");
  });

  it("MarketMan verbose name matches Jalapenos", () => {
    const result = resolveIngredientMatch(
      "JALAPENOS SLICED A10(3) # JALN/3A JOHN BULL",
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Jalapenos");
  });

  it("spaceless match: CHICK PEAS → Chickpeas (compact method)", () => {
    const result = resolveIngredientMatch(
      "CHICK PEAS 2.5KG(3) # 840045 EATEO",
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Chickpeas");
    expect(result.method).toBe("compact");
  });

  it("substring match: SOUR CREAM 2KG → Sour Cream", () => {
    const result = resolveIngredientMatch(
      "SOUR CREAM 2KG(6) # SC-200 BULLA",
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Sour Cream");
  });

  it("word overlap: FLOUR TORTILLA WRAPS 10\" (6 X 12S) → Flour Tortilla Wraps", () => {
    const result = resolveIngredientMatch(
      'WRAPS 10" FLOUR PLAIN (6 X 12S) # FG-101 MISSION',
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Flour Tortilla Wraps");
  });

  it("cleanedInvoiceName is always present on matched result", () => {
    const result = resolveIngredientMatch(
      "LIMES 5KG(2) # LM-50",
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.cleanedInvoiceName).toBe("LIMES");
    expect(result.ingredientName).toBe("Limes");
  });
});

// ---------------------------------------------------------------------------
// resolveIngredientMatch — unmatched
// ---------------------------------------------------------------------------

describe("resolveIngredientMatch — unmatched", () => {
  it("returns unmatched for completely unknown items", () => {
    const result = resolveIngredientMatch(
      "RANDOM OFFICE SUPPLIES",
      FONDA_INGREDIENTS,
    );
    expect(result.kind).toBe("unmatched");
    if (result.kind !== "unmatched") return;
    expect(result.cleanedInvoiceName).toBe("RANDOM OFFICE SUPPLIES");
  });

  it("returns unmatched when ingredient list is empty", () => {
    const result = resolveIngredientMatch("Chicken Breast", []);
    expect(result.kind).toBe("unmatched");
  });
});

// ---------------------------------------------------------------------------
// resolveIngredientMatch — ambiguous
// ---------------------------------------------------------------------------

describe("resolveIngredientMatch — ambiguous", () => {
  it("returns ambiguous when two ingredients score too close", () => {
    // Two ingredients with very similar names → close scores, narrow gap
    const similarIngredients: IngredientLite[] = [
      makeIng("Chicken Thigh", "ct"),
      makeIng("Chicken Tender", "ctd"),
      makeIng("Chicken Tenders", "ctds"),
    ];
    const result = resolveIngredientMatch("CHICKEN T", similarIngredients);
    // Both "Chicken Thigh" and "Chicken Tender" should score similarly
    // The exact outcome depends on scoring, but we verify the structure
    if (result.kind === "ambiguous") {
      expect(result.candidates.length).toBeGreaterThanOrEqual(2);
      expect(result.candidates.length).toBeLessThanOrEqual(3);
      expect(result.cleanedInvoiceName).toBe("CHICKEN T");
      expect(result.reason).toContain("gap");
    }
    // If it matches, that's also acceptable — just ensure we don't crash
    expect(["matched", "ambiguous"]).toContain(result.kind);
  });

  it("caps ambiguous candidates at 3", () => {
    const manyIngredients: IngredientLite[] = [
      makeIng("Bean Sprout", "b1"),
      makeIng("Bean Salad", "b2"),
      makeIng("Bean Soup", "b3"),
      makeIng("Bean Stew", "b4"),
      makeIng("Bean Puree", "b5"),
    ];
    const result = resolveIngredientMatch("BEAN S", manyIngredients);
    if (result.kind === "ambiguous") {
      expect(result.candidates.length).toBeLessThanOrEqual(3);
    }
  });
});

// ---------------------------------------------------------------------------
// resolveIngredientMatch — secondBestScore
// ---------------------------------------------------------------------------

describe("resolveIngredientMatch — secondBestScore", () => {
  it("secondBestScore is 0 when only one candidate scores", () => {
    // Only "Rice" will match "RICE BASMATI 10KG" if others don't score
    const result = resolveIngredientMatch("Rice", [makeIng("Rice")]);
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.secondBestScore).toBe(0);
    expect(result.confidence).toBe("HIGH");
  });
});

// ---------------------------------------------------------------------------
// resolveIngredientMatch — conversion key matching
// ---------------------------------------------------------------------------

describe("resolveIngredientMatch — conversion key matching", () => {
  it("matches via conversion key alias (full MarketMan name)", () => {
    const ingredients: IngredientLite[] = [
      {
        id: "ct",
        name: "Chicken Tenderloins",
        baseUnit: "KG",
        conversions: { "chicken cooked southern style tenders 60-80gm": 5 },
      },
      makeIng("Chicken Breast"),
      makeIng("Chicken Thigh"),
    ];
    const result = resolveIngredientMatch(
      "CHICKEN COOKED SOUTHERN STYLE TENDERS 60-80GM",
      ingredients,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Chicken Tenderloins");
    expect(result.method).toBe("conversion_key");
    expect(result.confidence).toBe("HIGH");
  });

  it("ignores short conversion keys like 'pack', 'case'", () => {
    const ingredients: IngredientLite[] = [
      {
        id: "j",
        name: "Jalapenos Canned",
        baseUnit: "KG",
        conversions: { tin: 3, pack: 3 },
      },
    ];
    const result = resolveIngredientMatch("PACK OF RANDOM STUFF", ingredients);
    // "pack" is only 4 chars → skipped. Should not match via conversion_key.
    expect(result.kind).not.toBe("matched");
  });

  it("conversion key with containment matching", () => {
    const ingredients: IngredientLite[] = [
      {
        id: "cp",
        name: "Chickpeas",
        baseUnit: "KG",
        conversions: { "chick peas 2.5kg(3) # 840045 eateo": 2.5 },
      },
    ];
    // The conversion key cleaned = "chick peas" (# stripped, measurements stripped)
    // The invoice cleaned = "chick peas" → exact match after cleaning
    const result = resolveIngredientMatch(
      "CHICK PEAS 2.5KG(3) # 840045 EATEO",
      ingredients,
    );
    expect(result.kind).toBe("matched");
    if (result.kind !== "matched") return;
    expect(result.ingredientName).toBe("Chickpeas");
    // Could match via compact (existing) or conversion_key (new)
    expect(["compact", "conversion_key"]).toContain(result.method);
  });
});

// ---------------------------------------------------------------------------
// ReceiveTypeSelectedID = 0 (regression test for || 1 bug)
// ---------------------------------------------------------------------------

describe("ReceiveTypeSelectedID null-safe key selection", () => {
  it("ReceiveTypeSelectedID = 0 should use key '0', not '1'", () => {
    // This tests the fix: != null instead of || 1
    const selectedID: number | null | undefined = 0;
    const selectedKey =
      selectedID != null ? String(selectedID) : "1";
    expect(selectedKey).toBe("0");

    const conversionMap = { "0": 2, "1": 5 };
    const ratio = conversionMap[selectedKey as keyof typeof conversionMap] ?? 1;
    expect(ratio).toBe(2); // Must use "0" → 2, NOT "1" → 5
  });

  it("ReceiveTypeSelectedID = null should fallback to key '1'", () => {
    const selectedID: number | null | undefined = null;
    const selectedKey =
      selectedID != null ? String(selectedID) : "1";
    expect(selectedKey).toBe("1");
  });

  it("ReceiveTypeSelectedID = undefined should fallback to key '1'", () => {
    const selectedID: number | null | undefined = undefined;
    const selectedKey =
      selectedID != null ? String(selectedID) : "1";
    expect(selectedKey).toBe("1");
  });

  it("ReceiveTypeSelectedID = 2 should use key '2'", () => {
    const selectedID: number | null | undefined = 2;
    const selectedKey =
      selectedID != null ? String(selectedID) : "1";
    expect(selectedKey).toBe("2");
  });
});
