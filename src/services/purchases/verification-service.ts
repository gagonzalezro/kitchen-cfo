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