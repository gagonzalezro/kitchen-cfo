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
  /** Total purchased qty per ingredient this week (AP units) */
  purchasedByIngredient: Map<string, Decimal>;
  /** Expected AP consumption from recipes × sales — already converted from EP via yield. */
  expectedConsumption: Map<string, Decimal>;
  /** Threshold: flag if unexplained loss > this fraction of purchased. Default 0.05 (5%). */
  thresholdPct?: number;
}

/**
 * Detects unexplained prep loss per ingredient.
 * Compares AP quantities: how much was purchased vs how much AP the recipes needed.
 * expectedConsumption is already in AP units (engine computed: EP / (yieldPct/100)).
 * unexplainedQty = purchasedAP - theoreticalAP
 * If unexplained < 0: the kitchen used more AP than purchased (impossible → data gap, skip).
 * If unexplained > threshold: more was purchased than recipes needed → waste or prep loss.
 */
export function detectPrepLoss(input: PrepLossInput): PrepLossSignal[] {
  const threshold = input.thresholdPct ?? 5;
  const results: PrepLossSignal[] = [];

  for (const ing of input.ingredients) {
    const purchased = input.purchasedByIngredient.get(ing.id);
    if (!purchased || purchased.isZero()) continue;

    const consumed = input.expectedConsumption.get(ing.id);
    if (!consumed || consumed.isZero()) continue;

    // consumed is already in AP units — use directly as the theoretical AP need
    const theoreticalAP = consumed;
    // Unexplained = purchased AP minus what recipes needed in AP
    const unexplained = purchased.minus(theoreticalAP);

    // Only flag when purchased > theoreticalAP (more was bought than recipes needed)
    if (unexplained.isNegative() || unexplained.isZero()) continue;

    const lossPct = unexplained.div(purchased).mul(100);
    if (lossPct.lessThan(threshold)) continue;

    const impact = unexplained.mul(ing.currentPriceAP);

    results.push({
      ingredientName: ing.name,
      ingredientId: ing.id,
      purchasedQty: purchased.toDecimalPlaces(2).toNumber(),
      expectedUsableQty: theoreticalAP.toDecimalPlaces(2).toNumber(),
      observedConsumedQty: consumed.toDecimalPlaces(2).toNumber(),
      unexplainedQty: unexplained.toDecimalPlaces(2).toNumber(),
      estimatedImpactAud: impact.toDecimalPlaces(2).toNumber(),
      reason: `${ing.name}: ${unexplained.toFixed(1)} units excess beyond recipe needs (yield ${ing.yieldPct}%). Estimated cost: $${impact.toFixed(2)}.`,
    });
  }

  results.sort((a, b) => b.estimatedImpactAud - a.estimatedImpactAud);
  return results;
}
