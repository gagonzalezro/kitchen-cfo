// src/domain/config/rules.ts
// Kitchen CFO AI-v2 — Frozen Domain Thresholds
// All financial and data quality rules as typed constants.
// Never use magic numbers in the engine — reference these.

export const RULES = {
  // Variance direction thresholds (AUD)
  VARIANCE_OVER_THRESHOLD_AUD: 50,
  VARIANCE_UNDER_THRESHOLD_AUD: -50,

  // Data Confidence Index (DCI)
  DCI_HIGH_SALES_DAYS: 7,
  DCI_HIGH_PURCHASE_COVERAGE_PCT: 90,
  DCI_MEDIUM_SALES_DAYS: 5,
  DCI_MEDIUM_PURCHASE_COVERAGE_PCT: 70,

  // Recipe coverage gates
  RECIPE_COVERAGE_ABORT_PCT: 30,    // < 30%  → engine does not run
  RECIPE_COVERAGE_LOW_PCT: 60,      // 30-59% → DCI forced LOW
  RECIPE_COVERAGE_WARNING_PCT: 80,  // 60-79% → warning, engine runs

  // Waste flag threshold
  WASTE_FLAG_THRESHOLD_PCT: 8,      // ingredient wasted > 8% of purchased

  // Recoverable margin recovery rates
  RECOVERY_RATE_PRICE: 0.80,   // 80% of price variance is recoverable
  RECOVERY_RATE_USAGE: 0.70,   // 70% of usage variance is recoverable
  RECOVERY_RATE_WASTE: 0.50,   // 50% of waste is recoverable

  // Rankings limits
  TOP_MARGIN_DROPS: 8,
  TOP_WASTE_FLAGS: 8,
  TOP_WINS: 5,

  // Win detection threshold (ingredient under theoretical by this AUD)
  WIN_THRESHOLD_AUD: -20,

  // Savings recovery rate (legacy, used when no decomposition)
  POTENTIAL_SAVINGS_RECOVERY_RATE: 0.70,
} as const;
