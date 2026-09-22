// src/app/api/admin/purchases/batches/[id]/verify/route.ts
// PATCH /api/admin/purchases/batches/[id]/verify — human verification of invoice batch.
// Requires OWNER/FOUNDER_ADMIN (settings:write) and FINANCIAL_CORE write access.
// Records audit trail with server-derived actor and timestamp.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireTenantRestaurantId, handleTenantError, TenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import { createRouteLogger } from "@/lib/logger";
import { Decimal } from "decimal.js";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/admin/purchases/batches/[id]/verify", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { userId } = await requirePermission("settings:write");
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
    const { id } = await params;

    // Fetch batch with lines for snapshot
    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
      include: {
        lines: {
          include: { ingredient: { select: { name: true, baseUnit: true } } },
        },
        supplier: { select: { name: true } },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: "Purchase batch not found" }, { status: 404 });
    }

    if (batch.verifiedAt && batch.verifiedBy) {
      return NextResponse.json(
        { error: "Batch already verified", verifiedAt: batch.verifiedAt, verifiedBy: batch.verifiedBy },
        { status: 409 },
      );
    }

    // Build evidence snapshot for audit trail
    const totalCost = batch.lines.reduce(
      (sum, line) => sum.plus(line.totalCost),
      new Decimal(0),
    ).toDecimalPlaces(2);

    const evidenceSnapshot = {
      fileHash: batch.fileHash,
      invoiceRef: batch.invoiceRef,
      invoiceDate: batch.invoiceDate.toISOString().slice(0, 10),
      supplierName: batch.supplier?.name ?? null,
      lineCount: batch.lines.length,
      totalCostAud: totalCost.toNumber(),
      lines: batch.lines.map((l) => ({
        ingredientId: l.ingredientId,
        ingredientName: l.ingredient.name,
        baseUnit: l.ingredient.baseUnit,
        quantityAP: l.quantityAP.toString(),
        unit: l.unit,
        totalCost: l.totalCost.toString(),
        invoiceUnit: l.invoiceUnit,
        invoiceUnitCost: l.invoiceUnitCost?.toString() ?? null,
        baseQuantity: l.baseQuantity.toString(),
        baseUnitCost: l.baseUnitCost.toString(),
      })),
    };

    // Transaction: update batch + create audit record. The update is
    // conditional (only marks a currently-unverified row) so two concurrent
    // verifies cannot both record: the loser sees count 0 → 409.
    const verifiedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const marked = await tx.purchaseBatch.updateMany({
        where: { id, verifiedAt: null },
        data: {
          verifiedAt,
          verifiedBy: userId,
        },
      });
      if (marked.count === 0) {
        // Re-read to distinguish "already verified" from "vanished".
        const current = await tx.purchaseBatch.findFirst({ where: { id, restaurantId } });
        if (!current) throw new TenantError("Purchase batch not found", 404);
        throw new TenantError("Batch already verified", 409);
      }

      await tx.purchaseBatchVerificationAudit.create({
        data: {
          restaurantId,
          purchaseBatchId: id,
          kind: "VERIFIED",
          actor: userId,
          reason: "Human verification against original invoice",
          evidenceSnapshot: evidenceSnapshot as Prisma.InputJsonValue,
        },
      });

      return tx.purchaseBatch.findUniqueOrThrow({ where: { id } });
    });

    log.done({ id, verifiedAt: verifiedAt.toISOString(), verifiedBy: userId });
    return NextResponse.json({
      id: updated.id,
      verifiedAt: updated.verifiedAt?.toISOString() ?? null,
      verifiedBy: updated.verifiedBy,
    });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}