// src/domain/engine/detectors/detectPurchaseAnomalies.ts
// Kitchen CFO AI-v2 — Purchase Anomaly Detector
// Works in ALL engine modes (only needs purchase history).
// Compares this week's purchase qty vs baseline (avg of prior weeks).
// D-MM-6: Requires minimum 2 weeks of data. First weeks = no anomalies.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import type { PurchaseAnomaly } from "@/domain/types";
import { RULES } from "@/domain/config/rules";

export interface PurchaseAnomalyInput {
  /** This week's purchases aggregated by ingredient */
  currentPurchases: Map<string, { qty: Decimal; cost: Decimal; name: string }>;
  /**
   * Prior weeks' purchases, newest first.
   * Each entry is a Map<ingredientId, { qty, cost }> for that week.
   */
  priorWeeksPurchases: Map<string, { qty: Decimal; cost: Decimal }>[];
}

/**
 * Detects ingredients with purchase quantities significantly above baseline.
 * Baseline = average qty over prior weeks (min 2 weeks required).
 * Flags if delta > PURCHASE_ANOMALY_THRESHOLD_PCT (30%).
 */
export function detectPurchaseAnomalies(input: PurchaseAnomalyInput): PurchaseAnomaly[] {
  if (input.priorWeeksPurchases.length < RULES.PURCHASE_ANOMALY_MIN_WEEKS) {
    return []; // Not enough history to establish baseline
  }

  const results: PurchaseAnomaly[] = [];

  for (const [ingId, curr] of input.currentPurchases) {
    if (curr.qty.isZero()) continue;

    // Build baseline from prior weeks
    let totalPriorQty = new Decimal(0);
    let weeksWithData = 0;

    for (const weekPurchases of input.priorWeeksPurchases) {
      const priorIng = weekPurchases.get(ingId);
      if (priorIng && priorIng.qty.greaterThan(0)) {
        totalPriorQty = totalPriorQty.plus(priorIng.qty);
        weeksWithData++;
      }
    }

    if (weeksWithData === 0) continue; // New ingredient, no baseline

    const baselineQty = totalPriorQty.div(weeksWithData);
    if (baselineQty.isZero()) continue;

    const deltaPct = curr.qty.minus(baselineQty).div(baselineQty).mul(100);

    if (deltaPct.lessThan(RULES.PURCHASE_ANOMALY_THRESHOLD_PCT)) continue;

    // Estimate impact: excess qty * current unit cost
    const unitCost = curr.cost.div(curr.qty);
    const excessQty = curr.qty.minus(baselineQty);
    const estimatedImpact = excessQty.mul(unitCost);

    const reason = `Purchase quantity ${deltaPct.toFixed(0)}% above ${weeksWithData}-week average — ${curr.qty.toFixed(1)} vs baseline ${baselineQty.toFixed(1)}`;

    results.push({
      ingredientName: curr.name,
      ingredientId: ingId,
      baselineQty: baselineQty.toDecimalPlaces(2).toNumber(),
      actualQty: curr.qty.toDecimalPlaces(2).toNumber(),
      deltaPct: deltaPct.toDecimalPlaces(1).toNumber(),
      estimatedImpactAud: estimatedImpact.toDecimalPlaces(2).toNumber(),
      reason,
    });
  }

  results.sort((a, b) => b.estimatedImpactAud - a.estimatedImpactAud);
  return results;
}
