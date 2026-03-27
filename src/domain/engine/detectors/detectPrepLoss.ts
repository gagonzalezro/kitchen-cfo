// src/domain/engine/detectors/detectPrepLoss.ts
// Kitchen CFO AI-v2 — Prep Loss Signal Detector (V1.2)
// Works in FULL_VARIANCE only (needs yields).
// Detects unexplained loss during prep: purchased × yield vs consumed.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import type { PrepLossSignal } from "@/domain/types";

export interface PrepLossInput {
  ingredients: {
    id: string;
    name: string;
    yieldPct: number;
    currentPriceAP: number;
  }[];
  /** Total purchased qty per ingredient this week */
  purchasedByIngredient: Map<string, Decimal>;
  /** Expected consumption from recipes × sales (AP qty) */
  expectedConsumption: Map<string, Decimal>;
  /** Threshold: flag if unexplained loss > this fraction of purchased. Default 0.05 (5%). */
  thresholdPct?: number;
}

/**
 * Detects unexplained prep loss per ingredient.
 * unexplainedQty = observedConsumed - expectedUsable
 * where expectedUsable = purchased × (yieldPct / 100)
 * and observedConsumed = theoretical from recipes (what SHOULD have been used)
 * If unexplained > threshold: the kitchen is losing more than yield predicts.
 */
export function detectPrepLoss(input: PrepLossInput): PrepLossSignal[] {
  const threshold = input.thresholdPct ?? 5;
  const results: PrepLossSignal[] = [];

  for (const ing of input.ingredients) {
    const purchased = input.purchasedByIngredient.get(ing.id);
    if (!purchased || purchased.isZero()) continue;

    const consumed = input.expectedConsumption.get(ing.id);
    if (!consumed || consumed.isZero()) continue;

    const expectedUsable = purchased.mul(ing.yieldPct).div(100);
    const unexplained = consumed.minus(expectedUsable);

    // Only flag when consumed > expectedUsable (more was used than yield should allow)
    if (unexplained.isNegative() || unexplained.isZero()) continue;

    const lossPct = unexplained.div(purchased).mul(100);
    if (lossPct.lessThan(threshold)) continue;

    const impact = unexplained.mul(ing.currentPriceAP);

    results.push({
      ingredientName: ing.name,
      ingredientId: ing.id,
      purchasedQty: purchased.toDecimalPlaces(2).toNumber(),
      expectedUsableQty: expectedUsable.toDecimalPlaces(2).toNumber(),
      observedConsumedQty: consumed.toDecimalPlaces(2).toNumber(),
      unexplainedQty: unexplained.toDecimalPlaces(2).toNumber(),
      estimatedImpactAud: impact.toDecimalPlaces(2).toNumber(),
      reason: `${ing.name}: ${unexplained.toFixed(1)} units lost beyond expected yield (${ing.yieldPct}%). Estimated cost: $${impact.toFixed(2)}.`,
    });
  }

  results.sort((a, b) => b.estimatedImpactAud - a.estimatedImpactAud);
  return results;
}
