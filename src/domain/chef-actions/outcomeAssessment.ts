// src/domain/chef-actions/outcomeAssessment.ts
// Kitchen CFO — Action outcome assessment (pure, no I/O).
// Separates EXECUTION (did the kitchen do it?) from OUTCOME (what happened,
// and can we attribute benefit?).
//
// Execution lives on ChefAction.status (PENDING/DONE/SKIPPED + legacy VERIFIED).
// Outcome lives on ActionOutcomeAssessment rows — one per evaluation, never
// overwritten. A re-evaluation creates a new record.
//
// Spend movement alone is an OBSERVATION, never proof the action worked:
// volume, mix and stock effects are unresolved without counts. Attributable
// benefit requires an explicit methodology (starting with price-change-v1).

import Decimal from "decimal.js";

/** Proposed execution lifecycle. Stored on ChefAction.status via legacy mapping. */
export type ActionExecutionStatus =
  | "PROPOSED"
  | "ACCEPTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type OutcomeAssessmentStatus =
  | "NOT_EVALUATED"
  | "INSUFFICIENT_EVIDENCE"
  | "OBSERVED_IMPROVEMENT"
  | "NO_OBSERVED_IMPROVEMENT"
  | "OBSERVED_DETERIORATION"
  | "ATTRIBUTABLE_BENEFIT";

export type OutcomeMethodologyType =
  | "legacy-spend-delta-v1"
  | "price-change-v1"
  | "usage-portioning-v1"
  | "waste-reduction-v1";

export const OUTCOME_METHODOLOGY_VERSION = "price-change-v1/2026-09-21";

export interface SpendObservationInput {
  priorSpendAud: number | null | undefined;
  currentSpendAud: number | null | undefined;
  /** Distinct sales days in prior week (for volume caveat). */
  priorSalesDays?: number | null;
  currentSalesDays?: number | null;
  priorSalesTotal?: number | null;
  currentSalesTotal?: number | null;
  ingredientName?: string | null;
}

export interface SpendObservation {
  status: OutcomeAssessmentStatus;
  /** Always null: spend movement alone never attributes benefit. */
  attributableBenefitAud: null;
  /** priorSpend - currentSpend. Positive = spent less (observation only). */
  observedDeltaAud: number | null;
  reason: string;
}

/** Spend must move by more than this (AUD) to count as observed movement. */
export const OBSERVED_DELTA_THRESHOLD_AUD = 20;

function formatDelta(delta: Decimal): string {
  return `$${delta.abs().toFixed(0)}`;
}

/**
 * Spend comparison as OBSERVATION only. Never concludes "action worked".
 * Returns INSUFFICIENT_EVIDENCE when data cannot support even an observation:
 * missing spend, or lower spend fully explained by lower sales volume.
 */
export function observeSpendMovement(input: SpendObservationInput): SpendObservation {
  const { priorSpendAud, currentSpendAud } = input;
  const name = input.ingredientName?.trim() || "Spend";

  if (priorSpendAud == null || currentSpendAud == null) {
    return {
      status: "INSUFFICIENT_EVIDENCE",
      attributableBenefitAud: null,
      observedDeltaAud: null,
      reason: "Spend changed, but volume and stock effects are unresolved",
    };
  }

  const delta = new Decimal(priorSpendAud).minus(currentSpendAud).toDecimalPlaces(2);

  // Lower spend with proportionally lower sales = volume effect, not improvement.
  if (
    delta.isPositive() &&
    input.priorSalesTotal != null &&
    input.currentSalesTotal != null &&
    input.priorSalesTotal > 0 &&
    input.currentSalesTotal > 0
  ) {
    const salesRatio = new Decimal(input.currentSalesTotal).div(input.priorSalesTotal);
    const spendRatio = new Decimal(currentSpendAud).div(priorSpendAud);
    // Spend fell at least as fast as sales → cannot separate volume from action.
    if (spendRatio.greaterThanOrEqualTo(salesRatio.minus(0.05))) {
      return {
        status: "INSUFFICIENT_EVIDENCE",
        attributableBenefitAud: null,
        observedDeltaAud: delta.toNumber(),
        reason:
          "Spend fell alongside sales — volume effect unresolved, cannot attribute improvement",
      };
    }
  }

  if (delta.greaterThan(OBSERVED_DELTA_THRESHOLD_AUD)) {
    return {
      status: "OBSERVED_IMPROVEMENT",
      attributableBenefitAud: null,
      observedDeltaAud: delta.toNumber(),
      reason: `Down ${formatDelta(delta)} vs last week (observed movement, not attributed benefit).`,
    };
  }
  if (delta.lessThan(-OBSERVED_DELTA_THRESHOLD_AUD)) {
    return {
      status: "OBSERVED_DETERIORATION",
      attributableBenefitAud: null,
      observedDeltaAud: delta.toNumber(),
      reason: `${name} still $${new Decimal(currentSpendAud).toFixed(0)} — issue persists, repeat with more attention.`,
    };
  }
  return {
    status: "NO_OBSERVED_IMPROVEMENT",
    attributableBenefitAud: null,
    observedDeltaAud: delta.toNumber(),
    reason: `${name} steady at $${new Decimal(currentSpendAud).toFixed(0)} — monitor next week.`,
  };
}

// ─── Price-change methodology (v1) ───

export interface PriceChangeAssessmentInput {
  ingredientId: string;
  ingredientName: string;
  /** Normalized unit must match (e.g. KG vs KG). */
  baselineUnit: string;
  currentUnit: string;
  baselinePriceAP: number;
  currentPriceAP: number;
  /** Explicit baseline window label, e.g. "2026-03-02–2026-03-08". */
  baselineLabel: string;
  /** Verified new price (invoice-checked). */
  priceVerified: boolean;
  /** Eligible qty in the evaluated period (normalized base units). */
  eligibleQtyAP: number;
  /** Were conditions comparable (same pack, supplier terms, volume band)? */
  conditionsComparable: boolean;
  limitation?: string | null;
}

export interface PriceChangeAssessment {
  status: OutcomeAssessmentStatus;
  attributableBenefitAud: number | null;
  observedDeltaAud: number;
  methodology: OutcomeMethodologyType;
  limitations: string[];
}

/**
 * Minimal attributable-benefit methodology: price change on the SAME product
 * and normalized unit, with explicit baseline, verified new price, eligible
 * qty and comparable conditions. Result is an ESTIMATE against that baseline.
 * Do NOT generalize to waste or labour.
 */
export function assessPriceChange(input: PriceChangeAssessmentInput): PriceChangeAssessment {
  const limitations: string[] = [];
  if (input.limitation) limitations.push(input.limitation);

  const fail = (reasons: string[]): PriceChangeAssessment => ({
    status: "INSUFFICIENT_EVIDENCE",
    attributableBenefitAud: null,
    observedDeltaAud: 0,
    methodology: "price-change-v1",
    limitations: reasons,
  });

  if (!input.ingredientId.trim() || !input.baselineLabel.trim() || !input.baselineUnit.trim() || !input.currentUnit.trim()) {
    return fail([...limitations, "Product, baseline and normalized units are required."]);
  }
  if (![input.baselinePriceAP, input.currentPriceAP, input.eligibleQtyAP].every(Number.isFinite)) {
    return fail([...limitations, "Prices and eligible quantity must be finite."]);
  }
  if (input.baselineUnit !== input.currentUnit) {
    return fail([
      ...limitations,
      `Unit mismatch: baseline ${input.baselineUnit} vs current ${input.currentUnit} — normalize before attributing.`,
    ]);
  }
  if (!input.priceVerified) {
    return fail([...limitations, "New price not verified against invoice — observation only."]);
  }
  if (!input.conditionsComparable) {
    return fail([...limitations, "Conditions not comparable (pack/terms/volume differ)."]);
  }
  if (!(input.eligibleQtyAP > 0)) {
    return fail([...limitations, "No eligible quantity in the evaluated period."]);
  }
  if (!(input.baselinePriceAP > 0) || !(input.currentPriceAP > 0)) {
    return fail([...limitations, "Missing baseline or current price."]);
  }

  const savingPerUnit = new Decimal(input.baselinePriceAP).minus(input.currentPriceAP);
  if (savingPerUnit.lessThanOrEqualTo(0)) {
    return {
      status: "NO_OBSERVED_IMPROVEMENT",
      attributableBenefitAud: null,
      observedDeltaAud: 0,
      methodology: "price-change-v1",
      limitations: [...limitations, `Baseline ${input.baselineLabel}; price did not fall.`],
    };
  }

  const benefit = savingPerUnit.mul(input.eligibleQtyAP).toDecimalPlaces(2);
  return {
    status: "ATTRIBUTABLE_BENEFIT",
    attributableBenefitAud: benefit.toNumber(),
    observedDeltaAud: benefit.toNumber(),
    methodology: "price-change-v1",
    limitations: [
      ...limitations,
      `Estimate vs baseline ${input.baselineLabel}; same product and unit; eligible qty ${input.eligibleQtyAP}.`,
    ],
  };
}

// ─── Price-change multi-line computation (E03, pure) ───

export interface PriceChangeLineInput {
  /** Server-resolved normalized price, AUD per base unit. */
  baseUnitCost: number;
  /** Server-resolved received quantity in base units. */
  baseQuantity: number;
}

export interface PriceChangeMultiLineInput {
  ingredientId: string;
  ingredientName: string;
  /** Normalized unit shared by every line (server-verified). */
  baseUnit: string;
  /** Explicit baseline window label, e.g. "2026-09-07/2026-09-13". */
  baselineLabel: string;
  baselineLines: PriceChangeLineInput[];
  currentLines: PriceChangeLineInput[];
  limitation?: string | null;
}

/** Attributable benefit must fit DECIMAL(10,2) to persist. */
export const MAX_ATTRIBUTABLE_BENEFIT_AUD = 99_999_999.99;

/**
 * Multi-line price-change math (E03/D06): quantity-weighted baseline unit
 * price, per-line benefit netted within the same product/period (cheaper AND
 * dearer lines count — no cherry-picking), a single 2-decimal rounding at
 * the end, no intermediate rounding. Non-finite, non-positive or
 * unpersistable inputs fail closed to INSUFFICIENT_EVIDENCE with null benefit.
 */
export function assessPriceChangeLines(input: PriceChangeMultiLineInput): PriceChangeAssessment {
  const limitations: string[] = [];
  if (input.limitation) limitations.push(input.limitation);
  const fail = (reasons: string[]): PriceChangeAssessment => ({
    status: "INSUFFICIENT_EVIDENCE",
    attributableBenefitAud: null,
    observedDeltaAud: 0,
    methodology: "price-change-v1",
    limitations: reasons,
  });

  if (!input.ingredientId.trim() || !input.baseUnit.trim() || !input.baselineLabel.trim()) {
    return fail([...limitations, "Product, normalized unit and baseline window are required."]);
  }
  if (input.baselineLines.length === 0 || input.currentLines.length === 0) {
    return fail([...limitations, "Baseline and evaluated evidence lines are both required."]);
  }
  const all = [...input.baselineLines, ...input.currentLines];
  if (!all.every((l) => Number.isFinite(l.baseUnitCost) && Number.isFinite(l.baseQuantity))) {
    return fail([...limitations, "Prices and quantities must be finite."]);
  }
  if (!all.every((l) => l.baseQuantity > 0 && l.baseUnitCost > 0)) {
    return fail([...limitations, "Only positive received quantities at positive prices are eligible."]);
  }

  let baselineCost = new Decimal(0);
  let baselineQty = new Decimal(0);
  for (const line of input.baselineLines) {
    baselineCost = baselineCost.plus(new Decimal(line.baseQuantity).mul(line.baseUnitCost));
    baselineQty = baselineQty.plus(line.baseQuantity);
  }
  if (!baselineQty.isPositive()) {
    return fail([...limitations, "Baseline carries no eligible quantity."]);
  }
  const baselinePrice = baselineCost.div(baselineQty);

  let benefit = new Decimal(0);
  let eligibleQty = new Decimal(0);
  for (const line of input.currentLines) {
    benefit = benefit.plus(baselinePrice.minus(line.baseUnitCost).mul(line.baseQuantity));
    eligibleQty = eligibleQty.plus(line.baseQuantity);
  }
  if (!eligibleQty.isPositive()) {
    return fail([...limitations, "No eligible quantity in the evaluated period."]);
  }

  const total = benefit.toDecimalPlaces(2);
  if (!total.isFinite() || total.abs().greaterThan(MAX_ATTRIBUTABLE_BENEFIT_AUD)) {
    return fail([...limitations, "Computed benefit exceeds persistable precision — evidence not attributable."]);
  }
  if (total.lessThanOrEqualTo(0)) {
    return {
      status: "NO_OBSERVED_IMPROVEMENT",
      attributableBenefitAud: null,
      observedDeltaAud: 0,
      methodology: "price-change-v1",
      limitations: [...limitations, `Baseline ${input.baselineLabel}; net benefit did not improve.`],
    };
  }
  return {
    status: "ATTRIBUTABLE_BENEFIT",
    attributableBenefitAud: total.toNumber(),
    observedDeltaAud: total.toNumber(),
    methodology: "price-change-v1",
    limitations: [
      ...limitations,
      `Estimated price benefit against the verified baseline ${input.baselineLabel}; ` +
        `weighted baseline ${baselinePrice.toDecimalPlaces(4).toString()} AUD/${input.baseUnit}; ` +
        `eligible ${eligibleQty.toString()} ${input.baseUnit}, netted within product/period.`,
    ],
  };
}

/**
 * Legacy execution mapping. ChefAction.status predates the split; map the new
 * lifecycle onto stored values without migrating history:
 * PROPOSED→PENDING, ACCEPTED/IN_PROGRESS→PENDING, COMPLETED→DONE,
 * REJECTED/CANCELLED→SKIPPED. VERIFIED is legacy (execution closed under the
 * old causal rule) and is never written for new assessments.
 */
export function mapExecutionToLegacy(
  execution: ActionExecutionStatus,
): "PENDING" | "DONE" | "SKIPPED" {
  switch (execution) {
    case "COMPLETED":
      return "DONE";
    case "REJECTED":
    case "CANCELLED":
      return "SKIPPED";
    default:
      return "PENDING";
  }
}
