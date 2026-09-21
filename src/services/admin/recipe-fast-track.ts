// src/services/admin/recipe-fast-track.ts
// Top-10 Menu Item Fast-Track — revenue-ranked recipe prioritisation.
// Aggregates recent SalesLine revenue per POS item (brand catalog) and runs
// the pure domain ranking. All arithmetic lives in the domain layer.

import { prisma } from "@/lib/db";
import {
  computeRecipeFastTrack,
  type RecipeFastTrackResult,
} from "@/domain/prep/computeRecipeFastTrack";
import { RULES } from "@/domain/config/rules";

/** Sentinel posCode for manual daily totals — aggregate row, excluded from per-item analytics. */
const DAILY_TOTAL_POS_CODE = "DAILY_TOTAL";

const FAST_TRACK_WEEKS = 8;

export interface RecipeFastTrackResponse extends RecipeFastTrackResult {
  weeksScanned: number;
  engineModeTarget: "FULL_VARIANCE";
  fullVarianceThresholdPct: number;
}

export async function getRecipeFastTrack(
  restaurantId: string,
  brandId: string,
  weeks: number = FAST_TRACK_WEEKS,
  topN: number = RULES.FAST_TRACK_TOP_N,
): Promise<RecipeFastTrackResponse> {
  const safeWeeks = Number.isFinite(weeks) && weeks > 0 ? Math.min(Math.floor(weeks), 52) : FAST_TRACK_WEEKS;
  const since = new Date();
  since.setDate(since.getDate() - safeWeeks * 7);

  const [posItems, revenueRows] = await Promise.all([
    prisma.posItem.findMany({
      where: {
        restaurantId: brandId,
        isActive: true,
        posCode: { not: DAILY_TOTAL_POS_CODE },
      },
      select: {
        id: true,
        name: true,
        posCode: true,
        recipes: { select: { recipeId: true }, take: 1 },
      },
      orderBy: { name: "asc" },
    }),
    prisma.salesLine.groupBy({
      by: ["posItemId"],
      where: {
        salesBatch: { restaurantId },
        date: { gte: since },
      },
      _sum: { revenue: true, quantity: true },
    }),
  ]);

  const revenueByPosItem = new Map<string, number>();
  for (const row of revenueRows) {
    revenueByPosItem.set(row.posItemId, Number(row._sum.revenue ?? 0));
  }

  const result = computeRecipeFastTrack(
    posItems.map((pos) => ({
      posItemId: pos.id,
      name: pos.name,
      posCode: pos.posCode,
      revenue: revenueByPosItem.get(pos.id) ?? 0,
      hasRecipe: pos.recipes.length > 0,
    })),
    topN,
  );

  return {
    ...result,
    weeksScanned: safeWeeks,
    engineModeTarget: "FULL_VARIANCE",
    fullVarianceThresholdPct: RULES.MODE_RECIPE_COVERAGE_FULL,
  };
}
