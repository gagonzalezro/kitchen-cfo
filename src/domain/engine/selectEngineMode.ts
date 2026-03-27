// src/domain/engine/selectEngineMode.ts
// Kitchen CFO AI-v2 — Engine Mode Selection
// Auto-selects engine mode based on data quality. Pure, no I/O.
// D-MM-1: Engine mode is auto-selected, not user-configurable.

import type { EngineMode } from "@/domain/types";
import { RULES } from "@/domain/config/rules";

export interface ModeSelectionInput {
  recipeCoveragePct: number;    // mappedRevenue / totalRevenue * 100
}

/**
 * Auto-selects the engine mode based on data quality.
 * - FULL_VARIANCE:            recipeCoverage >= 80%
 * - RECIPE_LIGHT:             recipeCoverage 40-79%
 * - INGREDIENT_INTELLIGENCE:  recipeCoverage < 40%
 */
export function selectEngineMode(input: ModeSelectionInput): EngineMode {
  if (input.recipeCoveragePct >= RULES.MODE_RECIPE_COVERAGE_FULL) {
    return "FULL_VARIANCE";
  }
  if (input.recipeCoveragePct >= RULES.MODE_RECIPE_COVERAGE_LIGHT) {
    return "RECIPE_LIGHT";
  }
  return "INGREDIENT_INTELLIGENCE";
}
