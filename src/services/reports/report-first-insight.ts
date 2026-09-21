// src/services/reports/report-first-insight.ts
// Bridges WeeklyMetricsJSON → FirstInsightInput → FirstInsight.
// Pure mapping — no async, no Prisma, no LLM.

import type { WeeklyMetricsJSON, IngredientMetric } from "@/domain/types";
import {
  firstInsightEngine,
  type FirstInsight,
  type FirstInsightInput,
} from "@/domain/insights/firstInsightEngine";

export type { FirstInsight };

export interface FirstInsightBootstrapOpts {
  /** True when this is the venue's first report (no prior week). */
  isBootstrap?: boolean;
  /** Industry starting reference (% of sales). See industryBenchmarks.ts. */
  foodCostBenchmarkPct?: number | null;
  /** Human label for the benchmark (e.g. "Mexican casual"). */
  foodCostBenchmarkLabel?: string | null;
}

export function buildFirstInsightFromMetrics(
  metrics: WeeklyMetricsJSON,
  priorMetrics?: WeeklyMetricsJSON | null,
  bootstrapOpts?: FirstInsightBootstrapOpts,
): FirstInsight {
  const priorIngMap = new Map<string, IngredientMetric>();
  if (priorMetrics?.ingredientBreakdown?.length) {
    for (const ing of priorMetrics.ingredientBreakdown) {
      priorIngMap.set(ing.ingredientId, ing);
    }
  }

  const input: FirstInsightInput = {
    restaurantId: metrics.restaurantId,
    weekStart: metrics.weekStart,
    weekEnd: metrics.weekEnd,
    currency: "AUD",
    salesTotalAud: metrics.salesTotal,
    salesDaysCount: metrics.salesDaysCount,
    purchasesTotalAud: metrics.foodCostRealAud,
    previousSalesTotalAud: priorMetrics?.salesTotal ?? null,
    previousPurchasesTotalAud: priorMetrics?.foodCostRealAud ?? null,
    recipeCoveragePct: metrics.recipeCoveragePct,
    purchaseCoveragePct: metrics.dciPurchaseCoverage,
    dci: metrics.dci,
    isBootstrap: bootstrapOpts?.isBootstrap ?? false,
    foodCostBenchmarkPct: bootstrapOpts?.foodCostBenchmarkPct ?? null,
    foodCostBenchmarkLabel: bootstrapOpts?.foodCostBenchmarkLabel ?? null,
    ingredients: (metrics.ingredientBreakdown ?? []).map((ing) => {
      const prior = priorIngMap.get(ing.ingredientId);
      const expectedUnitCostAud =
        ing.theoreticalConsumptionAP > 0
          ? ing.costTheoreticalAud / ing.theoreticalConsumptionAP
          : null;
      return {
        ingredientId: ing.ingredientId,
        ingredientName: ing.ingredientName,
        spendAud: ing.costActualAud,
        quantity: ing.actualPurchasedAP,
        weightedUnitCostAud: ing.currentPriceAP,
        previousSpendAud: prior?.costActualAud ?? null,
        previousWeightedUnitCostAud: prior?.currentPriceAP ?? null,
        expectedQty: ing.theoreticalConsumptionAP > 0 ? ing.theoreticalConsumptionAP : null,
        expectedUnitCostAud,
      };
    }),
  };

  return firstInsightEngine(input);
}
