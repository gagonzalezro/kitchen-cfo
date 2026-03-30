// src/services/feature-flags/feature-flag-service.ts
// Kitchen CFO AI-v2 — Feature Flag Service
// Loads per-restaurant flag overrides from DB and merges with defaults.
// Used by the pipeline to determine which detectors to enable.

import { prisma } from "@/lib/db";
import { FLAG_DEFINITIONS, isFlagEnabled } from "@/domain/config/feature-flags";

export interface ResolvedFlags {
  /** Map of flagId → enabled */
  flags: Record<string, boolean>;
  /** Set of disabled detector IDs (for EngineInput.disabledDetectors) */
  disabledDetectors: Set<string>;
}

/**
 * Loads per-restaurant feature flag overrides and resolves all flags.
 * Falls back to defaults from FLAG_DEFINITIONS when no override exists.
 */
export async function resolveFlags(restaurantId: string): Promise<ResolvedFlags> {
  const overrideRows = await prisma.restaurantFeatureFlag.findMany({
    where: { restaurantId },
    select: { flagId: true, enabled: true },
  });

  const overrides: Record<string, boolean> = Object.fromEntries(
    overrideRows.map((r) => [r.flagId, r.enabled])
  );

  const flags: Record<string, boolean> = Object.fromEntries(
    FLAG_DEFINITIONS.map((f) => [f.id, isFlagEnabled(f.id, overrides)])
  );

  const disabledDetectors = new Set<string>();
  for (const f of FLAG_DEFINITIONS) {
    if (f.category === "detector" && !flags[f.id]) {
      disabledDetectors.add(f.id);
    }
  }

  return { flags, disabledDetectors };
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
  // Ensure the global flag definition exists in DB (seed-on-demand)
  await prisma.featureFlag.upsert({
    where: { id: flagId },
    update: {},
    create: {
      id: flagId,
      description: FLAG_DEFINITIONS.find((f) => f.id === flagId)?.description ?? flagId,
      defaultOn: FLAG_DEFINITIONS.find((f) => f.id === flagId)?.defaultOn ?? true,
      category: FLAG_DEFINITIONS.find((f) => f.id === flagId)?.category ?? "detector",
    },
  });

  await prisma.restaurantFeatureFlag.upsert({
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
  await prisma.restaurantFeatureFlag.deleteMany({
    where: { restaurantId, flagId },
  });
}
