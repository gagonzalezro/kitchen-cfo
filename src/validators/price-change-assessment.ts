// src/validators/price-change-assessment.ts
// Kitchen CFO — Price-change-v1 request contract (E03, Zod boundary).
// The client selects evidence IDs and points at its comparability review;
// the SERVER resolves product, prices, quantities, belonging and windows.
// Free prices/quantities and browser-side `priceVerified` are never accepted.

import { z } from "zod";

export const priceAssessmentRequestSchema = z.object({
  /** Later report that closes the evaluated period. */
  evaluatedReportId: z.string().min(1).max(100),
  /** Pre-execution purchase lines (verified batches only, server-checked). */
  baselinePurchaseLineIds: z.array(z.string().min(1).max(100)).min(1).max(50),
  /** Post-execution purchase lines that carry the eligible quantity. */
  currentPurchaseLineIds: z.array(z.string().min(1).max(100)).min(1).max(50),
  /** Opaque pointer to the reviewer's comparability review (recorded, not trusted). */
  comparisonEvidenceId: z.string().min(1).max(200),
  /** Client-stable identity for this evaluation (replay/conflict semantics). */
  idempotencyKey: z.string().min(8).max(100),
  /** Optional append-only correction link to a superseded assessment. */
  supersedesAssessmentId: z.string().min(1).max(100).nullish(),
});

export type PriceAssessmentRequest = z.infer<typeof priceAssessmentRequestSchema>;
