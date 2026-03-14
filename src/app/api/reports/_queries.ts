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

// Minimal recipe shape for sub-recipe ingredient expansion
interface RecipeForExpansion {
  id: string;
  yieldServings: string | number;
  ingredients: Array<{
    ingredientId: string;
    quantityEP: string | number;
    yieldPctOverride: string | number | null;
    ingredient: { defaultYieldPct: string | number };
  }>;
  subRecipes: Array<{ subRecipeId: string; quantity: string | number }>;
}

/**
 * Recursively expands a recipe's ingredient lines, including sub-recipe contributions.
 * multiplier: cumulative factor applied to each ingredient's quantityEP.
 * visited: cycle guard.
 */
function expandRecipeIngredients(
  recipeId: string,
  multiplier: number,
  recipeMap: Map<string, RecipeForExpansion>,
  visited: Set<string>,
): SalesLineData["recipeIngredients"] {
  if (visited.has(recipeId)) return [];
  const recipe = recipeMap.get(recipeId);
  if (!recipe) return [];

  const next = new Set(visited);
  next.add(recipeId);

  const result: SalesLineData["recipeIngredients"] = [];

  for (const ri of recipe.ingredients) {
    result.push({
      ingredientId: ri.ingredientId,
      quantityEP: Number(ri.quantityEP),
      recipeFactor: multiplier,
      yieldPct: ri.yieldPctOverride
        ? Number(ri.yieldPctOverride)
        : Number(ri.ingredient.defaultYieldPct),
    });
  }

  for (const sr of recipe.subRecipes) {
    const subRecipe = recipeMap.get(sr.subRecipeId);
    if (!subRecipe) continue;
    const subYield = Number(subRecipe.yieldServings) || 1;
    const subMultiplier = multiplier * (Number(sr.quantity) / subYield);
    result.push(...expandRecipeIngredients(sr.subRecipeId, subMultiplier, recipeMap, next));
  }

  return result;
}

export async function fetchReportData(
  restaurantId: string,
  weekStart: string,
  weekEnd: string,
): Promise<EngineInput> {
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  const [restaurant, salesLines, purchaseBatches, activeIngredients, previousReport, allRecipes] =
    await Promise.all([
      prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId } }),

      prisma.salesLine.findMany({
        where: {
          salesBatch: { restaurantId },
          date: { gte: startDate, lte: endDate },
        },
        include: {
          posItem: {
            // Only need recipeId + recipeFactor; recipe ingredients come from recipeMap
            include: { recipes: { select: { recipeId: true, recipeFactor: true } } },
          },
          recipes: true, // SalesLineRecipe[] — which recipes contributed to this line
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

      // All recipes with ingredients + sub-recipe IDs for recursive expansion
      prisma.recipe.findMany({
        where: { restaurantId },
        include: {
          ingredients: { include: { ingredient: true } },
          subRecipes: { select: { subRecipeId: true, quantity: true } },
        },
      }),
    ]);

  // Build lookup map for recursive sub-recipe expansion
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recipeMap = new Map<string, RecipeForExpansion>(
    allRecipes.map((r) => [r.id, r as unknown as RecipeForExpansion]),
  );

  // ─── Transform sales ───
  const salesLineData: SalesLineData[] = [];
  const salesDates = new Set<string>();

  for (const line of salesLines) {
    salesDates.add(line.date.toISOString().split("T")[0]);

    const recipeIngredients: SalesLineData["recipeIngredients"] = [];

    for (const slr of line.recipes) {
      const posItemRecipe = line.posItem.recipes.find(
        (pir) => pir.recipeId === slr.recipeId,
      );
      if (!posItemRecipe) continue;

      // Expand recipe (and its sub-recipes recursively) into flat ingredient list
      recipeIngredients.push(
        ...expandRecipeIngredients(
          slr.recipeId,
          Number(posItemRecipe.recipeFactor),
          recipeMap,
          new Set(),
        ),
      );
    }

    salesLineData.push({
      date: line.date.toISOString().split("T")[0],
      posItemId: line.posItemId,
      quantity: line.quantity,
      revenue: Number(line.revenue),
      recipeIngredients,
    });
  }

  // ─── Transform purchases ───
  const purchaseLines: PurchaseLineData[] = purchaseBatches.flatMap((batch) =>
    batch.lines.map((line) => ({
      ingredientId: line.ingredientId,
      baseQuantity: Number(line.baseQuantity ?? line.quantityAP),
      baseUnitCost: Number(
        line.baseUnitCost ??
          (Number(line.quantityAP) > 0
            ? Number(line.totalCost) / Number(line.quantityAP)
            : 0),
      ),
      totalCost: Number(line.totalCost),
    })),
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
    salesLines: salesLineData,
    salesDaysCount: salesDates.size,
    purchaseLines,
    ingredients,
    previousReport: previousReportData,
  };
}

export async function validateReportData(
  restaurantId: string,
  weekStart: string,
  weekEnd: string,
): Promise<string[]> {
  const errors: string[] = [];
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  const [salesCount, purchaseCount] = await Promise.all([
    prisma.salesLine.count({
      where: {
        salesBatch: { restaurantId },
        date: { gte: startDate, lte: endDate },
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
  // Purchase data is optional — report generates with DCI LOW if missing

  return errors;
}
