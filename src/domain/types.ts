// src/domain/types.ts
// Kitchen CFO AI-v2 — WeeklyMetrics contract definitions.
// The engine persists V2. Read adapters normalize legacy V1 snapshots.

export type WeeklyMetricsContractVersion = "1.0" | "2.0";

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
  variancePct: number;
  varianceAud: number;
  varianceDirection: "OVER" | "UNDER" | "ON_TARGET";
  totalPurchasesAP_kg: number;
  totalTheoreticalAP_kg: number;
  totalPurchaseExcess_kg: number;
  totalPurchaseExcessPct: number;
  totalPurchaseExcessAud: number;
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
}

export interface WeeklyMetricsV2 extends WeeklyMetricsBase {
  contractVersion?: "2.0";
  recoverableMarginAud?: number;
  recoverableBreakdown?: RecoverableBreakdownItem[];
  supplierRecommendations?: SupplierRecommendation[];
  healthcheck?: HealthcheckAlert[];
  whatIfSuggestions?: string[];
  potentialSavingsAud: number;
}

export type AnyWeeklyMetrics = WeeklyMetricsV1 | WeeklyMetricsV2;
export type WeeklyMetricsJSON = WeeklyMetricsV2;
