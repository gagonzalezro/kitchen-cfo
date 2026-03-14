// src/domain/types.ts
// Kitchen CFO AI-v2 — WeeklyMetricsJSON Contract
// This is the contract between Domain Engine and Claude API.
// Domain Engine PRODUCES this. Claude API RECEIVES this.
// WeeklyReport.metricsJson STORES this (immutable).

export interface WeeklyMetricsJSON {
  // — Metadata —
  restaurant: string;
  restaurantId: string;
  weekStart: string;    // ISO date YYYY-MM-DD
  weekEnd: string;      // ISO date YYYY-MM-DD
  currency: "AUD";
  generatedAt: string;  // ISO datetime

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

  // — Recipe Coverage —
  recipeCoveragePct: number;   // mappedRevenue / totalRevenue * 100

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

// — DCI Calculation Rules —
// Weighted score: sales (40%) + purchases (35%) + recipes (25%) = 0-100%
// HIGH:   score >= 85
// MEDIUM: score 60-84
// LOW:    score < 60
// G3 override: recipe coverage <60% forces LOW + caps score ≤59

// — Recipe Coverage Rules —
// ABORT   (<30%): Engine does not run. Report blocked.
// LOW   (30-59%): DCI forced to LOW. Partial report.
// WARNING (60-79%): Warning added. Engine runs normally.
// NORMAL  (>=80%): No warnings.
