// src/app/api/disputes/route.ts
// GET + POST /api/disputes — DisputeLog for field-level report corrections

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";

const CreateDisputeSchema = z.object({
  weeklyReportId: z.string().min(1),
  field: z.string().min(1).max(100),
  oldValue: z.string().max(500),
  newValue: z.string().max(500),
  reason: z.string().min(1).max(500),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/disputes", request);
  log.info("start");
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { searchParams } = new URL(request.url);
    const reportId = searchParams.get("reportId");

    const disputes = await prisma.disputeLog.findMany({
      where: {
        weeklyReport: { restaurantId },
        ...(reportId ? { weeklyReportId: reportId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    log.done();
    return NextResponse.json(disputes);
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/disputes", request);
  log.info("start");
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const body = await request.json();
    const parsed = CreateDisputeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // Verify the report belongs to this restaurant
    const report = await prisma.weeklyReport.findUnique({
      where: { id: parsed.data.weeklyReportId },
    });
    if (!report || report.restaurantId !== restaurantId) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const dispute = await prisma.disputeLog.create({ data: parsed.data });
    log.done();
    return NextResponse.json(dispute, { status: 201 });
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}
