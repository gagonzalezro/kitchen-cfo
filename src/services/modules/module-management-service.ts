// src/services/modules/module-management-service.ts
// Kitchen CFO — Module management (commercial grants + operational settings).
// Commercial grants are admin-only. PATCH settings only flips the venue's own
// operational preference (enabled/paused) — it can never grant a contract.
// Every change appends a ModuleAccessEvent with actor + reason.

import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { prisma } from "@/lib/db";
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

type EventKind =
  | "ENTITLEMENT_GRANTED"
  | "ENTITLEMENT_REVOKED"
  | "ENTITLEMENT_SUSPENDED"
  | "ENTITLEMENT_UNSUSPENDED"
  | "SETTING_ENABLED"
  | "SETTING_DISABLED";

/** Minimal surface used inside the entitlement transaction. */
type EntitlementTx = {
  $executeRaw?: (query: Prisma.Sql) => Promise<unknown>;
  moduleEntitlement: {
    findUnique: (args: unknown) => Promise<Record<string, unknown> | null>;
    upsert: (args: unknown) => Promise<unknown>;
    update: (args: unknown) => Promise<unknown>;
  };
  moduleAccessEvent: {
    create: (args: unknown) => Promise<unknown>;
    findFirst?: (args: unknown) => Promise<Record<string, unknown> | null>;
  };
  restaurantModuleSetting: {
    upsert: (args: unknown) => Promise<unknown>;
  };
};

function requireEntitlementModels(): void {
  // Fail closed with a clear message when the generated client is stale.
  const entitlement = getOptionalPrismaDelegate<{ upsert: unknown }>(
    "moduleEntitlement",
    "Module entitlements",
  );
  const event = getOptionalPrismaDelegate<{ create: unknown }>(
    "moduleAccessEvent",
    "Module access events",
  );
  if (!entitlement?.upsert || !event?.create) {
    throw new Error("Module entitlements unavailable");
  }
}

/**
 * E01: the audit event is part of the same transaction as the grant.
 * A grant persisted without its ModuleAccessEvent must fail the operation —
 * there is no silent best-effort path anymore.
 */
async function logEvent(
  tx: EntitlementTx,
  params: {
    restaurantId: string;
    moduleId: ModuleId;
    kind: EventKind;
    actor: string;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
  },
) {
  await tx.moduleAccessEvent.create({
    data: {
      restaurantId: params.restaurantId,
      moduleId: params.moduleId,
      kind: params.kind,
      actor: params.actor,
      reason: params.reason ?? null,
      metadata: (params.metadata ?? null) as unknown as Prisma.InputJsonValue,
    },
  });
}

function sameInstant(a: unknown, b: Date | null | undefined): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  const left = a instanceof Date ? a.getTime() : new Date(a as string).getTime();
  const right = (b as Date).getTime();
  return left === right;
}

function sameText(a: unknown, b: string | null | undefined): boolean {
  const left = (a as string | null | undefined) ?? null;
  return left === (b ?? null);
}

/**
 * Admin-only commercial grant (pilots, trials, contracts). No Stripe needed.
 *
 * Idempotency (E01): a repeated request with state identical to the current
 * entitlement AND to the latest ENTITLEMENT_GRANTED event (same actor,
 * reason, origin) returns the existing row with `deduped: true` — no new
 * event. An intentional renewal carries new dates/terms and writes a new
 * event. Grant + event run in one transaction: audit failure rolls back.
 */
export async function grantModuleEntitlement(input: GrantInput): Promise<{
  entitlement: unknown;
  deduped: boolean;
}> {
  requireEntitlementModels();
  const key = {
    restaurantId_moduleId: { restaurantId: input.restaurantId, moduleId: input.moduleId },
  };
  return prisma.$transaction(async (tx) => {
    const client = tx as unknown as EntitlementTx;
    // E01-concurrency: serialize concurrent grants for the same key so two
    // identical in-flight requests cannot both pass the replay check and
    // emit duplicate events. Advisory xact lock: held to commit/rollback,
    // no table lock, no effect on other keys. Absent in unit-test doubles.
    await client.$executeRaw?.(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`${input.restaurantId}:${input.moduleId}`}))`,
    );
    const current = await client.moduleEntitlement.findUnique({ where: key });
    if (
      current &&
      current.suspendedAt == null &&
      sameText(current.origin, input.origin) &&
      sameInstant(current.validFrom, input.validFrom ?? null) &&
      sameInstant(current.validUntil, input.validUntil ?? null) &&
      sameInstant(current.trialEndsAt, input.trialEndsAt ?? null) &&
      sameText(current.notes, input.notes ?? null)
    ) {
      const lastEvent = await client.moduleAccessEvent.findFirst?.({
        where: {
          restaurantId: input.restaurantId,
          moduleId: input.moduleId,
          kind: "ENTITLEMENT_GRANTED",
        },
        orderBy: { createdAt: "desc" },
      });
      const lastMeta = (lastEvent?.metadata ?? null) as { origin?: unknown } | null;
      if (
        lastEvent &&
        lastEvent.actor === input.actor &&
        sameText(lastEvent.reason, input.reason ?? null) &&
        (lastMeta?.origin ?? null) === input.origin
      ) {
        return { entitlement: current, deduped: true };
      }
    }
    const result = await client.moduleEntitlement.upsert({
      where: key,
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
    await logEvent(client, {
      restaurantId: input.restaurantId,
      moduleId: input.moduleId,
      kind: "ENTITLEMENT_GRANTED",
      actor: input.actor,
      reason: input.reason ?? null,
      metadata: { origin: input.origin },
    });
    return { entitlement: result, deduped: false };
  });
}

export async function suspendModuleEntitlement(params: {
  restaurantId: string;
  moduleId: ModuleId;
  actor: string;
  reason?: string | null;
}) {
  requireEntitlementModels();
  return prisma.$transaction(async (tx) => {
    const client = tx as unknown as EntitlementTx;
    const result = await client.moduleEntitlement.update({
      where: {
        restaurantId_moduleId: { restaurantId: params.restaurantId, moduleId: params.moduleId },
      },
      data: { suspendedAt: new Date(), suspendReason: params.reason ?? null },
    });
    await logEvent(client, { ...params, kind: "ENTITLEMENT_SUSPENDED" });
    return result;
  });
}

/** Owner flips their own operational preference. Never grants a contract. */
export async function updateModuleSetting(params: {
  restaurantId: string;
  moduleId: ModuleId;
  enabled: boolean;
  actor: string;
  reason?: string | null;
}) {
  requireEntitlementModels();
  return prisma.$transaction(async (tx) => {
    const client = tx as unknown as EntitlementTx;
    const result = await client.restaurantModuleSetting.upsert({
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
    await logEvent(client, {
      restaurantId: params.restaurantId,
      moduleId: params.moduleId,
      kind: params.enabled ? "SETTING_ENABLED" : "SETTING_DISABLED",
      actor: params.actor,
      reason: params.reason ?? null,
    });
    return result;
  });
}
