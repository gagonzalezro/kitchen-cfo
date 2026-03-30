// src/app/api/admin/engine-health/route.ts
// GET /api/admin/engine-health — recent run history + basic success rate for the restaurant

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getEngineHealth } from "@/services/admin/engine-health";

export type {
  EngineHealthResult,
  RunSummary,
} from "@/services/admin/engine-health";

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("reports:view");
    return NextResponse.json(await getEngineHealth(restaurantId));
  } catch (error) {
    return handleTenantError(error);
  }
}
