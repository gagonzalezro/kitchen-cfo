// src/domain/prep/validateRecipeCoverage.ts
// Kitchen CFO AI-v2 — Recipe Coverage Validation
// recipeCoveragePct = mappedRevenue / totalRevenue * 100
// Gates the engine execution per frozen coverage thresholds.

import { Decimal } from "decimal.js";
import { RULES } from "@/domain/config/rules";

export type CoverageStatus = "ABORT" | "LOW" | "WARNING" | "NORMAL";

export interface RecipeCoverageResult {
  recipeCoveragePct: number;
  status: CoverageStatus;
  reason?: string;
}

/**
 * Computes recipe coverage and determines if the engine can run.
 * @param mappedRevenue - Revenue from sales lines that have recipe mappings
 * @param totalRevenue  - Total sales revenue for the period
 */
export function validateRecipeCoverage(
  mappedRevenue: number,
  totalRevenue: number
): RecipeCoverageResult {
  if (totalRevenue <= 0) {
    return {
      recipeCoveragePct: 0,
      status: "ABORT",
      reason: "Total revenue is zero or negative. Cannot compute recipe coverage.",
    };
  }

  const pct = new Decimal(mappedRevenue)
    .div(totalRevenue)
    .mul(100)
    .toDecimalPlaces(1)
    .toNumber();

  if (pct < RULES.RECIPE_COVERAGE_ABORT_PCT) {
    return {
      recipeCoveragePct: pct,
      status: "ABORT",
      reason: `Recipe coverage ${pct}% is below ${RULES.RECIPE_COVERAGE_ABORT_PCT}% minimum. Map more POS items to recipes before generating a report.`,
    };
  }

  if (pct < RULES.RECIPE_COVERAGE_LOW_PCT) {
    return {
      recipeCoveragePct: pct,
      status: "LOW",
      reason: `Recipe coverage ${pct}% is low (${RULES.RECIPE_COVERAGE_ABORT_PCT}–${RULES.RECIPE_COVERAGE_LOW_PCT - 1}%). DCI forced to LOW. Results are partial estimates only.`,
    };
  }

  if (pct < RULES.RECIPE_COVERAGE_WARNING_PCT) {
    return {
      recipeCoveragePct: pct,
      status: "WARNING",
      reason: `Recipe coverage ${pct}% is below ideal (${RULES.RECIPE_COVERAGE_WARNING_PCT}%). Some items are unmapped. Results may understate food cost.`,
    };
  }

  return {
    recipeCoveragePct: pct,
    status: "NORMAL",
  };
}
