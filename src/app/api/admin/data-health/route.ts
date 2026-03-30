// src/app/api/admin/data-health/route.ts
// GET /api/admin/data-health — Operational data quality metrics for the active restaurant.
//
// Checks:
//  1. Recipe coverage   — POS items mapped to at least one recipe
//  2. Unmapped POS items — active POS items with no recipe
//  3. Stale ingredient prices — price not updated in > 30 days
//  4. Ingredients without packs — no IngredientPack records
//  5. Suppliers without packs — suppliers that haven't supplied anything yet
//  6. Incomplete weeks — last 8 weeks that have sales but no purchases (DCI impact)

import { NextResponse } from "next/server";
import { handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { getDataHealth } from "@/services/admin/data-health";

export type { DataHealthResult } from "@/services/admin/data-health";

export async function GET(): Promise<NextResponse> {
  try {
    const { restaurantId, brandId } = await requirePermission("reports:view");
    return NextResponse.json(await getDataHealth(restaurantId, brandId));
  } catch (error) {
    return handleTenantError(error);
  }
}
