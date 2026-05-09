// src/domain/config/feature-flags.ts
// Kitchen CFO AI-v2 — Feature Flag Definitions
// Defines all system flags with their default values.
// Per-restaurant overrides are stored in RestaurantFeatureFlag (DB).
// Pure TS — no I/O.

export type FlagCategory = "ai" | "detector" | "narrative" | "engine";

export interface FlagDefinition {
  id: string;
  description: string;
  defaultOn: boolean;
  category: FlagCategory;
}

export const FLAG_CATEGORY_ORDER: readonly FlagCategory[] = [
  "ai",
  "narrative",
  "detector",
  "engine",
];

export const FLAG_CATEGORY_LABELS: Record<FlagCategory, string> = {
  ai: "AI",
  narrative: "Narrative",
  detector: "Detector",
  engine: "Engine",
};

/** All system feature flags. Keys must match FeatureFlag.id in DB. */
export const FLAG_DEFINITIONS: FlagDefinition[] = [
  // ── AI Surfaces ────────────────────────────────────────────────────────────
  {
    id: "ai.reportQa",
    description: "Allow local AI Q&A on report detail pages",
    defaultOn: true,
    category: "ai",
  },
  {
    id: "ai.intelligenceSummary",
    description: "Allow local AI summaries in Intelligence and HQ views",
    defaultOn: true,
    category: "ai",
  },
  {
    id: "ai.recipeAssistant",
    description: "Allow local AI draft generation in Recipe Builder",
    defaultOn: true,
    category: "ai",
  },
  {
    id: "ai.purchaseScan",
    description: "Allow AI-assisted invoice scanning before purchase import",
    defaultOn: true,
    category: "ai",
  },

  // ── Detectors ──────────────────────────────────────────────────────────────
  {
    id: "detector.priceVariance",
    description: "Detect significant ingredient price movements vs. prior week",
    defaultOn: true,
    category: "detector",
  },
  {
    id: "detector.usageDrift",
    description: "Detect per-ingredient actual vs. expected usage drift",
    defaultOn: true,
    category: "detector",
  },
  {
    id: "detector.recipeDrift",
    description: "Detect week-over-week recipe composition drift",
    defaultOn: true,
    category: "detector",
  },
  {
    id: "detector.prepLoss",
    description: "Detect unexplained prep/waste losses vs. recipe theoretical",
    defaultOn: true,
    category: "detector",
  },
  {
    id: "detector.purchaseAnomalies",
    description: "Detect unusual purchase quantities vs. historical baseline",
    defaultOn: true,
    category: "detector",
  },

  // ── Narrative ──────────────────────────────────────────────────────────────
  {
    id: "narrative.claude",
    description: "Use Claude API for narrative generation (vs. deterministic mode)",
    defaultOn: false, // deterministic is default
    category: "narrative",
  },
  {
    id: "narrative.ollama",
    description: "Use Ollama with Gemma 4 for narrative generation (with deterministic fallback)",
    defaultOn: false,
    category: "narrative",
  },
  {
    id: "narrative.chefFocus",
    description: "Include chef-specific prep focus section in reports",
    defaultOn: true,
    category: "narrative",
  },

  // ── Engine ─────────────────────────────────────────────────────────────────
  {
    id: "engine.snapshotPrices",
    description: "Lock ingredient prices at first generation (prevents catalog drift)",
    defaultOn: true,
    category: "engine",
  },
];

/** Quick lookup: flag id → definition. */
export const FLAG_MAP: Record<string, FlagDefinition> = Object.fromEntries(
  FLAG_DEFINITIONS.map((f) => [f.id, f])
);

/** Returns whether a flag is on given a map of restaurant overrides. */
export function isFlagEnabled(
  flagId: string,
  overrides: Record<string, boolean>
): boolean {
  if (flagId in overrides) return overrides[flagId];
  return FLAG_MAP[flagId]?.defaultOn ?? true;
}
