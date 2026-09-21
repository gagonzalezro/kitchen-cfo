import { describe, it, expect } from "vitest";
import { computeRecipeFastTrack } from "@/domain/prep/computeRecipeFastTrack";

function item(id: string, revenue: number, hasRecipe: boolean, name = id) {
  return { posItemId: id, name, posCode: `CODE-${id}`, revenue, hasRecipe };
}

describe("computeRecipeFastTrack", () => {
  it("ranks by revenue desc and computes revenue-weighted coverage", () => {
    // Top-heavy mix: burger + steak drive ~74% of revenue unmapped.
    const result = computeRecipeFastTrack(
      [
        item("fries", 600, true, "Fries"),
        item("burger", 5000, false, "Burger"),
        item("steak", 2400, false, "Steak"),
        item("salad", 1000, true, "Salad"),
      ],
      10,
    );

    expect(result.ranked[0].posItemId).toBe("burger");
    expect(result.ranked[1].posItemId).toBe("steak");
    expect(result.totalRevenueAud).toBeCloseTo(9000, 2);
    expect(result.mappedRevenueAud).toBeCloseTo(1600, 2);
    expect(result.coveragePct).toBeCloseTo(17.8, 1);
    // Top-10 slice holds all revenue here.
    expect(result.topNCoveragePct).toBeCloseTo(100, 1);
    expect(result.topNMappedCount).toBe(2);
    // Mapping the two unmapped drivers projects to full coverage.
    expect(result.projectedTopNCoveragePct).toBeCloseTo(100, 1);
  });

  it("projects top-N coverage like '10 recipes = 74% of revenue'", () => {
    const items = [
      item("a", 3000, true),
      item("b", 2000, true),
      item("c", 1500, true),
      item("d", 900, false),
      ...Array.from({ length: 16 }, (_, i) => item(`tail-${i}`, 100, true)),
    ];
    const result = computeRecipeFastTrack(items, 10);

    // Top-10 revenue share: (3000+2000+1500+900+6×100) / 9000 = 88.9%
    expect(result.topNCoveragePct).toBeCloseTo(88.9, 1);
    expect(result.topNMappedCount).toBe(9);
    // Only item d is unmapped inside the top-10 → projection adds its 900.
    expect(result.projectedTopNCoveragePct).toBeCloseTo(100, 1);
  });

  it("reports recipes still needed to reach FULL_VARIANCE", () => {
    const result = computeRecipeFastTrack(
      [
        item("a", 4000, true),
        item("b", 2000, false),
        item("c", 2000, false),
        item("d", 2000, true),
      ],
      10,
    );
    // 60% mapped; ranked a(m),b(u),c(u),d(m): prefix a+b+c = 80% → 2 unmapped in prefix.
    expect(result.recipesNeededForFull).toBe(2);
  });

  it("returns 0 needed when already at FULL_VARIANCE", () => {
    const result = computeRecipeFastTrack([item("a", 9000, true), item("b", 1000, true)], 10);
    expect(result.coveragePct).toBe(100);
    expect(result.recipesNeededForFull).toBe(0);
  });

  it("exposes unmapped items in revenue order as the priority queue", () => {
    const result = computeRecipeFastTrack(
      [item("cheap", 100, false), item("hero", 5000, false), item("mapped", 4000, true)],
      10,
    );
    expect(result.priorityQueue.map((entry) => entry.posItemId)).toEqual(["hero", "cheap"]);
    expect(result.ranked[0].cumulativePct).toBeCloseTo(54.9, 1);
  });

  it("handles zero revenue without NaN", () => {
    const result = computeRecipeFastTrack([item("a", 0, false), item("b", 0, false)], 10);
    expect(result.totalRevenueAud).toBe(0);
    expect(result.coveragePct).toBe(0);
    expect(result.topNCoveragePct).toBe(0);
    expect(result.projectedTopNCoveragePct).toBe(0);
    expect(result.recipesNeededForFull).toBeNull();
  });
});
