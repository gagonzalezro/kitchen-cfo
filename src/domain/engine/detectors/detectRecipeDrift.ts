// src/domain/engine/detectors/detectRecipeDrift.ts
// Kitchen CFO AI-v2 — Recipe Drift Detector
// Works in RECIPE_LIGHT + FULL_VARIANCE.
// D-MM-7: Requires 3+ consecutive weeks of same-direction variance to flag.
// D-MM-3: No auto-correction — system suggests, human decides.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import type { RecipeDriftFlag } from "@/domain/types";

export interface RecipeDriftInput {
  /**
   * Per-ingredient history: ingredient ID → array of { expected, actual } per week.
   * Ordered newest-first: [currentWeek, priorWeek1, priorWeek2, ...].
   */
  ingredientHistory: Map<string, {
    name: string;
    recipeUsagePerServing: number | null; // null = no recipe
    weeks: { expectedQty: number; actualQty: number }[];
  }>;
  /** Minimum consecutive weeks in same direction to flag. Default 3 (D-MM-7). */
  minConsecutiveWeeks?: number;
}

/**
 * Detects ingredients where observed usage consistently exceeds recipe portion
 * for N+ consecutive weeks, suggesting the recipe is outdated.
 */
export function detectRecipeDrift(input: RecipeDriftInput): RecipeDriftFlag[] {
  const minWeeks = input.minConsecutiveWeeks ?? 3;
  const results: RecipeDriftFlag[] = [];

  for (const [ingId, data] of input.ingredientHistory) {
    if (data.weeks.length < minWeeks) continue;

    // Check for consecutive OVER pattern (actual > expected by >10%)
    let consecutiveOver = 0;
    const observedPortions: number[] = [];

    for (const week of data.weeks) {
      if (week.expectedQty <= 0) break;
      const ratio = week.actualQty / week.expectedQty;
      if (ratio > 1.10) {
        consecutiveOver++;
        observedPortions.push(week.actualQty);
      } else {
        break;
      }
    }

    if (consecutiveOver >= minWeeks) {
      // Median of observed portions as suggested baseline
      const sorted = [...observedPortions].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;

      const latestExpected = data.weeks[0].expectedQty;
      const latestActual = data.weeks[0].actualQty;
      const driftPct = latestExpected > 0
        ? new Decimal(latestActual).minus(latestExpected).div(latestExpected).mul(100).toDecimalPlaces(1).toNumber()
        : null;

      results.push({
        ingredientName: data.name,
        ingredientId: ingId,
        recipeUsage: data.recipeUsagePerServing,
        observedUsage: new Decimal(median).toDecimalPlaces(2).toNumber(),
        driftPct,
        suggestedBaseline: new Decimal(median).toDecimalPlaces(2).toNumber(),
        reason: `Observed usage exceeds recipe for ${consecutiveOver} consecutive weeks. Median observed: ${median.toFixed(2)}. Consider updating the recipe or investigating portioning.`,
      });
    }
  }

  return results;
}
