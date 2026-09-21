// src/domain/chef-actions/verifyChefActions.ts
// Kitchen CFO AI-v2 — Chef Control Loop: week N+1 outcome verification
//
// DEPRECATED causal rule: spend movement alone used to conclude "action worked".
// That conclusion is removed. Spend comparison is kept as an OBSERVATION via
// observeSpendMovement() in outcomeAssessment.ts; attributable benefit requires
// an explicit methodology (price-change-v1). This module now delegates and
// maps observations back to the legacy VerifiedOutcome shape for readers of
// old snapshots. New code must use outcomeAssessment.ts directly.
//
// Pure function: no Prisma, no I/O. Money math via decimal.js.

import Decimal from "decimal.js";
import {
  observeSpendMovement,
  type OutcomeAssessmentStatus,
} from "@/domain/chef-actions/outcomeAssessment";

export type VerifiedOutcome = "improved" | "unchanged" | "worsened";

/** Spend must move by more than this (AUD) to count as improved/worsened. */
export const VERIFY_DELTA_THRESHOLD_AUD = 20;

export interface VerificationResult {
  outcome: VerifiedOutcome;
  /** priorSpend - currentSpend. Positive = money saved. */
  deltaAud: number;
  note: string;
  /** New assessment status; attributableBenefitAud is always null here (legacy methodology). */
  assessmentStatus: OutcomeAssessmentStatus;
}

function formatDelta(delta: Decimal): string {
  return `$${delta.abs().toFixed(0)}`;
}

const OBSERVED_TO_LEGACY: Record<OutcomeAssessmentStatus, VerifiedOutcome | null> = {
  OBSERVED_IMPROVEMENT: "improved",
  OBSERVED_DETERIORATION: "worsened",
  NO_OBSERVED_IMPROVEMENT: "unchanged",
  INSUFFICIENT_EVIDENCE: null,
  NOT_EVALUATED: null,
  ATTRIBUTABLE_BENEFIT: "improved",
};

/**
 * @deprecated Use observeSpendMovement(). Kept for legacy snapshot readers.
 * Maps the observation to the old outcome shape; never claims causation.
 * Returns null when even an observation is unsupported (missing spend).
 * NOTE: INSUFFICIENT_EVIDENCE due to volume effects still yields an
 * observation record upstream — this legacy shape returns null only for
 * missing spend so old callers keep their null contract.
 */
export function verifyActionOutcome(
  priorSpendAud: number | null | undefined,
  currentSpendAud: number | null | undefined,
  ingredientName?: string | null,
): VerificationResult | null {
  if (priorSpendAud == null || currentSpendAud == null) return null;

  const observation = observeSpendMovement({ priorSpendAud, currentSpendAud, ingredientName });
  const legacy = OBSERVED_TO_LEGACY[observation.status];
  if (legacy == null) {
    // Volume-confounded or otherwise unattributable: legacy callers see the
    // raw delta as "unchanged" with an honest note (no causal claim).
    const delta = new Decimal(priorSpendAud).minus(currentSpendAud).toDecimalPlaces(2);
    return {
      outcome: "unchanged",
      deltaAud: delta.toNumber(),
      note: observation.reason,
      assessmentStatus: observation.status,
    };
  }

  const delta = new Decimal(priorSpendAud).minus(currentSpendAud).toDecimalPlaces(2);
  const name = ingredientName?.trim() || "Spend";
  void name;
  void formatDelta;
  return {
    outcome: legacy,
    deltaAud: observation.observedDeltaAud ?? delta.toNumber(),
    note: observation.reason,
    assessmentStatus: observation.status,
  };
}
