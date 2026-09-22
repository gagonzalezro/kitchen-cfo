// src/app/api/purchases/[id]/route.ts
// GET    /api/purchases/[id] — full batch detail with lines + ingredient names + verification audit
// DELETE /api/purchases/[id] — delete a purchase batch with SENT report protection

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
      select: {
        id: true,
        invoiceDate: true,
        invoiceRef: true,
        importedAt: true,
        unmatchedLines: true,
        verifiedAt: true,
        verifiedBy: true,
        fileHash: true,
        supplier: { select: { name: true, leadTimeDays: true } },
        lines: {
          include: {
            ingredient: {
              select: {
                name: true,
                baseUnit: true,
                currentPriceAP: true,
                isActive: true,
              },
            },
          },
          orderBy: { ingredient: { name: "asc" } },
        },
        verificationEvents: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            kind: true,
            actor: true,
            reason: true,
            evidenceSnapshot: true,
            createdAt: true,
          },
        },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const reportWindow = await prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        weekStart: { lte: batch.invoiceDate },
        weekEnd: { gte: batch.invoiceDate },
      },
      select: {
        id: true,
        weekStart: true,
        weekEnd: true,
        status: true,
      },
    });

    return NextResponse.json({ ...batch, reportWindow });
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { restaurantId } = await requirePermission("purchases:delete");
    const { id } = await params;

    // Fetch batch, verify ownership
    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
      include: { _count: { select: { lines: true } } },
    });
    if (!batch) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Check for SENT reports covering this batch's invoice date
    const sentReport = await prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        status: "SENT",
        weekStart: { lte: batch.invoiceDate },
        weekEnd: { gte: batch.invoiceDate },
      },
    });
    if (sentReport) {
      return NextResponse.json(
        { error: "Cannot delete — a sent report covers this period" },
        { status: 409 },
      );
    }

    // Delete (cascades to PurchaseLine)
    await prisma.purchaseBatch.delete({ where: { id } });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleTenantError(error);
  }
}
