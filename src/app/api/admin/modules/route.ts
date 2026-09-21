// src/app/api/admin/modules/route.ts
// GET /api/admin/modules — customer module management list.
// Owner-facing: what each module resolves, contract state, active/paused,
// dependencies, pending data, effect of pausing, allowed action.
// Never exposes engine flags, technical IDs or commercial-grant toggles.

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { MODULE_DEFINITIONS } from "@/domain/modules/module-catalog";
import { getModulePolicy } from "@/domain/modules/module-policy";
import { getModuleAccess } from "@/services/modules/module-access-service";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("settings:write");

    const entitlementDelegate = getOptionalPrismaDelegate<{
      findUnique: (args: unknown) => Promise<{
        origin: string | null;
        validUntil: Date | null;
        trialEndsAt: Date | null;
        suspendedAt: Date | null;
      } | null>;
    }>("moduleEntitlement", "Module entitlements");

    const settingDelegate = getOptionalPrismaDelegate<{
      findUnique: (args: unknown) => Promise<{ enabled: boolean } | null>;
    }>("restaurantModuleSetting", "Module settings");

    const result = [];
    for (const mod of MODULE_DEFINITIONS) {
      const [decision, entitlement, setting] = await Promise.all([
        getModuleAccess(restaurantId, mod.id),
        entitlementDelegate?.findUnique({
          where: { restaurantId_moduleId: { restaurantId, moduleId: mod.id } },
        }).catch(() => null),
        settingDelegate?.findUnique({
          where: { restaurantId_moduleId: { restaurantId, moduleId: mod.id } },
        }).catch(() => null),
      ]);

      const policy = getModulePolicy(mod.id);
      const contracted = Boolean(entitlement) && decision.reasons.every(
        (r) => !/No entitlement|expired/i.test(r),
      );

      result.push({
        id: mod.id,
        label: policy.label,
        solves: policy.solves,
        contracted,
        contractOrigin: entitlement?.origin ?? null,
        contractValidUntil:
          entitlement?.validUntil instanceof Date
            ? entitlement.validUntil.toISOString().slice(0, 10)
            : null,
        trialEndsAt:
          entitlement?.trialEndsAt instanceof Date
            ? entitlement.trialEndsAt.toISOString()
            : null,
        suspended: Boolean(entitlement?.suspendedAt),
        active: (setting?.enabled ?? true) && decision.canRunAutomation,
        paused: (setting?.enabled ?? true) === false,
        dependencies: policy.dependsOn,
        pendingData: decision.reasons.filter((r) =>
          /coverage|missing|data|baseline/i.test(r),
        ),
        effectOfPausing: policy.effectOfPausing,
        blockedWhilePaused: policy.blockedWhilePaused,
        allowedAction: decision.canRunAutomation
          ? "Operational"
          : decision.canWrite
            ? "Enter and import; automation paused"
            : "View history only",
        capabilities: {
          canReadHistory: decision.canReadHistory,
          canWrite: decision.canWrite,
          canRunAutomation: decision.canRunAutomation,
          canExport: decision.canExport,
          canCreateReservation: decision.canCreateReservation,
        },
        reasons: decision.reasons,
      });
    }
    return NextResponse.json(result);
  } catch (error) {
    return handleTenantError(error);
  }
}
