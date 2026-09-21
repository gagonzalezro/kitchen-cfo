// src/app/api/restaurant/route.ts
// GET + PUT /api/restaurant — Read/update current tenant's restaurant settings

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { recordCalibrations } from "@/domain/config/calibration-service";
import { getRestaurantInboundEmail } from "@/lib/inbound-address";
import { Prisma } from "@prisma/client";

const UpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  concept: z.string().max(200).optional().nullable(),
  ownerEmail: z.string().email().optional().nullable(),
  chefEmail: z.string().email().optional().nullable(),
  chefPhone: z.string().regex(/^\+\d{7,15}$/, "E.164 format required (e.g. +61400000000)").optional().nullable(),
  foodCostTargetPct: z.number().min(1).max(99).optional(),
  onboardingState: z.record(z.string(), z.unknown()).optional().nullable(),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/restaurant", request);
  log.info("start");
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const restaurant = await prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: {
        id: true,
        name: true,
        concept: true,
        ownerEmail: true,
        chefEmail: true,
        chefPhone: true,
        foodCostTargetPct: true,
        onboardingState: true,
      },
    });

    log.done();
    return NextResponse.json({
      ...restaurant,
      foodCostTargetPct: Number(restaurant.foodCostTargetPct),
      inboundEmail: getRestaurantInboundEmail(restaurant.id),
    });
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}

export async function PUT(request: NextRequest) {
  const log = createRouteLogger("/api/restaurant", request);
  log.info("start");
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = UpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // Fetch current values for calibration diff
    const current = await prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { foodCostTargetPct: true },
    });

    const { onboardingState, ...restData } = parsed.data;

    const updated = await prisma.restaurant.update({
      where: { id: restaurantId },
      data: {
        ...restData,
        onboardingState:
          onboardingState === undefined
            ? undefined
            : onboardingState === null
              ? Prisma.JsonNull
              : (onboardingState as Prisma.InputJsonValue),
      },
      select: {
        id: true,
        name: true,
        concept: true,
        ownerEmail: true,
        chefEmail: true,
        chefPhone: true,
        foodCostTargetPct: true,
        onboardingState: true,
      },
    });

    // Record calibration if food cost target changed
    if (parsed.data.foodCostTargetPct !== undefined) {
      await recordCalibrations(restaurantId, [
        {
          field: "foodCostTargetPct",
          oldValue: Number(current.foodCostTargetPct),
          newValue: Number(updated.foodCostTargetPct),
          reason: "Updated via settings page",
        },
      ]);
    }

    log.done();
    return NextResponse.json({
      ...updated,
      foodCostTargetPct: Number(updated.foodCostTargetPct),
    });
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}
