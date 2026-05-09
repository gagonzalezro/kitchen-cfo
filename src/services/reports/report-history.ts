import type { WeeklyMetricsJSON } from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";

type PriorReportRow = {
  metricsJson: unknown;
};

export interface ReportHistoryContext {
  priorMetrics: WeeklyMetricsJSON | null;
  priorWeeks: WeeklyMetricsJSON[];
  priorWeeksIngredientUsage: Map<
    string,
    { expectedQty: number; actualQty: number }
  >[];
}

export function buildReportHistoryContext(
  priorReports: PriorReportRow[],
): ReportHistoryContext {
  const priorMetrics = priorReports[0]?.metricsJson
    ? normalizeWeeklyMetrics(priorReports[0].metricsJson)
    : null;

  const priorWeeksIngredientUsage: Map<
    string,
    { expectedQty: number; actualQty: number }
  >[] = [];

  for (const priorReport of priorReports) {
    const metrics = normalizeWeeklyMetrics(priorReport.metricsJson);
    if (!metrics?.ingredientBreakdown?.length) continue;

    const weekMap = new Map<string, { expectedQty: number; actualQty: number }>();
    for (const ingredient of metrics.ingredientBreakdown) {
      weekMap.set(ingredient.ingredientId, {
        expectedQty: ingredient.theoreticalConsumptionAP,
        actualQty: ingredient.actualPurchasedAP,
      });
    }

    priorWeeksIngredientUsage.push(weekMap);
  }

  return {
    priorMetrics,
    priorWeeks: priorReports
      .slice(1)
      .map((report) => normalizeWeeklyMetrics(report.metricsJson)),
    priorWeeksIngredientUsage,
  };
}
