// src/domain/finance/computeRecoverableMargin.ts
// Kitchen CFO AI-v2 — Recoverable Margin Calculation
// Pure deterministic. No I/O. No LLM.
// Recovery rates: Price 80%, Usage 70%, Unexplained 30%

import { Decimal } from "decimal.js";
import { RULES } from "@/domain/config/rules";

export interface RecoverableMarginInput {
  totalPriceVarianceAud: number;    // from variance decomposition
  totalUsageVarianceAud: number;    // from variance decomposition
  totalUnexplainedVarianceAud: number; // from variance decomposition (unexplained)
  purchaseCoverageIsLow: boolean;   // suppress if DCI purchase coverage LOW
}

export interface RecoverableMarginResult {
  recoverableFromPriceAud: number;        // price variance × 80%
  recoverableFromUsageAud: number;        // usage variance × 70%
  recoverableFromUnexplainedAud: number;  // unexplained × 30%
  totalRecoverableAud: number;            // sum of above
  recoverableBreakdown: Array<{
    source: "price" | "usage" | "unexplained";
    amountAud: number;
    recoveryRate: number;
    recoverableAud: number;
  }>;
}

/**
 * Computes the recoverable margin from the three variance sources.
 * Only counts positive variances (losses, not gains).
 * If purchase coverage is LOW, suppress unexplained claims (unreliable data).
 * Unexplained variance may contain: waste, stock changes, measurement errors, recipe gaps.
 * Recovery rate for unexplained is deliberately lower (30%) with explicit caveat.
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
  const unexplainedPositive = new Decimal(Math.max(0, input.totalUnexplainedVarianceAud));

  const recoverableFromPrice = priceVarPositive.mul(
    RULES.RECOVERY_RATE_PRICE
  );
  const recoverableFromUsage = usageVarPositive.mul(
    RULES.RECOVERY_RATE_USAGE
  );
  // Suppress unexplained claims if purchase coverage is too low to be reliable
  const recoverableFromUnexplained = input.purchaseCoverageIsLow
    ? new Decimal(0)
    : unexplainedPositive.mul(RULES.RECOVERY_RATE_UNEXPLAINED);

  const total = recoverableFromPrice
    .plus(recoverableFromUsage)
    .plus(recoverableFromUnexplained);

  return {
    recoverableFromPriceAud: recoverableFromPrice
      .toDecimalPlaces(2)
      .toNumber(),
    recoverableFromUsageAud: recoverableFromUsage
      .toDecimalPlaces(2)
      .toNumber(),
    recoverableFromUnexplainedAud: recoverableFromUnexplained
      .toDecimalPlaces(2)
      .toNumber(),
    totalRecoverableAud: total.toDecimalPlaces(2).toNumber(),
    recoverableBreakdown: [
      {
        source: "price" as const,
        amountAud: priceVarPositive.toDecimalPlaces(2).toNumber(),
        recoveryRate: RULES.RECOVERY_RATE_PRICE,
        recoverableAud: recoverableFromPrice.toDecimalPlaces(2).toNumber(),
      },
      {
        source: "usage" as const,
        amountAud: usageVarPositive.toDecimalPlaces(2).toNumber(),
        recoveryRate: RULES.RECOVERY_RATE_USAGE,
        recoverableAud: recoverableFromUsage.toDecimalPlaces(2).toNumber(),
      },
      {
        source: "unexplained" as const,
        amountAud: unexplainedPositive.toDecimalPlaces(2).toNumber(),
        recoveryRate: RULES.RECOVERY_RATE_UNEXPLAINED,
        recoverableAud: recoverableFromUnexplained.toDecimalPlaces(2).toNumber(),
      },
    ].filter((item) => item.amountAud > 0 || item.recoverableAud > 0),
  };
}
