// src/domain/engine/computeDCI.ts
// Kitchen CFO AI-v2 — Data Confidence Index (Weighted Score)
// Extracted from calculateWeeklyMetrics for reuse and testability.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import type { EngineMode, MetricConfidenceMap, MetricConfidence } from "@/domain/types";
import { RULES } from "@/domain/config/rules";

export interface DCIResult {
  level: "HIGH" | "MEDIUM" | "LOW";
  score: number;           // 0-100, weighted percentage
  reasons: string[];
  purchaseCoverage: number;
}

export interface DCIInput {
  salesDays: number;
  purchasedIngredientCount: number;
  totalActiveIngredients: number;
  recipeCoveragePct: number;
}

/**
 * Computes the weighted DCI score.
 * Weights: sales (40%) + purchases (35%) + recipes (25%)
 */
export function computeDCI(input: DCIInput): DCIResult {
  const { salesDays, purchasedIngredientCount, totalActiveIngredients, recipeCoveragePct } = input;

  if (![salesDays, purchasedIngredientCount, totalActiveIngredients, recipeCoveragePct].every(Number.isFinite)) {
    return {
      level: "LOW",
      score: 0,
      purchaseCoverage: 0,
      reasons: ["Data confidence unavailable: non-finite input"],
    };
  }

  // Keep malformed callers from producing impossible confidence percentages.
  const boundedSalesDays = Math.min(7, Math.max(0, salesDays));
  const boundedTotalIngredients = Math.max(0, totalActiveIngredients);
  const boundedPurchasedCount = Math.min(
    boundedTotalIngredients,
    Math.max(0, purchasedIngredientCount),
  );
  const boundedRecipeCoveragePct = Math.min(100, Math.max(0, recipeCoveragePct));

  const salesCoverage = new Decimal(boundedSalesDays).div(7).mul(100)
    .toDecimalPlaces(1).toNumber();

  const purchaseCoverage =
    boundedTotalIngredients > 0
      ? new Decimal(boundedPurchasedCount)
          .div(boundedTotalIngredients)
          .mul(100)
          .toDecimalPlaces(1)
          .toNumber()
      : 0;

  const score = new Decimal(salesCoverage).mul(RULES.DCI_WEIGHT_SALES)
    .plus(new Decimal(purchaseCoverage).mul(RULES.DCI_WEIGHT_PURCHASES))
    .plus(new Decimal(boundedRecipeCoveragePct).mul(RULES.DCI_WEIGHT_RECIPES))
    .div(100)
    .toDecimalPlaces(1)
    .toNumber();

  let level: "HIGH" | "MEDIUM" | "LOW";
  if (score >= RULES.DCI_SCORE_HIGH) {
    level = "HIGH";
  } else if (score >= RULES.DCI_SCORE_MEDIUM) {
    level = "MEDIUM";
  } else {
    level = "LOW";
  }

  const reasons: string[] = [];
  if (salesCoverage < 100) {
    reasons.push(`Sales data covers ${boundedSalesDays}/7 days`);
  }
  if (purchaseCoverage < 100) {
    reasons.push(
      `Purchase data covers ${boundedPurchasedCount}/${boundedTotalIngredients} ingredients (${purchaseCoverage}%)`
    );
  }
  if (boundedRecipeCoveragePct < 100) {
    reasons.push(`Recipe coverage at ${boundedRecipeCoveragePct.toFixed(0)}%`);
  }

  return { level, score, reasons, purchaseCoverage };
}

/**
 * Builds per-metric confidence map based on engine mode and data quality.
 */
export function buildConfidenceMap(
  engineMode: EngineMode,
  dciLevel: "HIGH" | "MEDIUM" | "LOW",
  purchaseCoveragePct: number,
  hasPriorWeek: boolean,
): MetricConfidenceMap {
  const purchaseConfidence: MetricConfidence =
    purchaseCoveragePct >= 70 ? "HIGH" : purchaseCoveragePct >= 40 ? "MEDIUM" : "LOW";

  if (engineMode === "INGREDIENT_INTELLIGENCE") {
    return {
      foodCostTheoretical: "UNAVAILABLE",
      foodCostReal: purchaseConfidence,
      variance: "UNAVAILABLE",
      waste: "UNAVAILABLE",
      marginKillers: "UNAVAILABLE",
      recoverableMargin: "UNAVAILABLE",
      trend: hasPriorWeek ? "MEDIUM" : "UNAVAILABLE",
    };
  }

  if (engineMode === "RECIPE_LIGHT") {
    return {
      foodCostTheoretical: "MEDIUM",
      foodCostReal: purchaseConfidence,
      variance: "MEDIUM",
      waste: purchaseCoveragePct >= 70 ? "MEDIUM" : "LOW",
      marginKillers: "MEDIUM",
      recoverableMargin: "LOW",
      trend: hasPriorWeek ? "MEDIUM" : "UNAVAILABLE",
    };
  }

  // FULL_VARIANCE
  return {
    foodCostTheoretical: dciLevel === "LOW" ? "MEDIUM" : "HIGH",
    foodCostReal: purchaseConfidence,
    variance: dciLevel === "LOW" ? "MEDIUM" : "HIGH",
    waste: purchaseCoveragePct >= 70 ? "HIGH" : "LOW",
    marginKillers: dciLevel === "LOW" ? "MEDIUM" : "HIGH",
    recoverableMargin: dciLevel === "LOW" ? "MEDIUM" : "HIGH",
    trend: hasPriorWeek ? (dciLevel === "LOW" ? "MEDIUM" : "HIGH") : "UNAVAILABLE",
  };
}
