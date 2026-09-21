// src/app/api/bookings/status/route.ts
// GET /api/bookings/status — bookings module entitlement for the active restaurant.
// Reads are always allowed (even when SUSPENDED); ledger history stays visible.
// Writes must call requireModuleWrite; exports must call assertExportAllowed.

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getModuleAccess } from "@/services/modules/module-access-service";

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    const access = await getModuleAccess(restaurantId, "BOOKINGS");
    return NextResponse.json(access);
  } catch (error) {
    return handleTenantError(error);
  }
}
