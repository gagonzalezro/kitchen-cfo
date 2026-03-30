// src/services/admin/data-health.ts
// Shared operational data health service for dashboard and CSV export.

import { prisma } from "@/lib/db";

const STALE_PRICE_DAYS = 30;
const WEEKS_TO_SCAN = 8;

export interface DataHealthResult {
  recipeCoverage: {
    mappedCount: number;
    totalActive: number;
    pct: number;
  };
  unmappedPosItems: {
    count: number;
    items: Array<{ id: string; name: string; posCode: string }>;
  };
  stalePriceIngredients: {
    count: number;
    items: Array<{ id: string; name: string; priceUpdatedAt: string }>;
  };
  ingredientsWithoutPacks: {
    count: number;
    items: Array<{ id: string; name: string }>;
  };
  suppliersWithoutPacks: {
    count: number;
    items: Array<{ id: string; name: string }>;
  };
  incompleteWeeks: {
    count: number;
    weeks: Array<{ weekStart: string; hasSales: boolean; hasPurchases: boolean }>;
  };
  overallScore: number;
  capturedAt: string;
}

function buildWeekRanges(now: Date): Array<{ start: Date; end: Date }> {
  const weekRanges: Array<{ start: Date; end: Date }> = [];
  const dayOfWeek = now.getDay();
  const daysToLastMonday = dayOfWeek === 0 ? 7 : dayOfWeek;
  const lastMonday = new Date(now);
  lastMonday.setDate(now.getDate() - daysToLastMonday);
  lastMonday.setHours(0, 0, 0, 0);

  for (let i = 0; i < WEEKS_TO_SCAN; i++) {
    const start = new Date(lastMonday);
    start.setDate(lastMonday.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    weekRanges.push({ start, end });
  }

  return weekRanges;
}

export async function getDataHealth(
  restaurantId: string,
  brandId: string,
): Promise<DataHealthResult> {
  const now = new Date();
  const staleThreshold = new Date(
    now.getTime() - STALE_PRICE_DAYS * 24 * 60 * 60 * 1000,
  );
  const weekRanges = buildWeekRanges(now);
  const oldestWeekStart = weekRanges[weekRanges.length - 1].start;

  const [
    activePosItems,
    activeIngredients,
    suppliers,
    salesBatches,
    purchaseBatches,
  ] = await Promise.all([
    prisma.posItem.findMany({
      where: { restaurantId: brandId, isActive: true },
      select: {
        id: true,
        name: true,
        posCode: true,
        recipes: { select: { recipeId: true }, take: 1 },
      },
    }),
    prisma.ingredient.findMany({
      where: { restaurantId: brandId, isActive: true },
      select: {
        id: true,
        name: true,
        priceUpdatedAt: true,
        _count: { select: { packs: true } },
      },
    }),
    prisma.supplier.findMany({
      where: { restaurantId: brandId },
      select: {
        id: true,
        name: true,
        _count: { select: { ingredientPacks: true } },
      },
    }),
    prisma.salesBatch.findMany({
      where: { restaurantId, weekStart: { gte: oldestWeekStart } },
      select: { weekStart: true },
    }),
    prisma.purchaseBatch.findMany({
      where: { restaurantId, invoiceDate: { gte: oldestWeekStart } },
      select: { invoiceDate: true },
    }),
  ]);

  const unmapped = activePosItems.filter((p) => p.recipes.length === 0);
  const totalActive = activePosItems.length;
  const mappedCount = totalActive - unmapped.length;
  const coveragePct =
    totalActive > 0 ? Math.round((mappedCount / totalActive) * 100) : 100;

  const staleIngredients = activeIngredients.filter(
    (ingredient) => ingredient.priceUpdatedAt < staleThreshold,
  );
  const withoutPacks = activeIngredients.filter(
    (ingredient) => ingredient._count.packs === 0,
  );
  const suppliersWithoutPacks = suppliers.filter(
    (supplier) => supplier._count.ingredientPacks === 0,
  );

  const salesWeekSet = new Set(
    salesBatches.map((batch) => batch.weekStart.toISOString().split("T")[0]),
  );
  const purchaseDateSet = new Set(
    purchaseBatches.map((batch) => batch.invoiceDate.toISOString().split("T")[0]),
  );

  const incompleteWeeks: DataHealthResult["incompleteWeeks"]["weeks"] = [];
  for (const { start, end } of weekRanges) {
    const weekKey = start.toISOString().split("T")[0];
    const hasSales = salesWeekSet.has(weekKey);

    let hasPurchases = false;
    const rangeStart = start.toISOString().split("T")[0];
    const rangeEnd = end.toISOString().split("T")[0];
    for (const purchaseDate of purchaseDateSet) {
      if (purchaseDate >= rangeStart && purchaseDate <= rangeEnd) {
        hasPurchases = true;
        break;
      }
    }

    if (hasSales && !hasPurchases) {
      incompleteWeeks.push({ weekStart: weekKey, hasSales: true, hasPurchases: false });
    }
  }

  const coverageScore = coveragePct * 0.4;
  const stalePct =
    activeIngredients.length > 0
      ? (1 - staleIngredients.length / activeIngredients.length) * 100
      : 100;
  const staleScore = stalePct * 0.2;
  const packPct =
    activeIngredients.length > 0
      ? (1 - withoutPacks.length / activeIngredients.length) * 100
      : 100;
  const packScore = packPct * 0.2;
  const weekPct =
    weekRanges.length > 0
      ? (1 - incompleteWeeks.length / weekRanges.length) * 100
      : 100;
  const weekScore = weekPct * 0.2;

  return {
    recipeCoverage: { mappedCount, totalActive, pct: coveragePct },
    unmappedPosItems: {
      count: unmapped.length,
      items: unmapped.map((posItem) => ({
        id: posItem.id,
        name: posItem.name,
        posCode: posItem.posCode,
      })),
    },
    stalePriceIngredients: {
      count: staleIngredients.length,
      items: staleIngredients.map((ingredient) => ({
        id: ingredient.id,
        name: ingredient.name,
        priceUpdatedAt: ingredient.priceUpdatedAt.toISOString(),
      })),
    },
    ingredientsWithoutPacks: {
      count: withoutPacks.length,
      items: withoutPacks.map((ingredient) => ({
        id: ingredient.id,
        name: ingredient.name,
      })),
    },
    suppliersWithoutPacks: {
      count: suppliersWithoutPacks.length,
      items: suppliersWithoutPacks.map((supplier) => ({
        id: supplier.id,
        name: supplier.name,
      })),
    },
    incompleteWeeks: {
      count: incompleteWeeks.length,
      weeks: incompleteWeeks,
    },
    overallScore: Math.round(coverageScore + staleScore + packScore + weekScore),
    capturedAt: now.toISOString(),
  };
}
