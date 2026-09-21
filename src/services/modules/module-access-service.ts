// src/services/modules/module-access-service.ts
// Kitchen CFO — Shared module access service (I/O boundary).
// Single decision point for UI, API, jobs and webhooks. Replaces the
// bookings-scoped guard. Never depends on a user session: jobs re-check here.

import { TenantError } from "@/lib/tenant";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import {
  MODULE_FLAG_BY_ID,
  type ModuleId,
} from "@/domain/modules/module-catalog";
import {
  decideModuleAccess,
  type ModuleAccessDecision,
} from "@/domain/modules/module-access";

export type { ModuleAccessDecision };

type EntitlementRow = {
  graceUntil: Date | null;
  suspendedAt: Date | null;
  validFrom: Date | null;
  validUntil: Date | null;
  trialEndsAt: Date | null;
  origin: string | null;
};

type SettingRow = { enabled: boolean | null };

async function loadEntitlement(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<EntitlementRow | null> {
  const delegate = getOptionalPrismaDelegate<{
    findUnique: (args: unknown) => Promise<EntitlementRow | null>;
  }>("moduleEntitlement", "Module entitlements");
  if (!delegate?.findUnique) return null;
  return delegate.findUnique({
    where: { restaurantId_moduleId: { restaurantId, moduleId } },
  });
}

async function loadSetting(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<SettingRow | null> {
  const delegate = getOptionalPrismaDelegate<{
    findUnique: (args: unknown) => Promise<SettingRow | null>;
  }>("restaurantModuleSetting", "Module settings");
  if (!delegate?.findUnique) return null;
  return delegate.findUnique({
    where: { restaurantId_moduleId: { restaurantId, moduleId } },
  });
}

export async function getModuleAccess(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleAccessDecision> {
  const flagId = MODULE_FLAG_BY_ID[moduleId];
  const [flagAvailable, entitlement, setting] = await Promise.all([
    isRestaurantFlagEnabled(restaurantId, flagId),
    loadEntitlement(restaurantId, moduleId),
    loadSetting(restaurantId, moduleId),
  ]);

  // A technical flag NEVER grants a contract: flagAvailable gates rollout,
  // while the commercial right comes from the entitlement row.
  return decideModuleAccess({
    moduleId,
    entitlement: entitlement
      ? {
          flagEnabled: flagAvailable,
          graceUntil: entitlement.graceUntil,
          suspendedAt: entitlement.suspendedAt,
          validFrom: entitlement.validFrom,
          validUntil: entitlement.validUntil,
          trialEndsAt: entitlement.trialEndsAt,
          origin: entitlement.origin,
        }
      : null,
    setting: setting ? { enabled: setting.enabled } : null,
    flagAvailable,
  });
}

/** Reads (history, ledger, guests, slots) are always allowed. */
export async function requireModuleRead(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleAccessDecision> {
  return getModuleAccess(restaurantId, moduleId);
}

/** Throws 403 when writes are not allowed. */
export async function requireModuleWrite(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleAccessDecision> {
  const decision = await getModuleAccess(restaurantId, moduleId);
  if (!decision.canWrite) {
    throw new TenantError(
      `Module ${moduleId} unavailable: ${decision.reasons[0] ?? "access denied"}`,
      403,
    );
  }
  return decision;
}

/**
 * E02 — Throws 403 when NEW restricted operations must not start.
 * Requires a vigente commercial right AND an operationally active module.
 * Unlike requireModuleWrite, this denies while paused (canWrite stays true
 * for shared entry/history). Re-check at the service just before the effect,
 * never only when the job was enqueued.
 */
export async function assertReservationCreateAllowed(
  restaurantId: string,
  moduleId: ModuleId = "BOOKINGS",
): Promise<ModuleAccessDecision> {
  const decision = await getModuleAccess(restaurantId, moduleId);
  if (!decision.canCreateReservation) {
    throw new TenantError(
      `New ${moduleId} operations blocked: ${decision.reasons[0] ?? "access denied"}`,
      403,
    );
  }
  return decision;
}

/** Throws 403 when export is not allowed. */
export async function assertExportAllowed(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleAccessDecision> {
  const decision = await getModuleAccess(restaurantId, moduleId);
  if (!decision.canExport) {
    throw new TenantError(
      `Export blocked for ${moduleId}: ${decision.reasons[0] ?? "access denied"}`,
      403,
    );
  }
  return decision;
}

/** Throws 403 when automations must not start (paused, suspended, no contract). */
export async function assertAutomationAllowed(
  restaurantId: string,
  moduleId: ModuleId,
): Promise<ModuleAccessDecision> {
  const decision = await getModuleAccess(restaurantId, moduleId);
  if (!decision.canRunAutomation) {
    throw new TenantError(
      `Automation blocked for ${moduleId}: ${decision.reasons[0] ?? "access denied"}`,
      403,
    );
  }
  return decision;
}
