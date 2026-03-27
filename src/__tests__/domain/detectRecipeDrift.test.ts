import { describe, it, expect } from "vitest";
import { detectRecipeDrift } from "@/domain/engine/detectors/detectRecipeDrift";

function makeHistory(
  entries: { id: string; name: string; weeks: { expected: number; actual: number }[] }[]
) {
  const map = new Map<string, {
    name: string;
    recipeUsagePerServing: number | null;
    weeks: { expectedQty: number; actualQty: number }[];
  }>();
  for (const e of entries) {
    map.set(e.id, {
      name: e.name,
      recipeUsagePerServing: null,
      weeks: e.weeks.map((w) => ({ expectedQty: w.expected, actualQty: w.actual })),
    });
  }
  return map;
}

describe("detectRecipeDrift", () => {
  it("flags ingredient with 3+ consecutive weeks of >10% over-usage", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Chicken",
        weeks: [
          { expected: 10, actual: 12 },  // +20%
          { expected: 10, actual: 13 },  // +30%
          { expected: 10, actual: 11.5 }, // +15%
        ],
      }]),
    });
    expect(result).toHaveLength(1);
    expect(result[0].ingredientName).toBe("Chicken");
    expect(result[0].suggestedBaseline).toBeDefined();
    expect(result[0].reason).toContain("3 consecutive weeks");
  });

  it("does not flag with only 2 consecutive weeks", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Chicken",
        weeks: [
          { expected: 10, actual: 12 },  // +20%
          { expected: 10, actual: 11.5 }, // +15%
          { expected: 10, actual: 10 },   // on target → breaks streak
        ],
      }]),
    });
    expect(result).toHaveLength(0);
  });

  it("does not flag with fewer than 3 weeks of data", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Chicken",
        weeks: [
          { expected: 10, actual: 12 },
          { expected: 10, actual: 13 },
        ],
      }]),
    });
    expect(result).toHaveLength(0);
  });

  it("suggests median of observed portions as baseline", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Beef",
        weeks: [
          { expected: 10, actual: 14 },
          { expected: 10, actual: 12 },
          { expected: 10, actual: 13 },
        ],
      }]),
    });
    expect(result).toHaveLength(1);
    // Sorted observed: [12, 13, 14] → median = 13
    expect(result[0].suggestedBaseline).toBe(13);
  });

  it("respects custom minConsecutiveWeeks", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Chicken",
        weeks: [
          { expected: 10, actual: 12 },
          { expected: 10, actual: 13 },
          { expected: 10, actual: 11.5 },
          { expected: 10, actual: 12.5 },
        ],
      }]),
      minConsecutiveWeeks: 4,
    });
    expect(result).toHaveLength(1);
    expect(result[0].reason).toContain("4 consecutive weeks");
  });

  it("skips ingredients with zero expected qty", () => {
    const result = detectRecipeDrift({
      ingredientHistory: makeHistory([{
        id: "ing-1", name: "Unknown",
        weeks: [
          { expected: 0, actual: 5 },
          { expected: 0, actual: 6 },
          { expected: 0, actual: 7 },
        ],
      }]),
    });
    expect(result).toHaveLength(0);
  });
});
