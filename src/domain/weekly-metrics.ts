import type {
  AnyWeeklyMetrics,
  HealthcheckAlert,
  PurchaseExcessAlert,
  RecoverableBreakdownItem,
  SupplierRecommendation,
  WasteAlert,
  WeeklyMetricsJSON,
  WeeklyMetricsV1,
  WeeklyMetricsV2,
} from "@/domain/types";
import { toPurchaseExcessFlag } from "@/domain/finance/financial-semantics";

function buildDefaultHealthcheck(metrics: WeeklyMetricsV1): HealthcheckAlert[] {
  const alerts: HealthcheckAlert[] = [];
  const dciReasons = Array.isArray(metrics.dciReasons) ? metrics.dciReasons : [];

  if (metrics.recipeCoveragePct < 80) {
    alerts.push({
      code: "INCOMPLETE_RECIPES",
      severity: metrics.recipeCoveragePct < 40 ? "critical" : "watch",
      title: "Recipe coverage is incomplete",
      detail: `${metrics.recipeCoveragePct.toFixed(1)}% of revenue is mapped to recipes.`,
      action: "Complete recipe mappings before using variance as a hard control metric.",
    });
  }

  if (metrics.dciPurchaseCoverage < 70) {
    alerts.push({
      code: "LOW_COVERAGE",
      severity: metrics.dciPurchaseCoverage < 50 ? "critical" : "watch",
      title: "Purchase coverage is low",
      detail: `${metrics.dciPurchaseCoverage.toFixed(1)}% of active ingredients were covered by purchases.`,
      action: "Import missing invoices before treating recoverable margin as decision-grade.",
    });
  }

  if (metrics.dci !== "HIGH") {
    alerts.push({
      code: "DCI_BIAS",
      severity: metrics.dci === "LOW" ? "critical" : "watch",
      title: "Data confidence is degraded",
      detail: dciReasons[0] ?? `DCI is ${metrics.dci}.`,
      action: "Cross-check the conclusion with kitchen context and fill the missing inputs.",
    });
  }

  return alerts;
}

function legacyExcessAud(m: WeeklyMetricsV1): number | null {
  if (m.totalPurchaseExcessAud != null) return m.totalPurchaseExcessAud;
  if (m.totalWasteAud != null) return m.totalWasteAud;
  return null;
}

function legacyExcessKg(m: WeeklyMetricsV1): number | null {
  if (m.totalPurchaseExcess_kg != null) return m.totalPurchaseExcess_kg;
  if (m.totalWaste_kg != null) return m.totalWaste_kg;
  return null;
}

function legacyExcessFlags(m: {
  purchaseExcessFlags?: PurchaseExcessAlert[] | null;
  wasteFlags?: WasteAlert[] | null;
}): PurchaseExcessAlert[] {
  if (Array.isArray(m.purchaseExcessFlags)) return m.purchaseExcessFlags;
  if (Array.isArray(m.wasteFlags)) return m.wasteFlags.map(toPurchaseExcessFlag);
  return [];
}

/**
 * V1 used source "waste" with a 0.50 rate — a double-count risk against
 * usage variance. When normalizing, reinterpret legacy waste amount as
 * unexplained residual at the V2 unexplained rate (0.30) so old snapshots
 * stay readable without overstating recoverability.
 */
function buildDefaultRecoverableBreakdown(metrics: WeeklyMetricsV1): RecoverableBreakdownItem[] {
  const varianceBreakdown = metrics.varianceBreakdown;
  if (!varianceBreakdown) {
    return [];
  }

  const sources: Array<{
    source: RecoverableBreakdownItem["source"];
    amountAud: number;
    recoveryRate: number;
  }> = [
    { source: "price", amountAud: Math.max(0, varianceBreakdown.priceVarianceAud), recoveryRate: 0.8 },
    { source: "usage", amountAud: Math.max(0, varianceBreakdown.usageVarianceAud), recoveryRate: 0.7 },
    { source: "unexplained", amountAud: Math.max(0, varianceBreakdown.unexplainedAud), recoveryRate: 0.3 },
  ];

  return sources
    .filter((item) => item.amountAud > 0)
    .map((item) => ({
      ...item,
      recoverableAud: Number((item.amountAud * item.recoveryRate).toFixed(2)),
    }));
}

function buildDefaultSupplierRecommendations(
  metrics: WeeklyMetricsV1,
): SupplierRecommendation[] {
  return (metrics.priceVarianceDetails ?? [])
    .filter((item) => item.impactAud > 0)
    .slice(0, 3)
    .map((item, index) => ({
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      recommendation:
        index === 0 ? "renegotiate_cost" : index === 1 ? "compare_supplier" : "review_price",
      reason: `Price moved ${
        (item.priceDeltaPct ?? 0) > 0 ? "+" : ""
      }${(item.priceDeltaPct ?? 0).toFixed(1)}% vs prior purchase.`,
      impactAud: item.impactAud,
    }));
}

function buildDefaultWhatIfSuggestions(metrics: WeeklyMetricsV1): string[] {
  const suggestions: string[] = [];

  for (const item of (metrics.priceVarianceDetails ?? []).slice(0, 2)) {
    suggestions.push(`Test a lower unit cost for ${item.ingredientName}.`);
  }

  for (const item of (metrics.usageVarianceDetails ?? []).slice(0, 1)) {
    suggestions.push(`Test a tighter portion for ${item.ingredientName}.`);
  }

  if (suggestions.length === 0) {
    suggestions.push("Test a lower food cost target.");
  }

  return suggestions.slice(0, 3);
}

/**
 * Version-aware reader. Never rewrites history: the stored snapshot keeps its
 * own contractVersion; this function upgrades the in-memory view to V2.1.
 * - V1 (no contractVersion, wasteFlags/totalWaste*) → mapped to purchaseExcess.
 * - V2.0 (contractVersion 2.0) → defaults filled, methodology marked legacy.
 * - V2.1 → passed through with defaults.
 */
export function normalizeWeeklyMetrics(raw: unknown): WeeklyMetricsJSON {
  const metrics = raw as AnyWeeklyMetrics;

  if (metrics && typeof metrics === "object" && "contractVersion" in metrics) {
    const v2 = metrics as WeeklyMetricsV2;
    const isV21 = (v2 as { contractVersion?: string }).contractVersion === "2.1";
    const flags = legacyExcessFlags(v2 as unknown as WeeklyMetricsV1 & WeeklyMetricsV2);
    const totalAud =
      v2.totalPurchaseExcessAud ?? (v2.totalWasteAud as number | null | undefined) ?? null;
    // Fix legacy V2.0 breakdowns that used source "waste": reinterpret as unexplained.
    const rawBreakdown = (v2.recoverableBreakdown ?? []) as Array<
      RecoverableBreakdownItem & { source: string }
    >;
    const recoverableBreakdown: RecoverableBreakdownItem[] = rawBreakdown.map((item) =>
      (item.source as string) === "waste"
        ? {
            source: "unexplained" as const,
            amountAud: item.amountAud,
            recoveryRate: 0.3,
            recoverableAud: Number((item.amountAud * 0.3).toFixed(2)),
          }
        : (item as RecoverableBreakdownItem),
    );
    return {
      ...v2,
      contractVersion: "2.1",
      methodologyVersion:
        v2.methodologyVersion ?? (isV21 ? "v2.1-purchase-variance" : "v2.0-legacy"),
      purchaseExcessFlags: (v2.purchaseExcessFlags as PurchaseExcessAlert[] | undefined) ?? flags,
      totalPurchaseExcessAud: v2.totalPurchaseExcessAud ?? totalAud,
      potentialSavingsAud: v2.potentialSavingsAud ?? v2.recoverableMarginAud ?? 0,
      recoverableMarginAud: v2.recoverableMarginAud ?? v2.potentialSavingsAud ?? 0,
      recoverableBreakdown,
      supplierRecommendations: v2.supplierRecommendations ?? [],
      healthcheck: v2.healthcheck ?? [],
      whatIfSuggestions: v2.whatIfSuggestions ?? [],
    };
  }

  const v1 = metrics as WeeklyMetricsV1;
  const recoverableBreakdown = buildDefaultRecoverableBreakdown(v1);

  return {
    ...v1,
    contractVersion: "2.1",
    methodologyVersion: "v2.1-purchase-variance",
    purchaseExcessFlags: legacyExcessFlags(v1),
    totalPurchaseExcess_kg: legacyExcessKg(v1),
    totalPurchaseExcessAud: legacyExcessAud(v1),
    recoverableMarginAud: v1.potentialSavingsAud,
    recoverableBreakdown,
    supplierRecommendations: buildDefaultSupplierRecommendations(v1),
    healthcheck: buildDefaultHealthcheck(v1),
    whatIfSuggestions: buildDefaultWhatIfSuggestions(v1),
    potentialSavingsAud: v1.potentialSavingsAud,
  };
}
