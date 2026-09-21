import type { Insight, InsightSeverity, InsightType } from "@/domain/insights/types";
import { deriveInsights } from "@/domain/insights/derive";
import type {
  IngredientMetric,
  PrepLossSignal,
  PriceVarianceDetail,
  PurchaseAnomaly,
  PurchaseExcessAlert,
  UsageVarianceDetail,
  WeeklyMetricsJSON,
} from "@/domain/types";
import { getPurchaseExcessFlags, getTotalPurchaseExcessAud } from "@/domain/finance/financial-semantics";
import { formatAud, formatPct } from "@/lib/format";

export interface ReportEvidenceItem {
  label: string;
  value: string;
  metricKey?: string;
  ingredientId?: string;
  ingredientName?: string;
}

export interface ReportActionItem {
  id: string;
  title: string;
  detail: string;
  owner: "Owner" | "Kitchen" | "Shared";
  due: "Today" | "This week" | "Before next order" | "Before next report";
  priority: InsightSeverity;
  impactAud: number;
  sourceInsightTypes: InsightType[];
  ingredientId?: string;
  ingredientName?: string;
  evidence: ReportEvidenceItem[];
}

export interface ReportArtifacts {
  insights: Insight[];
  actions: ReportActionItem[];
  ownerEvidence: ReportEvidenceItem[];
  chefEvidence: ReportEvidenceItem[];
}

type EvidenceMaps = {
  ingredientById: Map<string, IngredientMetric>;
  priceVarianceById: Map<string, PriceVarianceDetail>;
  usageVarianceById: Map<string, UsageVarianceDetail>;
  purchaseAnomalyById: Map<string, PurchaseAnomaly>;
  prepLossById: Map<string, PrepLossSignal>;
  wasteById: Map<string, PurchaseExcessAlert>;
};

const MAX_ACTIONS = 5;
const MAX_BLOCK_EVIDENCE = 5;

function buildEvidenceMaps(metrics: WeeklyMetricsJSON): EvidenceMaps {
  return {
    ingredientById: new Map(
      metrics.ingredientBreakdown.map((item) => [item.ingredientId, item]),
    ),
    priceVarianceById: new Map(
      metrics.priceVarianceDetails.map((item) => [item.ingredientId, item]),
    ),
    usageVarianceById: new Map(
      metrics.usageVarianceDetails.map((item) => [item.ingredientId, item]),
    ),
    purchaseAnomalyById: new Map(
      metrics.purchaseAnomalies.map((item) => [item.ingredientId, item]),
    ),
    prepLossById: new Map(
      metrics.prepLossSignals.map((item) => [item.ingredientId, item]),
    ),
    wasteById: new Map(
      getPurchaseExcessFlags(metrics).map((item) => [item.ingredientId, item]),
    ),
  };
}

function pushEvidence(
  items: ReportEvidenceItem[],
  next: ReportEvidenceItem | null | undefined,
) {
  if (!next) return;
  const dedupeKey = `${next.label}:${next.value}:${next.ingredientId ?? ""}`;
  const exists = items.some(
    (item) => `${item.label}:${item.value}:${item.ingredientId ?? ""}` === dedupeKey,
  );
  if (!exists) {
    items.push(next);
  }
}

function buildMetricEvidence(metrics: WeeklyMetricsJSON): ReportEvidenceItem[] {
  return [
    {
      label: "Food cost",
      value: `${formatPct(metrics.foodCostRealPct)} vs ${formatPct(metrics.foodCostTargetPct)} target`,
      metricKey: "foodCostRealPct",
    },
    {
      label: "Variance",
      value: formatAud(metrics.varianceAud),
      metricKey: "varianceAud",
    },
    {
      label: "Recoverable margin",
      value: formatAud(metrics.recoverableMarginAud ?? metrics.potentialSavingsAud),
      metricKey: "recoverableMarginAud",
    },
    {
      label: "Confidence",
      value: `DCI ${metrics.dciScore}% · ${metrics.dci}`,
      metricKey: "dciScore",
    },
  ];
}

function buildIngredientEvidence(
  maps: EvidenceMaps,
  ingredientId?: string,
): ReportEvidenceItem[] {
  if (!ingredientId) return [];

  const evidence: ReportEvidenceItem[] = [];
  const ingredient = maps.ingredientById.get(ingredientId);
  const priceVariance = maps.priceVarianceById.get(ingredientId);
  const usageVariance = maps.usageVarianceById.get(ingredientId);
  const purchaseAnomaly = maps.purchaseAnomalyById.get(ingredientId);
  const prepLoss = maps.prepLossById.get(ingredientId);
  const waste = maps.wasteById.get(ingredientId);

  if (ingredient) {
    pushEvidence(evidence, {
      label: "Ingredient variance",
      value: formatAud(ingredient.varianceAud),
      metricKey: "ingredientBreakdown",
      ingredientId,
      ingredientName: ingredient.ingredientName,
    });
    pushEvidence(evidence, {
      label: "Actual vs expected",
      value: `${ingredient.actualPurchasedAP.toFixed(2)} vs ${ingredient.theoreticalConsumptionAP.toFixed(2)} ${ingredient.baseUnit.toLowerCase()}`,
      metricKey: "ingredientBreakdown",
      ingredientId,
      ingredientName: ingredient.ingredientName,
    });
  }

  if (priceVariance) {
    pushEvidence(evidence, {
      label: "Price move",
      value: `${formatAud(priceVariance.expectedPrice)} -> ${formatAud(priceVariance.actualPrice)} (${formatPct(priceVariance.priceDeltaPct)})`,
      metricKey: "priceVarianceDetails",
      ingredientId,
      ingredientName: priceVariance.ingredientName,
    });
  }

  if (usageVariance) {
    pushEvidence(evidence, {
      label: "Usage drift",
      value: `${usageVariance.actualUsage.toFixed(2)} vs ${usageVariance.expectedUsage.toFixed(2)} (${formatPct(usageVariance.usageDeltaPct)})`,
      metricKey: "usageVarianceDetails",
      ingredientId,
      ingredientName: usageVariance.ingredientName,
    });
  }

  if (purchaseAnomaly) {
    pushEvidence(evidence, {
      label: "Purchase anomaly",
      value: `${purchaseAnomaly.actualQty.toFixed(2)} vs ${purchaseAnomaly.baselineQty.toFixed(2)} baseline (${formatPct(purchaseAnomaly.deltaPct)})`,
      metricKey: "purchaseAnomalies",
      ingredientId,
      ingredientName: purchaseAnomaly.ingredientName,
    });
  }

  if (prepLoss) {
    pushEvidence(evidence, {
      label: "Prep loss",
      value: `${prepLoss.unexplainedQty?.toFixed(2) ?? "0.00"} unexplained · ${formatAud(prepLoss.estimatedImpactAud)}`,
      metricKey: "prepLossSignals",
      ingredientId,
      ingredientName: prepLoss.ingredientName,
    });
  }

  if (waste) {
    pushEvidence(evidence, {
      label: "Purchase excess signal",
      value: `${waste.differenceKg.toFixed(1)} base-unit gap · ${formatAud(waste.estimatedExcessAud)} (not confirmed waste)`,
      metricKey: "purchaseExcessFlags",
      ingredientId,
      ingredientName: waste.ingredientName,
    });
  }

  return evidence.slice(0, 3);
}

function buildActionEvidence(
  metrics: WeeklyMetricsJSON,
  maps: EvidenceMaps,
  insight: Insight,
): ReportEvidenceItem[] {
  const evidence: ReportEvidenceItem[] = [];

  if (insight.impactAud > 0) {
    pushEvidence(evidence, {
      label: "Impact at stake",
      value: formatAud(insight.impactAud),
      metricKey: "recoverableMarginAud",
      ingredientId: insight.ingredientId,
      ingredientName: insight.ingredientName,
    });
  }

  for (const item of buildIngredientEvidence(maps, insight.ingredientId)) {
    pushEvidence(evidence, item);
  }

  if (!insight.ingredientId) {
    for (const item of buildMetricEvidence(metrics)) {
      pushEvidence(evidence, item);
    }

    if (metrics.dciReasons[0]) {
      pushEvidence(evidence, {
        label: "Primary confidence note",
        value: metrics.dciReasons[0],
        metricKey: "dciReasons",
      });
    }
  }

  return evidence.slice(0, 4);
}

function buildActionFromInsight(
  metrics: WeeklyMetricsJSON,
  maps: EvidenceMaps,
  insight: Insight,
): ReportActionItem | null {
  const ingredientName = insight.ingredientName;

  switch (insight.type) {
    case "compound_issue":
      return {
        id: `compound:${insight.ingredientId ?? insight.headline}`,
        title: `Close combined pressure on ${ingredientName}`,
        detail: insight.actionable,
        owner: "Shared",
        due: "This week",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        ingredientId: insight.ingredientId,
        ingredientName,
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "price_spike":
    case "ingredient_price_drift":
      return {
        id: `price:${insight.ingredientId ?? insight.headline}`,
        title: `Review supplier pricing for ${ingredientName}`,
        detail: insight.actionable,
        owner: "Owner",
        due: "Before next order",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        ingredientId: insight.ingredientId,
        ingredientName,
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "over_purchase":
      return {
        id: `order:${insight.ingredientId ?? insight.headline}`,
        title: `Reduce ordering pressure on ${ingredientName}`,
        detail: insight.actionable,
        owner: "Owner",
        due: "This week",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        ingredientId: insight.ingredientId,
        ingredientName,
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "usage_anomaly":
      return {
        id: `usage:${insight.ingredientId ?? insight.headline}`,
        title: `Audit prep and portioning for ${ingredientName}`,
        detail: insight.actionable,
        owner: "Kitchen",
        due: "Today",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        ingredientId: insight.ingredientId,
        ingredientName,
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "cost_target_breach":
      return {
        id: "system:food-cost-gap",
        title: "Close the food cost gap this week",
        detail: insight.actionable,
        owner: "Shared",
        due: "This week",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "coverage_gap":
      return {
        id: insight.ingredientId
          ? `coverage:${insight.ingredientId}`
          : "system:data-coverage",
        title: insight.ingredientId
          ? `Complete recipe coverage for ${ingredientName}`
          : "Fix data coverage before relying on the story",
        detail: insight.actionable,
        owner: "Shared",
        due: "Before next report",
        priority: insight.severity,
        impactAud: insight.impactAud,
        sourceInsightTypes: [insight.type],
        ingredientId: insight.ingredientId,
        ingredientName,
        evidence: buildActionEvidence(metrics, maps, insight),
      };
    case "multi_week_fc_trend":
      return insight.impactAud > 0
        ? {
            id: "system:multi-week-fc",
            title: "Stop the multi-week food cost rise",
            detail: insight.actionable,
            owner: "Shared",
            due: "This week",
            priority: insight.severity,
            impactAud: insight.impactAud,
            sourceInsightTypes: [insight.type],
            evidence: buildActionEvidence(metrics, maps, insight),
          }
        : null;
    case "multi_week_price_drift":
      return insight.impactAud > 0
        ? {
            id: `trend-price:${insight.ingredientId ?? insight.headline}`,
            title: `Contain the sustained price rise on ${ingredientName}`,
            detail: insight.actionable,
            owner: "Owner",
            due: "Before next order",
            priority: insight.severity,
            impactAud: insight.impactAud,
            sourceInsightTypes: [insight.type],
            ingredientId: insight.ingredientId,
            ingredientName,
            evidence: buildActionEvidence(metrics, maps, insight),
          }
        : null;
    default:
      return null;
  }
}

function isReportEvidenceItem(value: unknown): value is ReportEvidenceItem {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ReportEvidenceItem>;
  return typeof candidate.label === "string" && typeof candidate.value === "string";
}

function isReportActionItem(value: unknown): value is ReportActionItem {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ReportActionItem>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.detail === "string" &&
    typeof candidate.owner === "string" &&
    typeof candidate.due === "string" &&
    typeof candidate.priority === "string" &&
    typeof candidate.impactAud === "number" &&
    Array.isArray(candidate.sourceInsightTypes) &&
    Array.isArray(candidate.evidence) &&
    candidate.evidence.every(isReportEvidenceItem)
  );
}

function normalizeStoredActions(raw: unknown): ReportActionItem[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.every(isReportActionItem) ? raw : null;
}

export function buildReportActions(
  metrics: WeeklyMetricsJSON,
  insights: Insight[],
): ReportActionItem[] {
  const maps = buildEvidenceMaps(metrics);
  const actions: ReportActionItem[] = [];
  const ignoredCompoundIds = new Set(
    insights
      .filter((insight) => insight.type === "compound_issue" && insight.ingredientId)
      .map((insight) => insight.ingredientId as string),
  );
  const seenIds = new Set<string>();

  for (const insight of insights) {
    if (
      insight.ingredientId &&
      ignoredCompoundIds.has(insight.ingredientId) &&
      insight.type !== "compound_issue"
    ) {
      continue;
    }

    const action = buildActionFromInsight(metrics, maps, insight);
    if (!action || seenIds.has(action.id)) continue;

    actions.push(action);
    seenIds.add(action.id);

    if (actions.length >= MAX_ACTIONS) break;
  }

  return actions;
}

function buildBlockEvidence(
  actions: ReportActionItem[],
  owners: ReportActionItem["owner"][],
  baseItems: ReportEvidenceItem[],
): ReportEvidenceItem[] {
  const items = [...baseItems];

  for (const action of actions.filter((entry) => owners.includes(entry.owner))) {
    pushEvidence(items, {
      label: "Action at stake",
      value: `${action.title} · ${formatAud(action.impactAud)}`,
      ingredientId: action.ingredientId,
      ingredientName: action.ingredientName,
    });

    for (const evidence of action.evidence) {
      pushEvidence(items, evidence);
    }

    if (items.length >= MAX_BLOCK_EVIDENCE) break;
  }

  return items.slice(0, MAX_BLOCK_EVIDENCE);
}

export function buildReportEvidenceBlocks(
  metrics: WeeklyMetricsJSON,
  actions: ReportActionItem[],
): { owner: ReportEvidenceItem[]; chef: ReportEvidenceItem[] } {
  const ownerBase = [
    {
      label: "Food cost gap",
      value: `${formatPct(metrics.foodCostRealPct)} vs ${formatPct(metrics.foodCostTargetPct)} target`,
      metricKey: "foodCostRealPct",
    },
    {
      label: "Variance",
      value: formatAud(metrics.varianceAud),
      metricKey: "varianceAud",
    },
    {
      label: "Recoverable",
      value: formatAud(metrics.recoverableMarginAud ?? metrics.potentialSavingsAud),
      metricKey: "recoverableMarginAud",
    },
  ];

  const chefBase = [
    {
      label: "Confidence",
      value: `DCI ${metrics.dciScore}% · ${metrics.dci}`,
      metricKey: "dciScore",
    },
    {
      label: "Recipe coverage",
      value: formatPct(metrics.recipeCoveragePct),
      metricKey: "recipeCoveragePct",
    },
    {
      label: "Purchase-excess exposure",
      value:
        metrics.dciPurchaseCoverage < 70
          ? "Purchase coverage too low to trust variance"
          : (() => {
              const aud = getTotalPurchaseExcessAud(metrics);
              const kg = metrics.totalPurchaseExcess_kg;
              if (aud == null) return "Baseline unavailable — no excess total";
              return `${formatAud(aud)}${kg != null ? ` · ${kg.toFixed(1)} kg (mass only)` : ""}`;
            })(),
      metricKey: "totalPurchaseExcessAud",
    },
  ];

  return {
    owner: buildBlockEvidence(actions, ["Owner", "Shared"], ownerBase),
    chef: buildBlockEvidence(actions, ["Kitchen", "Shared"], chefBase),
  };
}

export function buildReportArtifacts(input: {
  metrics: WeeklyMetricsJSON;
  priorMetrics?: WeeklyMetricsJSON | null;
  priorWeeks?: WeeklyMetricsJSON[];
  storedActions?: unknown;
}): ReportArtifacts {
  const insights = deriveInsights(
    input.metrics,
    input.priorMetrics ?? null,
    input.priorWeeks ?? [],
  );
  const actions =
    normalizeStoredActions(input.storedActions) ??
    buildReportActions(input.metrics, insights);
  const evidence = buildReportEvidenceBlocks(input.metrics, actions);

  return {
    insights,
    actions,
    ownerEvidence: evidence.owner,
    chefEvidence: evidence.chef,
  };
}
