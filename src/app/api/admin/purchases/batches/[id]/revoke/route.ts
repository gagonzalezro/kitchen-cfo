// src/app/api/admin/purchases/batches/[id]/revoke/route.ts
// PATCH /api/admin/purchases/batches/[id]/revoke — revoke human verification of invoice batch.
// Requires OWNER/FOUNDER_ADMIN (settings:write) and FINANCIAL_CORE write access.
// Records audit trail with server-derived actor and timestamp. Requires reason.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireTenantRestaurantId, handleTenantError, TenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import { createRouteLogger } from "@/lib/logger";
import { z } from "zod";

const revokeSchema = z.object({
  reason: z.string().min(1).max(500),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/admin/purchases/batches/[id]/revoke", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { userId } = await requirePermission("settings:write");
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
    const { id } = await params;

    const body = await request.json().catch(() => null);
    const parsed = revokeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Fetch batch
    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
    });

    if (!batch) {
      return NextResponse.json({ error: "Purchase batch not found" }, { status: 404 });
    }

    if (!batch.verifiedAt || !batch.verifiedBy) {
      return NextResponse.json(
        { error: "Batch is not verified, cannot revoke" },
        { status: 400 },
      );
    }

    // G2 semantics: withdrawing validity of incorrect evidence is always
    // allowed, even when price attribution claims depend on this batch.
    // Claims are NEVER released or deleted here: the global unique key on
    // PriceAttributionClaim.purchaseLineId keeps preventing double
    // attribution, and past evaluations stay pinned to their historical
    // evidence version (see price-evidence validity: any audit event newer
    // than the evaluation permanently invalidates it, so re-verification
    // never retroactively revalidates). Count dependent claims for the
    // audit trail and the response, but do not block on them.
    const batchLines = await prisma.purchaseLine.findMany({
      where: { purchaseBatchId: id },
      select: { id: true },
    });
    const lineIds = batchLines.map((l) => l.id);
    const dependentClaims = await prisma.priceAttributionClaim.count({
      where: {
        purchaseLineId: { in: lineIds },
      },
    });

    // Build evidence snapshot for audit trail
    const evidenceSnapshot = {
      fileHash: batch.fileHash,
      invoiceRef: batch.invoiceRef,
      invoiceDate: batch.invoiceDate.toISOString().slice(0, 10),
      previouslyVerifiedAt: batch.verifiedAt?.toISOString() ?? null,
      previouslyVerifiedBy: batch.verifiedBy ?? null,
    };

    // Transaction: clear verification + create audit record. The update is
    // conditional (only clears a currently-verified row) so two concurrent
    // revokes cannot record duplicate withdrawals: the loser sees count 0.
    const revokedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const cleared = await tx.purchaseBatch.updateMany({
        where: { id, verifiedAt: { not: null } },
        data: {
          verifiedAt: null,
          verifiedBy: null,
        },
      });
      if (cleared.count === 0) {
        throw new TenantError("Batch verification was already withdrawn", 409);
      }

      await tx.purchaseBatchVerificationAudit.create({
        data: {
          restaurantId,
          purchaseBatchId: id,
          kind: "REVOKED",
          actor: userId,
          reason: parsed.data.reason,
          evidenceSnapshot: evidenceSnapshot as Prisma.InputJsonValue,
        },
      });

      return tx.purchaseBatch.findUniqueOrThrow({ where: { id } });
    });

    log.done({ id, revokedAt: revokedAt.toISOString(), revokedBy: userId, reason: parsed.data.reason, claimsKept: dependentClaims });
    return NextResponse.json({
      id: updated.id,
      verifiedAt: updated.verifiedAt,
      verifiedBy: updated.verifiedBy,
      claimsKept: dependentClaims,
    });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}