// src/services/bookings/module-guard.ts
// Kitchen CFO — Module entitlement guard.
// ACTIVE → GRACE (writes + banner) → SUSPENDED (read-only + paywall, no export).
// Reads are always allowed; ledger is never deleted. See ADR-0003.

import { TenantError } from "@/lib/tenant";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import {
  MODULE_FLAG_BY_ID,
  type ModuleId,
} from "@/domain/modules/module-catalog";
import {
  canExportInStatus,
  canWriteInStatus,
  resolveEntitlementStatus,
  type EntitlementStatus,
} from "@/domain/modules/entitlement";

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

async function getGraceUntil(
  restaurantId: string,
  moduleId: ModuleId
): Promise<Date | null> {
  const delegate = getOptionalPrismaDelegate<{
    findUnique: (args: unknown) => Promise<{ graceUntil: Date | null } | null>;
  }>("moduleEntitlement", "Module entitlements");
  if (!delegate?.findUnique) return null;
  const row = await delegate.findUnique({
    where: { restaurantId_moduleId: { restaurantId, moduleId } },
  });
  return row?.graceUntil ?? null;
}

export async function getModuleStatus(
  restaurantId: string,
  moduleId: ModuleId
): Promise<ModuleStatus> {
  const flagId = MODULE_FLAG_BY_ID[moduleId];
  const flagEnabled = await isRestaurantFlagEnabled(restaurantId, flagId);
  const graceUntil = await getGraceUntil(restaurantId, moduleId);
  const status = resolveEntitlementStatus({ flagEnabled, graceUntil });
  return {
    moduleId,
    flagEnabled,
    graceUntil,
    status,
    canWrite: canWriteInStatus(status),
    canRead: true,
    canExport: canExportInStatus(status),
    paywall: status === "SUSPENDED",
  };
}

/** Reads (ledger, guests, slots) are always allowed, even when suspended. */
export async function requireModuleRead(
  restaurantId: string,
  moduleId: ModuleId
): Promise<ModuleStatus> {
  return getModuleStatus(restaurantId, moduleId);
}

/** Throws 403 + paywall when SUSPENDED. Allows ACTIVE and GRACE. */
export async function requireModuleWrite(
  restaurantId: string,
  moduleId: ModuleId
): Promise<ModuleStatus> {
  const status = await getModuleStatus(restaurantId, moduleId);
  if (!status.canWrite) {
    throw new TenantError(`Module ${moduleId} is suspended — renew to keep accepting changes`, 403);
  }
  return status;
}

/** Throws 403 when export is not allowed (SUSPENDED). */
export async function assertExportAllowed(
  restaurantId: string,
  moduleId: ModuleId
): Promise<ModuleStatus> {
  const status = await getModuleStatus(restaurantId, moduleId);
  if (!status.canExport) {
    throw new TenantError(`Export blocked while ${moduleId} is suspended`, 403);
  }
  return status;
}
