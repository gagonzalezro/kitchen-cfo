import type { NarrativeStatus, ReportStatus } from "@prisma/client";
import type {
  HealthcheckAlert,
  SupplierRecommendation,
  WeeklyMetricsJSON,
  WeeklyMetricsV2,
} from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import { prisma } from "@/lib/db";
import type { Insight } from "@/domain/insights/types";
import type { ReportActionItem, ReportEvidenceItem } from "@/services/reports/report-artifacts";
import { buildReportArtifacts } from "@/services/reports/report-artifacts";
import { buildReportDecisionBrief, type ReportDecisionBrief } from "@/services/reports/report-decision-brief";
import { buildReportHistoryContext } from "@/services/reports/report-history";
import { getDataHealth } from "@/services/admin/data-health";
import { getSupplierScorecards } from "@/services/intelligence/supplier-scorecards";

type ReportContextRow = {
  id: string;
  restaurantId: string;
  weekStart: Date;
  status: ReportStatus;
  narrativeStatus: NarrativeStatus;
  narrativeError: string | null;
  narrativeOwner: string | null;
  narrativeChef: string | null;
  actionsJson: unknown;
  metricsJson: unknown;
  snapshotJson: unknown;
};

export interface WeeklyReportContext {
  report: ReportContextRow;
  metrics: WeeklyMetricsJSON;
  priorMetrics: WeeklyMetricsJSON | null;
  priorWeeks: WeeklyMetricsJSON[];
  insights: Insight[];
  actions: ReportActionItem[];
  ownerEvidence: ReportEvidenceItem[];
  chefEvidence: ReportEvidenceItem[];
  decisionBrief: ReportDecisionBrief;
}

function mergeHealthcheckAlerts(
  existing: HealthcheckAlert[] | undefined,
  operational: HealthcheckAlert[],
) {
  const alerts = new Map<string, HealthcheckAlert>();

  for (const alert of existing ?? []) {
    alerts.set(alert.code, alert);
  }

  for (const alert of operational) {
    alerts.set(alert.code, alert);
  }

  return Array.from(alerts.values()).sort((left, right) => {
    const severityOrder = { critical: 0, watch: 1, info: 2 };
    return severityOrder[left.severity] - severityOrder[right.severity];
  });
}

function buildOperationalHealthcheck(params: {
  metrics: WeeklyMetricsJSON;
  health: Awaited<ReturnType<typeof getDataHealth>>;
}): HealthcheckAlert[] {
  const alerts: HealthcheckAlert[] = [];

  if (params.health.unmappedPosItems.count > 0) {
    alerts.push({
      code: "INCOMPLETE_RECIPES",
      severity: params.health.recipeCoverage.pct < 60 ? "critical" : "watch",
      title: "Recipe mapping is still incomplete",
      detail: `${params.health.unmappedPosItems.count} active menu item(s) still lack recipe mapping (${params.health.recipeCoverage.pct}% coverage).`,
      action: "Finish recipe mapping before treating usage variance as fully reliable.",
    });
  }

  if (params.health.stalePriceIngredients.count > 0) {
    alerts.push({
      code: "STALE_PRICES",
      severity: params.health.stalePriceIngredients.count >= 5 ? "critical" : "watch",
      title: "Ingredient price evidence is stale",
      detail: `${params.health.stalePriceIngredients.count} ingredient(s) have not had a recent price refresh.`,
      action: "Refresh purchase prices for the flagged ingredients before locking supplier decisions.",
    });
  }

  if (params.health.ingredientsWithoutPacks.count > 0) {
    alerts.push({
      code: "MISSING_CONVERSIONS",
      severity: params.health.ingredientsWithoutPacks.count >= 3 ? "critical" : "watch",
      title: "Purchase mappings are incomplete",
      detail: `${params.health.ingredientsWithoutPacks.count} ingredient(s) still have no saved pack or conversion mapping.`,
      action: "Add the missing pack or conversion definitions so purchase normalization stays defendible.",
    });
  }

  if (params.health.incompleteWeeks.count > 0) {
    alerts.push({
      code: "SALES_WITHOUT_PURCHASES",
      severity: params.health.incompleteWeeks.count >= 2 ? "critical" : "watch",
      title: "Some sales weeks still lack purchase evidence",
      detail: `${params.health.incompleteWeeks.count} recent week(s) recorded sales without matching purchase imports.`,
      action: "Import the missing purchase weeks before over-interpreting unexplained variance.",
    });
  }

  if (params.metrics.dci !== "HIGH") {
    alerts.push({
      code: "DCI_BIAS",
      severity: params.metrics.dci === "LOW" ? "critical" : "watch",
      title: "Data confidence is degraded",
      detail: params.metrics.dciReasons[0] ?? `DCI is ${params.metrics.dci}.`,
      action: "Use the report directionally and improve coverage before making large changes.",
    });
  }

  return alerts;
}

function buildOperationalSupplierRecommendations(params: {
  metrics: WeeklyMetricsJSON;
  scorecards: Awaited<ReturnType<typeof getSupplierScorecards>>;
}): SupplierRecommendation[] {
  const riskySuppliers = params.scorecards.rows.filter((row) => row.risk !== "healthy");
  const ingredientRecommendations = params.metrics.priceVarianceDetails
    .filter((detail) => detail.impactAud > 0)
    .sort((left, right) => right.impactAud - left.impactAud)
    .reduce<SupplierRecommendation[]>((recommendations, detail) => {
      const supplierMatch = riskySuppliers.find((row) =>
        row.topIngredients.some(
          (ingredientName) =>
            ingredientName.toLowerCase() === detail.ingredientName.toLowerCase(),
        ),
      );

      if (!supplierMatch) {
        return recommendations;
      }

      recommendations.push({
        ingredientId: detail.ingredientId,
        ingredientName: detail.ingredientName,
        recommendation:
          supplierMatch.risk === "critical" || supplierMatch.spendSharePct >= 45
            ? "compare_supplier"
            : detail.priceDeltaPct >= 8
              ? "renegotiate_cost"
              : "review_price",
        reason: `${supplierMatch.supplierName} shows ${supplierMatch.averageAbsPriceChangePct.toFixed(1)}% average price volatility with ${supplierMatch.priceIncreaseCount} increase(s) across ${supplierMatch.invoiceCount} invoice(s).`,
        impactAud: detail.impactAud,
      });

      return recommendations;
    }, [])
    .slice(0, 3);

  if (ingredientRecommendations.length > 0) {
    return ingredientRecommendations;
  }

  return params.metrics.supplierRecommendations ?? [];
}

export async function getWeeklyReportContext(
  reportId: string,
  restaurantId: string,
): Promise<WeeklyReportContext | null> {
  const report = await prisma.weeklyReport.findFirst({
    where: { id: reportId, restaurantId },
    select: {
      id: true,
      restaurantId: true,
      weekStart: true,
      status: true,
      narrativeStatus: true,
      narrativeError: true,
      narrativeOwner: true,
      narrativeChef: true,
      actionsJson: true,
      metricsJson: true,
      snapshotJson: true,
    },
  });

  if (!report) {
    return null;
  }

  const priorReports = await prisma.weeklyReport.findMany({
    where: {
      restaurantId,
      weekStart: { lt: report.weekStart },
      status: { in: ["GENERATED", "SENT"] },
    },
    orderBy: { weekStart: "desc" },
    take: 4,
    select: { metricsJson: true },
  });

  const { priorMetrics, priorWeeks } = buildReportHistoryContext(priorReports);
  const metrics = normalizeWeeklyMetrics(report.metricsJson) as WeeklyMetricsV2;
  const [dataHealthResult, supplierScorecardsResult] = await Promise.allSettled([
    getDataHealth(restaurantId, report.restaurantId),
    getSupplierScorecards(restaurantId),
  ]);
  const enrichedMetrics: WeeklyMetricsJSON = {
    ...metrics,
    contractVersion: "2.1",
    methodologyVersion: metrics.methodologyVersion,
    recoverableMarginAud:
      metrics.recoverableMarginAud ?? metrics.potentialSavingsAud,
    recoverableBreakdown: metrics.recoverableBreakdown ?? [],
    whatIfSuggestions: metrics.whatIfSuggestions ?? [],
    healthcheck:
      dataHealthResult.status === "fulfilled"
        ? mergeHealthcheckAlerts(
            metrics.healthcheck,
            buildOperationalHealthcheck({
              metrics,
              health: dataHealthResult.value,
            }),
          )
        : metrics.healthcheck ?? [],
    supplierRecommendations:
      supplierScorecardsResult.status === "fulfilled"
        ? buildOperationalSupplierRecommendations({
            metrics,
            scorecards: supplierScorecardsResult.value,
          })
        : metrics.supplierRecommendations ?? [],
  };
  const artifacts = buildReportArtifacts({
    metrics: enrichedMetrics,
    priorMetrics,
    priorWeeks,
    storedActions: report.actionsJson,
  });
  const decisionBrief = buildReportDecisionBrief({
    metrics: enrichedMetrics,
    insights: artifacts.insights,
    actions: artifacts.actions,
    status: report.status,
    narrativeStatus: report.narrativeStatus,
  });

  return {
    report,
    metrics: enrichedMetrics,
    priorMetrics,
    priorWeeks,
    insights: artifacts.insights,
    actions: artifacts.actions,
    ownerEvidence: artifacts.ownerEvidence,
    chefEvidence: artifacts.chefEvidence,
    decisionBrief,
  };
}
