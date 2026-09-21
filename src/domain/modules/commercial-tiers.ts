// src/domain/modules/commercial-tiers.ts
// Kitchen CFO — Commercial tier definitions and module mapping.
// Pure, no I/O.

export type CommercialTier = "STARTER" | "PROFESSIONAL" | "ENTERPRISE";

export interface CommercialTierDefinition {
  tier: CommercialTier;
  label: string;
  description: string;
  includedModules: string[]; // ModuleId strings
  includedFeatureFlags: string[];
  limits: {
    maxRestaurants: number;
    maxUsersPerRestaurant: number;
    apiAccess: boolean;
    whiteLabel: boolean;
  };
}

export const COMMERCIAL_TIER_DEFINITIONS: Record<CommercialTier, CommercialTierDefinition> = {
  STARTER: {
    tier: "STARTER",
    label: "Starter",
    description: "Weekly P&L, variance, recoverable margin for a single venue",
    includedModules: ["FINANCIAL_CORE"],
    includedFeatureFlags: [
      "detector.priceVariance",
      "detector.purchaseAnomalies",
      "engine.snapshotPrices",
    ],
    limits: {
      maxRestaurants: 1,
      maxUsersPerRestaurant: 3,
      apiAccess: false,
      whiteLabel: false,
    },
  },
  PROFESSIONAL: {
    tier: "PROFESSIONAL",
    label: "Professional",
    description: "Chef actions, waste detection, what-if, multi-venue HQ",
    includedModules: ["FINANCIAL_CORE", "INTELLIGENCE", "PREP"],
    includedFeatureFlags: [
      "detector.priceVariance",
      "detector.purchaseAnomalies",
      "detector.usageDrift",
      "detector.recipeDrift",
      "detector.prepLoss",
      "engine.snapshotPrices",
      "ai.intelligenceSummary",
      "ai.recipeAssistant",
      "narrative.chefFocus",
    ],
    limits: {
      maxRestaurants: 5,
      maxUsersPerRestaurant: 10,
      apiAccess: true,
      whiteLabel: false,
    },
  },
  ENTERPRISE: {
    tier: "ENTERPRISE",
    label: "Enterprise",
    description: "Full platform including reservations, unlimited venues",
    includedModules: ["FINANCIAL_CORE", "INTELLIGENCE", "PREP", "BOOKINGS"],
    includedFeatureFlags: [
      // All flags - no restrictions
    ],
    limits: {
      maxRestaurants: -1, // unlimited
      maxUsersPerRestaurant: -1, // unlimited
      apiAccess: true,
      whiteLabel: true,
    },
  },
};

export const TIER_ORDER: CommercialTier[] = ["STARTER", "PROFESSIONAL", "ENTERPRISE"];

export function getTierDefinition(tier: CommercialTier): CommercialTierDefinition {
  return COMMERCIAL_TIER_DEFINITIONS[tier];
}

export function getIncludedModules(tier: CommercialTier): string[] {
  return COMMERCIAL_TIER_DEFINITIONS[tier].includedModules;
}

export function getIncludedFeatureFlags(tier: CommercialTier): string[] {
  return COMMERCIAL_TIER_DEFINITIONS[tier].includedFeatureFlags;
}

export function isModuleIncludedInTier(moduleId: string, tier: CommercialTier): boolean {
  return COMMERCIAL_TIER_DEFINITIONS[tier].includedModules.includes(moduleId);
}

export function tierAllowsModule(tier: CommercialTier, moduleId: string): boolean {
  const def = COMMERCIAL_TIER_DEFINITIONS[tier];
  return def.includedModules.includes(moduleId);
}

export function getMinimumTierForModule(moduleId: string): CommercialTier | null {
  for (const tier of TIER_ORDER) {
    if (isModuleIncludedInTier(moduleId, tier)) return tier;
  }
  return null;
}