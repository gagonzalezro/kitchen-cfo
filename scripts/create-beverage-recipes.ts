/**
 * scripts/create-beverage-recipes.ts
 * 
 * Creates 1:1 placeholder recipes for all unmapped POS items with sales revenue.
 * For each unmapped item: Ingredient (EACH) → Recipe → RecipeIngredient → PosItemRecipe.
 * 
 * Usage:
 *   npx tsx scripts/create-beverage-recipes.ts          # dry run
 *   npx tsx scripts/create-beverage-recipes.ts --apply   # apply changes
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

  // 1. Find all POS items with sales revenue in Mar 2-8
  const salesLines = await prisma.salesLine.findMany({
    where: {
      salesBatch: { restaurantId: rid },
      date: { gte: new Date("2026-03-02"), lte: new Date("2026-03-08") },
    },
    select: { posItemId: true, revenue: true },
  });

  const revenueByPosItem = new Map<string, number>();
  for (const sl of salesLines) {
    const rev = Number(sl.revenue);
    revenueByPosItem.set(sl.posItemId, (revenueByPosItem.get(sl.posItemId) || 0) + rev);
  }

  // 2. Find which POS items already have recipes
  const mappedPosIds = new Set(
    (await prisma.posItemRecipe.findMany({ select: { posItemId: true } })).map(p => p.posItemId)
  );

  // 3. Get unmapped POS items sorted by revenue
  const unmappedIds = [...revenueByPosItem.keys()].filter(id => !mappedPosIds.has(id));
  const unmappedPosItems = await prisma.posItem.findMany({
    where: { id: { in: unmappedIds } },
    select: { id: true, posCode: true, name: true, category: true },
  });

  const unmapped = unmappedPosItems
    .map(pi => ({ ...pi, revenue: revenueByPosItem.get(pi.id) || 0 }))
    .sort((a, b) => b.revenue - a.revenue);

  console.log(`Found ${unmapped.length} unmapped POS items with $${unmapped.reduce((s, u) => s + u.revenue, 0).toFixed(2)} total revenue\n`);

  if (unmapped.length === 0) {
    console.log("Nothing to do — all POS items are mapped.");
    return;
  }

  // 4. Get existing ingredients to avoid duplicates
  const existingIngredients = await prisma.ingredient.findMany({
    where: { restaurantId: rid },
    select: { id: true, name: true },
  });
  const ingredientByName = new Map(existingIngredients.map(i => [i.name.toLowerCase(), i.id]));

  // 5. Get existing recipes to avoid duplicates
  const existingRecipes = await prisma.recipe.findMany({
    where: { restaurantId: rid },
    select: { id: true, name: true },
  });
  const recipeByName = new Map(existingRecipes.map(r => [r.name.toLowerCase(), r.id]));

  // 6. Process each unmapped POS item
  let created = 0;
  let skipped = 0;

  for (const item of unmapped) {
    const ingredientName = item.name;
    const recipeName = item.name;

    console.log(`  POS ${item.posCode.padEnd(8)} ${item.name.padEnd(45)} $${item.revenue.toFixed(2)}`);

    if (DRY_RUN) {
      const hasIngredient = ingredientByName.has(ingredientName.toLowerCase());
      const hasRecipe = recipeByName.has(recipeName.toLowerCase());
      console.log(`    → Would create: ${hasIngredient ? "reuse ingredient" : "new ingredient"} + ${hasRecipe ? "reuse recipe" : "new recipe"} + PosItemRecipe link`);
      created++;
      continue;
    }

    try {
      await prisma.$transaction(async (tx) => {
        // Upsert ingredient
        let ingredientId = ingredientByName.get(ingredientName.toLowerCase());
        if (!ingredientId) {
          const ing = await tx.ingredient.create({
            data: {
              restaurantId: rid,
              name: ingredientName,
              baseUnit: "EACH",
              defaultYieldPct: 100,
              currentPriceAP: 0,
              isActive: true,
            },
          });
          ingredientId = ing.id;
          ingredientByName.set(ingredientName.toLowerCase(), ingredientId);
        }

        // Upsert recipe
        let recipeId = recipeByName.get(recipeName.toLowerCase());
        if (!recipeId) {
          const rec = await tx.recipe.create({
            data: {
              restaurantId: rid,
              name: recipeName,
              yieldServings: 1,
              isActive: true,
            },
          });
          recipeId = rec.id;
          recipeByName.set(recipeName.toLowerCase(), recipeId);

          // Add the single ingredient line
          await tx.recipeIngredient.create({
            data: {
              recipeId: recipeId,
              ingredientId: ingredientId,
              quantityEP: 1,
            },
          });
        }

        // Create PosItemRecipe link
        await tx.posItemRecipe.create({
          data: {
            posItemId: item.id,
            recipeId: recipeId,
            recipeFactor: 1,
          },
        });
      });

      created++;
      console.log(`    → Created`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("Unique constraint")) {
        console.log(`    → Skipped (already exists)`);
        skipped++;
      } else {
        console.log(`    → ERROR: ${msg}`);
      }
    }
  }

  console.log(`\nDone: ${created} created, ${skipped} skipped`);
  if (DRY_RUN) {
    console.log("\nThis was a DRY RUN. Run with --apply to write changes.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
