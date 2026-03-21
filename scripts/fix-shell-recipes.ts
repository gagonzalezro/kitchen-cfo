/**
 * scripts/fix-shell-recipes.ts
 * 
 * Finds PosItemRecipe links pointing to shell recipes (0 ingredients),
 * creates the missing RecipeIngredient rows so the engine counts
 * that revenue as "covered".
 * 
 * Also deactivates beverage ingredients that have no purchases
 * to stop them from diluting purchase coverage.
 * 
 * Usage:
 *   npx tsx scripts/fix-shell-recipes.ts          # dry run
 *   npx tsx scripts/fix-shell-recipes.ts --apply   # apply changes
 */

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const DRY_RUN = !process.argv.includes("--apply");

async function main() {
  const restaurant = await prisma.restaurant.findFirst();
  if (!restaurant) { console.log("No restaurant found"); return; }
  const rid = restaurant.id;

  console.log(`Restaurant: ${restaurant.name} (${rid})`);
  console.log(`Mode: ${DRY_RUN ? "DRY RUN (pass --apply to write)" : "APPLYING CHANGES"}\n`);

  // ═══ PART 1: Fix shell recipes with PosItemRecipe links ═══
  console.log("═══ PART 1: Shell recipes with PosItemRecipe links ═══\n");

  // Find all recipes that have PosItemRecipe but zero RecipeIngredient
  const shellRecipesWithLinks = await prisma.recipe.findMany({
    where: {
      restaurantId: rid,
      posItems: { some: {} },             // has at least one PosItemRecipe
      ingredients: { none: {} },           // but zero RecipeIngredient
    },
    include: {
      posItems: { include: { posItem: { select: { posCode: true, name: true } } } },
    },
  });

  console.log(`Found ${shellRecipesWithLinks.length} shell recipes with POS links but no ingredients\n`);

  // Get revenue for these POS items (Mar 2-8)
  const shellPosItemIds = shellRecipesWithLinks.flatMap(r => r.posItems.map(p => p.posItemId));
  const salesLines = await prisma.salesLine.findMany({
    where: {
      salesBatch: { restaurantId: rid },
      date: { gte: new Date("2026-03-02"), lte: new Date("2026-03-08") },
      posItemId: { in: shellPosItemIds },
    },
    select: { posItemId: true, revenue: true },
  });

  const revenueByPosItem = new Map<string, number>();
  for (const sl of salesLines) {
    const rev = Number(sl.revenue);
    revenueByPosItem.set(sl.posItemId, (revenueByPosItem.get(sl.posItemId) || 0) + rev);
  }

  // Get existing ingredients to reuse
  const existingIngredients = await prisma.ingredient.findMany({
    where: { restaurantId: rid },
    select: { id: true, name: true },
  });
  const ingredientByName = new Map(existingIngredients.map(i => [i.name.toLowerCase(), i.id]));

  let fixedCount = 0;
  let totalUnlockedRevenue = 0;

  for (const recipe of shellRecipesWithLinks) {
    const posItemNames = recipe.posItems.map(p => p.posItem.name).join(", ");
    const posItemRevenues = recipe.posItems.reduce(
      (sum, p) => sum + (revenueByPosItem.get(p.posItemId) || 0), 0
    );
    totalUnlockedRevenue += posItemRevenues;

    console.log(`  Recipe: "${recipe.name}" → POS: [${posItemNames}] → $${posItemRevenues.toFixed(2)}`);

    if (DRY_RUN) {
      const hasIngredient = ingredientByName.has(recipe.name.toLowerCase());
      console.log(`    → Would ${hasIngredient ? "reuse" : "create"} ingredient + add RecipeIngredient`);
      fixedCount++;
      continue;
    }

    try {
      await prisma.$transaction(async (tx) => {
        // Find or create ingredient
        let ingredientId = ingredientByName.get(recipe.name.toLowerCase());
        if (!ingredientId) {
          const ing = await tx.ingredient.create({
            data: {
              restaurantId: rid,
              name: recipe.name,
              baseUnit: "EACH",
              defaultYieldPct: 100,
              currentPriceAP: 0,
              isActive: true,
            },
          });
          ingredientId = ing.id;
          ingredientByName.set(recipe.name.toLowerCase(), ingredientId);
        }

        // Add RecipeIngredient
        await tx.recipeIngredient.upsert({
          where: { recipeId_ingredientId: { recipeId: recipe.id, ingredientId } },
          create: { recipeId: recipe.id, ingredientId, quantityEP: 1 },
          update: {},
        });
      });

      fixedCount++;
      console.log(`    → Fixed`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.log(`    → ERROR: ${msg}`);
    }
  }

  console.log(`\nPart 1: ${fixedCount} shell recipes fixed, $${totalUnlockedRevenue.toFixed(2)} revenue unlocked`);

  // ═══ PART 2: Deactivate beverage ingredients with no purchases ═══
  console.log("\n═══ PART 2: Deactivate zero-purchase beverage ingredients ═══\n");

  // Find ingredients with baseUnit=EACH, currentPriceAP=0, no purchases
  const zeroPriceNoPurchase = await prisma.ingredient.findMany({
    where: {
      restaurantId: rid,
      isActive: true,
      currentPriceAP: 0,
      baseUnit: "EACH",
      purchaseLines: { none: {} },
      recipeLines: { none: {} },   // keep placeholder ingredients linked to shell recipes
    },
    select: { id: true, name: true },
  });

  console.log(`Found ${zeroPriceNoPurchase.length} EACH ingredients with $0 price and no purchases`);

  if (!DRY_RUN && zeroPriceNoPurchase.length > 0) {
    await prisma.ingredient.updateMany({
      where: { id: { in: zeroPriceNoPurchase.map(i => i.id) } },
      data: { isActive: false },
    });
    console.log(`  → Deactivated ${zeroPriceNoPurchase.length} ingredients`);
  } else if (DRY_RUN) {
    for (const ing of zeroPriceNoPurchase.slice(0, 10)) {
      console.log(`  Would deactivate: ${ing.name}`);
    }
    if (zeroPriceNoPurchase.length > 10) {
      console.log(`  ... and ${zeroPriceNoPurchase.length - 10} more`);
    }
  }

  // ═══ SUMMARY ═══
  console.log("\n═══ SUMMARY ═══");
  console.log(`Shell recipes fixed: ${fixedCount}`);
  console.log(`Revenue unlocked: $${totalUnlockedRevenue.toFixed(2)}`);
  console.log(`Ingredients to deactivate: ${zeroPriceNoPurchase.length}`);

  if (DRY_RUN) {
    console.log("\nThis was a DRY RUN. Run with --apply to write changes.");
  } else {
    console.log("\nDone. Regenerate report to see updated coverage.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
