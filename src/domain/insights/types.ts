// src/domain/insights/types.ts
// Kitchen CFO AI-v2 — Typed insight objects produced by the insight engine.
// Pure data — no I/O, no formatting, no prose.

export type InsightType =
  | "price_spike"
  | "over_purchase"     // volume-driven overspend — price flat or improved
  | "usage_anomaly"
  | "compound_issue"    // ingredient has BOTH price + usage problem
  | "cost_target_breach"
  | "coverage_gap"
  | "positive_trend"
  | "efficiency_win"
  | "variance_summary"
  | "wow_revenue"           // week-over-week revenue change
  | "wow_fc_trend"          // week-over-week food cost % change
  | "wow_variance_trend"    // week-over-week variance AUD change
  | "ingredient_price_drift"  // ingredient AP price changed vs prior week
  | "multi_week_fc_trend"     // FC% moving in same direction N consecutive weeks
  | "multi_week_price_drift"; // ingredient AP rising/falling N consecutive weeks

export type InsightSeverity = "critical" | "notable" | "informational";

export interface Insight {
  type: InsightType;
  severity: InsightSeverity;
  ingredientId?: string;
  ingredientName?: string;
  headline: string;
  explanation: string;
  actionable: string;
  impactAud: number;
}
