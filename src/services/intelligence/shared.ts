import type { ActionMemory } from "@prisma/client";
import type {
  PrepLossSignal,
  PriceVarianceDetail,
  PurchaseAnomaly,
  PurchaseExcessAlert,
  UsageVarianceDetail,
  WeeklyMetricsJSON,
} from "@/domain/types";
import { getPurchaseExcessFlags } from "@/domain/finance/financial-semantics";
import type {
  ActionMemorySnapshot,
  IngredientSignalKind,
  TrendDirection,
} from "@/services/intelligence/types";

export interface NormalizedIngredientEvent {
  ingredientId: string;
  ingredientName: string;
  kind: IngredientSignalKind;
  weekStart: string;
  impactAud: number;
  restaurantId: string;
  restaurantName: string;
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

function pushPriceVarianceEvents(
  metrics: WeeklyMetricsJSON,
  target: NormalizedIngredientEvent[],
  items: PriceVarianceDetail[],
) {
  for (const item of items) {
    target.push({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      kind: "price_variance",
      weekStart: metrics.weekStart,
      impactAud: roundCurrency(item.impactAud),
      restaurantId: metrics.restaurantId,
      restaurantName: metrics.restaurant,
    });
  }
}

function pushPurchaseAnomalyEvents(
  metrics: WeeklyMetricsJSON,
  target: NormalizedIngredientEvent[],
  items: PurchaseAnomaly[],
) {
  for (const item of items) {
    target.push({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      kind: "purchase_anomaly",
      weekStart: metrics.weekStart,
      impactAud: roundCurrency(item.estimatedImpactAud),
      restaurantId: metrics.restaurantId,
      restaurantName: metrics.restaurant,
    });
  }
}

function pushUsageDriftEvents(
  metrics: WeeklyMetricsJSON,
  target: NormalizedIngredientEvent[],
  items: UsageVarianceDetail[],
) {
  for (const item of items) {
    target.push({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      kind: "usage_drift",
      weekStart: metrics.weekStart,
      impactAud: roundCurrency(item.impactAud),
      restaurantId: metrics.restaurantId,
      restaurantName: metrics.restaurant,
    });
  }
}

function pushWasteEvents(
  metrics: WeeklyMetricsJSON,
  target: NormalizedIngredientEvent[],
  items: PurchaseExcessAlert[],
) {
  for (const item of items) {
    target.push({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      kind: "purchase_excess",
      weekStart: metrics.weekStart,
      impactAud: roundCurrency(item.estimatedExcessAud),
      restaurantId: metrics.restaurantId,
      restaurantName: metrics.restaurant,
    });
  }
}

function pushPrepLossEvents(
  metrics: WeeklyMetricsJSON,
  target: NormalizedIngredientEvent[],
  items: PrepLossSignal[],
) {
  for (const item of items) {
    target.push({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      kind: "prep_loss",
      weekStart: metrics.weekStart,
      impactAud: roundCurrency(item.estimatedImpactAud),
      restaurantId: metrics.restaurantId,
      restaurantName: metrics.restaurant,
    });
  }
}

export function extractIngredientEvents(
  metrics: WeeklyMetricsJSON,
): NormalizedIngredientEvent[] {
  const events: NormalizedIngredientEvent[] = [];

  pushPriceVarianceEvents(metrics, events, metrics.priceVarianceDetails ?? []);
  pushPurchaseAnomalyEvents(metrics, events, metrics.purchaseAnomalies ?? []);
  pushUsageDriftEvents(metrics, events, metrics.usageVarianceDetails ?? []);
  pushWasteEvents(metrics, events, getPurchaseExcessFlags(metrics));
  pushPrepLossEvents(metrics, events, metrics.prepLossSignals ?? []);

  return events;
}

export function buildTrendDirection(points: number[]): TrendDirection {
  if (points.length < 4) return "stable";

  const midpoint = Math.floor(points.length / 2);
  const firstHalf = points.slice(0, midpoint).reduce((sum, point) => sum + point, 0);
  const secondHalf = points.slice(midpoint).reduce((sum, point) => sum + point, 0);

  if (secondHalf > firstHalf * 1.15) return "worsening";
  if (secondHalf < firstHalf * 0.85) return "improving";
  return "stable";
}

export function getPositiveImpact(value: number) {
  return value > 0 ? roundCurrency(value) : 0;
}

export function sortWeekKeys(weekKeys: Iterable<string>) {
  return Array.from(new Set(weekKeys)).toSorted((a, b) => a.localeCompare(b));
}

export function toActionMemorySnapshot(
  row: ActionMemory,
): ActionMemorySnapshot {
  return {
    id: row.id,
    kind: row.kind,
    memoryKey: row.memoryKey,
    title: row.title,
    status: row.status,
    note: row.note,
    impactAud: Number(row.impactAud),
    occurrences: row.occurrences,
    entityId: row.entityId ?? null,
    entityName: row.entityName,
    firstSeenWeek: row.firstSeenWeek?.toISOString().slice(0, 10) ?? null,
    lastSeenWeek: row.lastSeenWeek?.toISOString().slice(0, 10) ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}
