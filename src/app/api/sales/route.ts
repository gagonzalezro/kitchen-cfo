// src/app/api/sales/route.ts
// GET /api/sales — list sales batches for restaurant

import { Decimal } from "decimal.js";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET() {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const batches = await prisma.salesBatch.findMany({
      where: { restaurantId },
      include: {
        _count: { select: { lines: true } },
        lines: {
          select: {
            revenue: true,
            date: true,
            posItemId: true,
          },
        },
      },
      orderBy: { weekStart: "desc" },
    });

    return NextResponse.json(
      batches.map((batch) => {
        const totalRevenue = batch.lines
          .reduce((sum, line) => sum.plus(line.revenue.toString()), new Decimal(0))
          .toNumber();
        const activeDays = new Set(
          batch.lines.map((line) =>
            new Date(line.date).toISOString().slice(0, 10),
          ),
        ).size;
        const uniqueItems = new Set(batch.lines.map((line) => line.posItemId))
          .size;

        return {
          id: batch.id,
          weekStart: batch.weekStart,
          weekEnd: batch.weekEnd,
          source: batch.source,
          importedAt: batch.importedAt,
          _count: batch._count,
          totalRevenue,
          activeDays,
          uniqueItems,
        };
      }),
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
