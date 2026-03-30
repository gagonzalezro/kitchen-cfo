// src/domain/engine/detectors/detectPriceVariance.ts
// Kitchen CFO AI-v2 — Price Variance Detector
// Works in ALL engine modes (only needs purchases).
// Compares this week's baseUnitCost vs previous purchase baseUnitCost.
// D-MM-5: Uses previous purchase price, NOT Ingredient.currentPriceAP.
// Pure, no I/O.

import { Decimal } from "decimal.js";
import type { PriceVarianceDetail } from "@/domain/types";
import { RULES } from "@/domain/config/rules";

export interface PriceVarianceInput {
  /** This week's purchases aggregated by ingredient */
  currentPurchases: Map<string, { qty: Decimal; cost: Decimal; name: string }>;
  /** Previous week's purchases aggregated by ingredient */
  previousPurchases: Map<string, { qty: Decimal; cost: Decimal }>;
}

/**
 * Detects ingredients where the unit cost changed significantly vs prior week.
 * Only flags if |priceDeltaPct| > PRICE_VARIANCE_THRESHOLD_PCT (5%).
 */
export function detectPriceVariance(input: PriceVarianceInput): PriceVarianceDetail[] {
  const results: PriceVarianceDetail[] = [];

  for (const [ingId, curr] of input.currentPurchases) {
    if (curr.qty.isZero()) continue;

    const prev = input.previousPurchases.get(ingId);
    if (!prev || prev.qty.isZero()) continue;

    const currentUnitCost = curr.cost.div(curr.qty);
    const previousUnitCost = prev.cost.div(prev.qty);

    if (previousUnitCost.isZero()) continue;

    // Skip if previous price looks like a bad placeholder (< $0.10/unit)
    // Prevents absurd % changes when an ingredient was first imported with a near-zero price
    if (previousUnitCost.lessThan(0.1)) continue;

    const priceDelta = currentUnitCost.minus(previousUnitCost);
    const priceDeltaPct = priceDelta.div(previousUnitCost).mul(100);

    if (priceDeltaPct.abs().lessThan(RULES.PRICE_VARIANCE_THRESHOLD_PCT)) continue;

    const impactAud = priceDelta.mul(curr.qty);

    results.push({
      ingredientName: curr.name,
      ingredientId: ingId,
      expectedPrice: previousUnitCost.toDecimalPlaces(4).toNumber(),
      actualPrice: currentUnitCost.toDecimalPlaces(4).toNumber(),
      priceDeltaPct: priceDeltaPct.toDecimalPlaces(1).toNumber(),
      impactAud: impactAud.toDecimalPlaces(2).toNumber(),
    });
  }

  // Sort by absolute impact descending
  results.sort((a, b) => Math.abs(b.impactAud) - Math.abs(a.impactAud));
  return results;
}
