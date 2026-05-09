import { prisma } from "@/lib/db";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import { extractIngredientEvents, getPositiveImpact } from "@/services/intelligence/shared";
import type {
  HqLocationRow,
  HqOverviewResult,
  IngredientSignalKind,
} from "@/services/intelligence/types";

function round(value: number) {
  return Math.round(value * 100) / 100;
}

export async function getHqOverview(
  userId: string,
  brandId: string,
  weeks = 8,
): Promise<HqOverviewResult> {
  const since = new Date();
  since.setDate(since.getDate() - weeks * 7);

  const memberships = await prisma.userRestaurant.findMany({
    where: {
      userId,
      restaurant: {
        OR: [{ id: brandId }, { parentId: brandId }],
      },
    },
    select: {
      restaurantId: true,
      restaurant: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const accessibleRestaurants = memberships.map((membership) => membership.restaurant);
  const restaurantIds = accessibleRestaurants.map((restaurant) => restaurant.id);

  if (restaurantIds.length === 0) {
    return {
      generatedAt: new Date().toISOString(),
      weeks,
      summary: {
        locations: 0,
        reportingLocations: 0,
        totalSalesAud: 0,
        avgFoodCostRealPct: 0,
        totalPotentialSavingsAud: 0,
      },
      locations: [],
      recurringIngredients: [],
    };
  }

  const reports = await prisma.weeklyReport.findMany({
    where: {
      restaurantId: { in: restaurantIds },
      status: { in: ["GENERATED", "SENT"] },
      weekStart: { gte: since },
    },
    select: {
      restaurantId: true,
      status: true,
      dataConfidence: true,
      metricsJson: true,
    },
    orderBy: [{ restaurantId: "asc" }, { weekStart: "desc" }],
  });

  const latestByRestaurant = new Map<string, HqLocationRow>();
  const ingredientMap = new Map<
    string,
    {
      ingredientId: string;
      ingredientName: string;
      totalLeakageAud: number;
      dominantSignalCounts: Map<IngredientSignalKind, number>;
      branchIds: Set<string>;
      lastSeenWeek: string | null;
    }
  >();

  for (const report of reports) {
    const metrics = normalizeWeeklyMetrics(report.metricsJson) as WeeklyMetricsJSON;
    if (!latestByRestaurant.has(report.restaurantId)) {
      latestByRestaurant.set(report.restaurantId, {
        restaurantId: report.restaurantId,
        name: metrics.restaurant,
        latestWeekStart: metrics.weekStart,
        latestWeekEnd: metrics.weekEnd,
        status: report.status,
        dataConfidence: report.dataConfidence,
        salesTotal: metrics.salesTotal,
        foodCostRealPct: metrics.foodCostRealPct,
        varianceAud: metrics.varianceAud,
        potentialSavingsAud: metrics.potentialSavingsAud,
        dciScore: metrics.dciScore,
      });
    }

    for (const event of extractIngredientEvents(metrics)) {
      const leakageAud = getPositiveImpact(event.impactAud);
      if (leakageAud <= 0) continue;

      const ingredient =
        ingredientMap.get(event.ingredientId) ??
        {
          ingredientId: event.ingredientId,
          ingredientName: event.ingredientName,
          totalLeakageAud: 0,
          dominantSignalCounts: new Map<IngredientSignalKind, number>(),
          branchIds: new Set<string>(),
          lastSeenWeek: null,
        };

      ingredient.totalLeakageAud += leakageAud;
      ingredient.branchIds.add(report.restaurantId);
      ingredient.dominantSignalCounts.set(
        event.kind,
        (ingredient.dominantSignalCounts.get(event.kind) ?? 0) + 1,
      );
      ingredient.lastSeenWeek =
        !ingredient.lastSeenWeek || event.weekStart > ingredient.lastSeenWeek
          ? event.weekStart
          : ingredient.lastSeenWeek;

      ingredientMap.set(event.ingredientId, ingredient);
    }
  }

  const locations = accessibleRestaurants.map((restaurant) => {
    return (
      latestByRestaurant.get(restaurant.id) ?? {
        restaurantId: restaurant.id,
        name: restaurant.name,
        latestWeekStart: null,
        latestWeekEnd: null,
        status: "NO_REPORT",
        dataConfidence: null,
        salesTotal: 0,
        foodCostRealPct: null,
        varianceAud: 0,
        potentialSavingsAud: 0,
        dciScore: null,
      }
    );
  });

  const recurringIngredients = Array.from(ingredientMap.values())
    .map((ingredient) => {
      const dominantSignal = Array.from(ingredient.dominantSignalCounts.entries())
        .toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      return {
        ingredientId: ingredient.ingredientId,
        ingredientName: ingredient.ingredientName,
        branchCount: ingredient.branchIds.size,
        totalLeakageAud: round(ingredient.totalLeakageAud),
        dominantSignal,
        lastSeenWeek: ingredient.lastSeenWeek,
      };
    })
    .filter((ingredient) => ingredient.branchCount >= 2)
    .toSorted((a, b) => b.totalLeakageAud - a.totalLeakageAud);

  const reportingLocations = locations.filter((location) => location.latestWeekStart !== null);
  const totalSalesAud = round(reportingLocations.reduce((sum, location) => sum + location.salesTotal, 0));
  const totalPotentialSavingsAud = round(
    reportingLocations.reduce((sum, location) => sum + location.potentialSavingsAud, 0),
  );
  const avgFoodCostRealPct = reportingLocations.length
    ? round(
        reportingLocations.reduce(
          (sum, location) => sum + (location.foodCostRealPct ?? 0),
          0,
        ) / reportingLocations.length,
      )
    : 0;

  return {
    generatedAt: new Date().toISOString(),
    weeks,
    summary: {
      locations: locations.length,
      reportingLocations: reportingLocations.length,
      totalSalesAud,
      avgFoodCostRealPct,
      totalPotentialSavingsAud,
    },
    locations,
    recurringIngredients,
  };
}
