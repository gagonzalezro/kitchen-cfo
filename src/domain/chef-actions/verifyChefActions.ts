// src/domain/chef-actions/verifyChefActions.ts
// Kitchen CFO AI-v2 — Chef Control Loop: week N+1 outcome verification
//
// Compares an action's ingredient spend in week N vs week N+1 and classifies
// the outcome. Pure function: no Prisma, no I/O. Money math via decimal.js
// (P1 Financial Precision).

import Decimal from "decimal.js";

export type VerifiedOutcome = "improved" | "unchanged" | "worsened";

/** Spend must move by more than this (AUD) to count as improved/worsened. */
export const VERIFY_DELTA_THRESHOLD_AUD = 20;

export interface VerificationResult {
  outcome: VerifiedOutcome;
  /** priorSpend - currentSpend. Positive = money saved. */
  deltaAud: number;
  note: string;
}

function formatDelta(delta: Decimal): string {
  return `$${delta.abs().toFixed(0)}`;
}

export function verifyActionOutcome(
  priorSpendAud: number | null | undefined,
  currentSpendAud: number | null | undefined,
  ingredientName?: string | null,
): VerificationResult | null {
  if (priorSpendAud == null || currentSpendAud == null) return null;

  const delta = new Decimal(priorSpendAud).minus(currentSpendAud).toDecimalPlaces(2);
  const name = ingredientName?.trim() || "Spend";

  if (delta.greaterThan(VERIFY_DELTA_THRESHOLD_AUD)) {
    return {
      outcome: "improved",
      deltaAud: delta.toNumber(),
      note: `Down ${formatDelta(delta)} vs last week — action worked.`,
    };
  }
  if (delta.lessThan(-VERIFY_DELTA_THRESHOLD_AUD)) {
    return {
      outcome: "worsened",
      deltaAud: delta.toNumber(),
      note: `${name} still $${new Decimal(currentSpendAud).toFixed(0)} — issue persists, repeat with more attention.`,
    };
  }
  return {
    outcome: "unchanged",
    deltaAud: delta.toNumber(),
    note: `${name} steady at $${new Decimal(currentSpendAud).toFixed(0)} — monitor next week.`,
  };
}
