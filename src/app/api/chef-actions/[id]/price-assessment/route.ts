// src/app/api/chef-actions/[id]/price-assessment/route.ts
// POST /api/chef-actions/:id/price-assessment — price-change-v1 attribution (E03).
// D04: CHEF records execution (PATCH), but only OWNER/admin (settings:write)
// approves an attribution. Paused FINANCIAL_CORE still allows reviewing
// planned work (module write); suspended/uncontracted deny.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import { createRouteLogger } from "@/lib/logger";
import { priceAssessmentRequestSchema } from "@/validators/price-change-assessment";
import {
  assessActionPriceChange,
  PriceAssessmentError,
} from "@/services/chef-actions/price-change-assessment-service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/chef-actions/[id]/price-assessment", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { userId } = await requirePermission("settings:write");
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
    const { id } = await params;

    const parsed = priceAssessmentRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await assessActionPriceChange({
      restaurantId,
      chefActionId: id,
      actor: userId,
      input: parsed.data,
    });
    log.done({ id, status: result.status, deduped: result.deduped });
    return NextResponse.json(result, { status: result.deduped ? 200 : 201 });
  } catch (error) {
    if (error instanceof PriceAssessmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    log.error("failed", error);
    return handleTenantError(error);
  }
}
