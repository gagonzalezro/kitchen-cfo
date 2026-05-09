// src/app/api/sales/manual/route.ts
// POST /api/sales/manual — create or replace a manual daily-sales batch.
// For restaurants without POS: 7 daily revenue totals → SalesBatch + SalesLines.
// Uses sentinel PosItem "DAILY_TOTAL" (aggregate, excluded from per-item analytics).

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { ManualSalesSchema } from "@/validators/manualSales";

/** Sentinel posCode — must be excluded from recipe mapping, menu mix, unmapped warnings. */
export const DAILY_TOTAL_POS_CODE = "DAILY_TOTAL";

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("sales:write");

    const body = await request.json();
    const parsed = ManualSalesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { weekStart, entries } = parsed.data;

    // Deterministic hash for upsert semantics
    const fileHash = createHash("sha256")
      .update(`manual-${restaurantId}-${weekStart}`)
      .digest("hex");

    const weekEnd = new Date(weekStart + "T00:00:00Z");
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
    const weekEndStr = weekEnd.toISOString().slice(0, 10);

    // Upsert sentinel PosItem
    const sentinel = await prisma.posItem.upsert({
      where: {
        restaurantId_posCode: { restaurantId, posCode: DAILY_TOTAL_POS_CODE },
      },
      create: {
        restaurantId,
        posCode: DAILY_TOTAL_POS_CODE,
        name: "Daily Sales Total",
        isActive: true,
      },
      update: {}, // no-op if already exists
    });

    // Check for existing manual batch for this week
    const existingBatch = await prisma.salesBatch.findFirst({
      where: { restaurantId, fileHash },
    });

    // Filter to days with actual revenue
    const activeDays = entries.filter((e) => e.revenue > 0);
    const replaced = !!existingBatch;

    // Create or update batch + create new lines in transaction
    const result = await prisma.$transaction(async (tx) => {
      let batch;

      if (existingBatch) {
        // Delete old lines inside the transaction to avoid partial writes
        await tx.salesLine.deleteMany({
          where: { salesBatchId: existingBatch.id },
        });
        batch = await tx.salesBatch.update({
          where: { id: existingBatch.id },
          data: {
            weekStart: new Date(weekStart + "T00:00:00Z"),
            weekEnd: new Date(weekEndStr + "T00:00:00Z"),
            importedAt: new Date(),
          },
        });
      } else {
        batch = await tx.salesBatch.create({
          data: {
            restaurantId,
            weekStart: new Date(weekStart + "T00:00:00Z"),
            weekEnd: new Date(weekEndStr + "T00:00:00Z"),
            source: "MANUAL",
            fileHash,
          },
        });
      }

      // Create SalesLines for days with revenue > 0 (no SalesLineRecipe — sentinel)
      if (activeDays.length > 0) {
        await tx.salesLine.createMany({
          data: activeDays.map((entry) => ({
            salesBatchId: batch.id,
            posItemId: sentinel.id,
            date: new Date(entry.date + "T00:00:00Z"),
            quantity: 1,
            revenue: entry.revenue,
          })),
        });
      }

      return batch;
    });

    const totalRevenue = activeDays.reduce((sum, e) => sum + e.revenue, 0);

    return NextResponse.json(
      {
        batchId: result.id,
        daysWithSales: activeDays.length,
        totalRevenue,
        replaced,
      },
      { status: replaced ? 200 : 201 }
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
