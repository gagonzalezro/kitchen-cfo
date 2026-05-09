// src/services/feature-flags/feature-flag-service.ts
// Kitchen CFO AI-v2 — Feature Flag Service
// Loads per-restaurant flag overrides from DB and merges with defaults.
// Used by the pipeline to determine which detectors to enable.

import {
  getOptionalPrismaDelegate,
  missingPrismaClientError,
} from "@/lib/prisma-compat";
import { FLAG_DEFINITIONS, isFlagEnabled } from "@/domain/config/feature-flags";

export interface ResolvedFlags {
  /** Map of flagId → enabled */
  flags: Record<string, boolean>;
  /** Raw override rows keyed by flagId. */
  overrides: Record<string, boolean>;
  /** Set of disabled detector IDs (for EngineInput.disabledDetectors) */
  disabledDetectors: Set<string>;
}

function buildResolvedFlags(overrides: Record<string, boolean>): ResolvedFlags {
  const flags: Record<string, boolean> = Object.fromEntries(
    FLAG_DEFINITIONS.map((f) => [f.id, isFlagEnabled(f.id, overrides)])
  );

  const disabledDetectors = new Set<string>();
  for (const f of FLAG_DEFINITIONS) {
    if (f.category === "detector" && !flags[f.id]) {
      disabledDetectors.add(f.id);
    }
  }

  return { flags, overrides, disabledDetectors };
}

/**
 * Loads per-restaurant feature flag overrides and resolves all flags.
 * Falls back to defaults from FLAG_DEFINITIONS when no override exists.
 */
export async function resolveFlags(restaurantId: string): Promise<ResolvedFlags> {
  const restaurantFeatureFlag = getOptionalPrismaDelegate<{
    findMany: (args: unknown) => Promise<Array<{ flagId: string; enabled: boolean }>>;
  }>("restaurantFeatureFlag", "Feature flags");

  if (!restaurantFeatureFlag?.findMany) {
    return buildResolvedFlags({});
  }

  const overrideRows = await restaurantFeatureFlag.findMany({
    where: { restaurantId },
    select: { flagId: true, enabled: true },
  });

  const overrides: Record<string, boolean> = Object.fromEntries(
    overrideRows.map((r) => [r.flagId, r.enabled])
  );

  return buildResolvedFlags(overrides);
}

export async function isRestaurantFlagEnabled(
  restaurantId: string,
  flagId: string
): Promise<boolean> {
  const { flags } = await resolveFlags(restaurantId);
  return flags[flagId] ?? true;
}

/**
 * Upserts a single restaurant flag override.
 * Creates the FeatureFlag row if it doesn't exist (idempotent).
 */
export async function setFlagOverride(
  restaurantId: string,
  flagId: string,
  enabled: boolean
): Promise<void> {
  const featureFlag = getOptionalPrismaDelegate<{
    upsert: (args: unknown) => Promise<unknown>;
  }>("featureFlag", "Feature flags");
  const restaurantFeatureFlag = getOptionalPrismaDelegate<{
    upsert: (args: unknown) => Promise<unknown>;
  }>("restaurantFeatureFlag", "Feature flags");

  if (!featureFlag?.upsert || !restaurantFeatureFlag?.upsert) {
    throw missingPrismaClientError("Feature flag overrides");
  }

  const definition = FLAG_DEFINITIONS.find((f) => f.id === flagId);

  // Ensure the global flag definition exists in DB (seed-on-demand)
  await featureFlag.upsert({
    where: { id: flagId },
    update: {},
    create: {
      id: flagId,
      description: definition?.description ?? flagId,
      defaultOn: definition?.defaultOn ?? true,
      category: definition?.category ?? "detector",
    },
  });

  await restaurantFeatureFlag.upsert({
    where: { restaurantId_flagId: { restaurantId, flagId } },
    update: { enabled },
    create: { restaurantId, flagId, enabled },
  });
}

/**
 * Removes a restaurant flag override, restoring the global default.
 */
export async function resetFlagOverride(
  restaurantId: string,
  flagId: string
): Promise<void> {
  const restaurantFeatureFlag = getOptionalPrismaDelegate<{
    deleteMany: (args: unknown) => Promise<unknown>;
  }>("restaurantFeatureFlag", "Feature flags");

  if (!restaurantFeatureFlag?.deleteMany) {
    throw missingPrismaClientError("Feature flag overrides");
  }

  await restaurantFeatureFlag.deleteMany({
    where: { restaurantId, flagId },
  });
}
