// src/domain/prep/computeRecipeFastTrack.ts
// Recipe Coverage Acceleration — Top-N Menu Item Fast-Track (80/20 rule).
// Pure, no I/O. Revenue-weighted: 70% of food spend is driven by the
// top 10-12 revenue items, so onboarding prioritises those first.
// All percentages are rounded to 1 decimal here; React formats only.

import { Decimal } from "decimal.js";
import { RULES } from "@/domain/config/rules";

export interface FastTrackItemInput {
  posItemId: string;
  name: string;
  posCode: string;
  revenue: number; // AUD over the observation window
  hasRecipe: boolean;
}

export interface FastTrackRankedItem {
  posItemId: string;
  name: string;
  posCode: string;
  revenueAud: number;
  revenueSharePct: number;
  cumulativeRevenueAud: number;
  cumulativePct: number;
  hasRecipe: boolean;
  rank: number;
}

export interface RecipeFastTrackResult {
  totalRevenueAud: number;
  mappedRevenueAud: number;
  mappedCount: number;
  totalCount: number;
  coveragePct: number;
  topN: number;
  topNRevenueAud: number;
  topNCoveragePct: number;
  topNMappedCount: number;
  /** Projected revenue coverage if every top-N item had a recipe. */
  projectedTopNCoveragePct: number;
  /** Smallest prefix of the revenue ranking reaching FULL_VARIANCE (80%), or null. */
  recipesNeededForFull: number | null;
  ranked: FastTrackRankedItem[];
  /** Unmapped items in revenue order — the priority queue for onboarding. */
  priorityQueue: FastTrackRankedItem[];
}

function round1(value: Decimal): number {
  return value.toDecimalPlaces(1).toNumber();
}

function round2(value: Decimal): number {
  return value.toDecimalPlaces(2).toNumber();
}

/**
 * Ranks POS items by revenue (desc) and computes revenue-weighted coverage.
 * @param items - one entry per active POS item (sentinel rows excluded upstream)
 * @param topN - defaults to RULES.FAST_TRACK_TOP_N (10)
 */
export function computeRecipeFastTrack(
  items: FastTrackItemInput[],
  topN: number = RULES.FAST_TRACK_TOP_N,
): RecipeFastTrackResult {
  const safeTopN = Number.isFinite(topN) && topN > 0 ? Math.floor(topN) : RULES.FAST_TRACK_TOP_N;

  const sorted = [...items]
    .map((item) => ({
      posItemId: item.posItemId,
      name: item.name,
      posCode: item.posCode,
      revenue: Number.isFinite(item.revenue) && item.revenue > 0 ? item.revenue : 0,
      hasRecipe: item.hasRecipe,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const totalRevenue = sorted.reduce((sum, item) => sum.plus(item.revenue), new Decimal(0));
  const mappedRevenue = sorted.reduce(
    (sum, item) => (item.hasRecipe ? sum.plus(item.revenue) : sum),
    new Decimal(0),
  );

  const totalNum = totalRevenue.toNumber();
  const coveragePct = totalNum > 0 ? round1(mappedRevenue.div(totalRevenue).mul(100)) : 0;

  const ranked: FastTrackRankedItem[] = [];
  let cumulative = new Decimal(0);
  for (let index = 0; index < sorted.length; index++) {
    const item = sorted[index];
    cumulative = cumulative.plus(item.revenue);
    const revenueShare = totalNum > 0 ? round1(new Decimal(item.revenue).div(totalRevenue).mul(100)) : 0;
    ranked.push({
      posItemId: item.posItemId,
      name: item.name,
      posCode: item.posCode,
      revenueAud: round2(new Decimal(item.revenue)),
      revenueSharePct: revenueShare,
      cumulativeRevenueAud: round2(cumulative),
      cumulativePct: totalNum > 0 ? round1(cumulative.div(totalRevenue).mul(100)) : 0,
      hasRecipe: item.hasRecipe,
      rank: index + 1,
    });
  }

  const topSlice = ranked.slice(0, safeTopN);
  const topNRevenue = topSlice.reduce((sum, item) => sum.plus(item.revenueAud), new Decimal(0));
  const topNMappedRevenue = topSlice.reduce(
    (sum, item) => (item.hasRecipe ? sum.plus(item.revenueAud) : sum),
    new Decimal(0),
  );
  const topNMappedCount = topSlice.filter((item) => item.hasRecipe).length;

  const topNCoveragePct = totalNum > 0 ? round1(topNRevenue.div(totalRevenue).mul(100)) : 0;

  // Projected coverage if every top-N item were mapped:
  // current mapped revenue + unmapped revenue inside the top-N slice.
  const topNUnmappedRevenue = topNRevenue.minus(topNMappedRevenue);
  const projectedMapped = mappedRevenue.plus(topNUnmappedRevenue);
  const projectedTopNCoveragePct =
    totalNum > 0 ? round1(projectedMapped.div(totalRevenue).mul(100)) : 0;

  // Smallest revenue-ranked prefix reaching FULL_VARIANCE threshold.
  // Walk the ranking; an unmapped item inside the prefix counts as one recipe
  // still needed. Already at FULL_VARIANCE → 0.
  let recipesNeededForFull: number | null = null;
  if (totalNum > 0) {
    if (coveragePct >= RULES.MODE_RECIPE_COVERAGE_FULL) {
      recipesNeededForFull = 0;
    } else {
      let prefixRevenue = new Decimal(0);
      let needed = 0;
      for (const item of ranked) {
        prefixRevenue = prefixRevenue.plus(item.revenueAud);
        if (!item.hasRecipe) needed += 1;
        const prefixPct = prefixRevenue.div(totalRevenue).mul(100).toNumber();
        if (prefixPct >= RULES.MODE_RECIPE_COVERAGE_FULL) {
          recipesNeededForFull = needed;
          break;
        }
      }
    }
  }

  return {
    totalRevenueAud: round2(totalRevenue),
    mappedRevenueAud: round2(mappedRevenue),
    mappedCount: sorted.filter((item) => item.hasRecipe).length,
    totalCount: sorted.length,
    coveragePct,
    topN: safeTopN,
    topNRevenueAud: round2(topNRevenue),
    topNCoveragePct,
    topNMappedCount,
    projectedTopNCoveragePct,
    recipesNeededForFull,
    ranked,
    priorityQueue: ranked.filter((item) => !item.hasRecipe),
  };
}
