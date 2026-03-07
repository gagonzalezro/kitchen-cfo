// src/domain/finance/computeRecoverableMargin.ts
// Kitchen CFO AI-v2 — Recoverable Margin Calculation
// Pure deterministic. No I/O. No LLM.
// Recovery rates: Price 80%, Usage 70%, Waste 50%

import { Decimal } from "decimal.js";
import { RULES } from "@/domain/config/rules";

export interface RecoverableMarginInput {
  totalPriceVarianceAud: number; // from variance decomposition
  totalUsageVarianceAud: number; // from variance decomposition
  totalWasteAud: number;         // from waste flags
  purchaseCoverageIsLow: boolean; // suppress if DCI purchase coverage LOW
}

export interface RecoverableMarginResult {
  recoverableFromPriceAud: number;  // price variance × 80%
  recoverableFromUsageAud: number;  // usage variance × 70%
  recoverableFromWasteAud: number;  // waste × 50%
  totalRecoverableAud: number;      // sum of above
}

/**
 * Computes the recoverable margin from the three variance sources.
 * Only counts positive variances (losses, not gains).
 * If purchase coverage is LOW, suppress waste claims (unreliable data).
 */
export function computeRecoverableMargin(
  input: RecoverableMarginInput
): RecoverableMarginResult {
  // Only recover from losses (positive variance = over budget)
  const priceVarPositive = new Decimal(
    Math.max(0, input.totalPriceVarianceAud)
  );
  const usageVarPositive = new Decimal(
    Math.max(0, input.totalUsageVarianceAud)
  );
  const wastePositive = new Decimal(Math.max(0, input.totalWasteAud));

  const recoverableFromPrice = priceVarPositive.mul(
    RULES.RECOVERY_RATE_PRICE
  );
  const recoverableFromUsage = usageVarPositive.mul(
    RULES.RECOVERY_RATE_USAGE
  );
  // Suppress waste claims if purchase coverage is too low to be reliable
  const recoverableFromWaste = input.purchaseCoverageIsLow
    ? new Decimal(0)
    : wastePositive.mul(RULES.RECOVERY_RATE_WASTE);

  const total = recoverableFromPrice
    .plus(recoverableFromUsage)
    .plus(recoverableFromWaste);

  return {
    recoverableFromPriceAud: recoverableFromPrice
      .toDecimalPlaces(2)
      .toNumber(),
    recoverableFromUsageAud: recoverableFromUsage
      .toDecimalPlaces(2)
      .toNumber(),
    recoverableFromWasteAud: recoverableFromWaste
      .toDecimalPlaces(2)
      .toNumber(),
    totalRecoverableAud: total.toDecimalPlaces(2).toNumber(),
  };
}
