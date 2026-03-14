// scripts/verify-engine.ts
// Runs the engine for week Mar 2-8 and compares output against menu-profit.json ground truth.
// Run: npx tsx -r tsconfig-paths/register scripts/verify-engine.ts
// Or:  npx tsx --tsconfig tsconfig.json scripts/verify-engine.ts

import { readFileSync } from "fs";
import { join } from "path";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { Decimal } from "decimal.js";
import type {
  EngineInput,
  SalesLineData,
  PurchaseLineData,
  IngredientData,
} from "../src/domain/engine/calculateWeeklyMetrics";
import { calculateWeeklyMetrics } from "../src/domain/engine/calculateWeeklyMetrics";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";
const WEEK_START = "2026-03-02";
const WEEK_END = "2026-03-08";

// ─── Ground truth from menu-profit.json ───
interface MenuProfitItem {
  DishNumber: string | null;
  DishName: string;
  SoldQuantity: number;
  DishPrice: number;
  TotalDishSales: number;
  DishCost: number;
  DishCostPercentage: number;
  TotalDishCosts: number;
}

function loadGroundTruth(): MenuProfitItem[] {
  const raw = readFileSync(
    join(__dirname, "../../../ventas/menu-profit.json"),
    "utf-8"
  );
  const data = JSON.parse(raw);
  return data.Data as MenuProfitItem[];
}

// ─── Replicate fetchReportData (standalone, no @/lib/db import) ───
// Minimal version of src/app/api/reports/_queries.ts for script use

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

function expandRecipeIngredients(
  recipeId: string,
  multiplier: number,
  recipeMap: Map<string, RecipeForExpansion>,
  visited: Set<string>
): SalesLineData["recipeIngredients"] {
  if (visited.has(recipeId)) return [];
  const recipe = recipeMap.get(recipeId);
  if (!recipe) return [];

  const next = new Set(visited);
  next.add(recipeId);

  const yieldServings = Number(recipe.yieldServings) || 1;
  const result: SalesLineData["recipeIngredients"] = [];

  for (const ri of recipe.ingredients) {
    result.push({
      ingredientId: ri.ingredientId,
      quantityEP: Number(ri.quantityEP) / yieldServings,
      recipeFactor: multiplier,
      yieldPct: Number(ri.yieldPctOverride ?? ri.ingredient.defaultYieldPct),
    });
  }

  for (const sr of recipe.subRecipes) {
    const subRecipe = recipeMap.get(sr.subRecipeId);
    if (!subRecipe) continue;
    const subYield = Number(subRecipe.yieldServings) || 1;
    const subMultiplier = multiplier * (Number(sr.quantity) / subYield);
    result.push(
      ...expandRecipeIngredients(sr.subRecipeId, subMultiplier, recipeMap, next)
    );
  }

  return result;
}

async function fetchData(): Promise<EngineInput> {
  const startDate = new Date(WEEK_START);
  const endDate = new Date(WEEK_END);

  const [
    restaurant,
    salesLines,
    purchaseBatches,
    activeIngredients,
    previousReport,
    allRecipes,
  ] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: RESTAURANT_ID } }),

    prisma.salesLine.findMany({
      where: {
        salesBatch: { restaurantId: RESTAURANT_ID },
        date: { gte: startDate, lte: endDate },
      },
      include: {
        posItem: {
          include: {
            recipes: { select: { recipeId: true, recipeFactor: true } },
          },
        },
        recipes: true,
      },
    }),

    prisma.purchaseBatch.findMany({
      where: {
        restaurantId: RESTAURANT_ID,
        invoiceDate: { gte: startDate, lte: endDate },
      },
      include: { lines: { include: { ingredient: true } } },
    }),

    prisma.ingredient.findMany({
      where: { restaurantId: RESTAURANT_ID, isActive: true },
    }),

    prisma.weeklyReport.findFirst({
      where: {
        restaurantId: RESTAURANT_ID,
        weekStart: { lt: startDate },
        status: { in: ["GENERATED", "SENT"] },
      },
      orderBy: { weekStart: "desc" },
      select: { metricsJson: true },
    }),

    prisma.recipe.findMany({
      where: { restaurantId: RESTAURANT_ID },
      include: {
        ingredients: { include: { ingredient: true } },
        subRecipes: { select: { subRecipeId: true, quantity: true } },
      },
    }),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recipeMap = new Map<string, RecipeForExpansion>(
    allRecipes.map((r) => [r.id, r as unknown as RecipeForExpansion])
  );

  const salesLineData: SalesLineData[] = [];
  const salesDates = new Set<string>();

  for (const line of salesLines) {
    salesDates.add(line.date.toISOString().split("T")[0]);

    const recipeIngredients: SalesLineData["recipeIngredients"] = [];

    for (const slr of line.recipes) {
      const posItemRecipe = line.posItem.recipes.find(
        (pir) => pir.recipeId === slr.recipeId
      );
      if (!posItemRecipe) continue;

      recipeIngredients.push(
        ...expandRecipeIngredients(
          slr.recipeId,
          Number(posItemRecipe.recipeFactor),
          recipeMap,
          new Set()
        )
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

  const purchaseLineData: PurchaseLineData[] = purchaseBatches.flatMap(
    (batch) =>
      batch.lines.map((line) => ({
        ingredientId: line.ingredientId,
        baseQuantity: Number(
          (line as Record<string, unknown>).baseQuantity ?? line.quantityAP
        ),
        baseUnitCost: Number(
          (line as Record<string, unknown>).baseUnitCost ??
            (Number(line.quantityAP) > 0
              ? Number(line.totalCost) / Number(line.quantityAP)
              : 0)
        ),
        totalCost: Number(line.totalCost),
      }))
  );

  const ingredients: IngredientData[] = activeIngredients.map((i) => ({
    id: i.id,
    name: i.name,
    baseUnit: i.baseUnit,
    defaultYieldPct: Number(i.defaultYieldPct),
    currentPriceAP: Number(i.currentPriceAP),
  }));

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
    weekStart: WEEK_START,
    weekEnd: WEEK_END,
    salesLines: salesLineData,
    salesDaysCount: salesDates.size,
    purchaseLines: purchaseLineData,
    ingredients,
    previousReport: previousReportData,
  };
}

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  ENGINE VERIFICATION — Week Mar 2-8, 2026");
  console.log("═══════════════════════════════════════════════════════\n");

  // Load ground truth
  const gtItems = loadGroundTruth();
  const gtTotalSales = gtItems.reduce((s, i) => s + i.TotalDishSales, 0);
  const gtTotalCosts = gtItems.reduce((s, i) => s + i.TotalDishCosts, 0);
  const gtFcPct = (gtTotalCosts / gtTotalSales) * 100;

  // Fetch data and run engine
  console.log("Fetching data from Neon...");
  const engineInput = await fetchData();

  console.log(`  Sales lines:     ${engineInput.salesLines.length}`);
  console.log(`  Sales days:      ${engineInput.salesDaysCount}`);
  console.log(`  Purchase lines:  ${engineInput.purchaseLines.length}`);
  console.log(`  Ingredients:     ${engineInput.ingredients.length}`);
  console.log();

  console.log("Running engine...");
  const metrics = calculateWeeklyMetrics(engineInput);

  // ─── Global Comparison ───
  console.log("\n─── GLOBAL COMPARISON ───");
  console.log(
    `${"".padEnd(25)} ${"Engine".padStart(15)} ${"Ground Truth".padStart(15)} ${"Delta".padStart(10)}`
  );

  const rows = [
    ["Sales Total", `$${metrics.salesTotal.toFixed(2)}`, `$${gtTotalSales.toFixed(2)}`, `${((metrics.salesTotal / gtTotalSales - 1) * 100).toFixed(1)}%`],
    ["FC% Theoretical", `${metrics.foodCostTheoreticalPct.toFixed(1)}%`, `${gtFcPct.toFixed(1)}%`, `${(metrics.foodCostTheoreticalPct - gtFcPct).toFixed(1)}pp`],
    ["FC% Real", `${metrics.foodCostRealPct.toFixed(1)}%`, "—", "—"],
    ["FC Real AUD", `$${metrics.foodCostRealAud.toFixed(2)}`, "—", "—"],
    ["FC Theo AUD", `$${metrics.foodCostTheoreticalAud.toFixed(2)}`, `$${gtTotalCosts.toFixed(2)}`, `${((metrics.foodCostTheoreticalAud / gtTotalCosts - 1) * 100).toFixed(1)}%`],
    ["Variance AUD", `$${metrics.varianceAud.toFixed(2)}`, "—", "—"],
    ["Variance Dir", metrics.varianceDirection, "—", "—"],
    ["DCI Level", metrics.dci, "—", "—"],
    ["DCI Score", String(metrics.dciScore), "—", "—"],
    ["Purch Coverage", `${metrics.dciPurchaseCoverage.toFixed(1)}%`, "—", "—"],
    ["Recipe Coverage", `${metrics.recipeCoveragePct.toFixed(1)}%`, `${((gtItems.filter(i => i.TotalDishCosts > 0).reduce((s, i) => s + i.TotalDishSales, 0) / gtTotalSales) * 100).toFixed(1)}%`, "—"],
  ];

  for (const [label, engine, gt, delta] of rows) {
    console.log(
      `${label.padEnd(25)} ${engine.padStart(15)} ${gt.padStart(15)} ${delta.padStart(10)}`
    );
  }

  // ─── Per-Item Comparison ───
  console.log("\n─── PER-ITEM COMPARISON (Engine vs MarketMan) ───");

  // Build a map of POS code → ground truth
  const gtByCode = new Map<string, MenuProfitItem>();
  for (const item of gtItems) {
    if (!item.DishNumber) continue;
    for (const code of item.DishNumber.split("|").map((c) => c.trim())) {
      gtByCode.set(code, item);
    }
  }

  // Get POS items with recipes and their sales
  const posItems = await prisma.posItem.findMany({
    where: {
      restaurantId: RESTAURANT_ID,
      recipes: { some: {} },
    },
    include: {
      recipes: {
        include: {
          recipe: {
            include: {
              ingredients: { include: { ingredient: true } },
              subRecipes: { select: { subRecipeId: true, quantity: true } },
            },
          },
        },
      },
    },
  });

  // Get all recipes for expansion
  const allRecipes = await prisma.recipe.findMany({
    where: { restaurantId: RESTAURANT_ID },
    include: {
      ingredients: { include: { ingredient: true } },
      subRecipes: { select: { subRecipeId: true, quantity: true } },
    },
  });
  const recipeMap = new Map<string, RecipeForExpansion>(
    allRecipes.map((r) => [r.id, r as unknown as RecipeForExpansion])
  );

  // Calculate recipe cost per POS item
  console.log(
    `\n${"Code".padEnd(8)} ${"Item".padEnd(35)} ${"Engine Cost".padStart(12)} ${"MM Cost".padStart(10)} ${"Delta%".padStart(8)} ${"Sales".padStart(7)}`
  );
  console.log("─".repeat(85));

  // Collect sales count per POS item from engine input
  const salesByPosItem = new Map<string, number>();
  for (const sl of engineInput.salesLines) {
    salesByPosItem.set(
      sl.posItemId,
      (salesByPosItem.get(sl.posItemId) ?? 0) + sl.quantity
    );
  }

  // Deduplicate: group POS items by their first recipe (same recipe = same cost)
  const seen = new Set<string>();
  const itemResults: Array<{
    code: string;
    name: string;
    engineCost: number;
    mmCost: number;
    delta: number;
    sales: number;
  }> = [];

  for (const pi of posItems) {
    if (pi.recipes.length === 0) continue;

    // Calculate theoretical cost for this POS item
    let itemCost = new Decimal(0);
    for (const pir of pi.recipes) {
      const expanded = expandRecipeIngredients(
        pir.recipeId,
        Number(pir.recipeFactor),
        recipeMap,
        new Set()
      );
      for (const ri of expanded) {
        const ing = engineInput.ingredients.find(
          (i) => i.id === ri.ingredientId
        );
        if (ing) {
          const apQty = new Decimal(ri.quantityEP)
            .mul(ri.recipeFactor)
            .div(new Decimal(ri.yieldPct).div(100));
          itemCost = itemCost.plus(apQty.mul(ing.currentPriceAP));
        }
      }
    }

    const gt = gtByCode.get(pi.posCode);
    const mmCost = gt?.DishCost ?? 0;
    const sales = salesByPosItem.get(pi.id) ?? 0;
    const engineCostNum = itemCost.toDecimalPlaces(2).toNumber();

    // Skip duplicates (same recipe through different POS codes)
    const key = `${pi.recipes[0].recipeId}-${pi.posCode}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Only show items with sales or ground truth
    if (sales === 0 && mmCost === 0) continue;

    const delta =
      mmCost > 0 ? ((engineCostNum / mmCost - 1) * 100) : 0;

    itemResults.push({
      code: pi.posCode,
      name: pi.name,
      engineCost: engineCostNum,
      mmCost,
      delta,
      sales,
    });
  }

  // Sort by sales volume
  itemResults.sort((a, b) => b.sales - a.sales);

  for (const r of itemResults) {
    const deltaStr =
      r.mmCost > 0 ? `${r.delta > 0 ? "+" : ""}${r.delta.toFixed(0)}%` : "n/a";
    console.log(
      `${r.code.padEnd(8)} ${r.name.slice(0, 35).padEnd(35)} $${r.engineCost.toFixed(2).padStart(10)} $${r.mmCost.toFixed(2).padStart(8)} ${deltaStr.padStart(8)} ${String(r.sales).padStart(7)}`
    );
  }

  // ─── Phase 5 Gate Check ───
  console.log("\n─── PHASE 5 GATE CHECK ───");
  const fcTheo = metrics.foodCostTheoreticalPct;
  const inRange = fcTheo >= 23 && fcTheo <= 29;
  console.log(
    `  FC% Theoretical: ${fcTheo.toFixed(1)}% — target range 23-29% — ${inRange ? "PASS" : "FAIL"}`
  );

  // Per-item check: items with >10 sales and ground truth
  const significantItems = itemResults.filter(
    (r) => r.sales > 10 && r.mmCost > 0
  );
  const withinTolerance = significantItems.filter(
    (r) => Math.abs(r.delta) <= 30
  );
  console.log(
    `  Per-item (±30%): ${withinTolerance.length}/${significantItems.length} items within tolerance`
  );

  const outliers = significantItems.filter((r) => Math.abs(r.delta) > 30);
  if (outliers.length > 0) {
    console.log("  Outliers:");
    for (const o of outliers) {
      console.log(
        `    ${o.code} ${o.name}: engine $${o.engineCost.toFixed(2)} vs MM $${o.mmCost.toFixed(2)} (${o.delta > 0 ? "+" : ""}${o.delta.toFixed(0)}%)`
      );
    }
  }

  console.log(`\n  DCI: ${metrics.dci} (score ${metrics.dciScore})`);
  if (metrics.dciReasons.length > 0) {
    for (const r of metrics.dciReasons) {
      console.log(`    → ${r}`);
    }
  }

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  VERIFICATION COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
