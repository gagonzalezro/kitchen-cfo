// src/app/api/recipes/fast-track/route.ts
// GET /api/recipes/fast-track — Top-10 Menu Item Fast-Track.
// Revenue-ranked recipe prioritisation (80/20 rule): which POS items to map
// first to unlock FULL_VARIANCE on the primary margin drivers.
// Query params: ?weeks=8 (1-52), ?top=10

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { getRecipeFastTrack } from "@/services/admin/recipe-fast-track";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId, brandId } = await requireTenantRestaurantId();

    const params = request.nextUrl.searchParams;
    const weeks = Number(params.get("weeks") ?? 8);
    const top = Number(params.get("top") ?? 10);

    const result = await getRecipeFastTrack(
      restaurantId,
      brandId,
      Number.isFinite(weeks) ? weeks : 8,
      Number.isFinite(top) ? top : 10,
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleTenantError(error);
  }
}
