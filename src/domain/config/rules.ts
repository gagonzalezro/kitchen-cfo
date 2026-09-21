// src/domain/config/rules.ts
// Kitchen CFO AI-v2 — Frozen Domain Thresholds
// All financial and data quality rules as typed constants.
// Never use magic numbers in the engine — reference these.

export const RULES = {
  // Variance direction thresholds (AUD)
  VARIANCE_OVER_THRESHOLD_AUD: 50,
  VARIANCE_UNDER_THRESHOLD_AUD: -50,

  // Data Confidence Index (DCI) — weighted score
  DCI_SCORE_HIGH: 85,       // score >= 85 → HIGH
  DCI_SCORE_MEDIUM: 60,     // score 60-84 → MEDIUM, < 60 → LOW
  DCI_WEIGHT_SALES: 40,     // sales coverage weight (% of 100)
  DCI_WEIGHT_PURCHASES: 35, // purchase coverage weight
  DCI_WEIGHT_RECIPES: 25,   // recipe coverage weight

  // G7: Purchase excess suppression when purchase data too sparse
  PURCHASE_EXCESS_SUPPRESS_PURCHASE_COVERAGE_PCT: 70,

  // Recipe coverage gates
  RECIPE_COVERAGE_ABORT_PCT: 30,    // < 30%  → engine does not run
  RECIPE_COVERAGE_LOW_PCT: 60,      // 30-59% → DCI forced LOW
  RECIPE_COVERAGE_WARNING_PCT: 80,  // 60-79% → warning, engine runs

  // Purchase excess flag threshold
  PURCHASE_EXCESS_FLAG_THRESHOLD_PCT: 8,      // ingredient excess > 8% of purchased

  // Recoverable margin recovery rates
  RECOVERY_RATE_PRICE: 0.80,   // 80% of price variance is recoverable
  RECOVERY_RATE_USAGE: 0.70,   // 70% of usage variance is recoverable
  RECOVERY_RATE_UNEXPLAINED: 0.30, // 30% of unexplained variance is recoverable (lower confidence)

  // Rankings limits
  TOP_MARGIN_DROPS: 8,
  TOP_PURCHASE_EXCESS_FLAGS: 8,
  TOP_WINS: 5,

  // Win detection threshold (ingredient under theoretical by this AUD)
  WIN_THRESHOLD_AUD: -20,

  // Savings recovery rate (legacy, used when no decomposition)
  POTENTIAL_SAVINGS_RECOVERY_RATE: 0.70,

  // Insight guardrails
  WOW_MIN_PRIOR_SALES_DAYS: 3,            // suppress WoW insights if prior week had fewer sales days
  COVERAGE_GAP_THEORETICAL_EPSILON: 0.01,  // AP qty below this = no meaningful recipe (unit-agnostic heuristic: 10g/10ml/0.01 EACH)

  // Degraded mode (recipe coverage < ABORT threshold)
  DCI_SCORE_CAP_DEGRADED: 40,             // max DCI score when running without recipe baseline

  // Engine mode selection thresholds
  MODE_RECIPE_COVERAGE_FULL: 80,     // >= 80% → FULL_VARIANCE
  MODE_RECIPE_COVERAGE_LIGHT: 40,    // >= 40% → RECIPE_LIGHT, < 40% → INGREDIENT_INTELLIGENCE

  // Recipe Coverage Acceleration — Top-N fast-track (80/20 rule)
  FAST_TRACK_TOP_N: 10, // focus onboarding on top-N revenue items

  // Price variance detector
  PRICE_VARIANCE_THRESHOLD_PCT: 5,   // flag if price moved > 5%
  PRICE_VARIANCE_MIN_PURCHASE_LINES: 1, // need at least 1 previous purchase to compare

  // Usage drift detector
  USAGE_DRIFT_MIN_EXPECTED_QTY: 1,   // suppress drift percentages when the recipe baseline is too small

  // Purchase anomaly detector
  PURCHASE_ANOMALY_THRESHOLD_PCT: 30, // flag if qty > 30% above baseline
  PURCHASE_ANOMALY_MIN_WEEKS: 2,      // need 2+ prior weeks to build baseline
} as const;
