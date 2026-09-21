// src/services/bookings/module-guard.ts
// Kitchen CFO — Module entitlement guard.
//
// DEPRECATED: delegates to the shared service at
// src/services/modules/module-access-service.ts.
// Kept so existing bookings call sites keep working while block 5 migrates
// them to the shared guard. New code must import from services/modules.

import type { ModuleId } from "@/domain/modules/module-catalog";
import {
  getModuleAccess,
  requireModuleRead,
  requireModuleWrite,
  assertExportAllowed,
  type ModuleAccessDecision,
} from "@/services/modules/module-access-service";
import type { EntitlementStatus } from "@/domain/modules/entitlement";

export interface ModuleStatus {
  moduleId: ModuleId;
  flagEnabled: boolean;
  graceUntil: Date | null;
  status: EntitlementStatus;
  canWrite: boolean;
  canRead: boolean;
  canExport: boolean;
  paywall: boolean;
}

function toLegacyStatus(decision: ModuleAccessDecision): ModuleStatus {
  const canWrite = decision.canWrite;
  const canExport = decision.canExport;
  const status: EntitlementStatus =
    canWrite && canExport ? "ACTIVE" : canWrite ? "GRACE" : "SUSPENDED";
  return {
    moduleId: decision.moduleId,
    flagEnabled: canWrite || canExport,
    graceUntil: null,
    status,
    canWrite,
    canRead: true,
    canExport,
    paywall: !canWrite && !canExport,
  };
}

export async function getModuleStatus(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleStatus> {
  return toLegacyStatus(await getModuleAccess(restaurantId, moduleId));
}

/** Reads (ledger, guests, slots) are always allowed, even when suspended. */
export async function requireModuleReadLegacy(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleStatus> {
  return toLegacyStatus(await requireModuleRead(restaurantId, moduleId));
}

export { requireModuleRead, requireModuleWrite, assertExportAllowed };
