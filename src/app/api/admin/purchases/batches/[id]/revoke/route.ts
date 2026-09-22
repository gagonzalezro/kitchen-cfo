// src/app/api/admin/purchases/batches/[id]/revoke/route.ts
// PATCH /api/admin/purchases/batches/[id]/revoke — revoke human verification of invoice batch.
// Requires OWNER/FOUNDER_ADMIN (settings:write) and FINANCIAL_CORE write access.
// Records audit trail with server-derived actor and timestamp. Requires reason.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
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

    // Check if any price attribution claims depend on this batch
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

    if (dependentClaims > 0) {
      return NextResponse.json(
        {
          error: "Cannot revoke verification — batch has active price attribution claims",
          claimCount: dependentClaims,
        },
        { status: 409 },
      );
    }

    // Build evidence snapshot for audit trail
    const evidenceSnapshot = {
      fileHash: batch.fileHash,
      invoiceRef: batch.invoiceRef,
      invoiceDate: batch.invoiceDate.toISOString().slice(0, 10),
      previouslyVerifiedAt: batch.verifiedAt?.toISOString() ?? null,
      previouslyVerifiedBy: batch.verifiedBy ?? null,
    };

    // Transaction: clear verification + create audit record
    const revokedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const updatedBatch = await tx.purchaseBatch.update({
        where: { id },
        data: {
          verifiedAt: null,
          verifiedBy: null,
        },
      });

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

      return updatedBatch;
    });

    log.done({ id, revokedAt: revokedAt.toISOString(), revokedBy: userId, reason: parsed.data.reason });
    return NextResponse.json({
      id: updated.id,
      verifiedAt: updated.verifiedAt,
      verifiedBy: updated.verifiedBy,
    });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}