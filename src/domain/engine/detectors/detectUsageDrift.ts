// src/domain/engine/detectors/detectUsageDrift.ts
// Kitchen CFO AI-v2 — Usage Drift Detector
// Works in RECIPE_LIGHT + FULL_VARIANCE (needs recipe baseline).
// Compares actual purchased qty vs expected consumption from recipes × sales.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import { RULES } from "@/domain/config/rules";
import type { UsageVarianceDetail } from "@/domain/types";

export interface UsageDriftInput {
  /** Expected AP consumption per ingredient from recipes × sales (Map<ingredientId, qty>) */
  expectedConsumption: Map<string, Decimal>;
  /** Actual purchased qty per ingredient this week */
  actualPurchases: Map<string, { qty: Decimal; cost: Decimal; name: string }>;
  /** Threshold % — flag if |delta| > this. Default 15%. */
  thresholdPct?: number;
}

/**
 * Detects ingredients where actual usage deviates significantly from recipe-predicted consumption.
 * Positive delta = using more than expected (over-portioning or waste).
 * Negative delta = using less (good efficiency or under-purchasing).
 */
export function detectUsageDrift(input: UsageDriftInput): UsageVarianceDetail[] {
  const threshold = input.thresholdPct ?? 15;
  const results: UsageVarianceDetail[] = [];

  for (const [ingId, expectedQty] of input.expectedConsumption) {
    if (
      expectedQty.isZero() ||
      expectedQty.abs().lessThan(RULES.USAGE_DRIFT_MIN_EXPECTED_QTY)
    ) {
      continue;
    }

    const actual = input.actualPurchases.get(ingId);
    if (!actual || actual.qty.isZero()) continue;

    const deltaPct = actual.qty.minus(expectedQty).div(expectedQty).mul(100);

    if (deltaPct.abs().lessThan(threshold)) continue;

    // Impact = excess qty × unit cost
    const unitCost = actual.cost.div(actual.qty);
    const excessQty = actual.qty.minus(expectedQty);
    const impactAud = excessQty.mul(unitCost);

    results.push({
      ingredientName: actual.name,
      ingredientId: ingId,
      expectedUsage: expectedQty.toDecimalPlaces(2).toNumber(),
      actualUsage: actual.qty.toDecimalPlaces(2).toNumber(),
      usageDeltaPct: deltaPct.toDecimalPlaces(1).toNumber(),
      impactAud: impactAud.toDecimalPlaces(2).toNumber(),
    });
  }

  results.sort((a, b) => Math.abs(b.impactAud) - Math.abs(a.impactAud));
  return results;
}
