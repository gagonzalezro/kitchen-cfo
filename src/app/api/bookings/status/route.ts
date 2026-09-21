// src/app/api/bookings/status/route.ts
// GET /api/bookings/status — bookings module entitlement for the active restaurant.
// Reads are always allowed (even when SUSPENDED); ledger history stays visible.
// Writes must call requireModuleWrite; exports must call assertExportAllowed.

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getModuleStatus } from "@/services/bookings/module-guard";

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    const status = await getModuleStatus(restaurantId, "BOOKINGS");
    return NextResponse.json(status);
  } catch (error) {
    return handleTenantError(error);
  }
}
