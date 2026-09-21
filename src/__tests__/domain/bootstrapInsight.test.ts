// src/__tests__/domain/bootstrapInsight.test.ts
// P0-2 — Bootstrap mode: day-1 report with industry benchmark comparison.
// The First Insight Engine must produce an INGREDIENT_INTELLIGENCE signal
// against the benchmark when no prior week exists, instead of "stable" or
// "insufficient data".

import { describe, it, expect } from "vitest";
import {
  firstInsightEngine,
  type FirstInsightInput,
} from "@/domain/insights/firstInsightEngine";
import {
  resolveFoodCostBenchmark,
  DEFAULT_FOOD_COST_BENCHMARK_PCT,
  BOOTSTRAP_MIN_EXCESS_PP,
} from "@/domain/config/industryBenchmarks";

const FORBIDDEN = /waste|theft|portion drift|recipe variance/i;

function makeBootstrap(overrides: Partial<FirstInsightInput> = {}): FirstInsightInput {
  return {
    restaurantId: "rest-1",
    weekStart: "2026-09-07",
    weekEnd: "2026-09-13",
    currency: "AUD",
    salesTotalAud: 5000,
    salesDaysCount: 7,
    purchasesTotalAud: 1950, // 39% of sales
    recipeCoveragePct: 0,
    purchaseCoveragePct: 50,
    dci: "LOW",
    isBootstrap: true,
    foodCostBenchmarkPct: 30,
    foodCostBenchmarkLabel: "Mexican casual",
    ingredients: [
      { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 450 },
      { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 400 },
      { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 380 },
      { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 360 },
      { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 360 },
    ],
    ...overrides,
  };
}

describe("resolveFoodCostBenchmark", () => {
  it("matches venue concept to a benchmark", () => {
    expect(resolveFoodCostBenchmark("Tacos El Faro — Mexican casual").benchmarkPct).toBe(29);
    expect(resolveFoodCostBenchmark("Sydney Fine Dining").benchmarkPct).toBe(32);
    expect(resolveFoodCostBenchmark("Bondi café").benchmarkPct).toBe(28);
  });

  it("falls back to default for unknown or missing concept", () => {
    expect(resolveFoodCostBenchmark(null)).toMatchObject({
      benchmarkPct: DEFAULT_FOOD_COST_BENCHMARK_PCT,
      source: "default",
    });
    expect(resolveFoodCostBenchmark("").source).toBe("default");
    expect(resolveFoodCostBenchmark("Some Random Pub & Grill").benchmarkPct).toBe(30);
  });
});

describe("firstInsightEngine bootstrap", () => {
  it("returns benchmark_compare on day 1 when purchases clear the benchmark", () => {
    const result = firstInsightEngine(makeBootstrap());
    expect(result.mode).toBe("INGREDIENT_INTELLIGENCE");
    expect(result.candidateType).toBe("benchmark_compare");
  });

  it("uses hedged language and gates amounts at LOW confidence", () => {
    const result = firstInsightEngine(makeBootstrap());
    expect(result.confidence).toBe("LOW");
    expect(result.amountAud).toBeNull();
    expect(result.headline).toMatch(/appears|starting reference/i);
    expect(result.dciReasons.join(" ")).toMatch(/bootstrap/i);
  });

  it("never uses forbidden waste/theft language below 60% coverage", () => {
    const result = firstInsightEngine(makeBootstrap());
    expect(FORBIDDEN.test(result.headline)).toBe(false);
    expect(FORBIDDEN.test(result.summary)).toBe(false);
  });

  it("stays stable when the ratio sits within the benchmark band", () => {
    // 31.5% vs 30% benchmark → excess 1.5pp < 3pp minimum
    const result = firstInsightEngine(
      makeBootstrap({
        purchasesTotalAud: 1575,
        ingredients: [
          { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 350 },
          { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 320 },
          { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 310 },
          { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 300 },
          { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 295 },
        ],
      }),
    );
    expect(result.candidateType).toBe("stable");
  });

  it("does not build benchmark_compare when bootstrap is off", () => {
    const { isBootstrap, foodCostBenchmarkPct, foodCostBenchmarkLabel, ...rest } =
      makeBootstrap();
    void isBootstrap;
    void foodCostBenchmarkPct;
    void foodCostBenchmarkLabel;
    const result = firstInsightEngine(rest);
    expect(result.candidateType).not.toBe("benchmark_compare");
  });

  it("does not build benchmark_compare when prior week data exists", () => {
    const result = firstInsightEngine(
      makeBootstrap({
        previousSalesTotalAud: 4800,
        previousPurchasesTotalAud: 1400,
      }),
    );
    expect(result.candidateType).not.toBe("benchmark_compare");
  });

  it(`fires exactly at the ${BOOTSTRAP_MIN_EXCESS_PP}pp minimum excess`, () => {
    // 33% vs 30% → 3pp excess
    const result = firstInsightEngine(
      makeBootstrap({
        purchasesTotalAud: 1650,
        ingredients: [
          { ingredientId: "ing-1", ingredientName: "Chicken", spendAud: 360 },
          { ingredientId: "ing-2", ingredientName: "Beef", spendAud: 340 },
          { ingredientId: "ing-3", ingredientName: "Rice", spendAud: 330 },
          { ingredientId: "ing-4", ingredientName: "Cheese", spendAud: 320 },
          { ingredientId: "ing-5", ingredientName: "Avocado", spendAud: 300 },
        ],
      }),
    );
    expect(result.candidateType).toBe("benchmark_compare");
  });
});
