// src/app/api/calibrations/route.ts
// GET + POST /api/calibrations — CalibrationHistory for target/yield audit log

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";

const CreateCalibrationSchema = z.object({
  field: z.string().min(1).max(100),
  oldValue: z.string(),
  newValue: z.string(),
  reason: z.string().min(1).max(500),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/calibrations", request);
  log.info("start");
  try {
    const { restaurantId } = await requirePermission("settings:write");

    const calibrations = await prisma.calibrationHistory.findMany({
      where: { restaurantId },
      orderBy: { changedAt: "desc" },
      take: 50,
    });

    log.done();
    return NextResponse.json(calibrations);
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/calibrations", request);
  log.info("start");
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = CreateCalibrationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const calibration = await prisma.calibrationHistory.create({
      data: { ...parsed.data, restaurantId },
    });

    log.done();
    return NextResponse.json(calibration, { status: 201 });
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}
