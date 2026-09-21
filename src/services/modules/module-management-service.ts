// src/services/modules/module-management-service.ts
// Kitchen CFO — Module management (commercial grants + operational settings).
// Commercial grants are admin-only. PATCH settings only flips the venue's own
// operational preference (enabled/paused) — it can never grant a contract.
// Every change appends a ModuleAccessEvent with actor + reason.

import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import type { ModuleId } from "@/domain/modules/module-catalog";
import { Prisma } from "@prisma/client";

type GrantInput = {
  restaurantId: string;
  moduleId: ModuleId;
  origin: "PILOT" | "TRIAL" | "CONTRACT" | "MANUAL_GRANT";
  actor: string;
  reason?: string | null;
  validFrom?: Date | null;
  validUntil?: Date | null;
  trialEndsAt?: Date | null;
  notes?: string | null;
};

async function logEvent(params: {
  restaurantId: string;
  moduleId: ModuleId;
  kind:
    | "ENTITLEMENT_GRANTED"
    | "ENTITLEMENT_REVOKED"
    | "ENTITLEMENT_SUSPENDED"
    | "ENTITLEMENT_UNSUSPENDED"
    | "SETTING_ENABLED"
    | "SETTING_DISABLED";
  actor: string;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  const delegate = getOptionalPrismaDelegate<{
    create: (args: unknown) => Promise<unknown>;
  }>("moduleAccessEvent", "Module access events");
  if (!delegate?.create) return;
  try {
    await delegate.create({
      data: {
        restaurantId: params.restaurantId,
        moduleId: params.moduleId,
        kind: params.kind,
        actor: params.actor,
        reason: params.reason ?? null,
        metadata: (params.metadata ?? null) as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    // best-effort audit trail
  }
}

/** Admin-only commercial grant (pilots, trials, contracts). No Stripe needed. */
export async function grantModuleEntitlement(input: GrantInput) {
  const delegate = getOptionalPrismaDelegate<{
    upsert: (args: unknown) => Promise<unknown>;
  }>("moduleEntitlement", "Module entitlements");
  if (!delegate?.upsert) throw new Error("Module entitlements unavailable");
  const result = await delegate.upsert({
    where: {
      restaurantId_moduleId: { restaurantId: input.restaurantId, moduleId: input.moduleId },
    },
    update: {
      origin: input.origin,
      validFrom: input.validFrom ?? null,
      validUntil: input.validUntil ?? null,
      trialEndsAt: input.trialEndsAt ?? null,
      suspendedAt: null,
      suspendReason: null,
      grantedBy: input.actor,
      notes: input.notes ?? null,
    },
    create: {
      restaurantId: input.restaurantId,
      moduleId: input.moduleId,
      origin: input.origin,
      validFrom: input.validFrom ?? null,
      validUntil: input.validUntil ?? null,
      trialEndsAt: input.trialEndsAt ?? null,
      grantedBy: input.actor,
      notes: input.notes ?? null,
    },
  });
  await logEvent({
    restaurantId: input.restaurantId,
    moduleId: input.moduleId,
    kind: "ENTITLEMENT_GRANTED",
    actor: input.actor,
    reason: input.reason ?? null,
    metadata: { origin: input.origin },
  });
  return result;
}

export async function suspendModuleEntitlement(params: {
  restaurantId: string;
  moduleId: ModuleId;
  actor: string;
  reason?: string | null;
}) {
  const delegate = getOptionalPrismaDelegate<{
    update: (args: unknown) => Promise<unknown>;
  }>("moduleEntitlement", "Module entitlements");
  if (!delegate?.update) throw new Error("Module entitlements unavailable");
  const result = await delegate.update({
    where: {
      restaurantId_moduleId: { restaurantId: params.restaurantId, moduleId: params.moduleId },
    },
    data: { suspendedAt: new Date(), suspendReason: params.reason ?? null },
  });
  await logEvent({ ...params, kind: "ENTITLEMENT_SUSPENDED" });
  return result;
}

/** Owner flips their own operational preference. Never grants a contract. */
export async function updateModuleSetting(params: {
  restaurantId: string;
  moduleId: ModuleId;
  enabled: boolean;
  actor: string;
  reason?: string | null;
}) {
  const delegate = getOptionalPrismaDelegate<{
    upsert: (args: unknown) => Promise<unknown>;
  }>("restaurantModuleSetting", "Module settings");
  if (!delegate?.upsert) throw new Error("Module settings unavailable");
  const result = await delegate.upsert({
    where: {
      restaurantId_moduleId: { restaurantId: params.restaurantId, moduleId: params.moduleId },
    },
    update: { enabled: params.enabled, updatedBy: params.actor },
    create: {
      restaurantId: params.restaurantId,
      moduleId: params.moduleId,
      enabled: params.enabled,
      updatedBy: params.actor,
    },
  });
  await logEvent({
    restaurantId: params.restaurantId,
    moduleId: params.moduleId,
    kind: params.enabled ? "SETTING_ENABLED" : "SETTING_DISABLED",
    actor: params.actor,
    reason: params.reason ?? null,
  });
  return result;
}
