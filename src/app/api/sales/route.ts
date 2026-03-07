// src/app/api/sales/route.ts
// GET /api/sales — list sales batches for restaurant

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const batches = await prisma.salesBatch.findMany({
      where: { restaurantId },
      include: {
        _count: { select: { lines: true } },
      },
      orderBy: { weekStart: "desc" },
    });

    return NextResponse.json(batches);
  } catch (error) {
    return handleTenantError(error);
  }
}
