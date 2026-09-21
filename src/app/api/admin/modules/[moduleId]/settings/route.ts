// src/app/api/admin/modules/[moduleId]/settings/route.ts
// PATCH — owner flips their own operational preference (enabled/paused).
// Commercial grants are NEVER touched here (separate admin-only grant flow).

import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { MODULE_FLAG_BY_ID, type ModuleId } from "@/domain/modules/module-catalog";
import { updateModuleSettingsSchema } from "@/validators/module-settings";
import { updateModuleSetting } from "@/services/modules/module-management-service";
import { getModuleAccess } from "@/services/modules/module-access-service";

const MODULE_IDS = new Set(Object.keys(MODULE_FLAG_BY_ID));

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ moduleId: string }> },
) {
  try {
    const { restaurantId, userId } = await requirePermission("settings:write");
    const { moduleId } = await params;
    if (!MODULE_IDS.has(moduleId)) {
      return NextResponse.json({ error: "Unknown module" }, { status: 404 });
    }
    const parsed = updateModuleSettingsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    await updateModuleSetting({
      restaurantId,
      moduleId: moduleId as ModuleId,
      enabled: parsed.data.enabled,
      actor: userId,
    });
    const decision = await getModuleAccess(restaurantId, moduleId as ModuleId);
    return NextResponse.json({
      moduleId,
      enabled: parsed.data.enabled,
      capabilities: {
        canReadHistory: decision.canReadHistory,
        canWrite: decision.canWrite,
        canRunAutomation: decision.canRunAutomation,
        canExport: decision.canExport,
        canCreateReservation: decision.canCreateReservation,
      },
      reasons: decision.reasons,
    });
  } catch (error) {
    return handleTenantError(error);
  }
}
