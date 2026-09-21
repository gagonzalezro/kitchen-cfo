// src/domain/config/industryBenchmarks.ts
// Kitchen CFO AI-v2 — Industry Food-Cost Benchmarks (Bootstrap Mode)
//
// Day-1 restaurants have no prior week to compare against. These benchmarks
// give the First Insight Engine a directional reference so the first report
// can say "purchases look high vs peers" instead of "insufficient data".
//
// Constraints:
//   - Pure constants + pure resolver. No Prisma, no I/O, no async.
//   - Benchmarks are STARTING REFERENCES, not targets. Copy must always hedge
//     ("appears", "starting reference") and amounts stay gated by confidence.
//   - Restaurant.foodCostTargetPct (calibrated per venue) always wins when set.

/** Fallback benchmark when the venue concept is unknown. */
export const DEFAULT_FOOD_COST_BENCHMARK_PCT = 30;

/**
 * Minimum excess (percentage points above benchmark) before the bootstrap
 * candidate fires. Below this the week reads as "near benchmark" → stable.
 */
export const BOOTSTRAP_MIN_EXCESS_PP = 3;

/** Food-cost benchmark (% of sales) by venue concept. Conservative mid-range. */
const CONCEPT_BENCHMARKS: Array<{ match: RegExp; benchmarkPct: number; label: string }> = [
  { match: /fine\s*dining|fine-dining|omakase|degustation/i, benchmarkPct: 32, label: "fine dining" },
  { match: /mexican|taco|burrito|cantina/i, benchmarkPct: 29, label: "Mexican casual" },
  { match: /italian|pizza|pasta|trattoria/i, benchmarkPct: 30, label: "Italian casual" },
  { match: /japanese|sushi|ramen|izakaya/i, benchmarkPct: 31, label: "Japanese casual" },
  { match: /indian|curry|thai|vietnamese|asian/i, benchmarkPct: 29, label: "Asian casual" },
  { match: /cafe|coffee|brunch|bakery/i, benchmarkPct: 28, label: "café" },
  { match: /pub|bar|bistro|tavern/i, benchmarkPct: 30, label: "pub / bistro" },
  { match: /fast|quick|kiosk|takeaway|take-away|burger/i, benchmarkPct: 29, label: "fast casual" },
];

export interface FoodCostBenchmark {
  benchmarkPct: number;
  label: string;
  source: "concept" | "default";
}

/**
 * Resolves the industry starting reference for a venue.
 * Pure function — safe for domain + tests.
 */
export function resolveFoodCostBenchmark(concept?: string | null): FoodCostBenchmark {
  const normalized = (concept ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (normalized) {
    for (const entry of CONCEPT_BENCHMARKS) {
      if (entry.match.test(normalized)) {
        return { benchmarkPct: entry.benchmarkPct, label: entry.label, source: "concept" };
      }
    }
  }
  return { benchmarkPct: DEFAULT_FOOD_COST_BENCHMARK_PCT, label: "independent restaurants", source: "default" };
}
