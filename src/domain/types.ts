// src/domain/types.ts
// Kitchen CFO AI-v2 — WeeklyMetrics contract definitions.
// v2.1 semantics (2026-09): purchase variance is NOT waste.
//   - purchaseExcess = purchases exceeding theoretical consumption.
//     Needs: purchases + recipe-mapped sales. Does NOT prove physical waste.
//     Stock build-up must never be presented as confirmed waste.
//   - waste (physical) requires explicit stock counts or a waste log:
//     waste = opening + purchases - closing - theoretical. Without counts,
//     report purchase variance only, with confidence from coverage/quality.
//   - unavailable values are null, never zero.
//   - recovery rates (0.80/0.70/0.30) are estimation assumptions, not cash recovered.
//   - price / usage / unexplained are mutually exclusive decompositions of the
//     same variance. purchaseExcess is an ALTERNATIVE lens on the same amount —
//     never sum purchaseExcess on top of recoverable total (no double count).
//   - kg totals aggregate mass-compatible units only (KG/G → KG). Mixed
//     L/ML/EACH ingredients are excluded from kg totals; AUD stays additive.
// The engine persists V2.1. Read adapters normalize legacy V1/V2.0 snapshots.

export type WeeklyMetricsContractVersion = "1.0" | "2.0" | "2.1";

export type EngineMode =
  | "INGREDIENT_INTELLIGENCE"
  | "RECIPE_LIGHT"
  | "FULL_VARIANCE";

export type MetricConfidence = "HIGH" | "MEDIUM" | "LOW" | "UNAVAILABLE";

export interface MetricConfidenceMap {
  foodCostTheoretical: MetricConfidence;
  foodCostReal: MetricConfidence;
  variance: MetricConfidence;
  waste: MetricConfidence;
  marginKillers: MetricConfidence;
  recoverableMargin: MetricConfidence;
  trend: MetricConfidence;
}

export interface PriceVarianceDetail {
  ingredientName: string;
  ingredientId: string;
  expectedPrice: number;
  actualPrice: number;
  priceDeltaPct: number;
  impactAud: number;
}

export interface PurchaseAnomaly {
  ingredientName: string;
  ingredientId: string;
  baselineQty: number;
  actualQty: number;
  deltaPct: number;
  estimatedImpactAud: number;
  reason: string;
}

export interface UsageVarianceDetail {
  ingredientName: string;
  ingredientId: string;
  expectedUsage: number;
  actualUsage: number;
  usageDeltaPct: number;
  impactAud: number;
}

export interface RecipeDriftFlag {
  ingredientName: string;
  ingredientId: string;
  recipeUsage: number | null;
  observedUsage: number | null;
  driftPct: number | null;
  suggestedBaseline: number | null;
  reason: string;
}

export interface VarianceBreakdown {
  priceVarianceAud: number;
  usageVarianceAud: number;
  unexplainedAud: number;
}

export interface PrepLossSignal {
  ingredientName: string;
  ingredientId: string;
  purchasedQty: number;
  expectedUsableQty: number | null;
  observedConsumedQty: number | null;
  unexplainedQty: number | null;
  estimatedImpactAud: number;
  reason: string;
}

export interface RecoverableBreakdownItem {
  source: "price" | "usage" | "unexplained";
  amountAud: number;
  recoveryRate: number;
  recoverableAud: number;
}

export interface SupplierRecommendation {
  ingredientId?: string;
  ingredientName: string;
  recommendation: "review_price" | "compare_supplier" | "renegotiate_cost";
  reason: string;
  impactAud: number;
}

export interface HealthcheckAlert {
  code:
    | "INCOMPLETE_RECIPES"
    | "MISSING_PURCHASES"
    | "MISSING_CONVERSIONS"
    | "LOW_COVERAGE"
    | "DCI_BIAS"
    | "HIGH_CONCENTRATION"
    | "STALE_PRICES"
    | "SALES_WITHOUT_PURCHASES"
    | "SUPPLIER_RISK";
  severity: "info" | "watch" | "critical";
  title: string;
  detail: string;
  action: string;
}

export interface MarginDropAlert {
  ingredientName: string;
  ingredientId: string;
  priceAPPrevious: number;
  priceAPCurrent: number;
  priceChangePct: number;
  marginPrevPct: number;
  marginCurrPct: number;
  weeklyImpactAud: number;
}

export interface PurchaseExcessAlert {
  ingredientName: string;
  ingredientId: string;
  purchasedAP_kg: number;
  theoreticalAP_kg: number;
  differenceKg: number;
  excessPct: number;
  estimatedExcessAud: number;
}

/** @deprecated V1 legacy. Mapped to PurchaseExcessAlert by normalizeWeeklyMetrics. */
export interface WasteAlert {
  ingredientName: string;
  ingredientId: string;
  purchasedAP_kg: number;
  theoreticalAP_kg: number;
  differenceKg: number;
  /** @deprecated use excessPct */
  wastePct: number;
  /** @deprecated use estimatedExcessAud */
  estimatedWasteAud: number;
  excessPct?: number;
  estimatedExcessAud?: number;
}

export interface WinMetric {
  metric: string;
  impactAud?: number;
}

export interface IngredientMetric {
  ingredientName: string;
  ingredientId: string;
  baseUnit: "KG" | "G" | "L" | "ML" | "EACH";
  currentPriceAP: number;
  yieldPct: number;
  theoreticalConsumptionAP: number;
  actualPurchasedAP: number;
  differenceAP: number;
  costTheoreticalAud: number;
  costActualAud: number;
  varianceAud: number;
}

export interface ActionFollowUp {
  action: string;
  ingredientName?: string;
  outcome: "improved" | "unchanged" | "worsened";
  deltaAud: number;
  note: string;
}

interface WeeklyMetricsBase {
  restaurant: string;
  restaurantId: string;
  weekStart: string;
  weekEnd: string;
  currency: "AUD";
  generatedAt: string;
  engineMode: EngineMode;
  salesTotal: number;
  salesDaysCount: number;
  salesLineCount: number;
  foodCostTheoreticalAud: number;
  foodCostTheoreticalPct: number;
  foodCostRealAud: number;
  foodCostRealPct: number;
  foodCostTargetPct: number;
  /** Null when theoretical baseline is unavailable (degraded mode). Never 0-as-unknown. */
  variancePct: number | null;
  /** Null when theoretical baseline is unavailable (degraded mode). Never 0-as-unknown. */
  varianceAud: number | null;
  varianceDirection: "OVER" | "UNDER" | "ON_TARGET";
  /** Mass-compatible (KG/G) purchases only; null when no mass ingredients or unavailable. */
  totalPurchasesAP_kg: number | null;
  /** Mass-compatible theoretical only; null when baseline unavailable. */
  totalTheoreticalAP_kg: number | null;
  /** Purchase variance in mass units; null when baseline unavailable or units incompatible. */
  totalPurchaseExcess_kg: number | null;
  /** Null when baseline unavailable. */
  totalPurchaseExcessPct: number | null;
  /** AUD is always additive across units; null when baseline unavailable. */
  totalPurchaseExcessAud: number | null;
  weeklyTargetPct: number;
  dci: "HIGH" | "MEDIUM" | "LOW";
  dciScore: number;
  dciReasons: string[];
  dciSalesCoverage: number;
  dciPurchaseCoverage: number;
  confidence: MetricConfidenceMap;
  recipeCoveragePct: number;
  estimatedLeakAud: number | null;
  priceVarianceDetails: PriceVarianceDetail[];
  purchaseAnomalies: PurchaseAnomaly[];
  usageVarianceDetails: UsageVarianceDetail[];
  recipeDriftFlags: RecipeDriftFlag[];
  varianceBreakdown: VarianceBreakdown | null;
  prepLossSignals: PrepLossSignal[];
  narrativeNotes: string[];
  topMarginDrops: MarginDropAlert[];
  purchaseExcessFlags: PurchaseExcessAlert[];
  wins: WinMetric[];
  wowSalesChangePct?: number;
  wowFoodCostPtChange?: number;
  wowVarianceAudChange?: number;
  suggestedChefActions: string[];
  actionFollowUp?: ActionFollowUp[];
  ingredientBreakdown: IngredientMetric[];
}

export interface WeeklyMetricsV1 extends WeeklyMetricsBase {
  potentialSavingsAud: number;
  // V1 legacy waste naming (read via normalize only)
  totalWaste_kg?: number;
  totalWastePct?: number;
  totalWasteAud?: number;
  wasteFlags?: WasteAlert[];
}

export interface WeeklyMetricsV2 extends WeeklyMetricsBase {
  contractVersion: "2.0" | "2.1";
  /** Which engine semantics produced this snapshot. V2.0 = pre-clarification, V2.1 = purchase-variance. */
  methodologyVersion?: "v1-legacy" | "v2.0-legacy" | "v2.1-purchase-variance";
  recoverableMarginAud?: number;
  recoverableBreakdown?: RecoverableBreakdownItem[];
  supplierRecommendations?: SupplierRecommendation[];
  healthcheck?: HealthcheckAlert[];
  whatIfSuggestions?: string[];
  potentialSavingsAud: number;
  // V2.0 snapshots may still carry legacy waste aliases; normalize maps them.
  totalWaste_kg?: number | null;
  totalWastePct?: number | null;
  totalWasteAud?: number | null;
  wasteFlags?: WasteAlert[];
}

export type AnyWeeklyMetrics = WeeklyMetricsV1 | WeeklyMetricsV2;
export type WeeklyMetricsJSON = WeeklyMetricsV2;
