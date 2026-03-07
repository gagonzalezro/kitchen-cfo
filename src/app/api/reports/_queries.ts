// src/app/api/reports/_queries.ts
// Kitchen CFO AI-v2 — Report Pipeline DB Queries
// Fetches all data needed by calculateWeeklyMetrics.

import { prisma } from "@/lib/db";
import type {
  EngineInput,
  SalesLineData,
  PurchaseLineData,
  IngredientData,
} from "@/domain/engine/calculateWeeklyMetrics";

export async function fetchReportData(
  restaurantId: string,
  weekStart: string,
  weekEnd: string
): Promise<EngineInput> {
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  const [restaurant, salesBatches, purchaseBatches, activeIngredients, previousReport] =
    await Promise.all([
      prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId } }),

      prisma.salesBatch.findMany({
        where: {
          restaurantId,
          weekStart: { gte: startDate },
          weekEnd: { lte: endDate },
        },
        include: {
          lines: {
            include: {
              posItem: {
                include: {
                  recipes: {
                    include: {
                      recipe: {
                        include: {
                          ingredients: { include: { ingredient: true } },
                        },
                      },
                    },
                  },
                },
              },
              recipes: true,
            },
          },
        },
      }),

      prisma.purchaseBatch.findMany({
        where: {
          restaurantId,
          invoiceDate: { gte: startDate, lte: endDate },
        },
        include: { lines: { include: { ingredient: true } } },
      }),

      prisma.ingredient.findMany({ where: { restaurantId, isActive: true } }),

      prisma.weeklyReport.findFirst({
        where: {
          restaurantId,
          weekStart: { lt: startDate },
          status: { in: ["GENERATED", "SENT"] },
        },
        orderBy: { weekStart: "desc" },
        select: { metricsJson: true },
      }),
    ]);

  // ─── Transform sales ───
  const salesLines: SalesLineData[] = [];
  const salesDates = new Set<string>();

  for (const batch of salesBatches) {
    for (const line of batch.lines) {
      salesDates.add(line.date.toISOString().split("T")[0]);

      const recipeIngredients: SalesLineData["recipeIngredients"] = [];

      for (const slr of line.recipes) {
        const posItemRecipe = line.posItem.recipes.find(
          (pir) => pir.recipeId === slr.recipeId
        );
        if (!posItemRecipe) continue;

        const recipe = posItemRecipe.recipe;
        for (const ri of recipe.ingredients) {
          recipeIngredients.push({
            ingredientId: ri.ingredientId,
            quantityEP: Number(ri.quantityEP),
            recipeFactor: Number(posItemRecipe.recipeFactor),
            yieldPct: ri.yieldPctOverride
              ? Number(ri.yieldPctOverride)
              : Number(ri.ingredient.defaultYieldPct),
          });
        }
      }

      salesLines.push({
        date: line.date.toISOString().split("T")[0],
        posItemId: line.posItemId,
        quantity: line.quantity,
        revenue: Number(line.revenue),
        recipeIngredients,
      });
    }
  }

  // ─── Transform purchases (use baseQuantity/baseUnitCost from schema patch) ───
  const purchaseLines: PurchaseLineData[] = purchaseBatches.flatMap((batch) =>
    batch.lines.map((line) => ({
      ingredientId: line.ingredientId,
      baseQuantity: Number(line.baseQuantity ?? line.quantityAP),
      baseUnitCost: Number(
        line.baseUnitCost ??
          (Number(line.quantityAP) > 0
            ? Number(line.totalCost) / Number(line.quantityAP)
            : 0)
      ),
      totalCost: Number(line.totalCost),
    }))
  );

  // ─── Transform ingredients ───
  const ingredients: IngredientData[] = activeIngredients.map((i) => ({
    id: i.id,
    name: i.name,
    baseUnit: i.baseUnit,
    defaultYieldPct: Number(i.defaultYieldPct),
    currentPriceAP: Number(i.currentPriceAP),
  }));

  // ─── Previous report for trend ───
  let previousReportData: EngineInput["previousReport"] = null;
  if (previousReport?.metricsJson) {
    const prev = previousReport.metricsJson as Record<string, unknown>;
    previousReportData = {
      foodCostRealPct: (prev.foodCostRealPct as number) ?? 0,
      varianceAud: (prev.varianceAud as number) ?? 0,
      salesTotal: (prev.salesTotal as number) ?? 0,
    };
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      foodCostTargetPct: Number(restaurant.foodCostTargetPct),
      ownerEmail: restaurant.ownerEmail ?? null,
      chefEmail: restaurant.chefEmail ?? null,
    },
    weekStart,
    weekEnd,
    salesLines,
    salesDaysCount: salesDates.size,
    purchaseLines,
    ingredients,
    previousReport: previousReportData,
  };
}

export async function validateReportData(
  restaurantId: string,
  weekStart: string,
  weekEnd: string
): Promise<string[]> {
  const errors: string[] = [];
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  const [salesCount, purchaseCount] = await Promise.all([
    prisma.salesBatch.count({
      where: {
        restaurantId,
        weekStart: { gte: startDate },
        weekEnd: { lte: endDate },
      },
    }),
    prisma.purchaseBatch.count({
      where: {
        restaurantId,
        invoiceDate: { gte: startDate, lte: endDate },
      },
    }),
  ]);

  if (salesCount === 0) {
    errors.push(`No sales data found for ${weekStart} to ${weekEnd}`);
  }
  if (purchaseCount === 0) {
    errors.push(`No purchase data found for ${weekStart} to ${weekEnd}`);
  }

  return errors;
}
