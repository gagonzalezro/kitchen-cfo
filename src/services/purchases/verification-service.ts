// src/services/purchases/verification-service.ts
// Kitchen CFO — Invoice verification validation (E03+B1).
// Checks whether a PurchaseBatch verification is still valid for attribution.
// A verification is invalid if:
//   - verifiedAt/verifiedBy are null (never verified or revoked)
//   - The batch fileHash has changed (re-uploaded with different content)
//   - Any purchase line in the batch has been modified (added/removed/changed)
//   - An INVALIDATED_AUTO audit event exists for the batch

import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { Decimal } from "decimal.js";
import { createHash } from "node:crypto";

export interface VerificationValidityResult {
  valid: boolean;
  reason?: string;
  batchVerifiedAt: Date | null;
  batchVerifiedBy: string | null;
  invalidatedAt: Date | null;
}

interface EvidenceSnapshot {
  fileHash?: string | null;
  invoiceRef?: string | null;
  invoiceDate?: string;
  supplierName?: string | null;
  lineCount?: number;
  totalCostAud?: number;
  lines?: Array<{
    ingredientId: string;
    baseQuantity: string;
    baseUnitCost: string;
  }>;
}

interface BatchWithLines {
  id: string;
  fileHash: string | null;
  verifiedAt: Date | null;
  verifiedBy: string | null;
  lines: Array<{
    id: string;
    ingredientId: string;
    quantityAP: Decimal;
    unit: string;
    totalCost: Decimal;
    invoiceUnit: string | null;
    invoiceUnitCost: Decimal | null;
    baseQuantity: Decimal;
    baseUnitCost: Decimal;
  }>;
  verificationEvents: Array<{
    kind: string;
    createdAt: Date;
    evidenceSnapshot: EvidenceSnapshot | null;
  }>;
}

/**
 * Computes a content hash of the batch lines for change detection.
 * Uses the same fields that matter for price attribution.
 * Reserved for future use (e.g., periodic integrity checks).
 */
function _computeBatchContentHash(batch: BatchWithLines): string {
  const lineData = batch.lines
    .map((l) => [
      l.ingredientId,
      l.quantityAP.toString(),
      l.unit,
      l.totalCost.toString(),
      l.invoiceUnit ?? "",
      l.invoiceUnitCost?.toString() ?? "",
      l.baseQuantity.toString(),
      l.baseUnitCost.toString(),
    ].join("|"))
    .sort()
    .join(";");
  return createHash("sha256")
    .update(`${batch.fileHash ?? ""}|${lineData}`)
    .digest("hex");
}

/**
 * Checks if a purchase batch verification is still valid for price attribution.
 * Returns detailed result including reason if invalid.
 */
export async function checkBatchVerificationValidity(
  restaurantId: string,
  batchId: string,
): Promise<VerificationValidityResult> {
  const batch = await prisma.purchaseBatch.findFirst({
    where: { id: batchId, restaurantId },
    include: {
      lines: {
        select: {
          id: true,
          ingredientId: true,
          quantityAP: true,
          unit: true,
          totalCost: true,
          invoiceUnit: true,
          invoiceUnitCost: true,
          baseQuantity: true,
          baseUnitCost: true,
        },
      },
      verificationEvents: {
        orderBy: { createdAt: "desc" },
        select: {
          kind: true,
          createdAt: true,
          evidenceSnapshot: true,
        },
      },
    },
  });

  if (!batch) {
    return {
      valid: false,
      reason: "Batch not found",
      batchVerifiedAt: null,
      batchVerifiedBy: null,
      invalidatedAt: null,
    };
  }

  // 1. Check if batch is currently verified
  if (!batch.verifiedAt || !batch.verifiedBy) {
    return {
      valid: false,
      reason: "Batch not verified",
      batchVerifiedAt: batch.verifiedAt,
      batchVerifiedBy: batch.verifiedBy,
      invalidatedAt: null,
    };
  }

  // 2. Check for explicit INVALIDATED_AUTO event
  const invalidatedEvent = batch.verificationEvents.find(
    (e) => e.kind === "INVALIDATED_AUTO",
  );
  if (invalidatedEvent) {
    return {
      valid: false,
      reason: "Verification auto-invalidated due to data change",
      batchVerifiedAt: batch.verifiedAt,
      batchVerifiedBy: batch.verifiedBy,
      invalidatedAt: invalidatedEvent.createdAt,
    };
  }

  // 3. Check if batch content matches the VERIFIED event snapshot
  const verifiedEvent = batch.verificationEvents.find((e) => e.kind === "VERIFIED");
  if (verifiedEvent && verifiedEvent.evidenceSnapshot) {
    const snapshot = verifiedEvent.evidenceSnapshot as {
      fileHash?: string | null;
      lines?: Array<{
        ingredientId: string;
        baseQuantity: string;
        baseUnitCost: string;
      }>;
    };

    // Check fileHash
    if (snapshot.fileHash !== null && snapshot.fileHash !== batch.fileHash) {
      return {
        valid: false,
        reason: "Invoice file changed since verification (re-uploaded)",
        batchVerifiedAt: batch.verifiedAt,
        batchVerifiedBy: batch.verifiedBy,
        invalidatedAt: null,
      };
    }

    // Check line count and content
    if (snapshot.lines) {
      const currentLines = batch.lines.map((l) => ({
        ingredientId: l.ingredientId,
        baseQuantity: l.baseQuantity.toString(),
        baseUnitCost: l.baseUnitCost.toString(),
      }));

      // Sort both for comparison
      const snapLines = [...snapshot.lines].sort((a, b) =>
        a.ingredientId.localeCompare(b.ingredientId),
      );
      const currLines = [...currentLines].sort((a, b) =>
        a.ingredientId.localeCompare(b.ingredientId),
      );

      if (snapLines.length !== currLines.length) {
        return {
          valid: false,
          reason: "Purchase lines added or removed since verification",
          batchVerifiedAt: batch.verifiedAt,
          batchVerifiedBy: batch.verifiedBy,
          invalidatedAt: null,
        };
      }

      for (let i = 0; i < snapLines.length; i++) {
        if (
          snapLines[i].ingredientId !== currLines[i].ingredientId ||
          snapLines[i].baseQuantity !== currLines[i].baseQuantity ||
          snapLines[i].baseUnitCost !== currLines[i].baseUnitCost
        ) {
          return {
            valid: false,
            reason: "Purchase line data changed since verification",
            batchVerifiedAt: batch.verifiedAt,
            batchVerifiedBy: batch.verifiedBy,
            invalidatedAt: null,
          };
        }
      }
    }
  }

  // 4. All checks passed
  return {
    valid: true,
    batchVerifiedAt: batch.verifiedAt,
    batchVerifiedBy: batch.verifiedBy,
    invalidatedAt: null,
  };
}

/**
 * Auto-invalidates a batch verification when its data changes.
 * Called from upload/reprocess routes after modifying a verified batch.
 * Returns true if an invalidation was recorded.
 */
export async function autoInvalidateVerification(
  restaurantId: string,
  batchId: string,
  actor: string,
  reason: string,
): Promise<boolean> {
  const batch = await prisma.purchaseBatch.findFirst({
    where: { id: batchId, restaurantId },
    select: { verifiedAt: true, verifiedBy: true },
  });

  if (!batch?.verifiedAt || !batch?.verifiedBy) {
    return false; // Not verified, nothing to invalidate
  }

  await prisma.$transaction(async (tx) => {
    // Clear verification status
    await tx.purchaseBatch.update({
      where: { id: batchId },
      data: { verifiedAt: null, verifiedBy: null },
    });

    // Record invalidation event
    await tx.purchaseBatchVerificationAudit.create({
      data: {
        restaurantId,
        purchaseBatchId: batchId,
        kind: "INVALIDATED_AUTO",
        actor,
        reason,
        evidenceSnapshot: Prisma.JsonNull,
      },
    });
  });

  return true;
}

export interface AssessmentBatchValidity {
  batchId: string;
  valid: boolean;
  reason?: string;
  pinnedVerificationEventId: string | null;
  invalidatedByEventId: string | null;
}

/**
 * G2 — version-pinned validity of one past evaluation.
 *
 * An evaluation is bound to the evidence version it was computed against:
 * - benefit evaluations store `verification-pin` entries (batch → VERIFIED
 *   audit event id) in evidenceRefs, captured under row locks;
 * - older evaluations without pins fall back to their own creation time.
 *
 * A batch is valid for the evaluation iff it is CURRENTLY valid (same rules
 * as checkBatchVerificationValidity) AND no audit event for the batch is
 * newer than the pinned version. Any later REVOKED / INVALIDATED_AUTO /
 * VERIFIED event permanently invalidates the evaluation: withdrawing
 * validity never releases claims, and re-verification never retroactively
 * revalidates an evaluation computed against an older version.
 * Fail-closed on timestamp ties (same-millisecond events count as newer
 * unless they ARE the pinned event).
 */
export async function checkAssessmentEvidenceValidity(params: {
  restaurantId: string;
  evidenceRefs: unknown;
  assessedAt: Date;
}): Promise<{ evidenceValid: boolean; batches: AssessmentBatchValidity[] }> {
  const refs = (Array.isArray(params.evidenceRefs) ? params.evidenceRefs : []) as Array<{
    kind: string;
    ref: string;
    detail?: unknown;
  }>;
  const pins = new Map<string, string | null>();
  for (const ref of refs) {
    if (ref.kind === "verification-pin" && typeof ref.ref === "string") {
      const detail = ref.detail as { verificationEventId?: string | null } | undefined;
      pins.set(ref.ref, detail?.verificationEventId ?? null);
    }
  }
  const batchIds = new Set<string>();
  for (const ref of refs) {
    if (ref.kind === "baseline-line" || ref.kind === "current-line") {
      const line = await prisma.purchaseLine.findUnique({
        where: { id: ref.ref },
        select: { purchaseBatchId: true },
      });
      if (line) batchIds.add(line.purchaseBatchId);
    }
  }
  // Evaluations whose lines vanished entirely: nothing to stand on.
  if (batchIds.size === 0 && refs.some((r) => r.kind === "baseline-line" || r.kind === "current-line")) {
    return { evidenceValid: false, batches: [] };
  }

  const batches: AssessmentBatchValidity[] = [];
  for (const batchId of batchIds) {
    const current = await checkBatchVerificationValidity(params.restaurantId, batchId);
    const events = await prisma.purchaseBatchVerificationAudit.findMany({
      where: { purchaseBatchId: batchId },
      select: { id: true, kind: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    const pinnedId = pins.get(batchId) ?? null;
    const pinnedEvent = pinnedId ? events.find((e) => e.id === pinnedId) : undefined;
    // Audit rows are append-only, so a missing pinned event means history
    // was tampered with: fail closed.
    if (pinnedId && !pinnedEvent) {
      batches.push({
        batchId,
        valid: false,
        reason: "Pinned verification record is missing from the audit trail",
        pinnedVerificationEventId: pinnedId,
        invalidatedByEventId: null,
      });
      continue;
    }
    const cutoff = pinnedEvent ? pinnedEvent.createdAt.getTime() : params.assessedAt.getTime();
    const newer = events.filter(
      (e) => e.createdAt.getTime() > cutoff || (e.createdAt.getTime() === cutoff && e.id !== pinnedId),
    );
    if (!current.valid) {
      batches.push({
        batchId,
        valid: false,
        reason: current.reason,
        pinnedVerificationEventId: pinnedId,
        invalidatedByEventId: newer[0]?.id ?? null,
      });
    } else if (newer.length > 0) {
      batches.push({
        batchId,
        valid: false,
        reason: `Evidence changed after evaluation (event ${newer[0].kind}); re-verification does not revalidate past evaluations`,
        pinnedVerificationEventId: pinnedId,
        invalidatedByEventId: newer[0].id,
      });
    } else {
      batches.push({
        batchId,
        valid: true,
        pinnedVerificationEventId: pinnedId,
        invalidatedByEventId: null,
      });
    }
  }
  return { evidenceValid: batches.every((b) => b.valid), batches };
}