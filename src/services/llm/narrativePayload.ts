import type {
  ActionFollowUp,
  IngredientMetric,
  MarginDropAlert,
  PrepLossSignal,
  PriceVarianceDetail,
  PurchaseAnomaly,
  PurchaseExcessAlert,
  RecipeDriftFlag,
  UsageVarianceDetail,
  WeeklyMetricsJSON,
  WinMetric,
} from "@/domain/types";
import { getPurchaseExcessFlags } from "@/domain/finance/financial-semantics";

function topByMagnitude<T>(
  items: T[],
  selector: (item: T) => number,
  limit: number,
): T[] {
  return [...items]
    .sort((a, b) => Math.abs(selector(b)) - Math.abs(selector(a)))
    .slice(0, limit);
}

function compactPriceVariance(items: PriceVarianceDetail[]) {
  return topByMagnitude(items, (item) => item.impactAud, 3).map((item) => ({
    ingredientName: item.ingredientName,
    expectedPrice: item.expectedPrice,
    actualPrice: item.actualPrice,
    priceDeltaPct: item.priceDeltaPct,
    impactAud: item.impactAud,
  }));
}

function compactPurchaseAnomalies(items: PurchaseAnomaly[]) {
  return topByMagnitude(items, (item) => item.estimatedImpactAud, 2).map((item) => ({
    ingredientName: item.ingredientName,
    baselineQty: item.baselineQty,
    actualQty: item.actualQty,
    deltaPct: item.deltaPct,
    estimatedImpactAud: item.estimatedImpactAud,
    reason: item.reason,
  }));
}

function compactUsageVariance(items: UsageVarianceDetail[]) {
  return topByMagnitude(items, (item) => item.impactAud, 3).map((item) => ({
    ingredientName: item.ingredientName,
    expectedUsage: item.expectedUsage,
    actualUsage: item.actualUsage,
    usageDeltaPct: item.usageDeltaPct,
    impactAud: item.impactAud,
  }));
}

function compactRecipeDrift(items: RecipeDriftFlag[]) {
  return items.slice(0, 2).map((item) => ({
    ingredientName: item.ingredientName,
    recipeUsage: item.recipeUsage,
    observedUsage: item.observedUsage,
    driftPct: item.driftPct,
    reason: item.reason,
  }));
}

function compactPrepLoss(items: PrepLossSignal[]) {
  return topByMagnitude(items, (item) => item.estimatedImpactAud, 2).map((item) => ({
    ingredientName: item.ingredientName,
    unexplainedQty: item.unexplainedQty,
    estimatedImpactAud: item.estimatedImpactAud,
    reason: item.reason,
  }));
}

function compactMarginDrops(items: MarginDropAlert[]) {
  return topByMagnitude(items, (item) => item.weeklyImpactAud, 3).map((item) => ({
    ingredientName: item.ingredientName,
    priceChangePct: item.priceChangePct,
    weeklyImpactAud: item.weeklyImpactAud,
  }));
}

function compactWasteFlags(items: PurchaseExcessAlert[]) {
  return topByMagnitude(items, (item) => item.estimatedExcessAud, 3).map((item) => ({
    ingredientName: item.ingredientName,
    differenceKg: item.differenceKg,
    wastePct: item.excessPct,
    estimatedWasteAud: item.estimatedExcessAud,
  }));
}

function compactWins(items: WinMetric[]) {
  return items.slice(0, 3).map((item) => ({
    metric: item.metric,
    impactAud: item.impactAud,
  }));
}

function compactActionFollowUp(items?: ActionFollowUp[]) {
  return (items ?? []).slice(0, 3).map((item) => ({
    action: item.action,
    ingredientName: item.ingredientName,
    outcome: item.outcome,
    deltaAud: item.deltaAud,
    note: item.note,
  }));
}

function compactIngredientBreakdown(items: IngredientMetric[]) {
  return topByMagnitude(items, (item) => item.varianceAud, 6).map((item) => ({
    ingredientName: item.ingredientName,
    currentPriceAP: item.currentPriceAP,
    theoreticalConsumptionAP: item.theoreticalConsumptionAP,
    actualPurchasedAP: item.actualPurchasedAP,
    varianceAud: item.varianceAud,
  }));
}

export function buildNarrativeMetricsPayload(metrics: WeeklyMetricsJSON) {
  return {
    restaurant: metrics.restaurant,
    restaurantId: metrics.restaurantId,
    weekStart: metrics.weekStart,
    weekEnd: metrics.weekEnd,
    currency: metrics.currency,
    engineMode: metrics.engineMode,
    dci: metrics.dci,
    dciScore: metrics.dciScore,
    dciReasons: metrics.dciReasons.slice(0, 2),
    narrativeNotes: metrics.narrativeNotes.slice(0, 3),
    salesTotal: metrics.salesTotal,
    salesDaysCount: metrics.salesDaysCount,
    foodCostTheoreticalPct: metrics.foodCostTheoreticalPct,
    foodCostRealPct: metrics.foodCostRealPct,
    foodCostTargetPct: metrics.foodCostTargetPct,
    variancePct: metrics.variancePct,
    varianceAud: metrics.varianceAud,
    varianceDirection: metrics.varianceDirection,
    estimatedLeakAud: metrics.estimatedLeakAud,
    potentialSavingsAud: metrics.potentialSavingsAud,
    recipeCoveragePct: metrics.recipeCoveragePct,
    dciSalesCoverage: metrics.dciSalesCoverage,
    dciPurchaseCoverage: metrics.dciPurchaseCoverage,
    wowSalesChangePct: metrics.wowSalesChangePct,
    wowFoodCostPtChange: metrics.wowFoodCostPtChange,
    wowVarianceAudChange: metrics.wowVarianceAudChange,
    priceVarianceDetails: compactPriceVariance(metrics.priceVarianceDetails),
    purchaseAnomalies: compactPurchaseAnomalies(metrics.purchaseAnomalies),
    usageVarianceDetails: compactUsageVariance(metrics.usageVarianceDetails),
    recipeDriftFlags: compactRecipeDrift(metrics.recipeDriftFlags),
    prepLossSignals: compactPrepLoss(metrics.prepLossSignals),
    topMarginDrops: compactMarginDrops(metrics.topMarginDrops),
    wasteFlags: compactWasteFlags(getPurchaseExcessFlags(metrics)),
    wins: compactWins(metrics.wins),
    suggestedChefActions: metrics.suggestedChefActions.slice(0, 3),
    actionFollowUp: compactActionFollowUp(metrics.actionFollowUp),
    ingredientBreakdown: compactIngredientBreakdown(metrics.ingredientBreakdown),
  };
}

export function buildNarrativeHistoryPayload(priorWeeks?: WeeklyMetricsJSON[]) {
  if (!priorWeeks || priorWeeks.length === 0) return undefined;

  return priorWeeks.slice(0, 3).map((week) => ({
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    salesTotal: week.salesTotal,
    foodCostRealPct: week.foodCostRealPct,
    varianceAud: week.varianceAud,
    priceVarianceDetails: compactPriceVariance(week.priceVarianceDetails),
  }));
}
