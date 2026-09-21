// src/app/api/admin/modules/route.ts
// GET /api/admin/modules — list all modules with entitlement status for the restaurant.
// Read-only; always allowed so suspended customers still see history + paywall.

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { MODULE_DEFINITIONS, type ModuleId } from "@/domain/modules/module-catalog";
import { getModuleStatus } from "@/services/bookings/module-guard";

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("admin:all");
    const result = [];
    for (const mod of MODULE_DEFINITIONS) {
      const status = await getModuleStatus(restaurantId, mod.id as ModuleId);
      result.push({
        id: mod.id,
        flagId: mod.flagId,
        label: mod.label,
        ...status,
        graceUntil: status.graceUntil?.toISOString() ?? null,
      });
    }
    return NextResponse.json(result);
  } catch (error) {
    return handleTenantError(error);
  }
}
