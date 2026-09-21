import type { NarrativeStatus, ReportStatus } from "@prisma/client";
import type { Insight } from "@/domain/insights/types";
import type {
  ReportActionItem,
  ReportEvidenceItem,
} from "@/services/reports/report-artifacts";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { getPurchaseExcessFlags } from "@/domain/finance/financial-semantics";

export type DecisionTone = "default" | "warning" | "success" | "danger";

export interface DecisionNumber {
  label: string;
  value: string;
  note: string;
  tone: DecisionTone;
}

export interface DecisionDriver {
  id: string;
  title: string;
  detail: string;
  impactAud: number;
  ingredientId?: string;
  ingredientName?: string;
  tone: DecisionTone;
}

export interface DecisionAction {
  id: string;
  title: string;
  detail: string;
  impactAud: number;
  owner: ReportActionItem["owner"];
  due: ReportActionItem["due"];
  tone: DecisionTone;
  evidence: ReportEvidenceItem[];
}

export interface DecisionContextItem {
  label: string;
  value: string;
  note: string;
}

export interface ReportDecisionBrief {
  restaurant: string;
  weekStart: string;
  weekEnd: string;
  status: ReportStatus;
  narrativeStatus: NarrativeStatus | null;
  headline: string;
  recoveryLine: string;
  numbers: DecisionNumber[];
  drivers: DecisionDriver[];
  actions: DecisionAction[];
  contextPreview: string;
  contextItems: DecisionContextItem[];
  confidenceLabel: string;
  confidenceTone: DecisionTone;
  confidenceNote: string | null;
}

type DriverKind =
  | "price"
  | "usage"
  | "order"
  | "compound"
  | "prep"
  | "purchase_excess"
  | "system";

interface DriverGroup {
  key: string;
  ingredientId?: string;
  ingredientName?: string;
  kinds: Set<DriverKind>;
  impactAud: number;
}

const MAX_SIGNALS_HIGH = 5;
const MAX_SIGNALS_LOW = 3;

function formatBriefAud(value: number, absolute = false) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(absolute ? Math.abs(value) : value);
}

function formatBriefPct(value: number) {
  return `${value.toFixed(1)}%`;
}

function formatWeekRange(weekStart: string, weekEnd: string) {
  const start = new Date(weekStart);
  const end = new Date(weekEnd);
  const startLabel = start.toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}

function confidenceTone(dci: WeeklyMetricsJSON["dci"]): DecisionTone {
  if (dci === "LOW") return "danger";
  if (dci === "MEDIUM") return "warning";
  return "success";
}

function confidenceLabel(dci: WeeklyMetricsJSON["dci"]) {
  if (dci === "LOW") return "Low confidence";
  if (dci === "MEDIUM") return "Medium confidence";
  return "High confidence";
}

function confidenceNote(metrics: WeeklyMetricsJSON) {
  if (metrics.dci === "LOW") {
    return "Data is partial - food cost may be understated.";
  }

  if (metrics.dci === "MEDIUM") {
    return "Some data is still incomplete - treat this as directional.";
  }

  return null;
}

function headlineForMetrics(metrics: WeeklyMetricsJSON) {
  if (metrics.varianceAud == null) {
    return "Baseline unavailable — no theoretical to compare against";
  }
  const varianceAbs = formatBriefAud(metrics.varianceAud, true);

  if (metrics.varianceDirection === "OVER") {
    return `You lost ${varianceAbs} this week`;
  }

  if (metrics.varianceDirection === "UNDER") {
    return `You stayed ${varianceAbs} under plan this week`;
  }

  return "You were on plan this week";
}

function recoveryLineForMetrics(metrics: WeeklyMetricsJSON) {
  const recoverable = metrics.recoverableMarginAud ?? metrics.potentialSavingsAud;
  if (recoverable > 0) {
    return `${formatBriefAud(recoverable, true)} estimated opportunity (not recovered cash)`;
  }

  return "No meaningful estimated opportunity found";
}

function buildNumbers(metrics: WeeklyMetricsJSON): DecisionNumber[] {
  const recoverable = metrics.recoverableMarginAud ?? metrics.potentialSavingsAud;
  const varianceAud = metrics.varianceAud;
  const varianceTone: DecisionTone =
    metrics.varianceDirection === "OVER"
      ? "danger"
      : metrics.varianceDirection === "UNDER"
        ? "success"
        : "default";

  return [
    {
      label: "Variance",
      value: formatBriefAud(varianceAud ?? 0),
      note:
        varianceAud == null
          ? "baseline unavailable"
          : metrics.varianceDirection === "OVER"
            ? "above plan"
            : metrics.varianceDirection === "UNDER"
              ? "below plan"
              : "on plan",
      tone: varianceTone,
    },
    {
      label: "Recoverable",
      value: formatBriefAud(recoverable, true),
      note: recoverable > 0 ? "if top actions land" : "none flagged",
      tone: recoverable > 0 ? "warning" : "success",
    },
    {
      label: "Sales",
      value: formatBriefAud(metrics.salesTotal, true),
      note: "this week",
      tone: "default",
    },
  ];
}

function addDriverGroup(
  groups: Map<string, DriverGroup>,
  group: Omit<DriverGroup, "kinds" | "impactAud"> & {
    kind: DriverKind;
    impactAud: number;
  },
) {
  const existing = groups.get(group.key);
  if (existing) {
    existing.kinds.add(group.kind);
    existing.impactAud = Math.max(existing.impactAud, group.impactAud);
    return;
  }

  groups.set(group.key, {
    key: group.key,
    ingredientId: group.ingredientId,
    ingredientName: group.ingredientName,
    kinds: new Set([group.kind]),
    impactAud: group.impactAud,
  });
}

function buildDriverGroups(metrics: WeeklyMetricsJSON, insights: Insight[]) {
  const groups = new Map<string, DriverGroup>();
  const compoundIngredientIds = new Set(
    insights
      .filter((insight) => insight.type === "compound_issue" && insight.ingredientId)
      .map((insight) => insight.ingredientId as string),
  );

  for (const insight of insights) {
    if (
      insight.ingredientId &&
      compoundIngredientIds.has(insight.ingredientId) &&
      insight.type !== "compound_issue"
    ) {
      continue;
    }

    switch (insight.type) {
      case "compound_issue":
        if (insight.ingredientId) {
          addDriverGroup(groups, {
            key: `ingredient:${insight.ingredientId}`,
            ingredientId: insight.ingredientId,
            ingredientName: insight.ingredientName,
            kind: "compound",
            impactAud: insight.impactAud,
          });
        }
        break;
      case "price_spike":
      case "ingredient_price_drift":
        if (insight.ingredientId) {
          addDriverGroup(groups, {
            key: `ingredient:${insight.ingredientId}`,
            ingredientId: insight.ingredientId,
            ingredientName: insight.ingredientName,
            kind: "price",
            impactAud: insight.impactAud,
          });
        }
        break;
      case "over_purchase":
        if (insight.ingredientId) {
          addDriverGroup(groups, {
            key: `ingredient:${insight.ingredientId}`,
            ingredientId: insight.ingredientId,
            ingredientName: insight.ingredientName,
            kind: "order",
            impactAud: insight.impactAud,
          });
        }
        break;
      case "usage_anomaly":
        if (insight.ingredientId) {
          addDriverGroup(groups, {
            key: `ingredient:${insight.ingredientId}`,
            ingredientId: insight.ingredientId,
            ingredientName: insight.ingredientName,
            kind: "usage",
            impactAud: insight.impactAud,
          });
        }
        break;
      case "cost_target_breach":
        addDriverGroup(groups, {
          key: "system:food-cost",
          kind: "system",
          impactAud: insight.impactAud,
        });
        break;
      default:
        break;
    }
  }

  for (const prepLoss of metrics.prepLossSignals) {
    addDriverGroup(groups, {
      key: `ingredient:${prepLoss.ingredientId}`,
      ingredientId: prepLoss.ingredientId,
      ingredientName: prepLoss.ingredientName,
      kind: "prep",
      impactAud: prepLoss.estimatedImpactAud,
    });
  }

  for (const waste of getPurchaseExcessFlags(metrics)) {
    addDriverGroup(groups, {
      key: `ingredient:${waste.ingredientId}`,
      ingredientId: waste.ingredientId,
      ingredientName: waste.ingredientName,
      kind: "purchase_excess",
      impactAud: waste.estimatedExcessAud,
    });
  }

  if (
    metrics.varianceDirection === "OVER" &&
    !groups.has("system:food-cost") &&
    (metrics.varianceAud ?? 0) > 0
  ) {
    groups.set("system:food-cost", {
      key: "system:food-cost",
      kinds: new Set(["system"]),
      impactAud: metrics.varianceAud ?? 0,
    });
  }

  return groups;
}

function describeDriver(group: DriverGroup): DecisionDriver {
  const ingredientName = group.ingredientName;

  if (group.key === "system:food-cost") {
    return {
      id: group.key,
      title: "Food cost is above target",
      detail: "Focus on the top margin leaks first.",
      impactAud: group.impactAud,
      tone: "danger",
    };
  }

  if (!ingredientName) {
    return {
      id: group.key,
      title: "Data coverage is incomplete",
      detail: "Numbers are directional until coverage improves.",
      impactAud: group.impactAud,
      tone: "warning",
    };
  }

  const hasPrice = group.kinds.has("price");
  const hasUsage = group.kinds.has("usage");
  const hasOrder = group.kinds.has("order");
  const hasPrep = group.kinds.has("prep");
  const hasWaste = group.kinds.has("purchase_excess");
  const hasCompound = group.kinds.has("compound");

  if (hasCompound || (hasPrice && hasUsage)) {
    return {
      id: group.key,
      title: `${ingredientName}: combined price and usage pressure`,
      detail: "Supplier pricing and prep both need attention.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "danger",
    };
  }

  if (hasPrice) {
    return {
      id: group.key,
      title: `${ingredientName}: supplier pricing moved against you`,
      detail: "Review supplier pricing or compare backup suppliers.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "warning",
    };
  }

  if (hasOrder) {
    return {
      id: group.key,
      title: `${ingredientName}: ordering exceeded recipe demand`,
      detail: "Cut orders back to par levels.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "warning",
    };
  }

  if (hasUsage) {
    return {
      id: group.key,
      title: `${ingredientName}: usage ran above recipe target`,
      detail: "Tighten prep and portioning.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "warning",
    };
  }

  if (hasPrep) {
    return {
      id: group.key,
      title: `${ingredientName}: prep loss above plan`,
      detail: "Check prep yields and trim waste.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "warning",
    };
  }

  if (hasWaste) {
    return {
      id: group.key,
      title: `${ingredientName}: purchases above recipe target`,
      detail: "Purchases exceeded theoretical — verify stock before calling it waste.",
      impactAud: group.impactAud,
      ingredientId: group.ingredientId,
      ingredientName,
      tone: "warning",
    };
  }

  return {
    id: group.key,
    title: `${ingredientName}: notable pressure`,
    detail: "Keep this ingredient on watch.",
    impactAud: group.impactAud,
    ingredientId: group.ingredientId,
    ingredientName,
    tone: "default",
  };
}

function actionTitleFor(action: ReportActionItem) {
  const ingredientName = action.ingredientName ?? "this item";

  if (action.id.startsWith("compound:")) {
    return `Fix ${ingredientName} supplier and prep this week`;
  }

  if (action.id.startsWith("price:") || action.id.startsWith("trend-price:")) {
    return `Review ${ingredientName} supplier pricing before next order`;
  }

  if (action.id.startsWith("order:")) {
    return `Stop ordering ${ingredientName} for 3 days`;
  }

  if (action.id.startsWith("usage:")) {
    return `Tighten ${ingredientName} prep today`;
  }

  if (action.id === "system:food-cost-gap") {
    return "Close the food cost gap this week";
  }

  if (action.id.startsWith("coverage:")) {
    return "Fix data coverage before trusting the numbers";
  }

  if (action.id === "system:multi-week-fc") {
    return "Stop the multi-week food cost rise";
  }

  return action.title;
}

function actionDetailFor(action: ReportActionItem) {
  const owner = action.owner === "Shared" ? "Owner + kitchen" : action.owner;
  return `${owner} · ${action.due} · ${formatBriefAud(action.impactAud, true)} at stake`;
}

function buildActions(
  actions: ReportActionItem[],
  limit: number,
): DecisionAction[] {
  return [...actions]
    .filter((action) => action.impactAud > 0)
    .sort((left, right) => Math.abs(right.impactAud) - Math.abs(left.impactAud))
    .slice(0, limit)
    .map((action) => ({
      id: action.id,
      title: actionTitleFor(action),
      detail: actionDetailFor(action),
      impactAud: action.impactAud,
      owner: action.owner,
      due: action.due,
      tone: action.priority === "critical" ? "danger" : action.priority === "notable" ? "warning" : "default",
      evidence: action.evidence,
    }));
}

function buildContextItems(metrics: WeeklyMetricsJSON, narrativeStatus: NarrativeStatus) {
  return [
    {
      label: "Food Cost",
      value: formatBriefPct(metrics.foodCostRealPct),
      note: `vs ${formatBriefPct(metrics.foodCostTargetPct)} target`,
    },
    {
      label: "Coverage",
      value: formatBriefPct(metrics.recipeCoveragePct),
      note: "recipe coverage",
    },
    {
      label: "Sales Days",
      value: `${metrics.salesDaysCount}/7`,
      note: "captured this week",
    },
    {
      label: "Narrative",
      value: narrativeStatus === "FAILED" ? "Failed" : "Ready",
      note:
        narrativeStatus === "FAILED"
          ? "use the grounded data below"
          : "owner and kitchen briefs available",
    },
    {
      label: "Confidence",
      value: confidenceLabel(metrics.dci),
      note: metrics.dci === "HIGH" ? "safe to act directly" : "treat as directional",
    },
  ];
}

export function buildReportDecisionBrief(input: {
  metrics: WeeklyMetricsJSON;
  insights: Insight[];
  actions: ReportActionItem[];
  status: ReportStatus;
  narrativeStatus: NarrativeStatus;
}): ReportDecisionBrief {
  const maxSignals = input.metrics.dci === "HIGH" ? MAX_SIGNALS_HIGH : MAX_SIGNALS_LOW;
  const driverGroups = buildDriverGroups(input.metrics, input.insights);
  const drivers = [...driverGroups.values()]
    .map(describeDriver)
    .sort((left, right) => Math.abs(right.impactAud) - Math.abs(left.impactAud))
    .slice(0, maxSignals);

  const briefActions = buildActions(input.actions, MAX_SIGNALS_LOW);
  const numbers = buildNumbers(input.metrics);
  const contextItems = buildContextItems(input.metrics, input.narrativeStatus);
  const confidence = confidenceLabel(input.metrics.dci);
  const note = confidenceNote(input.metrics);

  return {
    restaurant: input.metrics.restaurant,
    weekStart: input.metrics.weekStart,
    weekEnd: input.metrics.weekEnd,
    status: input.status,
    narrativeStatus: input.narrativeStatus,
    headline: headlineForMetrics(input.metrics),
    recoveryLine: recoveryLineForMetrics(input.metrics),
    numbers,
    drivers,
    actions: briefActions,
    contextPreview: `${contextItems[0].label} ${contextItems[0].value} ${contextItems[0].note} · ${contextItems[1].label} ${contextItems[1].value} · ${contextItems[2].label} ${contextItems[2].value}`,
    contextItems,
    confidenceLabel: confidence,
    confidenceTone: confidenceTone(input.metrics.dci),
    confidenceNote: note,
  };
}

export { formatBriefAud, formatBriefPct, formatWeekRange };
