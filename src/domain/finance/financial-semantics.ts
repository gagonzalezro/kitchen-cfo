// src/domain/finance/financial-semantics.ts
// Kitchen CFO — v2.1 financial semantics (pure, no I/O).
// Single source of truth for: what each amount means, what it needs,
// what it does NOT prove, and what may never be summed.

import type { PurchaseExcessAlert, WasteAlert, WeeklyMetricsJSON } from "@/domain/types";

/** Field-level semantics table (§2.1). Rendered in docs; enforced by helpers below. */
export const FINANCIAL_SEMANTICS = [
  {
    field: "varianceAud / variancePct",
    meaning: "Purchases minus theoretical consumption (purchases exceed recipe model).",
    needs: "Purchases + recipe-mapped sales covering the week.",
    formula: "foodCostRealAud − foodCostTheoreticalAud, Decimal, 2dp.",
    notProof: "Not confirmed consumption, not physical waste (stock moves unresolved).",
    confidence: "recipeCoveragePct + dciPurchaseCoverage + DCI level.",
    constraint: "Null when theoretical baseline unavailable; never 0-as-unknown.",
  },
  {
    field: "totalPurchaseExcessAud / purchaseExcessFlags",
    meaning: "Per-ingredient purchases above theoretical, priced at current AP.",
    needs: "Same as variance + per-ingredient theoretical > 0 and compatible units.",
    formula: "(purchasedAP − theoreticalAP) × currentPriceAP per flag; sum of positive only.",
    notProof: "Not waste. Stock build-up, portioning, spoilage and recipe gaps are all candidates.",
    confidence: "Suppressed when purchase coverage < 70% (G7) or degraded mode.",
    constraint: "Alternative lens on the same variance — never add on top of recoverable total.",
  },
  {
    field: "recoverableMarginAud / recoverableBreakdown",
    meaning: "Estimated opportunity if price/usage/unexplained drivers were addressed.",
    needs: "Variance decomposition (PV/UV/residual).",
    formula: "price×0.80 + usage×0.70 + unexplained×0.30 (positive parts only).",
    notProof: "Not recovered cash. Recovery rates are estimation assumptions.",
    confidence: "Unexplained part suppressed when purchase coverage is low.",
    constraint: "price/usage/unexplained are exclusive; purchaseExcess must not be summed again.",
  },
  {
    field: "totalPurchaseExcess_kg",
    meaning: "Mass-balance indicator only.",
    needs: "Mass-compatible base units (KG/G).",
    formula: "Σ purchased − Σ theoretical over KG/G ingredients, converted to KG.",
    notProof: "Meaningless across L/ML/EACH — excluded, kg total is null when incompatible.",
    confidence: "Null when no mass ingredients or baseline unavailable.",
    constraint: "Incompatible units are never aggregated.",
  },
] as const;

export function toPurchaseExcessFlag(legacy: WasteAlert): PurchaseExcessAlert {
  return {
    ingredientName: legacy.ingredientName,
    ingredientId: legacy.ingredientId,
    purchasedAP_kg: legacy.purchasedAP_kg,
    theoreticalAP_kg: legacy.theoreticalAP_kg,
    differenceKg: legacy.differenceKg,
    excessPct: legacy.excessPct ?? legacy.wastePct ?? 0,
    estimatedExcessAud: legacy.estimatedExcessAud ?? legacy.estimatedWasteAud ?? 0,
  };
}

/** Version-aware accessor: V1/V2.0 wasteFlags → V2.1 purchaseExcessFlags. */
export function getPurchaseExcessFlags(metrics: {
  purchaseExcessFlags?: PurchaseExcessAlert[] | null;
  wasteFlags?: WasteAlert[] | null;
}): PurchaseExcessAlert[] {
  if (Array.isArray(metrics.purchaseExcessFlags)) return metrics.purchaseExcessFlags;
  if (Array.isArray(metrics.wasteFlags)) return metrics.wasteFlags.map(toPurchaseExcessFlag);
  return [];
}

/** AUD total with legacy fallback. Null = unavailable (not zero). */
export function getTotalPurchaseExcessAud(metrics: {
  totalPurchaseExcessAud?: number | null;
  totalWasteAud?: number | null;
}): number | null {
  if (metrics.totalPurchaseExcessAud !== undefined) return metrics.totalPurchaseExcessAud;
  if (metrics.totalWasteAud != null) return metrics.totalWasteAud;
  return null;
}

export function getTotalPurchaseExcessKg(metrics: {
  totalPurchaseExcess_kg?: number | null;
  totalWaste_kg?: number | null;
}): number | null {
  if (metrics.totalPurchaseExcess_kg !== undefined) return metrics.totalPurchaseExcess_kg;
  if (metrics.totalWaste_kg != null) return metrics.totalWaste_kg;
  return null;
}

/**
 * Guard against double counting: recoverable total must equal the sum of its
 * exclusive breakdown parts, and purchaseExcess must never be added on top.
 * Returns true when the invariant holds (within 1 cent rounding).
 */
export function isRecoverableTotalConsistent(metrics: Pick<
  WeeklyMetricsJSON,
  "recoverableMarginAud" | "potentialSavingsAud" | "recoverableBreakdown"
>): boolean {
  const total = metrics.recoverableMarginAud ?? metrics.potentialSavingsAud ?? 0;
  const parts = (metrics.recoverableBreakdown ?? []).reduce(
    (sum, item) => sum + (item.recoverableAud ?? 0),
    0,
  );
  if ((metrics.recoverableBreakdown ?? []).length === 0) return true;
  return Math.abs(total - parts) < 0.015;
}
