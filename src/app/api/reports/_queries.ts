// src/app/api/reports/_queries.ts
// Kitchen CFO AI-v2 — Report Pipeline DB Queries
// Fetches all data needed by calculateWeeklyMetrics.

import { Decimal } from "decimal.js";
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
  brandId: string,
  weekStart: string,
  weekEnd: string,
  /** Optional price snapshot from first generation — overrides live currentPriceAP on re-generation */
  priceSnapshot?: Record<string, { name: string; priceAP: number }>,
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
            // Live PosItemRecipe mappings — always current, independent of upload order
            include: { recipes: { select: { recipeId: true, recipeFactor: true } } },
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

      // Ingredients and recipes are shared across the brand
      prisma.ingredient.findMany({ where: { restaurantId: brandId, isActive: true } }),

      prisma.weeklyReport.findFirst({
        where: {
          restaurantId,
          weekStart: { lt: startDate },
          status: { in: ["GENERATED", "SENT"] },
        },
        orderBy: { weekStart: "desc" },
        select: { metricsJson: true },
      }),

      // All brand recipes with ingredients + sub-recipe IDs for recursive expansion
      prisma.recipe.findMany({
        where: { restaurantId: brandId },
        include: {
          ingredients: { include: { ingredient: true } },
          subRecipes: { select: { subRecipeId: true, quantity: true } },
        },
      }),
    ]);

  // Build lookup map for recursive sub-recipe expansion.
  const recipeMap = new Map<string, RecipeForExpansion>(
    allRecipes.map((r) => [r.id, r as unknown as RecipeForExpansion]),
  );

  // ─── Transform sales ───
  const salesLineData: SalesLineData[] = [];
  const salesDates = new Set<string>();
  // Each POS item has the same live recipe mappings throughout this fetch.
  const expansionByPosItem = new Map<string, SalesLineData["recipeIngredients"]>();

  for (const line of salesLines) {
    salesDates.add(line.date.toISOString().split("T")[0]);

    let recipeIngredients = expansionByPosItem.get(line.posItemId);
    if (!recipeIngredients) {
      recipeIngredients = [];

      // Use live PosItemRecipe mappings — not pre-computed SalesLineRecipe.
      // This makes report generation independent of data upload order.
      for (const pir of line.posItem.recipes) {
        recipeIngredients.push(
          ...expandRecipeIngredients(
            pir.recipeId,
            Number(pir.recipeFactor),
            recipeMap,
            new Set(),
          ),
        );
      }

      expansionByPosItem.set(line.posItemId, recipeIngredients);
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
      baseUnitCost: line.baseUnitCost != null
        ? Number(line.baseUnitCost)
        : Number(line.quantityAP) > 0
          ? new Decimal(line.totalCost.toString())
              .div(new Decimal(line.quantityAP.toString()))
              .toDecimalPlaces(6)
              .toNumber()
          : 0,
      totalCost: Number(line.totalCost),
    })),
  );

  // ─── Transform ingredients ───
  // Use snapshot price if provided (prevents drift when catalog prices change after first generation)
  const ingredients: IngredientData[] = activeIngredients.map((i) => ({
    id: i.id,
    name: i.name,
    baseUnit: i.baseUnit,
    defaultYieldPct: Number(i.defaultYieldPct),
    currentPriceAP: priceSnapshot?.[i.id]?.priceAP ?? Number(i.currentPriceAP),
  }));

  // ─── Previous report for trend + Chef Control Loop ───
  let previousReportData: EngineInput["previousReport"] = null;
  if (previousReport?.metricsJson) {
    const prev = previousReport.metricsJson as Record<string, unknown>;
    previousReportData = {
      foodCostRealPct: (prev.foodCostRealPct as number) ?? 0,
      varianceAud: (prev.varianceAud as number) ?? 0,
      salesTotal: (prev.salesTotal as number) ?? 0,
      salesDaysCount: (prev.salesDaysCount as number) ?? 0,
      suggestedChefActions: (prev.suggestedChefActions as string[]) ?? [],
    };
  }

  // ─── Previous purchase data for detectors ───
  // Previous week: 7 days before weekStart
  const prevWeekEnd = new Date(startDate);
  prevWeekEnd.setDate(prevWeekEnd.getDate() - 1);
  const prevWeekStart = new Date(prevWeekEnd);
  prevWeekStart.setDate(prevWeekStart.getDate() - 6);

  // Prior weeks: up to 3 more weeks before that (for anomaly baseline)
  const priorWeeksRanges: { start: Date; end: Date }[] = [];
  let rangeEnd = new Date(prevWeekStart);
  rangeEnd.setDate(rangeEnd.getDate() - 1);
  for (let i = 0; i < 3; i++) {
    const rangeStart = new Date(rangeEnd);
    rangeStart.setDate(rangeStart.getDate() - 6);
    priorWeeksRanges.push({ start: rangeStart, end: rangeEnd });
    rangeEnd = new Date(rangeStart);
    rangeEnd.setDate(rangeEnd.getDate() - 1);
  }

  // Fetch all historical purchase data in one query (efficient)
  const oldestDate = priorWeeksRanges.length > 0
    ? priorWeeksRanges[priorWeeksRanges.length - 1].start
    : prevWeekStart;

  const historicalPurchaseBatches = await prisma.purchaseBatch.findMany({
    where: {
      restaurantId,
      invoiceDate: { gte: oldestDate, lte: prevWeekEnd },
    },
    include: { lines: true },
    orderBy: { invoiceDate: "desc" },
  });

  // Split into previous week + prior weeks
  const previousPurchaseLines: PurchaseLineData[] = [];
  const priorWeeksPurchaseLines: PurchaseLineData[][] = priorWeeksRanges.map(() => []);

  for (const batch of historicalPurchaseBatches) {
    const batchDate = batch.invoiceDate;
    const line: PurchaseLineData[] = batch.lines.map((l) => ({
      ingredientId: l.ingredientId,
      baseQuantity: Number(l.baseQuantity ?? l.quantityAP),
      baseUnitCost: l.baseUnitCost != null
        ? Number(l.baseUnitCost)
        : Number(l.quantityAP) > 0
          ? new Decimal(l.totalCost.toString())
              .div(new Decimal(l.quantityAP.toString()))
              .toDecimalPlaces(6)
              .toNumber()
          : 0,
      totalCost: Number(l.totalCost),
    }));

    if (batchDate >= prevWeekStart && batchDate <= prevWeekEnd) {
      previousPurchaseLines.push(...line);
    } else {
      for (let i = 0; i < priorWeeksRanges.length; i++) {
        if (batchDate >= priorWeeksRanges[i].start && batchDate <= priorWeeksRanges[i].end) {
          priorWeeksPurchaseLines[i].push(...line);
          break;
        }
      }
    }
  }

  // Filter out empty weeks from prior
  const nonEmptyPriorWeeks = priorWeeksPurchaseLines.filter((w) => w.length > 0);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      foodCostTargetPct: Number(restaurant.foodCostTargetPct),
      ownerEmail: restaurant.ownerEmail ?? null,
      chefEmail: restaurant.chefEmail ?? null,
      concept: restaurant.concept ?? null,
      chefPhone: restaurant.chefPhone ?? null,
      ownerPhone: restaurant.ownerPhone ?? null,
    },
    weekStart,
    weekEnd,
    salesLines: salesLineData,
    salesDaysCount: salesDates.size,
    purchaseLines,
    ingredients,
    previousReport: previousReportData,
    previousPurchaseLines: previousPurchaseLines.length > 0 ? previousPurchaseLines : undefined,
    priorWeeksPurchaseLines: nonEmptyPriorWeeks.length > 0 ? nonEmptyPriorWeeks : undefined,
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

  const salesCount = await prisma.salesLine.count({
    where: {
      salesBatch: { restaurantId },
      date: { gte: startDate, lte: endDate },
    },
  });

  if (salesCount === 0) {
    errors.push(`No sales data found for ${weekStart} to ${weekEnd}`);
  }
  // Purchase data is optional — report generates with DCI LOW if missing

  return errors;
}
