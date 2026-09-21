// src/app/api/bookings/settings/route.ts
// GET /api/bookings/settings — published booking rules (defaults when unset)
// PUT /api/bookings/settings — update rules (OWNER/ADMIN-level via bookings:write)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import {
  BookingsError,
  getBookingSettings,
  updateBookingSettings,
} from "@/services/bookings/reservation-service";

const SettingsSchema = z.object({
  slotIntervalMin: z.number().int().min(5).max(480).optional(),
  slotCapacity: z.number().int().min(1).max(1000).optional(),
  turnTimeMin: z.number().int().min(15).max(480).optional(),
  maxPartySize: z.number().int().min(1).max(500).optional(),
  minPartySize: z.number().int().min(1).max(500).optional(),
  minAdvanceHours: z.number().int().min(0).max(168).optional(),
  maxAdvanceDays: z.number().int().min(1).max(365).optional(),
  cancelCutoffHours: z.number().int().min(0).max(168).optional(),
  autoConfirmUpTo: z.number().int().min(1).max(500).optional(),
  publicEnabled: z.boolean().optional(),
  publicSlug: z.string().max(60).nullable().optional(),
});

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    await requireModuleRead(restaurantId, "BOOKINGS");
    return NextResponse.json(await getBookingSettings(restaurantId));
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:write");
    await requireModuleWrite(restaurantId, "BOOKINGS");
    const parsed = SettingsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    return NextResponse.json(await updateBookingSettings(restaurantId, parsed.data));
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleTenantError(error);
  }
}
