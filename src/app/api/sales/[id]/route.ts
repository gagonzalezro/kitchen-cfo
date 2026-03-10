// src/app/api/sales/[id]/route.ts
// DELETE /api/sales/[id] — delete a sales batch with SENT report protection

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    // Fetch batch, verify ownership
    const batch = await prisma.salesBatch.findFirst({
      where: { id, restaurantId },
      include: { _count: { select: { lines: true } } },
    });
    if (!batch) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Check for SENT reports covering this batch's dates
    const sentReport = await prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        status: "SENT",
        weekStart: { lte: batch.weekEnd },
        weekEnd: { gte: batch.weekStart },
      },
    });
    if (sentReport) {
      return NextResponse.json(
        { error: "Cannot delete — a sent report covers this period" },
        { status: 409 }
      );
    }

    // Delete (cascades to SalesLine → SalesLineRecipe)
    await prisma.salesBatch.delete({ where: { id } });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleTenantError(error);
  }
}
