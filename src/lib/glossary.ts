// src/lib/glossary.ts
// ProfitLens — Financial glossary for plain-language tooltips
// Single source of truth for all financial term explanations.

export type GlossaryEntry = {
  /** Short alias shown next to the abbreviation, e.g. "Food Cost" */
  alias: string;
  /** Plain-language tooltip (1-2 sentences, no jargon) */
  tip: string;
};

/**
 * Centralized glossary of financial terms used across the app.
 * Keys are the short labels used in MetricCard / KPI grids.
 * Usage: `GLOSSARY["FC%"]` → `{ alias: "Food Cost", tip: "..." }`
 */
export const GLOSSARY: Record<string, GlossaryEntry> = {
  // Core KPIs
  "FC%": {
    alias: "Food Cost",
    tip: "What share of your sales revenue goes to buying ingredients. Lower is better — most restaurants target 28–35%.",
  },
  "Food cost": {
    alias: "Food Cost %",
    tip: "What share of your sales revenue goes to buying ingredients. Lower is better — most restaurants target 28–35%.",
  },
  "Avg FC% (4wk)": {
    alias: "Rolling Food Cost",
    tip: "Average food cost percentage over the last 4 weeks. Smooths out single-week noise to show the real trend.",
  },
  Sales: {
    alias: "Revenue",
    tip: "Total revenue from POS sales this week, before any costs are deducted.",
  },
  "Margin leak": {
    alias: "Avoidable Loss",
    tip: "Money lost because actual food cost exceeded the theoretical cost based on your recipes. Caused by waste, over-portioning, or unrecorded price changes.",
  },
  "Execution efficiency": {
    alias: "Cost Control",
    tip: "Your actual food cost came in under the theoretical limit — you're running tighter than the recipes require.",
  },
  "Recoverable profit": {
    alias: "Fixable Savings",
    tip: "The portion of margin leak that can be fixed with operational changes like tightening portions, reducing waste, or renegotiating prices.",
  },
  "Cumulative Savings": {
    alias: "Total Identified",
    tip: "Sum of all recoverable profit identified across every report generated so far.",
  },

  // Data quality
  DCI: {
    alias: "Data Confidence",
    tip: "How complete and reliable your data is this week. More sales days + more purchase records = higher confidence. HIGH means the numbers are trustworthy.",
  },
  "Latest DCI": {
    alias: "Data Confidence",
    tip: "The confidence level of your most recent report. HIGH = reliable numbers, LOW = partial data, treat as directional only.",
  },

  // Ingredient metrics
  "AP Price": {
    alias: "Purchase Price",
    tip: "What you pay the supplier per unit, before accounting for yield loss (peeling, trimming, cooking shrink).",
  },
  Yield: {
    alias: "Usable %",
    tip: "The usable percentage of an ingredient after prep. 80% yield means 20% is lost to trimming, peeling, or cooking.",
  },

  // Report metrics
  Variance: {
    alias: "Cost Gap",
    tip: "The difference between what your food should have cost (based on recipes × sales) and what it actually cost. Positive = you overspent.",
  },
  "Recipe Coverage": {
    alias: "Recipe Completeness",
    tip: "What percentage of your menu items have complete recipes entered in the system. Higher coverage = more accurate food cost calculations.",
  },
  "Purchase Coverage": {
    alias: "Invoice Completeness",
    tip: "What percentage of your ingredients have recent purchase records. Missing invoices create gaps in cost calculations.",
  },
  "Theoretical Cost": {
    alias: "Expected Cost",
    tip: "What food should cost if every dish is made exactly to recipe, with zero waste. The benchmark your actual cost is measured against.",
  },

  // Dashboard
  Reports: {
    alias: "Weeks Analysed",
    tip: "Total number of weekly reports generated. More reports means better trend analysis.",
  },
};

/**
 * Get tooltip content for a metric label.
 * Returns undefined if no glossary entry exists (no tooltip needed).
 */
export function getTooltip(label: string): string | undefined {
  return GLOSSARY[label]?.tip;
}
