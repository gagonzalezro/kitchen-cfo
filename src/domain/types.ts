// src/domain/types.ts
// Kitchen CFO AI-v2 — WeeklyMetricsJSON Contract
// This is the contract between Domain Engine and Claude API.
// Domain Engine PRODUCES this. Claude API RECEIVES this.
// WeeklyReport.metricsJson STORES this (immutable).

// — Engine Mode —
export type EngineMode =
  | "INGREDIENT_INTELLIGENCE"   // Level 1: sales + purchases only, no recipes
  | "RECIPE_LIGHT"              // Level 2: partial recipes (40-80% coverage)
  | "FULL_VARIANCE";            // Level 3: full recipes + conversions (>80%)

// — Per-Metric Confidence —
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

// — Price Variance Detail (all modes — only needs purchases) —
export interface PriceVarianceDetail {
  ingredientName: string;
  ingredientId: string;
  expectedPrice: number;   // previous week baseUnitCost
  actualPrice: number;     // this week baseUnitCost
  priceDeltaPct: number;
  impactAud: number;
}

// — Purchase Anomaly (all modes — needs 2+ weeks of purchase history) —
export interface PurchaseAnomaly {
  ingredientName: string;
  ingredientId: string;
  baselineQty: number;     // avg last N weeks
  actualQty: number;       // this week
  deltaPct: number;
  estimatedImpactAud: number;
  reason: string;
}

// — Usage Variance Detail (RECIPE_LIGHT + FULL_VARIANCE) —
export interface UsageVarianceDetail {
  ingredientName: string;
  ingredientId: string;
  expectedUsage: number;   // recipe-based or baseline-based
  actualUsage: number;     // from purchases
  usageDeltaPct: number;
  impactAud: number;
}

// — Recipe Drift Flag (RECIPE_LIGHT + FULL_VARIANCE, needs 3+ weeks) —
export interface RecipeDriftFlag {
  ingredientName: string;
  ingredientId: string;
  recipeUsage: number | null;
  observedUsage: number | null;
  driftPct: number | null;
  suggestedBaseline: number | null;
  reason: string;
}

// — Variance Breakdown (RECIPE_LIGHT + FULL_VARIANCE) —
export interface VarianceBreakdown {
  priceVarianceAud: number;
  usageVarianceAud: number;
  unexplainedAud: number;
}

// — Prep Loss Signal (FULL_VARIANCE, V1.2) —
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

export interface WeeklyMetricsJSON {
  // — Metadata —
  restaurant: string;
  restaurantId: string;
  weekStart: string;    // ISO date YYYY-MM-DD
  weekEnd: string;      // ISO date YYYY-MM-DD
  currency: "AUD";
  generatedAt: string;  // ISO datetime

  // — Engine Mode —
  engineMode: EngineMode;

  // — Revenue —
  salesTotal: number;      // AUD, 2 decimals
  salesDaysCount: number;  // 1-7, days with data
  salesLineCount: number;  // total line items

  // — Food Cost —
  foodCostTheoreticalAud: number;
  foodCostTheoreticalPct: number;
  foodCostRealAud: number;
  foodCostRealPct: number;
  foodCostTargetPct: number;

  // — Variance —
  variancePct: number;     // real - theoretical (positive = loss)
  varianceAud: number;     // real - theoretical in AUD
  varianceDirection: "OVER" | "UNDER" | "ON_TARGET";

  // — Waste Estimation —
  totalPurchasesAP_kg: number;
  totalTheoreticalAP_kg: number;
  totalWaste_kg: number;
  totalWastePct: number;
  totalWasteAud: number;

  // — Savings —
  weeklyTargetPct: number;
  potentialSavingsAud: number;

  // — Data Confidence Index —
  dci: "HIGH" | "MEDIUM" | "LOW";
  dciScore: number;              // 0-100, weighted percentage
  dciReasons: string[];
  dciSalesCoverage: number;    // days/7 * 100
  dciPurchaseCoverage: number; // purchased ingredients / total active * 100

  // — Per-Metric Confidence —
  confidence: MetricConfidenceMap;

  // — Recipe Coverage —
  recipeCoveragePct: number;   // mappedRevenue / totalRevenue * 100

  // — Hybrid Outputs (all modes) —
  estimatedLeakAud: number | null;

  // — Price Variance (all modes — only needs purchases) —
  priceVarianceDetails: PriceVarianceDetail[];

  // — Purchase Anomalies (all modes — needs 2+ weeks) —
  purchaseAnomalies: PurchaseAnomaly[];

  // — Usage Variance (RECIPE_LIGHT + FULL_VARIANCE) —
  usageVarianceDetails: UsageVarianceDetail[];

  // — Recipe Drift (RECIPE_LIGHT + FULL_VARIANCE, needs 3+ weeks) —
  recipeDriftFlags: RecipeDriftFlag[];

  // — Variance Breakdown (RECIPE_LIGHT + FULL_VARIANCE) —
  varianceBreakdown: VarianceBreakdown | null;

  // — Prep Loss Signals (FULL_VARIANCE only, V1.2) —
  prepLossSignals: PrepLossSignal[];

  // — Narrative Guardrails —
  narrativeNotes: string[];

  // — Top Alerts (sorted by impact AUD desc) —
  topMarginDrops: MarginDropAlert[];
  wasteFlags: WasteAlert[];

  // — Wins —
  wins: WinMetric[];

  // — Week-over-Week Trend (absent for first-ever report) —
  wowSalesChangePct?: number;    // % change in revenue vs prior week
  wowFoodCostPtChange?: number;  // percentage point change in real FC%
  wowVarianceAudChange?: number; // AUD change in variance vs prior week

  // — Chef Action Items (max 3, derived from engine findings) —
  suggestedChefActions: string[];

  // — Chef Control Loop (action follow-up from prior week) —
  actionFollowUp?: ActionFollowUp[];

  // — Per-Ingredient Breakdown —
  ingredientBreakdown: IngredientMetric[];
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

export interface WasteAlert {
  ingredientName: string;
  ingredientId: string;
  purchasedAP_kg: number;
  theoreticalAP_kg: number;
  differenceKg: number;
  wastePct: number;
  estimatedWasteAud: number;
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

// — Chef Control Loop — action follow-up from prior week —
export interface ActionFollowUp {
  action: string;              // the action from previous week
  ingredientName?: string;
  outcome: "improved" | "unchanged" | "worsened";
  deltaAud: number;            // positive = improved (saved), negative = worsened
  note: string;
}

// — DCI Calculation Rules —
// Weighted score: sales (40%) + purchases (35%) + recipes (25%) = 0-100%
// HIGH:   score >= 85
// MEDIUM: score 60-84
// LOW:    score < 60
// G3 override: recipe coverage <60% forces LOW + caps score ≤59

// — Engine Mode Selection Rules —
// if recipeCoveragePct < 40% OR posMappingCoveragePct < 40% → INGREDIENT_INTELLIGENCE
// if recipeCoveragePct 40-80% → RECIPE_LIGHT
// if recipeCoveragePct > 80% → FULL_VARIANCE

// — Recipe Coverage Rules —
// In FULL_VARIANCE: ABORT (<30%), LOW (30-59%), WARNING (60-79%), NORMAL (>=80%)
// In INGREDIENT_INTELLIGENCE: No recipe coverage requirement
// In RECIPE_LIGHT: Partial operation with coverage warnings
