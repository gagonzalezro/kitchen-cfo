// src/app/api/reports/route.ts
// GET /api/reports — list historical reports (tenant-scoped)

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const reports = await prisma.weeklyReport.findMany({
      where: { restaurantId },
      select: {
        id: true,
        weekStart: true,
        weekEnd: true,
        status: true,
        dataConfidence: true,
        savingsEstimated: true,
        generatedAt: true,
      },
      orderBy: { weekStart: "desc" },
    });

    return NextResponse.json(reports);
  } catch (error) {
    return handleTenantError(error);
  }
}
