// src/app/api/reports/latest/route.ts
// GET /api/reports/latest — get the latest GENERATED or SENT report

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const report = await prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        status: { in: ["GENERATED", "SENT"] },
      },
      orderBy: { weekStart: "desc" },
    });

    if (!report) {
      return NextResponse.json({ error: "No report found" }, { status: 404 });
    }

    return NextResponse.json(report);
  } catch (error) {
    return handleTenantError(error);
  }
}
