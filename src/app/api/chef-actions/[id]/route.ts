// src/app/api/chef-actions/[id]/route.ts
// PATCH /api/chef-actions/:id — chef ticks off / reassigns a checklist item.
// VERIFIED is system-owned (week N+1 auto-verification) and cannot be set here.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import { createRouteLogger } from "@/lib/logger";
import {
  updateChefAction,
  ChefActionNotFoundError,
  type ChefActionPatch,
} from "@/services/chef-actions/chef-action-service";
import { ChefActionOwner } from "@prisma/client";

const VALID_STATUS = new Set(["PENDING", "DONE", "SKIPPED"]);
const VALID_OWNER = new Set(Object.values(ChefActionOwner));

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/chef-actions/[id]", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    // D10/E05: any member may complete/reassign, but only with a vigente
    // FINANCIAL_CORE right. Paused still allows completing planned work
    // (canWrite stays true); suspended/uncontracted deny.
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      status?: string;
      owner?: string;
      dueDate?: string | null;
    };

    const patch: ChefActionPatch = {};
    if (body.status !== undefined) {
      if (!VALID_STATUS.has(body.status)) {
        return NextResponse.json(
          { error: "Invalid status. Use PENDING, DONE, or SKIPPED." },
          { status: 400 },
        );
      }
      patch.status = body.status as ChefActionPatch["status"];
    }
    if (body.owner !== undefined) {
      if (!VALID_OWNER.has(body.owner as ChefActionOwner)) {
        return NextResponse.json(
          { error: "Invalid owner. Use KITCHEN, OWNER, or SHARED." },
          { status: 400 },
        );
      }
      patch.owner = body.owner as ChefActionOwner;
    }
    if (body.dueDate !== undefined) {
      if (body.dueDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)) {
        return NextResponse.json(
          { error: "Invalid dueDate. Use YYYY-MM-DD or null." },
          { status: 400 },
        );
      }
      patch.dueDate = body.dueDate;
    }

    const action = await updateChefAction(id, restaurantId, patch);
    log.done({ id, status: action.status });
    return NextResponse.json({ action });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof ChefActionNotFoundError) {
      return NextResponse.json({ error: "Chef action not found" }, { status: 404 });
    }
    if (error instanceof Error && error.name !== "TenantError") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return handleTenantError(error);
  }
}
