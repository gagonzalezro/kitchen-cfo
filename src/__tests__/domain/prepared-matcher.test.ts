import { describe, expect, it } from "vitest";
import { createIngredientMatcher, type IngredientLite } from "@/domain/purchases/matcher";
import { resolveIngredientMatch, scoreAllCandidates } from "@/__tests__/fixtures/legacy-purchase-matcher";

describe("prepared invoice matcher", () => {
  it("matches the existing scorer, ordering and classifications for diverse catalogues", () => {
    const names = ["Chicken Breast", "jalapeños", "Chickpeas", "chick peas", "Tomatoes", "Black Beans", "rice", "", "Flour tortilla wraps"];
    const aliases: Array<Record<string, number> | null> = [null, { "CHICKEN (1KG)": 2, "case": 6 }, { "chick peas": 3, "tomatoes ripe": 1 }];
    const ingredients: IngredientLite[] = Array.from({ length: 180 }, (_, i) => ({
      id: `i${i}`, name: `${names[i % names.length]} ${i % 3 ? "" : "organic"}`.trim(),
      baseUnit: "KG", conversions: aliases[i % aliases.length],
    }));
    const matcher = createIngredientMatcher(ingredients);
    const invoices = [...names, ...names.flatMap((name) => [name.toUpperCase(), `${name} 2KG (4) # ABC`, `organic ${name} ripe`]), "UNKNOWN", "#code only"];
    for (const name of invoices) {
      expect(matcher.scoreAllCandidates(name)).toEqual(scoreAllCandidates(name, ingredients));
      expect(matcher.resolveIngredientMatch(name)).toEqual(resolveIngredientMatch(name, ingredients));
      // The second lookup exercises the immediate fallback cache.
      expect(matcher.scoreAllCandidates(name)).toEqual(scoreAllCandidates(name, ingredients));
    }
  });

  it("keeps prepared catalogues isolated and does not reuse a previous invoice", () => {
    const ingredient = (id: string, name: string): IngredientLite => ({ id, name, baseUnit: "KG", conversions: null });
    const first = createIngredientMatcher([ingredient("a", "Chicken")]);
    const second = createIngredientMatcher([ingredient("b", "Chicken")]);
    expect(first.resolveIngredientMatch("Chicken")).toMatchObject({ ingredientId: "a" });
    expect(second.resolveIngredientMatch("Chicken")).toMatchObject({ ingredientId: "b" });
    expect(first.resolveIngredientMatch("Not a match").kind).toBe("unmatched");
  });
});
