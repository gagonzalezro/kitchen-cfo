// src/__tests__/lib/dataHealthScore.test.ts
// Tests for data health score thresholds and status logic.
// Pure logic extracted from the data-health route/component.

import { describe, it, expect } from "vitest";

// ── Replicate the score computation from the route ──────────────────────────
// Kept in sync with: src/app/api/admin/data-health/route.ts
function computeOverallScore({
  coveragePct,
  staleCount,
  totalIngredients,
  withoutPacksCount,
  incompleteWeeksCount,
  totalWeeks,
}: {
  coveragePct: number;
  staleCount: number;
  totalIngredients: number;
  withoutPacksCount: number;
  incompleteWeeksCount: number;
  totalWeeks: number;
}): number {
  const coverageScore = coveragePct * 0.4;
  const stalePct =
    totalIngredients > 0
      ? (1 - staleCount / totalIngredients) * 100
      : 100;
  const staleScore = stalePct * 0.2;
  const packPct =
    totalIngredients > 0
      ? (1 - withoutPacksCount / totalIngredients) * 100
      : 100;
  const packScore = packPct * 0.2;
  const weekPct =
    totalWeeks > 0
      ? (1 - incompleteWeeksCount / totalWeeks) * 100
      : 100;
  const weekScore = weekPct * 0.2;
  return Math.round(coverageScore + staleScore + packScore + weekScore);
}

// ── Status thresholds ─────────────────────────────────────────────────────────
function scoreToStatus(score: number): "ok" | "warn" | "critical" {
  if (score >= 80) return "ok";
  if (score >= 50) return "warn";
  return "critical";
}

describe("computeOverallScore", () => {
  it("returns 100 when everything is perfect", () => {
    expect(
      computeOverallScore({
        coveragePct: 100,
        staleCount: 0,
        totalIngredients: 10,
        withoutPacksCount: 0,
        incompleteWeeksCount: 0,
        totalWeeks: 8,
      })
    ).toBe(100);
  });

  it("returns 40 when recipe coverage is 100% but all other metrics are 0%", () => {
    // Only coverage score (40) contributes; all others = 0
    expect(
      computeOverallScore({
        coveragePct: 100,
        staleCount: 10,
        totalIngredients: 10,
        withoutPacksCount: 10,
        incompleteWeeksCount: 8,
        totalWeeks: 8,
      })
    ).toBe(40);
  });

  it("handles no ingredients gracefully (treats as 100%)", () => {
    const score = computeOverallScore({
      coveragePct: 100,
      staleCount: 0,
      totalIngredients: 0,
      withoutPacksCount: 0,
      incompleteWeeksCount: 0,
      totalWeeks: 8,
    });
    expect(score).toBe(100);
  });

  it("partial coverage reduces score proportionally", () => {
    const score = computeOverallScore({
      coveragePct: 50, // 50% * 0.4 = 20
      staleCount: 0,
      totalIngredients: 10,
      withoutPacksCount: 0,
      incompleteWeeksCount: 0,
      totalWeeks: 8,
    });
    expect(score).toBe(80); // 20 + 20 + 20 + 20 = 80
  });

  it("is between 0 and 100 for all inputs", () => {
    for (const coveragePct of [0, 25, 50, 75, 100]) {
      const score = computeOverallScore({
        coveragePct,
        staleCount: 3,
        totalIngredients: 10,
        withoutPacksCount: 2,
        incompleteWeeksCount: 2,
        totalWeeks: 8,
      });
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });
});

describe("scoreToStatus", () => {
  it("100 → ok", () => expect(scoreToStatus(100)).toBe("ok"));
  it("80 → ok", () => expect(scoreToStatus(80)).toBe("ok"));
  it("79 → warn", () => expect(scoreToStatus(79)).toBe("warn"));
  it("50 → warn", () => expect(scoreToStatus(50)).toBe("warn"));
  it("49 → critical", () => expect(scoreToStatus(49)).toBe("critical"));
  it("0 → critical", () => expect(scoreToStatus(0)).toBe("critical"));
});
